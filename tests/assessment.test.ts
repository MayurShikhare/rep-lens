import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSkill,SOURCE_ID } from '../server/skill.js';
import { validateFindings, resolveFindingSources } from '../server/assessment.js';
import type {Evidence,Finding} from '../shared/types.js';
const evidence:Evidence={videoId:'test',duration:10,width:100,height:100,frames:[{id:'f1',time:3,landmarks:[]}],reps:[{id:'r1',start:1,bottom:3,end:5,incomplete:false}],limitations:[],raw:{}};
function fixture(criteria:Awaited<ReturnType<typeof loadSkill>>['criteria']):Finding[]{return criteria.map(c=>({rep_id:c.scope==='rep'?'r1':null,criterion_id:c.id,scope:c.scope,applicability:'uncertain',result:'cannot assess',source:{source_id:SOURCE_ID,reference_pages:c.pages,section:c.sourceText},evidence:[],measurements:[],explanation:'Required landmarks are not visible.',feedback:'Record the required landmarks.',uncertainty:['No raw visual evidence supplied.'],reason_code:'occluded_landmark',engineering_policy_ids:[]}));}
test('runtime loads all source rules and hashes actual skill contents',async()=>{const s=await loadSkill();assert.equal(s.criteria.length,17);assert.equal(s.criteria.filter(c=>c.scope==='rep').length,13);assert.match(s.hash,/^[a-f0-9]{64}$/);assert.ok(s.criteria.find(c=>c.id==='back-shape')!.pages.includes(32));assert.ok(s.text.includes('hip crease'));});
test('accepts explicit complete coverage without fabricating evidence',async()=>{const s=await loadSkill();assert.deepEqual(validateFindings(fixture(s.criteria),evidence,s.criteria),[]);});
test('rejects invented citations, evidence, duplicate and missing findings',async()=>{const s=await loadSkill();const fs=fixture(s.criteria);fs[0].source.reference_pages=[35];fs[0].evidence=[{id:'fake',time:3,observation:'invented'}];fs.pop();fs.push(fs[0]);const errors=validateFindings(fs,evidence,s.criteria);assert.ok(errors.some(e=>e.includes('Invalid citation')));assert.ok(errors.some(e=>e.includes('Invalid evidence')));assert.ok(errors.some(e=>e.includes('Duplicate')));assert.ok(errors.some(e=>e.includes('Missing criterion')));});
test('rejects timestamps outside rep and unsupported passes',async()=>{const s=await loadSkill();const fs=fixture(s.criteria);fs[0].result='meets standard';fs[1].evidence=[{id:'f1',time:7,observation:'wrong timestamp'}];const errors=validateFindings(fs,evidence,s.criteria);assert.ok(errors.some(e=>e.includes('Unsupported conclusion')));assert.ok(errors.some(e=>e.includes('Invalid evidence')));});
test('assessment sends actual loaded rulebook and validates a retried provider response',async()=>{
 const {assess}=await import('../server/assessment.js');
 const skill=await loadSkill(),all=fixture(skill.criteria).map(({source,...finding})=>finding);
 const oldFetch=globalThis.fetch,oldKey=process.env.OPENAI_API_KEY,oldModel=process.env.OPENAI_MODEL;
 process.env.OPENAI_API_KEY='unit-test-only';process.env.OPENAI_MODEL='test-model';
 const requests:any[]=[];
 globalThis.fetch=(async(_url,init)=>{requests.push(JSON.parse(init!.body as string));const output=requests.length===1?{invalid:true}:providerOutput(all);return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(output)}}]}),{status:200});}) as typeof fetch;
 try{const {result,audit}=await assess(evidence);assert.equal(requests.length,2);assert.ok(requests[0].messages[0].content.includes(skill.text));assert.equal(result.skill_content_hash,skill.hash);assert.equal(audit.loadedSkillContents,skill.text);assert.equal(result.summary.counts['cannot assess'],17);assert.deepEqual(audit.evidenceIds,['f1']);assert.equal(audit.citationResolution,'backend-catalogue-v1');for(const finding of [...result.rep_findings,...result.set_findings]){const c=skill.criteria.find(c=>c.id===finding.criterion_id)!;assert.deepEqual(finding.source,{source_id:SOURCE_ID,reference_pages:c.pages,section:c.sourceText});}}
 finally{globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;if(oldModel===undefined)delete process.env.OPENAI_MODEL;else process.env.OPENAI_MODEL=oldModel;}
});

test('citation metadata is resolved from the current catalogue, including changed wording',async()=>{
 const skill=await loadSkill();
 const drafts=fixture(skill.criteria).map(({source,...finding})=>finding);
 const updated=skill.criteria.map(c=>c.id==='depth'?{...c,sourceText:'Updated depth citation — formatting owned by the catalogue.',pages:[2]}:c);
 const {findings,errors}=resolveFindingSources(drafts,updated);
 assert.deepEqual(errors,[]);
 const depth=findings.find(f=>f.criterion_id==='depth')!;
 assert.deepEqual(depth.source,{source_id:SOURCE_ID,reference_pages:[2],section:updated[0].sourceText});
 assert.deepEqual(validateFindings(findings,evidence,updated),[]);
 assert.notStrictEqual(depth.source.reference_pages,updated[0].pages);
});

test('source resolution rejects invented criterion IDs and incorrect scopes',async()=>{
 const skill=await loadSkill();
 const {source,...draft}=fixture(skill.criteria)[0];
 const resolved=resolveFindingSources([{...draft,criterion_id:'invented-depth'},{...draft,scope:'set',rep_id:null}],skill.criteria);
 assert.equal(resolved.findings.length,0);
 assert.equal(resolved.errors.length,2);
 assert.match(resolved.errors[0],/Unknown criterion/);
});

test('canonical citations do not make an existing out-of-rep frame valid',async()=>{
 const skill=await loadSkill();
 const drafts=fixture(skill.criteria).map(({source,...finding})=>finding);
 drafts[0].evidence=[{id:'before',time:0,observation:'Context before the rep'}];
 const scopedEvidence={...evidence,frames:[...evidence.frames,{id:'before',time:0,landmarks:[]}]};
 const resolved=resolveFindingSources(drafts,skill.criteria);
 assert.deepEqual(resolved.errors,[]);
 assert.ok(validateFindings(resolved.findings,scopedEvidence,skill.criteria).some(e=>e==='Invalid evidence: r1:depth/before'));
});

async function withProviderResponses(outputs:unknown[],run:(requests:any[])=>Promise<void>){
 const oldFetch=globalThis.fetch,oldKey=process.env.OPENAI_API_KEY,oldModel=process.env.OPENAI_MODEL;
 const requests:any[]=[];
 process.env.OPENAI_API_KEY='unit-test-only';process.env.OPENAI_MODEL='test-model';
 globalThis.fetch=(async(_url,init)=>{
  requests.push(JSON.parse(init!.body as string));
  const output=outputs[Math.min(requests.length-1,outputs.length-1)];
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(output)}}]}),{status:200});
 }) as typeof fetch;
 try{await run(requests);}finally{
  globalThis.fetch=oldFetch;
  if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;
  if(oldModel===undefined)delete process.env.OPENAI_MODEL;else process.env.OPENAI_MODEL=oldModel;
 }
}

function providerOutput(findings:Omit<Finding,'source'>[]){
 return {variant:{declared:'unknown',observed:'unknown',limitations:[]},findings:Object.fromEntries(findings.map(({rep_id,criterion_id,scope,measurements,evidence,...decision})=>[`${rep_id??'set'}:${criterion_id}`,{...decision,evidence:evidence.map(({time,...entry})=>entry)}])),supported_observations:[]};
}

test('model-provided source metadata is rejected rather than silently rewritten',async()=>{
 const {assess}=await import('../server/assessment.js');
 const skill=await loadSkill();
 const all=fixture(skill.criteria);
 all[0].source={source_id:'invented-source',reference_pages:[999],section:'Invented section'};
 const valid=providerOutput(all.map(({source,...finding})=>finding));
 await withProviderResponses([providerOutput(all),valid],async requests=>{
  const {result}=await assess(evidence);
  assert.equal(requests.length,2);
  assert.match(requests[1].messages.at(-1).content,/Omit source entirely/);
  assert.equal(result.rep_findings[0].source.source_id,SOURCE_ID);
  assert.ok(!JSON.stringify(result).includes('invented-source'));
  assert.ok(requests[0].messages[0].content.includes('Do not return a source field'));
  assert.ok(!requests[0].messages[0].content.includes('source.section must exactly copy'));
 });
});

test('unknown model criterion cannot acquire a canonical citation or pass assessment',async()=>{
 const {assess}=await import('../server/assessment.js');
 const skill=await loadSkill();
 const drafts=fixture(skill.criteria).map(({source,...finding})=>finding);
 drafts[0].criterion_id='invented-depth';
 await withProviderResponses([providerOutput(drafts)],async requests=>{
  await assert.rejects(()=>assess(evidence),/invented-depth/);
  assert.equal(requests.length,2);
 });
});

test('missing side-view criteria and a cross-rep frame are repaired using a full retry context',async()=>{
 const {assess}=await import('../server/assessment.js');
 const skill=await loadSkill();
 const ev:Evidence={...evidence,frames:[{id:'frame-00018',time:2.166667,landmarks:[]},{id:'frame-00052',time:6.3,landmarks:[]}],reps:[{id:'rep-1',start:.566667,bottom:2.166667,end:3.333333,incomplete:false},{id:'rep-2',start:4.566667,bottom:6.3,end:7.433333,incomplete:false}]};
 const drafts=fixture(skill.criteria).flatMap(({source,...f})=>f.scope==='set'?[f]:ev.reps.map(r=>({...f,rep_id:r.id})));
 const valid=providerOutput(drafts);
 const broken=structuredClone(valid);
 for(const rep of ev.reps)for(const criterion of ['stance','knee-direction'])delete broken.findings[`${rep.id}:${criterion}`];
 broken.findings['rep-1:head-position'].evidence=[{id:'frame-00052',observation:'Wrong rep, diagnostic fixture'}];
 await withProviderResponses([broken,valid],async requests=>{
  const {result,audit}=await assess(ev);
  assert.equal(requests.length,2);
  assert.equal(requests[0].response_format.type,'json_schema');
  assert.equal(requests[0].response_format.json_schema.strict,true);
  assert.equal(requests[1].messages.at(-2).role,'assistant');
  assert.deepEqual(JSON.parse(requests[1].messages.at(-2).content),broken);
  assert.match(requests[1].messages.at(-1).content,/rep-1:stance/);
  assert.match(requests[1].messages.at(-1).content,/rep-1:head-position/);
  assert.equal(result.rep_findings.length,26);assert.equal(result.set_findings.length,4);
  assert.equal(audit.attempts.length,2);assert.ok(audit.attempts[0].errors.length>=5);
  assert.deepEqual(audit.attempts[1].errors,[]);
 });
});

test('repeated omissions fail explicitly and retain diagnostic responses',async()=>{
 const {assess,AssessmentValidationError}=await import('../server/assessment.js');
 const skill=await loadSkill();
 const broken=providerOutput(fixture(skill.criteria).map(({source,...f})=>f));
 delete broken.findings['r1:stance'];
 await withProviderResponses([broken],async()=>{
  await assert.rejects(()=>assess(evidence),error=>{
   assert.ok(error instanceof AssessmentValidationError);
   const diagnostics=error.diagnostics as {attempts:{response:string;errors:string[]}[]};
   assert.equal(diagnostics.attempts.length,2);
   assert.deepEqual(JSON.parse(diagnostics.attempts[0].response),broken);
   assert.ok(diagnostics.attempts[0].errors.some(e=>e.includes('r1:stance')));
   return true;
  });
 });
});
