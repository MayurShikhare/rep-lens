import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { decodeVideo } from './video.ts';
import { createPoseEstimator, type Pose } from './pose.ts';
import { trackBar } from './bar.ts';
import { segmentReps } from './reps.ts';
import type { AnalysisResult, AnalyzeOptions, FrameEvidence } from './types.ts';
export type * from './types.ts';
export async function analyzeVideo(inputPath:string,options:AnalyzeOptions={}):Promise<AnalysisResult> {
  const started=Date.now(),sampleFps=options.sampleFps??10;
  if(!Number.isFinite(sampleFps)||sampleFps<2||sampleFps>30)throw new Error('sampleFps must be between 2 and 30.');
  const root=path.resolve(options.outputDir??path.join(tmpdir(),'squat-evidence'));await mkdir(root,{recursive:true});
  const frameDir=await mkdtemp(path.join(root,'frames-'));
  const modelPath=options.modelPath??fileURLToPath(new URL('../models/yolov8n-pose.onnx',import.meta.url));
  options.onProgress?.({stage:'decoding',progress:0,message:'Reading video and retaining frame timestamps'});
  const v=await decodeVideo(path.resolve(inputPath),frameDir,sampleFps,options.maxDurationSeconds??15);
  const modelHash=createHash('sha256').update(await readFile(modelPath)).digest('hex');
  const estimator=await createPoseEstimator(modelPath), frames:FrameEvidence[]=[];
  let previous:Pose|undefined;
  try {
    for(const [i,f] of v.frames.entries()) {
      const poses=await estimator.infer(f.imagePath,v.width,v.height);
      // Multiple people make identity ambiguous: decline rather than silently switch lifters.
      let p=poses.length===1?poses[0]:undefined;
      if(p&&previous){const a=p.box,b=previous.box;if(Math.hypot((a[0]+a[2]-b[0]-b[2])/2,(a[1]+a[3]-b[1]-b[3])/2)>.18)p=undefined;}
      previous=p;
      frames.push({id:`frame-${String(i).padStart(5,'0')}`,timestamp:f.timestamp,imagePath:f.imagePath,personConfidence:p?.confidence??null,landmarks:p?.landmarks.filter(l=>l.confidence>=.35&&l.x>=0&&l.x<=1&&l.y>=0&&l.y<=1)??[],bar:null,limitations:p?['Pose landmarks are model-estimated joint centers, not hip crease or top of kneecap.']: [poses.length>1?'Multiple people detected; lifter identity is ambiguous.':'No reliable continuous person detection.']});
      options.onProgress?.({stage:'pose',progress:.1+.65*(i+1)/v.frames.length,message:`Locating body landmarks: ${i+1}/${v.frames.length}`});
    }
  }finally{await estimator.close();}
  options.onProgress?.({stage:'tracking',progress:.78,message:'Checking automatic plate-center candidates'});
  await trackBar(frames);
  for(const f of frames)if(!f.bar)f.limitations.push('Bar position unavailable or rejected by automatic plate tracking.');
  options.onProgress?.({stage:'reps',progress:.95,message:'Estimating repetition boundaries and bottom positions'});
  const reps=segmentReps(frames,v.width,v.height);
  const limitations=['Camera direction, camera stability, and floor orientation are not automatically verified.','Hip crease and top of kneecap are not detected; pose-derived depth cannot establish the source depth standard.','Bar tracking is experimental dark circular plate detection; other plate styles and occlusion may be unassessable.'];
  if(!reps.length)limitations.push('No supported down-and-up repetition detected; no rep findings should be invented.');
  return {version:'0.1.0',videoId:options.videoId??randomUUID(),video:{duration:v.duration,width:v.width,height:v.height,sampleFps,timebase:'original_video_seconds'},frames,reps,quality:{poseCoverage:frames.filter(f=>f.landmarks.length>0).length/frames.length,barCoverage:frames.filter(f=>f.bar).length/frames.length,view:'unverified',limitations},variant:{observed:'unknown',limitations:['Bar placement and squat variant require visual review; torso tilt is insufficient.']},policies:[{id:'pose-coco-v1',settings:{personConfidence:.35,landmarkConfidence:.35,measurementConfidence:.5,maxIdentityJump:.18},limitations:['Confidence scores are model scores, not calibrated anatomical accuracy.']},{id:'sample-v1',settings:{fps:sampleFps,maxDurationSeconds:options.maxDurationSeconds??15},limitations:['Selected original frames, approximately uniform spacing; fast changes between frames may be missed.']},{id:'rep-hip-v1',settings:{minHipExcursion:.045,minReturnExcursion:.02,bottomWindowSeconds:.4},limitations:['Engineering heuristics only; not squat-quality thresholds.']},{id:'dark-circular-plate-v1',settings:{minCoverage:.4,minVerticalTravel:.025},limitations:['Appearance heuristic; physical identity unverified.','Detector score is not a calibrated probability.']}],provenance:{poseModel:'YOLOv8n-pose COCO17 (Xenova ONNX export)',poseModelSha256:modelHash,barMethod:'dark-circular-plate-v1',elapsedMs:Date.now()-started}};
}
