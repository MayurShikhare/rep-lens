import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
const exec = promisify(execFile);
export async function decodeVideo(input: string, outputDir: string, fps: number, maxDuration: number) {
  const { stdout } = await exec('ffprobe', ['-v','error','-show_format','-show_streams','-of','json',input], { timeout: 15000, maxBuffer: 2e6 });
  const meta = JSON.parse(stdout);
  const video = meta.streams.find((s: any) => s.codec_type === 'video');
  const duration = Number(meta.format.duration ?? video?.duration);
  if (!video || !Number.isFinite(duration) || duration <= 0) throw new Error('The file does not contain a readable video with a known duration.');
  if (duration > maxDuration + 0.05) throw new Error(`Video is ${duration.toFixed(1)} seconds; the prototype supports up to ${maxDuration} seconds.`);
  if (Number(video.width) * Number(video.height) > 3840 * 2160) throw new Error('Video resolution exceeds the prototype limit of 4K.');
  await mkdir(outputDir, { recursive: true });
  // Select actual frames, retain their relative presentation times; do not invent constant-rate timestamps.
  const filter = `setpts=PTS-STARTPTS,select='isnan(prev_selected_t)+gte(t-prev_selected_t,${1/fps})',scale='min(960,iw)':-2,showinfo`;
  const { stderr } = await exec('ffmpeg', ['-hide_banner','-nostdin','-y','-i',input,'-map','0:v:0','-vf',filter,'-fps_mode','vfr','-q:v','3',path.join(outputDir,'frame-%05d.jpg')], { timeout: 90000, maxBuffer: 12e6 });
  const times = [...stderr.matchAll(/\bn:\s*\d+\s+pts:\s*\S+\s+pts_time:([\d.e+-]+)/g)].map(m => Number(m[1]));
  const files = (await readdir(outputDir)).filter(f => /^frame-\d+\.jpg$/.test(f)).sort();
  if (!files.length || files.length !== times.length) throw new Error('Could not establish reliable frame-to-video timestamp mapping.');
  const first = await sharp(path.join(outputDir, files[0])).metadata();
  return { duration, width: first.width!, height: first.height!, frames: files.map((f,i) => ({ imagePath: path.join(outputDir,f), timestamp: times[i] })) };
}
