import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import type { Evidence } from '../shared/types.js';
import type { AnalysisResult, AnalyzeOptions } from '../analysis/src/types.js';
// The analysis package owns inference. This adapter only shapes its output for the UI.
export async function runAnalysis(inputPath:string,videoId:string,onProgress:(progress:number,stage:string)=>void,outputDir=resolve('.data/frames',videoId)):Promise<Evidence>{
  const entry=pathToFileURL(resolve('analysis/src/index.ts')).href;
  const { analyzeVideo }=await import(entry) as {analyzeVideo:(path:string,options:AnalyzeOptions)=>Promise<AnalysisResult>};
  const raw=await analyzeVideo(inputPath,{videoId,outputDir,maxDurationSeconds:15,onProgress:p=>onProgress(p.progress,p.message)});
  return {videoId,duration:raw.video.duration,width:raw.video.width,height:raw.video.height,frames:raw.frames.map(f=>({id:f.id,time:f.timestamp,landmarks:f.landmarks,bar:f.bar?{...f.bar,provenance:f.bar.method}:null})),reps:raw.reps,limitations:[...raw.quality.limitations,...raw.variant.limitations,...new Set(raw.reps.flatMap(r=>r.limitations))],raw};
}
