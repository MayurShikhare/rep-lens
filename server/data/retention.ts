import type { Pool } from 'pg';
import { jobPrefix, type BlobStore } from './contracts.js';
/** Run daily. Delete blobs first so failures retain a retryable database row. */
export async function purgeExpiredJobs(pool:Pool,blobs:BlobStore,limit=100):Promise<number>{
 if(!Number.isInteger(limit)||limit<1||limit>1000)throw new Error('Invalid retention batch');
 const rows=await pool.query<{id:string}>(`SELECT id FROM analysis_jobs WHERE expires_at<=now() AND (lease_until IS NULL OR lease_until<=now()) ORDER BY expires_at LIMIT $1`,[limit]);
 let deleted=0;
 for(const {id} of rows.rows){await blobs.deletePrefix(jobPrefix(id));await pool.query('DELETE FROM analysis_jobs WHERE id=$1 AND expires_at<=now()',[id]);deleted++;}
 return deleted;
}
