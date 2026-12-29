export type Result = 'meets standard' | 'does not meet standard' | 'cannot assess';
export interface Point { name:string; x:number; y:number; confidence?:number }
export interface Frame { id:string; time:number; landmarks:Point[]; bar?:{x:number;y:number;confidence?:number;provenance?:string}|null }
export interface Rep { id:string; start:number|null; bottom:number|null; end:number|null; incomplete:boolean }
export interface Evidence { videoId:string; duration:number; width:number; height:number; frames:Frame[]; reps:Rep[]; limitations:string[]; raw:unknown }
export interface Criterion { id:string; title:string; scope:'rep'|'set'; pages:number[]; sourceText:string; text:string }
export interface Finding { rep_id:string|null; criterion_id:string; scope:'rep'|'set'; applicability:'applicable'|'outside_scope'|'uncertain'; result:Result; source:{source_id:string; reference_pages:number[]; section:string}; evidence:{id:string; time:number; observation:string}[]; measurements:unknown[]; explanation:string; feedback:string; uncertainty:string[]; reason_code:string|null; engineering_policy_ids:string[] }
export interface Assessment { skill_version:string; skill_content_hash:string; source_id:string; video_id:string; variant:unknown; rep_findings:Finding[]; set_findings:Finding[]; summary:{detected_reps:number; incomplete_reps:number; counts:Record<Result,number>; supported_observations:string[]; unresolved_criteria:string[]} }
export interface Job { id:string; filename:string; status:'queued'|'analyzing'|'assessing'|'complete'|'failed'; progress:number; stage:string; error?:string; evidence?:Evidence; assessment?:Assessment; assessmentError?:string; createdAt:string }
