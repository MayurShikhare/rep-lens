import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import type { Criterion } from '../shared/types.js';
export const SOURCE_ID='squat-reference-261129';
export async function loadSkill(){
  const files=['SKILL.md','references/criteria.md','references/evidence-contract.md','references/source-map.md'];
  const contents=await Promise.all(files.map(f=>readFile(resolve('skills/assess-low-bar-squat',f),'utf8')));
  const text=contents.map((c,i)=>`FILE: ${files[i]}\n${c}`).join('\n\n');
  const criteria:Criterion[]=[];
  const catalogue=contents[1];
  for(const match of catalogue.matchAll(/^### ([\w-]+) - (.+)\n([\s\S]*?)(?=^### |^## |$(?![\s\S]))/gm)){
    const sourceText=match[3].match(/^- \*\*Source:\*\* (.+)$/m)?.[1]??'';
    const pages=new Set<number>();
    for(const block of sourceText.matchAll(/\bpp?\.\s*([\d,\s-]+)/g)){for(const p of block[1].matchAll(/(\d+)(?:-(\d+))?/g)){for(let n=+p[1];n<=+(p[2]??p[1]);n++)pages.add(n);}}
    criteria.push({id:match[1],title:match[2],scope:match.index!>catalogue.indexOf('## Setup / set-level')?'set':'rep',pages:[...pages],sourceText,text:match[0]});
  }
  if(criteria.length!==17)throw new Error(`Skill catalogue must contain 17 criteria; loaded ${criteria.length}.`);
  return {text,criteria,version:contents[0].match(/Version: ([\d.]+)/)?.[1]??'unknown',hash:createHash('sha256').update(text).digest('hex')};
}
