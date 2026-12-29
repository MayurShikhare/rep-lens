import type { FrameEvidence, RepEvidence, Measurement } from './types.ts';
export function segmentReps(frames:FrameEvidence[],width:number,height:number):RepEvidence[] {
  const signal=frames.map(f=>{
    const hips=f.landmarks.filter(p=>p.name.endsWith('hip')&&p.confidence>=.5);
    const ankles=f.landmarks.filter(p=>p.name.endsWith('ankle')&&p.confidence>=.5);
    return hips.length&&ankles.length?hips.reduce((s,p)=>s+p.y,0)/hips.length:null;
  });
  const smooth=signal.map((v,i)=>{if(v===null)return null;const a=signal.slice(Math.max(0,i-1),i+2).filter((n):n is number=>n!==null);return a.sort((a,b)=>a-b)[Math.floor(a.length/2)];});
  const result:RepEvidence[]=[];
  for(let i=1;i<frames.length-1;i++) {
    const y=smooth[i]; if(y===null)continue;
    const neighbors=smooth.map((v,j)=>({v,j})).filter(({v,j})=>v!==null&&Math.abs(frames[j].timestamp-frames[i].timestamp)<=.4);
    if(neighbors.some(({v})=>v!>y))continue;
    // Select the center of a bottom plateau only once.
    const equal=neighbors.filter(({v})=>v===y);if(equal[Math.floor(equal.length/2)]?.j!==i)continue;
    let l=i,r=i;
    for(let j=i-1;j>=0&&frames[i].timestamp-frames[j].timestamp<3.5;j--){if(smooth[j]===null)break;if(smooth[j]!<smooth[l]!)l=j;}
    for(let j=i+1;j<frames.length&&frames[j].timestamp-frames[i].timestamp<3.5;j++){if(smooth[j]===null)break;if(smooth[j]!<smooth[r]!)r=j;}
    const down=y-smooth[l]!,up=y-smooth[r]!;
    if(Math.max(down,up)<.045||Math.min(down,up)<.02)continue;
    if(result.length&&frames[i].timestamp-result[result.length-1].bottom<.8)continue;
    const amplitude=Math.max(down,up),level=y-amplitude*.85;
    let start:number|null=null,end:number|null=null;
    for(let j=i-1;j>=l;j--)if(smooth[j]!==null&&smooth[j]!<=level){start=frames[j].timestamp;break;}
    for(let j=i+1;j<=r;j++)if(smooth[j]!==null&&smooth[j]!<=level){end=frames[j].timestamp;break;}
    const supporting=frames.filter(f=>f.timestamp>=(start??frames[l].timestamp)&&f.timestamp<=(end??frames[r].timestamp));
    const rep:RepEvidence={id:`rep-${result.length+1}`,start,bottom:frames[i].timestamp,end,bottomStatus:'candidate',incomplete:start===null||end===null,evidenceIds:supporting.map(f=>f.id),measurements:[],limitations:['Rep boundaries and bottom are estimated from image-space hip motion, not source-defined depth landmarks.','Camera motion, unusual tempo, or partial repetitions may disrupt segmentation.']};
    const f=frames[i];
    const sides=['left','right'].map(side=>({s:f.landmarks.find(p=>p.name===side+'_shoulder'),h:f.landmarks.find(p=>p.name===side+'_hip')})).filter(p=>p.s&&p.h&&Math.min(p.s.confidence,p.h.confidence)>=.5).sort((a,b)=>Math.min(b.s!.confidence,b.h!.confidence)-Math.min(a.s!.confidence,a.h!.confidence));
    if(sides[0]) {const {s,h}=sides[0];rep.measurements.push({id:`${rep.id}-torso`,value:Math.atan2(Math.abs((h!.y-s!.y)*height),Math.abs((h!.x-s!.x)*width))*180/Math.PI,unit:'degrees',timestamp:f.timestamp,evidenceIds:[f.id],method:`${s!.name} to ${h!.name}; inclination to image horizontal`,limitations:['Image horizontal is not a verified floor reference.','Joint estimates do not measure spinal curvature.','Camera perspective is uncorrected; no pass/fail threshold is applied.']});}
    const bars=supporting.filter(f=>f.bar);
    if(bars.length>=5){rep.measurements.push({id:`${rep.id}-bar-excursion`,value:Math.max(...bars.map(f=>f.bar!.x))-Math.min(...bars.map(f=>f.bar!.x)),unit:'normalized_image_width',timestamp:f.timestamp,evidenceIds:bars.map(f=>f.id),method:'Horizontal range of estimated plate centers in available frames',limitations:['Unverified plate proxy; not a calibrated distance or bar-over-midfoot assessment.','Gaps excluded; camera movement is not corrected.']});}
    result.push(rep);
  }
  return result;
}
