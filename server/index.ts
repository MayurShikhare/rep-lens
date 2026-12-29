import express from 'express';
import multer from 'multer';
import { cors, allowedOrigins } from './http-config.js';
import { createAuthentication, createLocalAuthentication } from './auth.js';
const app=express();
const host=process.env.HOST ?? '127.0.0.1';
const local=process.env.AUTH_MODE==='local';
app.disable('x-powered-by');
app.use(cors(allowedOrigins()));
app.get('/api/health',(_req,res)=>res.json({ok:true}));
if(local){
 if(process.env.DATA_BACKEND==='azure')throw new Error('Azure data requires Clerk authentication.');
 app.use('/api',...createLocalAuthentication({nodeEnv:process.env.NODE_ENV,host}));
}else{
 const secretKey=process.env.CLERK_SECRET_KEY??'';
 const publishableKey=process.env.CLERK_PUBLISHABLE_KEY??process.env.VITE_CLERK_PUBLISHABLE_KEY??'';
 const authorizedParties=(process.env.CLERK_AUTHORIZED_PARTIES??'').split(',').map(x=>x.trim()).filter(Boolean);
 app.use('/api',...createAuthentication({secretKey,publishableKey,authorizedParties,adminUserIds:(process.env.CLERK_ADMIN_USER_IDS??'').split(',').filter(Boolean)}));
}
app.use(express.json({limit:'64kb'}));
app.use('/api',(_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');next();});
if(process.env.DATA_BACKEND==='azure'){
 const {mountHostedApi}=await import('./hosted-api.js');await mountHostedApi(app);
}else{
 if(!local)throw new Error('Filesystem mode requires explicit local development authentication.');
 const {mountLocalApi}=await import('./local-api.js');await mountLocalApi(app);
}
app.use((error:Error,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
 console.error('API request failed:',error.name);
 res.status(error instanceof multer.MulterError?413:500).json({error:error instanceof multer.MulterError?'Upload exceeds the allowed limit.':'The request could not be completed.'});
});
const server=app.listen(Number(process.env.PORT??3001),host,()=>console.log(`RepLens API listening on ${host}:${process.env.PORT??3001}`));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),10000).unref();});
