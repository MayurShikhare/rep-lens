import sharp from 'sharp';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { AnalysisResult } from '../src/types.ts';
const file=process.argv[2]??'output/common/analysis.json';const a:AnalysisResult=JSON.parse(await readFile(file,'utf8'));const dir=path.dirname(file);await mkdir(dir,{recursive:true});
const chosen=[0,8,16,18,24,35,45,52,59].filter(i=>i<a.frames.length);
const tiles=[];
for(const i of chosen){const f=a.frames[i],W=a.video.width,H=a.video.height;
 const points=f.landmarks.filter(p=>p.confidence>=.5);
 let svg=points.map(p=>`<circle cx="${p.x*W}" cy="${p.y*H}" r="7" fill="#30ffc0"/>`).join('');
 for(const side of ['left','right'])for(const [n,m] of [['shoulder','hip'],['hip','knee'],['knee','ankle']]){const x=points.find(p=>p.name===`${side}_${n}`),y=points.find(p=>p.name===`${side}_${m}`);if(x&&y)svg+=`<path d="M ${x.x*W} ${x.y*H} L ${y.x*W} ${y.y*H}" stroke="#30ffc0" stroke-width="4"/>`;}
 if(f.bar)svg+=`<circle cx="${f.bar.x*W}" cy="${f.bar.y*H}" r="12" stroke="orange" stroke-width="6" fill="none"/>`;
 svg+=`<rect width="${W}" height="55" fill="black"/><text x="12" y="38" font-size="30" fill="white">${f.timestamp.toFixed(2)} s — ${f.bar?'plate estimate':'no plate'}</text>`;
 const full=await sharp(f.imagePath!).composite([{input:Buffer.from(`<svg width="${W}" height="${H}">${svg}</svg>`)}]).jpeg().toBuffer();
 const tile=await sharp(full).resize(300).toBuffer();tiles.push(tile);
}
const tileH=Math.round(a.video.height/a.video.width*300);
await sharp({create:{width:900,height:tileH*Math.ceil(tiles.length/3),channels:3,background:'#222'}}).composite(tiles.map((input,i)=>({input,left:i%3*300,top:Math.floor(i/3)*tileH}))).jpeg().toFile(path.join(dir,'review.jpg'));
console.log(path.resolve(dir,'review.jpg'));
