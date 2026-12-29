import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const url='https://huggingface.co/Xenova/yolov8n-pose/resolve/0519da91fe063cf87db40b97c51fc44740e5eae1/onnx/model.onnx';
const target=fileURLToPath(new URL('../models/yolov8n-pose.onnx',import.meta.url));
const expected='04f6d2416266f2aba6c5ba8b26de33ed9eba3279f972ac02e33f9f1366547586';
const hash=b=>createHash('sha256').update(b).digest('hex');
try {if(hash(await readFile(target))===expected){console.log('Verified existing pose model.');process.exit(0);}}catch{}
const res=await fetch(url);if(!res.ok)throw new Error(`Model download failed: HTTP ${res.status}`);
const bytes=Buffer.from(await res.arrayBuffer());if(hash(bytes)!==expected)throw new Error('Downloaded model hash does not match pinned artifact.');
await mkdir(fileURLToPath(new URL('../models/',import.meta.url)),{recursive:true});await writeFile(target+'.download',bytes);await rename(target+'.download',target);console.log('Downloaded and verified YOLOv8n-pose ONNX.');
