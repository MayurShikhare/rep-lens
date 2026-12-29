import express from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { existsSync } from 'node:fs';
import type { Job } from '../shared/types.js';
import { loadSkill } from './skill.js';
import { assess, AssessmentValidationError } from './assessment.js';
import { runAnalysis } from './analysis-adapter.js';
import { normalizePlayback } from './media.js';
export async function mountLocalApi(app:express.Express){
const dataDir=resolve('.data');
await mkdir(join(dataDir,'uploads'),{recursive:true});
await mkdir(join(dataDir,'jobs'),{recursive:true});
const jobs=new Map<string,Job>();
const uploads=new Map<string,string>();
const playback=new Map<string,string>();
// Restore completed local reviews; never rerun interrupted work implicitly.
for(const file of await readdir(join(dataDir,'jobs'))){
 if(!/^[0-9a-f-]{36}\.json$/.test(file))continue;
 try{const job=JSON.parse(await readFile(join(dataDir,'jobs',file),'utf8')) as Job;
 const media=JSON.parse(await readFile(join(dataDir,'jobs',`${job.id}.media.json`),'utf8')) as {inputPath:string;playbackPath?:string};
 if(!['complete','failed'].includes(job.status)){job.status='failed';job.error='The server stopped before this review finished. Upload the video again.';}
 jobs.set(job.id,job);uploads.set(job.id,media.inputPath);if(media.playbackPath)playback.set(job.id,media.playbackPath);
 }catch{/* A partial write is not a usable review. */}
}

const upload=multer({dest:join(dataDir,'uploads'),limits:{fileSize:150*1024*1024,files:1},fileFilter:(_req,file,cb)=>{if(file.mimetype.startsWith('video/')||/\.(mp4|mov|webm|mkv|m4v)$/i.test(file.originalname))cb(null,true);else cb(new Error('Choose an MP4, MOV, WebM or MKV video.'));}});
const save=async(job:Job)=>writeFile(join(dataDir,'jobs',`${job.id}.json`),JSON.stringify(job,null,2));
let queue=Promise.resolve();
async function assessment(job:Job){
  job.status='assessing';job.stage='Applying the source rulebook';job.progress=.9;delete job.assessmentError;await save(job);
  try{const {result,audit}=await assess(job.evidence!);job.assessment=result;await writeFile(join(dataDir,'jobs',`${job.id}.audit.json`),JSON.stringify(audit,null,2));}catch(error){job.assessmentError=error instanceof Error?error.message:'Assessment failed';if(error instanceof AssessmentValidationError)await writeFile(join(dataDir,'jobs',`${job.id}.assessment-failure.json`),JSON.stringify(error.diagnostics,null,2),{mode:0o600});}
  job.status='complete';job.progress=1;job.stage=job.assessment?'Review ready':'Tracking ready; assessment unavailable';await save(job);
}

app.get('/api/criteria',async(_req,res)=>{const skill=await loadSkill();res.json({criteria:skill.criteria,version:skill.version,hash:skill.hash});});
app.get('/api/source',(_req,res)=>res.sendFile(resolve('AI_Engineer_Hiring_Assignment_261129_205339.pdf')));
app.post('/api/jobs',upload.single('video'),async(req,res)=>{
  if(!req.file){res.status(400).json({error:'A video file is required.'});return;}
  const id=randomUUID();const inputPath=req.file.path;
  const job:Job={id,filename:req.file.originalname,status:'queued',progress:0,stage:'Waiting to analyze',createdAt:new Date().toISOString()};
  jobs.set(id,job);uploads.set(id,inputPath);await writeFile(join(dataDir,'jobs',`${id}.media.json`),JSON.stringify({inputPath}));await save(job);res.status(202).json(job);
  queue=queue.then(async()=>{try{job.status='analyzing';job.stage='Reading video';await save(job);const evidence=await runAnalysis(inputPath,id,(p,s)=>{job.progress=Math.max(0,Math.min(.85,p>1?p/100*.85:p*.85));job.stage=s;});job.stage='Preparing synchronized playback';const mediaPath=join(dataDir,'uploads',`${id}.mp4`);await normalizePlayback(inputPath,mediaPath);playback.set(id,mediaPath);await writeFile(join(dataDir,'jobs',`${id}.media.json`),JSON.stringify({inputPath,playbackPath:mediaPath}));job.evidence=evidence;await assessment(job);}catch(error){job.status='failed';job.error=error instanceof Error?error.message:'Video analysis failed';job.stage='Analysis could not finish';await save(job);}}).catch(error=>console.error('Job persistence failed',error));
});
app.get('/api/jobs/:id',(req,res)=>{const job=jobs.get(req.params.id);if(!job){res.status(404).json({error:'Review not found. Upload a video to start a new review.'});return;}res.json(job);});
app.post('/api/jobs/:id/assess',(req,res)=>{const job=jobs.get(req.params.id);if(!job?.evidence){res.status(404).json({error:'No analyzed video found.'});return;}if(job.status!=='complete'){res.status(409).json({error:'This job is still processing.'});return;}job.status='assessing';queue=queue.then(()=>assessment(job)).catch(console.error);res.status(202).json(job);});
app.get('/api/jobs/:id/media',(req,res)=>{const path=playback.get(req.params.id)??uploads.get(req.params.id);if(!path){res.sendStatus(404);return;}const filename=jobs.get(req.params.id)!.filename;res.type(playback.has(req.params.id)?'video/mp4':/\.mov$/i.test(filename)?'video/quicktime':/\.webm$/i.test(filename)?'video/webm':'video/mp4');res.sendFile(resolve(path),{dotfiles:'allow'});});
app.get('/api/jobs/:id/export',(req,res)=>{const job=jobs.get(req.params.id);if(!job){res.sendStatus(404);return;}res.attachment(`replens-review-${job.id}.json`).json(job);});
app.get('/api/jobs/:id/media-url',(_req,res)=>res.sendStatus(501));
}
