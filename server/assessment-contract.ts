import { z } from 'zod';
import type { Criterion, Evidence, Finding } from '../shared/types.js';

const reasons = ['missing_phase','occluded_landmark','insufficient_view','tracking_uncertain','borderline_measurement','insufficient_temporal_evidence','outside_scope','variant_uncertain','load_context_unknown','not_visually_observable','source_not_specific_enough','conflicting_evidence'] as const;

function decisionSchema(frameIds: string[]) {
  // No available frames means an empty evidence list, never a fabricated ID.
  const id = frameIds.length ? z.enum(frameIds as [string, ...string[]]) : z.string();
  const entries = z.array(z.object({ id, observation: z.string().min(1) }).strict());
  return z.object({
    applicability: z.enum(['applicable','outside_scope','uncertain']),
    result: z.enum(['meets standard','does not meet standard','cannot assess']),
    evidence: frameIds.length ? entries : entries.max(0),
    explanation: z.string().min(1),
    feedback: z.string().min(1),
    uncertainty: z.array(z.string()),
    reason_code: z.enum(reasons).nullable(),
    engineering_policy_ids: z.array(z.string()),
  }).strict();
}

/** The same required slots and frame enums drive API generation and local parsing. */
export function buildAssessmentContract(evidence: Evidence, criteria: Criterion[]) {
  const groups = [
    ...evidence.reps.map(rep => ({ rep, criteria: criteria.filter(c => c.scope === 'rep') })),
    { rep: null, criteria: criteria.filter(c => c.scope === 'set') },
  ];
  const slots: { key: string; rep_id: string | null; criterion_id: string; scope: 'rep' | 'set'; allowed_frame_ids: string[] }[] = [];
  const shape: Record<string, ReturnType<typeof decisionSchema>> = {};
  const definitions: Record<string, unknown> = {};
  const properties: Record<string, unknown> = {};
  for (const [index, group] of groups.entries()) {
    const frames = evidence.frames.filter(f => f.time >= 0 && f.time <= evidence.duration && (!group.rep ||
      ((group.rep.start === null || f.time >= group.rep.start) && (group.rep.end === null || f.time <= group.rep.end))));
    const ids = [...new Set(frames.map(f => f.id))];
    const decision = decisionSchema(ids);
    const { $schema, ...jsonSchema } = z.toJSONSchema(decision);
    // Reuse one definition per rep so frame enums aren't duplicated for every criterion.
    definitions[`decision_${index}`] = jsonSchema;
    for (const criterion of group.criteria) {
      const key = `${group.rep?.id ?? 'set'}:${criterion.id}`;
      if (Object.hasOwn(shape,key)) throw new Error(`Duplicate assessment slot: ${key}`);
      slots.push({ key, rep_id: group.rep?.id ?? null, criterion_id: criterion.id, scope: criterion.scope, allowed_frame_ids: ids });
      shape[key] = decision;
      properties[key] = { $ref: `#/$defs/decision_${index}` };
    }
  }
  const variant = z.object({ declared: z.string(), observed: z.string(), limitations: z.array(z.string()) }).strict();
  const schema = z.object({ variant, findings: z.object(shape).strict(), supported_observations: z.array(z.string()) }).strict();
  const { $schema, ...variantJson } = z.toJSONSchema(variant);
  const jsonSchema = {
    type: 'object', additionalProperties: false,
    properties: {
      variant: variantJson,
      findings: { type: 'object', additionalProperties: false, properties, required: slots.map(s => s.key) },
      supported_observations: { type: 'array', items: { type: 'string' } },
    },
    required: ['variant','findings','supported_observations'],
    $defs: definitions,
  };
  return {
    slots, jsonSchema,
    parse(value: unknown) {
      const parsed = schema.parse(value);
      const findings: Omit<Finding,'source'>[] = slots.map(slot => {
        const decision = parsed.findings[slot.key];
        return {
          ...decision, rep_id: slot.rep_id, criterion_id: slot.criterion_id, scope: slot.scope, measurements: [],
          evidence: decision.evidence.map(e => ({ ...e, time: evidence.frames.find(f => f.id === e.id)!.time })),
        };
      });
      return { variant: parsed.variant, supported_observations: parsed.supported_observations, findings };
    },
  };
}
