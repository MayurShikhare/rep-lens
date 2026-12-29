import {createHostedAdapters} from './hosting-runtime.js';
import {dispatchPending} from './outbox.js';
const adapters=await createHostedAdapters();
try{await dispatchPending(adapters.repository,adapters.queue);}finally{await adapters.pool.end();}
