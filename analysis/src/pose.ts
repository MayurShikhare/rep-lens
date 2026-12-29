import * as ort from 'onnxruntime-node';
import sharp from 'sharp';
import type { Landmark } from './types.ts';
const NAMES = ['nose','left_eye','right_eye','left_ear','right_ear','left_shoulder','right_shoulder','left_elbow','right_elbow','left_wrist','right_wrist','left_hip','right_hip','left_knee','right_knee','left_ankle','right_ankle'];
export interface Pose { confidence: number; landmarks: Landmark[]; box: number[]; }
const iou = (a: number[],b: number[]) => { const area=Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));return area/((a[2]-a[0])*(a[3]-a[1])+(b[2]-b[0])*(b[3]-b[1])-area); };
export async function createPoseEstimator(modelPath: string) {
  const session = await ort.InferenceSession.create(modelPath,{ executionProviders:['cpu'], intraOpNumThreads:2 });
  return {
    close: () => session.release(),
    async infer(imagePath: string, width: number, height: number): Promise<Pose[]> {
      const ratio = Math.min(640/width,640/height);
      const w=Math.round(width*ratio),h=Math.round(height*ratio), left=Math.floor((640-w)/2),top=Math.floor((640-h)/2);
      const rgb=await sharp(imagePath).resize(w,h).removeAlpha().extend({left,right:640-w-left,top,bottom:640-h-top,background:{r:114,g:114,b:114}}).raw().toBuffer();
      const pixels=640*640, data=new Float32Array(3*pixels);
      for(let i=0;i<pixels;i++) { data[i]=rgb[i*3]/255;data[pixels+i]=rgb[i*3+1]/255;data[pixels*2+i]=rgb[i*3+2]/255; }
      const result=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',data,[1,3,640,640])});
      const out=result[session.outputNames[0]];
      if(out.dims[1]!==56) throw new Error('Unexpected pose model output: expected YOLOv8 COCO keypoints.');
      const d=out.data as Float32Array,n=Number(out.dims[2]), found:Pose[]=[];
      const x=(v:number)=>(v-left)/ratio/width, y=(v:number)=>(v-top)/ratio/height;
      for(let i=0;i<n;i++) {
        const confidence=d[4*n+i]; if(confidence<0.35)continue;
        const cx=d[i],cy=d[n+i],bw=d[2*n+i],bh=d[3*n+i];
        found.push({confidence,box:[x(cx-bw/2),y(cy-bh/2),x(cx+bw/2),y(cy+bh/2)],landmarks:NAMES.map((name,k)=>({name,x:x(d[(5+k*3)*n+i]),y:y(d[(6+k*3)*n+i]),confidence:d[(7+k*3)*n+i],kind:'estimated' as const}))});
      }
      const kept:Pose[]=[];
      for(const p of found.sort((a,b)=>b.confidence-a.confidence))if(!kept.some(k=>iou(p.box,k.box)>0.45))kept.push(p);
      return kept;
    }
  };
}
