import {mkdir,rm,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHostedAdapters} from './hosting-runtime.js';
import {dispatchPending} from './outbox.js';
import {settleUnclaimed} from './queue-disposition.js';
import {runAnalysis} from './analysis-adapter.js';
import {normalizePlayback} from './media.js';
import {assess,AssessmentValidationError} from './assessment.js';
const a=await createHostedAdapters();
const leaseSeconds=120;
let timer:ReturnType<typeof setInterval>|undefined;
let renewal=Promise.resolve();
let scratch:string|undefined;
try{
 await dispatchPending(a.repository,a.queue);
 let message=await a.queue.receive(leaseSeconds);
 if(message){
  const record=await a.repository.claim(message.jobId,leaseSeconds);
  if(record){
   const job=record.job, token=record.leaseToken!;
   let lost=false;
   const ensure=()=>{if(lost)throw new Error('Worker lease lost');};
   timer=setInterval(()=>{renewal=renewal.then(async()=>{
    if(!await a.repository.heartbeat(job.id,token,leaseSeconds)){lost=true;return;}
    message=await a.queue.renew(message!,leaseSeconds);
   }).catch(()=>{lost=true;});},30000);
   scratch=resolve('.data/work',`${job.id}-${record.attempt}`);await mkdir(scratch,{recursive:true});
   const prefix=`jobs/${job.id}/attempts/${record.attempt}/`;
   const persist=async()=>{ensure();if(!await a.repository.save(job.id,token,job,{playbackKey:record.playbackKey}))throw new Error('Worker lease lost');};
   const artifact=async(name:string,value:unknown)=>{ensure();const path=join(scratch!,name);await writeFile(path,JSON.stringify(value));await a.blobs.uploadFile(prefix+name,path,'application/json');return prefix+name;};
   try{
    delete job.error;
    if(record.mode==='full'){
     const input=join(scratch,'input');await a.blobs.downloadFile(record.inputKey,input);
     job.status='analyzing';job.stage='Reading video';await persist();
     job.evidence=await runAnalysis(input,job.id,(p,s)=>{job.progress=Math.max(0,Math.min(.85,p>1?p/100*.85:p*.85));job.stage=s;},join(scratch,'frames'));
     ensure();job.stage='Preparing synchronized playback';await persist();
     const playback=join(scratch,'playback.mp4');await normalizePlayback(input,playback);ensure();
     record.playbackKey=prefix+'playback.mp4';await a.blobs.uploadFile(record.playbackKey,playback,'video/mp4');
    }
    if(!job.evidence)throw new Error('Evidence unavailable for assessment');
    job.status='assessing';job.stage='Applying the source rulebook';job.progress=.9;delete job.assessmentError;delete job.assessment;await persist();
    try{const {result,audit}=await assess(job.evidence);job.assessment=result;await artifact('audit.json',audit);}
    catch(error){job.assessmentError='Assessment unavailable; you can retry the assessment.';if(error instanceof AssessmentValidationError)await artifact('assessment-failure.json',error.diagnostics);}
    ensure();job.status='complete';job.progress=1;job.stage=job.assessment?'Review ready':'Tracking ready; assessment unavailable';
    const resultKey=await artifact('result.json',job);
    // Stop and drain renewal before completing/acking so a receipt cannot change concurrently.
    clearInterval(timer);await renewal;ensure();
    if(!await a.repository.finish(job.id,token,job,{playbackKey:record.playbackKey,resultKey}))throw new Error('Worker lease lost');
    await a.queue.ack(message!);
   }catch(error){
    clearInterval(timer);await renewal;
    console.error('Processing attempt failed:',error instanceof Error?error.name:'Error');
    if(!lost&&await a.repository.retry(job.id,token,'Processing failed; a retry will be attempted if available.',30))await a.queue.ack(message!);
    process.exitCode=1;
   }
  }
  else await settleUnclaimed(a.repository,a.queue,message);
  // Queued/running messages remain invisible temporarily when another execution holds the slot.
 }
}finally{
 if(timer)clearInterval(timer);await renewal;
 if(scratch)await rm(scratch,{recursive:true,force:true});
 await a.pool.end();
}
