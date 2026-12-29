import {test} from 'node:test';import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {mkdtemp} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';
import {decodeVideo} from '../src/video.ts';
const exec=promisify(execFile);
test('decoding preserves presentation time, orientation, and enforces duration',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'squat-video-test-'));
 const original=path.join(dir,'plain.mp4'),rotated=path.join(dir,'rotated.mp4');
 await exec('ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=size=160x96:rate=30:duration=1','-c:v','libx264',original]);
 await exec('ffmpeg',['-loglevel','error','-display_rotation','90','-i',original,'-c','copy',rotated]);
 const decoded=await decodeVideo(rotated,path.join(dir,'frames'),10,15);
 assert.equal(decoded.width,96);assert.equal(decoded.height,160);
 assert.ok(decoded.frames.length>=8&&decoded.frames.length<=11);
 assert.equal(decoded.frames[0].timestamp,0);
 for(let i=1;i<decoded.frames.length;i++){assert.ok(decoded.frames[i].timestamp>decoded.frames[i-1].timestamp);assert.ok(decoded.frames[i].timestamp<decoded.duration);}
 await assert.rejects(()=>decodeVideo(original,path.join(dir,'rejected'),10,.5),/supports up to/);
});
