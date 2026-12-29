# Evidence and finding contract

This is a stack-independent draft contract, not implemented application code. Field names can be adapted by the app while preserving their meaning. No detector, model, numeric threshold, or hosting choice is implied.

## What the application supplies

- Skill entrypoint and referenced criteria/contract contents, version and content hash; source ID and page mapping. The app can load these files at request time or let an agent read them through tools. Record what was actually loaded.
- Video ID, original duration, timebase, and timestamp mapping if transcoded or sampled. Timestamps refer to the original uploaded video in seconds. Record slow-motion or unknown playback timing.
- Variant context: declared and visually supported variant separately; supporting frame IDs and uncertainty.
- Recording-quality observations: view direction, camera motion/roll, framing, occlusions, visibility of required body/bar landmarks. Do not substitute a single global quality score for criterion-specific coverage.
- Repetitions: ID; start, bottom and end time when known; boundary uncertainty; incomplete/cropped flag. A missing boundary is null, not an invented value. Distinguish a candidate bottom from a confirmed one.
- Timestamped frames or video clips the model can actually inspect, plus any tracking/measurement records. For each record give evidence ID, frame/time, landmark definition, coordinate system, units, method, observed versus estimated status, and limitations. Identify interpolated points and missing intervals.
- For bar tracks: which physical point/proxy was tracked and gaps. For torso angles: endpoints and floor reference. For depth: explicit hip-crease/top-of-kneecap visibility, not just pose hip/knee coordinates.
- Engineering policy identifiers and configured settings when used (sampling, tracking rejection, smoothing, uncertainty treatment). Do not make up numerical confidence or error bounds when the method does not provide them.

Sparse stills can support a clearly visible bottom-position finding but generally cannot establish a whole-rep bar path or ascent timing. If only derived measurements are supplied, disclose that the agent did not independently inspect raw frames. Conflicting frames and tracking estimates require reconciliation or cannot assess.

## Returned assessment

Top level:

- `skill_version`, `skill_content_hash`, `source_id`, `video_id`.
- `variant`: declared type, observed type, evidence IDs, applicability limitations.
- `rep_findings`: one finding per catalogue per-rep criterion per detected rep.
- `set_findings`: setup criteria, with optional affected rep IDs.
- `summary`: number of detected and incomplete reps, counts by result, supported observations, and unresolved criteria. Counts are coverage information, not a quality score.

Each finding:

| Field | Required meaning |
| --- | --- |
| `rep_id` | Rep ID, or null for set-level findings |
| `criterion_id` | Stable ID from criteria.md |
| `scope` | `rep` or `set` |
| `applicability` | `applicable`, `outside_scope`, or `uncertain` |
| `result` | Exactly `meets standard`, `does not meet standard`, or `cannot assess` |
| `source` | Source ID, reference page numbers and section/figure; combined page numbers may also be supplied |
| `evidence` | Supplied evidence IDs with original-video timestamps or intervals and visible observations |
| `measurements` | Values with units, landmark definitions, method and limitations, or empty if unavailable/unnecessary |
| `explanation` | How the evidence supports the result under this rule |
| `feedback` | Source-grounded technique cue, or what evidence is needed to assess |
| `uncertainty` | Concrete limitations, including estimated landmarks and missing phases |
| `reason_code` | Required for cannot assess; see below |
| `engineering_policy_ids` | Policies affecting interpretation, or empty |

Suggested cannot-assess reasons: `missing_phase`, `occluded_landmark`, `insufficient_view`, `tracking_uncertain`, `borderline_measurement`, `insufficient_temporal_evidence`, `outside_scope`, `variant_uncertain`, `load_context_unknown`, `not_visually_observable`, `source_not_specific_enough`, `conflicting_evidence`.

Use the reason that best explains the actual limitation and describe additional limitations in prose. Missing footage gets empty evidence and an explanation; never fabricate a timestamp to fill the field. If a relevant supplied frame exists, attach it even when the hidden landmark prevents assessment.

A supported sub-observation does not pass a compound criterion. For example, seeing one flat foot can be reported, but the all-feet finding stays cannot assess if the other foot is hidden. The app may later split compound criteria into separately sourced IDs to improve coverage.

## Runtime checks to implement later

These are integration requirements, not claims that validation already exists:

1. Verify every criterion/source ID and page against this catalogue; reject invented citations.
2. Verify evidence IDs exist and times lie within the video and relevant rep/phase.
3. Require each detected rep's criteria coverage, enum validity and explicit reasons for unknowns.
4. Ensure measurements retain provenance and units; do not display estimates as observed points.
5. Reject unsupported thresholds and source claims not present in the loaded version. Retry with concrete validation errors or expose a processing failure; do not silently manufacture a successful result.
6. Preserve the loaded version/content hash in the result so an edited rule can be traced to changed assessments.

## Review scenarios for this draft

These are synthetic thought checks, not real-video validation results:

- Hip/knee pose centers suggest depth, but shorts obscure the crease: depth cannot assess; pose centers do not replace source landmarks.
- A light bar is forward of midfoot: report the offset; do not conclude imbalance solely from it (p. 8 qualification).
- A low-bar torso measures 38 degrees: no failure based only on deviation from 45 degrees; inspect bar/torso motion or return cannot assess.
- Clear depth but one hidden foot: depth can meet while foot-contact remains cannot assess. Unknowns do not cancel supported findings.
- Known high-bar squat: low-bar-specific findings are outside scope, not automatically failures; general observations may remain usable.
- Clear bottom still but no ascent sequence: depth may be assessed, hip-drive and whole-rep bar path cannot.
- Entire clip is unusable: produce explicit limitations; no invented reps, timestamps, measurements or global pass.

Before calling the skill validated, run the actual app on the common sample and a difficult/unsuitable video, inspect landmarks and bar path against frames, and check source grounding and cannot-assess behavior. A rule-edit rerun should show the app uses changed skill content without changing application logic.
