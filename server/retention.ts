import {createHostedAdapters} from './hosting-runtime.js';
import {purgeExpiredJobs} from './data/retention.js';
const adapters=await createHostedAdapters();
try {
 // Bound execution; the next scheduled run handles any larger backlog.
 for(let batch=0;batch<100;batch++){
  if(await purgeExpiredJobs(adapters.pool,adapters.blobs,100)<100)break;
 }
}finally{await adapters.pool.end();}
