import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { Job } from '../../shared/types.js';
import { positiveSeconds, type JobRepository, type StoredJob } from './contracts.js';
type Row={job:Job;owner_id:string;input_key:string;playback_key:string|null;result_key:string|null;attempt:number;generation:number;mode:'full'|'assessment';lease_token:string|null};
function decode(r:Row):StoredJob{return {job:r.job,ownerId:r.owner_id,inputKey:r.input_key,playbackKey:r.playback_key??undefined,resultKey:r.result_key??undefined,attempt:r.attempt,generation:r.generation,mode:r.mode,leaseToken:r.lease_token??undefined};}
export function createPostgresRepository(pool:Pool,maxAttempts=3,maxConcurrent=1):JobRepository {
 if(!Number.isInteger(maxConcurrent)||maxConcurrent<1)throw new Error('Invalid concurrency');
 if(!Number.isInteger(maxAttempts)||maxAttempts<1)throw new Error('Invalid maximum attempts');
 const changed=async(sql:string,args:unknown[])=>((await pool.query(sql,args)).rowCount??0)>0;
 return {
 async create(r){if(r.job.status!=='queued'||r.attempt!==0)throw new Error('New jobs must be queued');await pool.query('INSERT INTO analysis_jobs(id,owner_id,job,input_key,status) VALUES($1,$2,$3,$4,$5)',[r.job.id,r.ownerId,r.job,r.inputKey,r.job.status]);},
 async get(id,ownerId){const q=await pool.query<Row>('SELECT * FROM analysis_jobs WHERE id=$1 AND ($2::text IS NULL OR owner_id=$2) AND expires_at>now()',[id,ownerId??null]);return q.rows[0]?decode(q.rows[0]):null;},
 async claim(id,seconds){positiveSeconds(seconds);
 const client=await pool.connect();
 try {
 await client.query('BEGIN');
 // Serialize admissions across replicas without serializing inference.
 await client.query('SELECT pg_advisory_xact_lock(721041,1)');
 // Exhausted jobs are terminal even when the last worker died without reporting failure.
 await client.query(`UPDATE analysis_jobs SET status='failed',job=job || '{"status":"failed","stage":"Analysis could not finish","error":"Processing retry limit reached"}'::jsonb,lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 AND retry_count >= $2 AND status IN ('queued','analyzing','assessing') AND (lease_until IS NULL OR lease_until<=now())`,[id,maxAttempts]);
 const active=await client.query<{count:string}>("SELECT count(*) FROM analysis_jobs WHERE lease_until>now() AND expires_at>now() AND status IN ('analyzing','assessing')");
 if(Number(active.rows[0].count)>=maxConcurrent){await client.query('COMMIT');return null;}
 const q=await client.query<Row>(`UPDATE analysis_jobs SET status=CASE WHEN mode='assessment' THEN 'assessing' ELSE 'analyzing' END,job=job || jsonb_build_object('status',CASE WHEN mode='assessment' THEN 'assessing' ELSE 'analyzing' END),attempt=attempt+1,retry_count=retry_count+1,lease_token=$2,lease_until=now()+$3*interval '1 second',updated_at=now() WHERE id=$1 AND status IN ('queued','analyzing','assessing') AND available_at<=now() AND expires_at>now() AND (lease_until IS NULL OR lease_until<=now()) AND retry_count<$4 RETURNING *`,[id,randomUUID(),seconds,maxAttempts]);await client.query('COMMIT');return q.rows[0]?decode(q.rows[0]):null;
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 },
 async heartbeat(id,token,seconds){positiveSeconds(seconds);return changed(`UPDATE analysis_jobs SET lease_until=now()+$3*interval '1 second',updated_at=now() WHERE id=$1 AND lease_token=$2 AND lease_until>now() AND expires_at>now()`,[id,token,seconds]);},
 async save(id,token,job,a={}){if(job.id!==id||!['analyzing','assessing'].includes(job.status))throw new Error('Invalid running job');return changed(`UPDATE analysis_jobs SET job=$3,status=$4,playback_key=COALESCE($5,playback_key),result_key=COALESCE($6,result_key),updated_at=now() WHERE id=$1 AND lease_token=$2 AND lease_until>now() AND expires_at>now()`,[id,token,job,job.status,a.playbackKey??null,a.resultKey??null]);},
 async finish(id,token,job,a={}){if(job.id!==id||!['complete','failed'].includes(job.status))throw new Error('Invalid terminal job');return changed(`UPDATE analysis_jobs SET job=$3,status=$4,playback_key=COALESCE($5,playback_key),result_key=COALESCE($6,result_key),lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2 AND lease_until>now() AND expires_at>now()`,[id,token,job,job.status,a.playbackKey??null,a.resultKey??null]);},
 async retry(id,token,error,delay){positiveSeconds(delay);return changed(`UPDATE analysis_jobs SET status=CASE WHEN retry_count >= $5 THEN 'failed' ELSE 'queued' END,job=job || jsonb_build_object('status',CASE WHEN retry_count >= $5 THEN 'failed' ELSE 'queued' END,'error',$3::text,'stage',CASE WHEN retry_count >= $5 THEN 'Analysis could not finish' ELSE 'Waiting to retry' END),available_at=now()+$4*interval '1 second',dispatch_after=now()+$4*interval '1 second',lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2 AND lease_until>now() AND expires_at>now()`,[id,token,error,delay,maxAttempts]);},
 async requeueAssessment(id,ownerId){return changed(`UPDATE analysis_jobs SET status='queued',mode='assessment',retry_count=0,generation=generation+1,job=(job-'error'-'assessmentError') || '{"status":"queued","stage":"Waiting for assessment"}'::jsonb,available_at=now(),dispatch_after=now(),updated_at=now() WHERE id=$1 AND owner_id=$2 AND status='complete' AND job->'evidence' IS NOT NULL AND expires_at>now()`,[id,ownerId]);},
 async pendingDispatch(limit){if(!Number.isInteger(limit)||limit<1||limit>1000)throw new Error('Invalid dispatch batch');const q=await pool.query<{id:string}>(`SELECT id FROM analysis_jobs WHERE status IN ('queued','analyzing','assessing') AND available_at<=now() AND dispatch_after<=now() AND (lease_until IS NULL OR lease_until<=now()) AND expires_at>now() ORDER BY dispatch_after LIMIT $1`,[limit]);return q.rows.map(r=>r.id);},
 async markDispatched(id){await pool.query("UPDATE analysis_jobs SET dispatch_after=now()+interval '60 seconds' WHERE id=$1",[id]);},
 };
}
