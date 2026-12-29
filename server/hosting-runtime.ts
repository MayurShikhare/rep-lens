import {Pool} from 'pg';
import {DefaultAzureCredential} from '@azure/identity';
import {QueueClient} from '@azure/storage-queue';
import {createPostgresRepository} from './data/postgres.js';
import {createAzureBlobStore,AzureJobQueue} from './data/azure.js';
function required(name:string){const value=process.env[name];if(!value)throw new Error(`${name} is required`);return value;}
export async function createHostedAdapters(){
 const pool=new Pool({connectionString:required('DATABASE_URL'),ssl:{rejectUnauthorized:true},max:5});
 const credential=new DefaultAzureCredential();
 const blobs=createAzureBlobStore(required('AZURE_BLOB_ACCOUNT_URL'),required('AZURE_BLOB_CONTAINER'),credential);
 const queue=new AzureJobQueue(new QueueClient(`${required('AZURE_QUEUE_ACCOUNT_URL').replace(/\/$/,'')}/${required('AZURE_QUEUE_NAME')}`,credential));
 const repository=createPostgresRepository(pool,3,Number(process.env.WORKER_MAX_CONCURRENT??1));
 return {pool,repository,blobs,queue};
}
