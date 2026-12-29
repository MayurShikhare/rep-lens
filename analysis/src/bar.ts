import sharp from 'sharp';
import type { FrameEvidence } from './types.ts';
/** Experimental dark circular plate detector, not a semantic barbell model. */
export async function trackBar(frames: FrameEvidence[]) {
  const candidates: ({x:number;y:number;r:number;score:number}|null)[]=[];
  for(const f of frames) {
    const shoulders=f.landmarks.filter(p=>p.name.endsWith('shoulder')&&p.confidence>.3);
    const hips=f.landmarks.filter(p=>p.name.endsWith('hip')&&p.confidence>.5);
    if(!shoulders.length||!hips.length||!f.imagePath){candidates.push(null);continue;}
    const {data,info}=await sharp(f.imagePath).resize({width:240}).greyscale().raw().toBuffer({resolveWithObject:true});
    const W=info.width,H=info.height;
    const sx=shoulders.reduce((s,p)=>s+p.x,0)/shoulders.length*W, sy=shoulders.reduce((s,p)=>s+p.y,0)/shoulders.length*H;
    const hy=hips.reduce((s,p)=>s+p.y,0)/hips.length*H;
    const hx=hips.reduce((s,p)=>s+p.x,0)/hips.length*W;
    const torso=Math.max(20,Math.hypot(hx-sx,hy-sy));
    const minR=Math.max(9,Math.round(torso*.22)),maxR=Math.min(65,Math.round(torso*.8));
    const dirs=Array.from({length:32},(_,i)=>[Math.cos(i*Math.PI/16),Math.sin(i*Math.PI/16)]);
    const pixel=(x:number,y:number)=>data[Math.round(y)*W+Math.round(x)];
    let best:{x:number;y:number;r:number;score:number}|null=null;
    for(let y=Math.max(maxR*1.2,Math.floor(sy-torso*.8));y<Math.min(H-maxR*1.2,sy+torso*.35);y+=3)
    for(let x=Math.max(maxR*1.2,Math.floor(sx-torso));x<Math.min(W-maxR*1.2,sx+torso);x+=3)
    for(let r=minR;r<=maxR;r+=2) {
      let inside=0,contrast=0,support=0;
      for(const [dx,dy] of dirs){ const a=pixel(x+dx*r*.78,y+dy*r*.78),b=pixel(x+dx*r*1.16,y+dy*r*1.16);inside+=a;contrast+=Math.max(-30,Math.min(100,b-a));if(b-a>20)support++; }
      inside/=32;contrast/=32;
      if(inside>85||support<21||contrast<24)continue;
      const score=contrast*(support/32);
      if(!best||score>best.score)best={x:x/W,y:y/H,r:r/W,score};
    }
    candidates.push(best);
  }
  // Require sustained coherent motion; reject static gym equipment and isolated circles.
  const good=candidates.filter((p):p is NonNullable<typeof p>=>!!p);
  const range=good.length?Math.max(...good.map(p=>p.y))-Math.min(...good.map(p=>p.y)):0;
  if(good.length<Math.max(5,frames.length*.4)||range<.025)return;
  for(let i=0;i<frames.length;i++) {
    const p=candidates[i];if(!p)continue;
    const neighbors=[candidates[i-1],candidates[i+1]].filter((q):q is NonNullable<typeof q>=>!!q);
    if(!neighbors.length||neighbors.some(q=>Math.hypot(q.x-p.x,q.y-p.y)>.09||Math.abs(q.r-p.r)>.025))continue;
    frames[i].bar={x:p.x,y:p.y,confidence:Math.min(1,p.score/100),kind:'estimated',proxy:'plate_center',method:'dark-circular-plate-v1'};
    frames[i].limitations.push('Plate center is an unverified bar proxy; detector score is not a calibrated probability.');
  }
}
