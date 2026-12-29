import {readFile,writeFile} from 'node:fs/promises';
import {assess,AssessmentValidationError} from '../server/assessment.js';
import type {Job} from '../shared/types.js';
const id=process.argv[2];
if(!id||!/^[0-9a-f-]{36}$/.test(id))throw new Error('Provide an existing local job UUID.');
const job=JSON.parse(await readFile(`.data/jobs/${id}.json`,'utf8')) as Job;
if(!job.evidence)throw new Error('This job has no video evidence.');
try{
 const output=await assess(job.evidence);
 const path=`.data/jobs/${id}.assessment-verification.json`;
 await writeFile(path,JSON.stringify(output,null,2),{mode:0o600});
 console.log(JSON.stringify({verified:true,repFindings:output.result.rep_findings.length,setFindings:output.result.set_findings.length,counts:output.result.summary.counts,attempts:output.audit.attempts.length,path},null,2));
}catch(error){
 if(error instanceof AssessmentValidationError)await writeFile(`.data/jobs/${id}.assessment-verification-failure.json`,JSON.stringify(error.diagnostics,null,2),{mode:0o600});
 console.error(error instanceof Error?error.message:'Assessment failed');process.exitCode=1;
}
