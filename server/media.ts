import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec=promisify(execFile);
/** Retains the original time axis and display orientation while making browser playback predictable. */
export async function normalizePlayback(input:string,output:string){
 await exec('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',input,'-map','0:v:0','-an','-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2','-c:v','libx264','-preset','veryfast','-crf','21','-pix_fmt','yuv420p','-movflags','+faststart',output],{timeout:120000,maxBuffer:1024*1024});
}
