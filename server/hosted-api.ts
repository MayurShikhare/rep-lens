import express from 'express';
import multer from 'multer';
import {randomUUID} from 'node:crypto';
import {mkdir,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {getIdentity} from './auth.js';
import {loadSkill} from './skill.js';
import type {Job} from '../shared/types.js';
import {createHostedAdapters} from './hosting-runtime.js';
import {dispatchPending} from './outbox.js';
export async function mountHostedApi(app:express.Express){
 const {repository,queue,blobs}=await createHostedAdapters();
 const temp=resolve('.data/uploads');await mkdir(temp,{recursive:true});
 const upload=multer({dest:temp,limits:{fileSize:150*1024*1024,files:1}});
 app.get('/api/criteria',async(_req,res)=>{const s=await loadSkill();res.json({criteria:s.criteria,version:s.version,hash:s.hash});});
 app.get('/api/source',(_req,res)=>res.sendFile(resolve('AI_Engineer_Hiring_Assignment_261129_205339.pdf')));
 app.post('/api/jobs',upload.single('video'),async(req,res)=>{
  if(!req.file){res.status(400).json({error:'A video file is required.'});return;}
  try{
   const id=randomUUID(),inputKey=`jobs/${id}/input`;
   const job:Job={id,filename:req.file.originalname,status:'queued',progress:0,stage:'Waiting to analyze',createdAt:new Date().toISOString()};
   await blobs.uploadFile(inputKey,req.file.path,'application/octet-stream');
   await repository.create({job,ownerId:getIdentity(res).userId,inputKey,attempt:0,mode:'full'});
   res.status(202).json(job);
   void dispatchPending(repository,queue).catch(()=>console.error('Outbox dispatch deferred'));
  }finally{await rm(req.file.path,{force:true});}
 });
 app.get('/api/jobs/:id',async(req,res)=>{const r=await repository.get(req.params.id,getIdentity(res).userId);if(!r){res.sendStatus(404);return;}res.json(r.job);});
 app.get('/api/jobs/:id/export',async(req,res)=>{const r=await repository.get(req.params.id,getIdentity(res).userId);if(!r){res.sendStatus(404);return;}res.attachment(`replens-review-${r.job.id}.json`).json(r.job);});
 app.post('/api/jobs/:id/assess',async(req,res)=>{const owner=getIdentity(res).userId;const r=await repository.get(req.params.id,owner);if(!r){res.sendStatus(404);return;}if(!await repository.requeueAssessment(req.params.id,owner)){res.status(409).json({error:'Review is not ready for reassessment.'});return;}res.status(202).json((await repository.get(req.params.id,owner))!.job);void dispatchPending(repository,queue).catch(()=>console.error('Outbox dispatch deferred'));});
 app.get('/api/jobs/:id/media-url',async(req,res)=>{const r=await repository.get(req.params.id,getIdentity(res).userId);if(!r){res.sendStatus(404);return;}if(!r.playbackKey){res.status(409).json({error:'Playback is not ready.'});return;}if(!blobs.getReadUrl){res.sendStatus(501);return;}res.json(await blobs.getReadUrl(r.playbackKey));});
 app.get('/api/jobs/:id/media',async(req,res)=>{const r=await repository.get(req.params.id,getIdentity(res).userId);if(!r?.playbackKey){res.sendStatus(404);return;}const data=await blobs.read(r.playbackKey);res.type(data.contentType??'video/mp4');if(data.contentLength!==undefined)res.setHeader('Content-Length',data.contentLength);data.stream.on('error',()=>res.destroy());data.stream.pipe(res);});
}
