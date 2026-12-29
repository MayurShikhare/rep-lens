import type { Readable } from 'node:stream';
import type { Job } from '../../shared/types.js';
export interface Artifacts { playbackKey?:string; resultKey?:string }
export interface StoredJob extends Artifacts { job:Job; ownerId:string; inputKey:string; attempt:number; generation?:number; mode:'full'|'assessment'; leaseToken?:string }
export interface JobRepository {
 create(record:StoredJob):Promise<void>;
 get(id:string,ownerId?:string):Promise<StoredJob|null>;
 claim(id:string,leaseSeconds:number):Promise<StoredJob|null>;
 heartbeat(id:string,token:string,leaseSeconds:number):Promise<boolean>;
 save(id:string,token:string,job:Job,artifacts?:Artifacts):Promise<boolean>;
 finish(id:string,token:string,job:Job,artifacts?:Artifacts):Promise<boolean>;
 retry(id:string,token:string,error:string,delaySeconds:number):Promise<boolean>;
 requeueAssessment(id:string,ownerId:string):Promise<boolean>;
 pendingDispatch(limit:number):Promise<string[]>;
 markDispatched(id:string):Promise<void>;
}
export interface QueueMessage { jobId:string; messageId:string; popReceipt:string }
export interface JobQueue {
 send(jobId:string):Promise<void>;
 receive(visibilitySeconds:number):Promise<QueueMessage|null>;
 renew(message:QueueMessage,visibilitySeconds:number):Promise<QueueMessage>;
 ack(message:QueueMessage):Promise<void>;
}
export interface BlobRead { stream:Readable; contentLength?:number; contentType?:string; contentRange?:string }
export interface BlobStore {
 getReadUrl?(key:string):Promise<{url:string;expiresAt:string}>;
 uploadFile(key:string,path:string,contentType:string):Promise<void>;
 downloadFile(key:string,path:string):Promise<void>;
 read(key:string,range?:{offset:number;count?:number}):Promise<BlobRead>;
 deletePrefix(prefix:string):Promise<void>;
}
export function jobPrefix(id:string):string { if(!/^[a-zA-Z0-9-]{1,100}$/.test(id))throw new Error('Invalid job ID'); return `jobs/${id}/`; }
export function attemptPrefix(id:string,attempt:number):string { if(!Number.isSafeInteger(attempt)||attempt<1)throw new Error('Invalid attempt');return `${jobPrefix(id)}attempts/${attempt}/`; }
export function positiveSeconds(value:number):number { if(!Number.isInteger(value)||value<1||value>604800)throw new Error('Invalid lease duration');return value; }
