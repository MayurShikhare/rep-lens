import type { JobQueue, JobRepository } from './contracts.js';
/** Run at least once per minute, independently of queue-triggered workers.
 * Send then mark: crashes may duplicate deliveries, but never lose a committed job.
 */
export async function dispatchPending(repository:JobRepository,queue:JobQueue,limit=100):Promise<number>{
 let sent=0;
 for(const id of await repository.pendingDispatch(limit)){await queue.send(id);await repository.markDispatched(id);sent++;}
 return sent;
}
