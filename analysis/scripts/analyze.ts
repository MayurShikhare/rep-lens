import { analyzeVideo } from '../src/index.ts';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
const input=process.argv[2];if(!input)throw new Error('Usage: npm run analyze -- /path/to/video.mp4 [output-directory]');
const out=path.resolve(process.argv[3]??'output');await mkdir(out,{recursive:true});
const result=await analyzeVideo(input,{outputDir:out,onProgress:p=>console.log(`${Math.round(p.progress*100)}% ${p.message}`)});
await writeFile(path.join(out,'analysis.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify({reps:result.reps,quality:result.quality,elapsedMs:result.provenance.elapsedMs},null,2));
