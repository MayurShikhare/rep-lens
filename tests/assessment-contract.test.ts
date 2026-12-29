import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAssessmentContract} from '../server/assessment-contract.js';
import {loadSkill} from '../server/skill.js';
import type {Evidence} from '../shared/types.js';
const evidence:Evidence={videoId:'contract',duration:8,width:100,height:100,frames:[{id:'frame-00000',time:0,landmarks:[]},{id:'frame-00018',time:2.166667,landmarks:[]},{id:'frame-00052',time:6.3,landmarks:[]}],reps:[{id:'rep-1',start:.566667,bottom:2.166667,end:3.333333,incomplete:false},{id:'rep-2',start:4.566667,bottom:6.3,end:7.433333,incomplete:false}],limitations:[],raw:{}};
const decision=()=>({applicability:'uncertain',result:'cannot assess',evidence:[],explanation:'Required view unavailable.',feedback:'Record a suitable view.',uncertainty:['Missing view'],reason_code:'insufficient_view',engineering_policy_ids:[]});

test('strict response schema requires every slot and restricts each rep to its own frames',async()=>{
 const {criteria}=await loadSkill();const contract=buildAssessmentContract(evidence,criteria);
 assert.equal(contract.slots.length,30);
 const schema=contract.jsonSchema;
 assert.ok(schema.properties.findings.required.includes('rep-1:stance'));
 assert.ok(schema.properties.findings.required.includes('rep-2:knee-direction'));
 const defs=schema.$defs as Record<string,any>;
 assert.deepEqual(defs.decision_0.properties.evidence.items.properties.id.enum,['frame-00018']);
 assert.deepEqual(defs.decision_1.properties.evidence.items.properties.id.enum,['frame-00052']);
 assert.deepEqual(defs.decision_2.properties.evidence.items.properties.id.enum,['frame-00000','frame-00018','frame-00052']);
 assert.equal(schema.properties.findings.additionalProperties,false);
 const output={variant:{declared:'unknown',observed:'unknown',limitations:[]},findings:Object.fromEntries(contract.slots.map(s=>[s.key,decision()])),supported_observations:[]};
 const parsed=contract.parse(output);assert.equal(parsed.findings.length,30);
 const wrong=structuredClone(output) as any;wrong.findings['rep-1:head-position'].evidence=[{id:'frame-00052',observation:'Wrong rep'}];
 assert.throws(()=>contract.parse(wrong),/frame-00018/);
 const good=structuredClone(output) as any;good.findings['rep-2:head-position'].evidence=[{id:'frame-00052',observation:'Uncertain head visibility'}];
 const f=contract.parse(good).findings.find(f=>f.rep_id==='rep-2'&&f.criterion_id==='head-position')!;
 assert.equal(f.evidence[0].time,6.3);
 assert.equal('time' in good.findings['rep-2:head-position'].evidence[0],false);
});

test('no-rep/no-frame recording requires set findings and forbids invented evidence',async()=>{
 const {criteria}=await loadSkill();const contract=buildAssessmentContract({...evidence,frames:[],reps:[]},criteria);
 assert.equal(contract.slots.length,4);
 const output={variant:{declared:'unknown',observed:'unknown',limitations:[]},findings:Object.fromEntries(contract.slots.map(s=>[s.key,decision()])),supported_observations:[]};
 assert.equal(contract.parse(output).findings.length,4);
 const bad=structuredClone(output) as any;bad.findings['set:bar-placement'].evidence=[{id:'fake',observation:'Invented'}];
 assert.throws(()=>contract.parse(bad));
});
