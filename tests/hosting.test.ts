import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dispatchPending} from '../server/outbox.js';
import {allowedOrigins} from '../server/http-config.js';
import type {JobRepository,JobQueue} from '../server/data/contracts.js';
test('outbox marks delivery only after queue send succeeds',async()=>{
 const events:string[]=[];
 const repo={pendingDispatch:async()=>['a','b'],markDispatched:async(id:string)=>{events.push(`mark ${id}`);}} as unknown as JobRepository;
 const queue={send:async(id:string)=>{events.push(`send ${id}`);if(id==='b')throw new Error('queue unavailable');}} as unknown as JobQueue;
 await assert.rejects(dispatchPending(repo,queue));assert.deepEqual(events,['send a','mark a','send b']);
});
test('CORS configuration rejects paths and wildcard origins',()=>{
 assert.throws(()=>allowedOrigins('https://frontend.example/path'));
 assert.throws(()=>allowedOrigins('*'));
 assert.deepEqual([...allowedOrigins('https://frontend.example,http://localhost:5173')],['https://frontend.example','http://localhost:5173']);
});

test('unclaimed duplicates are acknowledged only for missing or terminal jobs',async()=>{
 const {settleUnclaimed}=await import('../server/queue-disposition.js');
 const message={jobId:'test',messageId:'message',popReceipt:'receipt'};
 for(const status of [undefined,'complete','failed','queued','analyzing','assessing']){
  let acked=false;
  const repo={get:async()=>status?{job:{status}}:null} as unknown as JobRepository;
  const queue={ack:async()=>{acked=true;}} as unknown as JobQueue;
  await settleUnclaimed(repo,queue,message);
  assert.equal(acked,status===undefined||status==='complete'||status==='failed',String(status));
 }
});
