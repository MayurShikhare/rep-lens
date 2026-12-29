import { BlobServiceClient, BlobSASPermissions, SASProtocol, generateBlobSASQueryParameters, type ContainerClient } from '@azure/storage-blob';
import type { TokenCredential } from '@azure/core-auth';
import type { QueueClient } from '@azure/storage-queue';
import type { Readable } from 'node:stream';
import { positiveSeconds, type BlobStore, type JobQueue, type QueueMessage } from './contracts.js';
export function validateBlobKey(key:string):void {
 if(!/^jobs\/[a-zA-Z0-9-]{1,100}\/[a-zA-Z0-9/_.-]+$/.test(key)||key.split('/').some(p=>p==='.'||p==='..')||key.includes('//'))throw new Error('Invalid blob key');
}
export class AzureBlobStore implements BlobStore {
 constructor(private readonly container:ContainerClient,private readonly signReadUrl?:(key:string)=>Promise<{url:string;expiresAt:string}>){}
 async getReadUrl(key:string){validateBlobKey(key);if(!this.signReadUrl)throw new Error('Read URL signer not configured');return this.signReadUrl(key);}
 async uploadFile(key:string,path:string,contentType:string){validateBlobKey(key);await this.container.getBlockBlobClient(key).uploadFile(path,{blobHTTPHeaders:{blobContentType:contentType},conditions:{ifNoneMatch:'*'}});}
 async downloadFile(key:string,path:string){validateBlobKey(key);await this.container.getBlobClient(key).downloadToFile(path);}
 async read(key:string,range?:{offset:number;count?:number}){
 validateBlobKey(key);
 if(range&&(!Number.isSafeInteger(range.offset)||range.offset<0||(range.count!==undefined&&(!Number.isSafeInteger(range.count)||range.count<1))))throw new Error('Invalid blob range');
 const result=await this.container.getBlobClient(key).download(range?.offset??0,range?.count);
 if(!result.readableStreamBody)throw new Error('Blob response has no stream');
 return {stream:result.readableStreamBody as Readable,contentLength:result.contentLength,contentType:result.contentType,contentRange:result.contentRange};
 }
 async deletePrefix(prefix:string){validateBlobKey(prefix);if(!prefix.endsWith('/'))throw new Error('Delete requires a directory prefix');for await(const blob of this.container.listBlobsFlat({prefix})){await this.container.deleteBlob(blob.name,{deleteSnapshots:'include'});}}
}
export function encodeQueueMessage(jobId:string):string {
 if(!/^[a-zA-Z0-9-]{1,100}$/.test(jobId))throw new Error('Invalid job ID');
 return Buffer.from(JSON.stringify({v:1,jobId})).toString('base64');
}
export function decodeQueueMessage(text:string):string {
 const payload:unknown=JSON.parse(Buffer.from(text,'base64').toString('utf8'));
 if(!payload||typeof payload!=='object'||!('v' in payload)||payload.v!==1||!('jobId' in payload)||typeof payload.jobId!=='string'||!/^[a-zA-Z0-9-]{1,100}$/.test(payload.jobId))throw new Error('Invalid queue message');
 return payload.jobId;
}
export class AzureJobQueue implements JobQueue {
 constructor(private readonly queue:QueueClient){}
 async send(jobId:string){await this.queue.sendMessage(encodeQueueMessage(jobId),{messageTimeToLive:7*24*60*60});}
 async receive(visibilitySeconds:number){positiveSeconds(visibilitySeconds);const result=await this.queue.receiveMessages({numberOfMessages:1,visibilityTimeout:visibilitySeconds});const m=result.receivedMessageItems[0];if(!m)return null;
 // This queue is app-private. Discard malformed envelopes rather than poison-loop.
 let jobId:string;try{jobId=decodeQueueMessage(m.messageText);}catch{await this.queue.deleteMessage(m.messageId,m.popReceipt);return null;}
 return {jobId,messageId:m.messageId,popReceipt:m.popReceipt};
 }
 async renew(message:QueueMessage,visibilitySeconds:number){positiveSeconds(visibilitySeconds);const r=await this.queue.updateMessage(message.messageId,message.popReceipt,undefined,visibilitySeconds);if(!r.popReceipt)throw new Error('Queue renewal returned no receipt');return {...message,popReceipt:r.popReceipt};}
 async ack(message:QueueMessage){await this.queue.deleteMessage(message.messageId,message.popReceipt);}
}

/** Managed identity only; API must authorize the job before requesting a URL. */
export function createAzureBlobStore(accountUrl:string,containerName:string,credential:TokenCredential):AzureBlobStore {
 const service=new BlobServiceClient(accountUrl,credential);
 const container=service.getContainerClient(containerName);
 return new AzureBlobStore(container,async(key)=>{
  const startsOn=new Date(Date.now()-5*60_000);
  const expiresOn=new Date(Date.now()+5*60_000);
  const delegation=await service.getUserDelegationKey(startsOn,expiresOn);
  const sas=generateBlobSASQueryParameters({containerName,blobName:key,permissions:BlobSASPermissions.parse('r'),startsOn,expiresOn,protocol:SASProtocol.Https},delegation,service.accountName).toString();
  return {url:`${container.getBlobClient(key).url}?${sas}`,expiresAt:expiresOn.toISOString()};
 });
}
