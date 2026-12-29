import type {JobQueue,JobRepository,QueueMessage} from './data/contracts.js';
/** A duplicate for finished/deleted work should not keep starting billable executions.
 * Queued or running work must remain available when admission was denied.
 */
export async function settleUnclaimed(repository:JobRepository,queue:JobQueue,message:QueueMessage){
 const record=await repository.get(message.jobId);
 if(!record||record.job.status==='complete'||record.job.status==='failed')await queue.ack(message);
}
