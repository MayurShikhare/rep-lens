# Engineering blockers and interview notes

Use this log to explain concrete failures, how we investigated them, what changed, and what remains uncertain. Separate reproduced facts from hypotheses. Do not store credentials, authentication headers, or raw video/image payloads here.

## B-001 — AI assessment rejected by citation/evidence validation

- **Reported / investigated:** 19 December 2026.
- **Status:** Citation-contract fix implemented on 19 December 2026 and verified with automated tests. Follow-up B-003 implements scoped evidence selection, complete coverage, retry context, and failure auditing. See its verification status below.
- **Impact:** Video tracking succeeds, but the assessment is unavailable after two model responses fail validation.
- **Saved reproduction:** Local job `9a15d41e-114c-46b4-9919-d9e9167783c8` in `.data/jobs/`. Its persisted error matches the user's reported error. Local job data is not part of the source repository.

### Confirmed findings at diagnosis

**1. Citation validation requires exact prose reproduction.**

[`server/assessment.ts`](../server/assessment.ts) combines three checks under `Invalid citation`: source ID equality, page membership in the criterion's source pages, and exact equality of the section string with the complete catalogue source line. [`server/skill.ts`](../server/skill.ts) extracts that line from Markdown.

For `depth`, the expected source line is:

> p. 2, figure 2-1; p. 15, Squat Depth - Safety and Importance; p. 17, figure 2-10; p. 33.

Offline reproduction using the actual loaded catalogue and saved job evidence: a complete canonical diagnostic response passes. Removing only the final period from the depth source line produces `Invalid citation: rep-1:depth`. This is a formatting failure, even though the source ID and page list remain correct. The prompt explicitly requests an exact copy, but relying on a model to reproduce deterministic metadata remains brittle.

All 17 criteria load with nonempty source text and page lists. There is no evidence of an empty catalogue causing this incident.

**Important uncertainty:** We cannot identify which of the three citation checks failed in the original live response. The application did not retain that rejected response, and the error labels do not distinguish the fields. Exact-text comparison is a reproduced failure mechanism and a plausible explanation for widespread citation errors, not a confirmed reconstruction of the model's original wording. Do not claim all rejected citations were semantically correct.

**2. The reported evidence frames fall outside the detected rep.**

[`server/assessment.ts`](../server/assessment.ts) checks frame existence, timestamp agreement within 0.001 seconds, video duration, and rep boundaries. The saved failing run defines Rep 1 as **0.566667–3.333333 seconds**.

| Reported frame | Actual saved timestamp | Relationship to Rep 1 |
| --- | --- | --- |
| `frame-00000` | 0.000000 s | Before the rep |
| `frame-00029` | 3.466667 s | After the rep |
| `frame-00032` | 3.833333 s | After the rep |

These are real frames, not necessarily invented evidence. However, they fail the current per-rep scope rule even if the model returned their timestamps exactly. We reproduced rejection of `frame-00029` with its correct timestamp.

The request supplies all tracking frames and samples some images across the whole video. Raw per-rep evidence IDs are present in analysis metadata, but the model-facing contract does not make a per-finding frame allowlist the explicit selection mechanism. A standing or between-reps frame may look useful as context while being forbidden by the validator for that rep. The interval itself is an engineering estimate; this is evidence-scope enforcement, not proof that the frame is irrelevant to every possible observation.

**3. Retry lacks the rejected answer and field-level repair information.**

At [`server/assessment.ts`](../server/assessment.ts), both requests rebuild messages from the original instructions and evidence. The second request adds only error labels. It does not include the previous assistant answer, actual versus expected citation fields, or the allowed interval in each error.

An offline mocked-provider diagnostic confirmed two calls, retry message roles `system, user, user`, and absence of the rejected response in the retry request. The model must generate again without seeing exactly what it previously got wrong. This makes the retry less useful; it does not prove a particular retry would otherwise succeed.

**4. Failure auditing does not preserve enough evidence for exact diagnosis.**

[`server/index.ts`](../server/index.ts) writes an audit only when `assess()` returns successfully. On failure, it stores `assessmentError`; `assess()` throws the final validation labels. Both rejected responses, their individual field mismatches, and the first attempt's errors are lost. The saved job confirms this incident reached response validation, rather than failing due to absent configuration or an HTTP authentication error.

**5. The original tests did not cover realistic model formatting.**

[`tests/assessment.test.ts`](../tests/assessment.test.ts) builds its valid citations directly from `c.sourceText`. The mocked retry test first returns an invalid schema, then an already-canonical response. This tests validator mechanics and skill delivery, but does not test prose variation, use of genuine out-of-rep context frames, or repair of an invalid assessment. Earlier passing tests were not proof of live model compatibility.

### Follow-up correction plan

- Have the model return known criterion/reference IDs; resolve canonical source metadata in application code. Change the output contract rather than silently overwriting invented model citations.
- Make eligible evidence IDs explicit for each rep and resolve timestamps from existing frame records. Preserve rejection of nonexistent IDs and wrongly scoped evidence.
- Decide explicitly how setup/context observations attach to a set or rep. Do not simply widen every interval to make errors disappear.
- Send the rejected answer plus concrete expected/actual validation details on retry.
- Save restricted local failure diagnostics without credentials or raw image payloads, with skill/version provenance and attempt numbers.
- Add targeted regression tests and then verify a real assessment and a rule-edit rerun. Diagnosis alone does not validate the fix.

### Interview discussion

“The model produced a response, but our integration rejected it. We found that we had asked the model to regenerate exact source metadata that our code already knew. We also supplied global video context while enforcing strict rep boundaries. Offline reproductions separated a brittle formatting rule from a legitimate scope rejection. Missing failure traces limited what we could conclude about the original response. The proposed correction is to keep authoritative IDs and metadata deterministic, retain evidence checks, and give retries actionable context.”

The initial investigation changed only this document. Its diagnostics used mock responses and existing local evidence; no new paid API call was made.

### Citation fix implemented on 19 December 2026

The model-facing finding schema now omits `source`. The prompt tells the model to select a known `criterion_id` and its scope, and explicitly explains that source metadata in the skill's final finding contract is populated by the backend. `resolveFindingSources()` validates the criterion/scope and attaches `source_id`, the criterion's reference pages, and its source text from the skill catalogue loaded for that assessment. The existing criterion ID is sufficient because this prototype cites the complete source entry for each criterion; it does not yet select individual subreferences.

The final UI/export/audit finding structure is unchanged. Audits record `citationResolution: backend-catalogue-v1`. Unknown criterion IDs and incorrect scopes remain errors. The model schema rejects a supplied `source` field rather than silently replacing invented citations. Internal final-result citation validation remains as an integrity check, but it no longer compares model-written prose against the catalogue.

Verification: ten assessment tests pass, including citation-free provider responses, updated catalogue wording, unknown IDs/scopes, rejection of model-generated source metadata, and continued rejection of real out-of-rep frames. The production build passes. Tests use a mocked provider; a live assessment rerun is still required. The original evidence-interval errors are not fixed by this citation-only change.

Interview update: “We moved authoritative citation metadata out of model generation. The model selects a validated criterion ID; code supplies its source citation from the actual loaded rulebook. This removes a fragile copying task while retaining checks on evidence and criterion identity.”

## B-002 — Plate detections disappeared near squat bottoms

- **Date:** 30 November 2026.
- **Status:** Corrected for the tested sample; generalization remains limited.
- **Failure:** Search size used vertical shoulder-to-hip distance, which shrank as the torso leaned forward.
- **Change:** Use two-dimensional torso length to size the search.
- **Verification:** Sample plate-output availability improved from 43/65 to 62/65 frames; selected overlays were visually inspected. Availability is not accuracy, and the plate remains an experimental bar proxy.
- **Evidence:** [`analysis/VERIFICATION.md`](../analysis/VERIFICATION.md).
- **Interview lesson:** Inspect visual outputs across movement phases; a working standing frame can conceal a geometry assumption that fails at the bottom.

## Template for future entries

- Date and status: open / diagnosed / fixed / verified, with limits.
- User-visible symptom and impact.
- Reproduction and evidence, including relevant source files.
- Confirmed cause versus remaining hypotheses.
- Chosen change and alternatives considered.
- Tests and real-input verification; what remains unverified.
- A short interview explanation of the judgment involved.


## B-003 — Missing criteria and evidence assigned to the wrong rep

- **Date:** 19 December 2026.
- **Status:** Implemented; 14 tests and build pass. A live saved-job rerun passed on its first request; all findings were cannot assess.
- **Reported symptom:** After the citation fix, the response still omitted stance and knee-direction for both reps and cited `frame-00052` for Rep 1 head position.
- **Evidence:** The user-provided job JSON confirms that frame is at 6.3 s, inside Rep 2. Rep 1 is 0.566667–3.333333 s. The attachment is a saved job response, not the raw provider answer, so it does not establish why the model omitted those criteria.

### Cause and change

JSON mode guaranteed parseable JSON but did not require all criterion/rep pairs or constrain frame selection. Our application caught the errors afterward. A generic retry message did not fix the model's response reliably.

`server/assessment-contract.ts` now creates one required structured-output key per criterion and rep (26 rep findings plus four set findings for this two-rep sample). It generates both the API schema and the local parser from the same catalogue and evidence. Each rep has an enum of frame IDs inside its interval; set criteria can use video-wide frames. Shared schema definitions avoid duplicating the same frame enum for every criterion. Unknown keys, missing decisions, and cross-rep IDs are rejected locally too, including when a mock or incompatible provider ignores the API schema.

The model provides decisions, observations and explanations. Code attaches rep/criterion identities from the required key, timestamps from validated frame IDs, and citations from the loaded catalogue. Missing criteria are not silently filled with canned unknown results. A genuine inability to assess must be returned explicitly with a reason.

Retries now include the previous model response and specific schema/validation errors. Persistent validation failures retain response/error diagnostics locally, without request images or credentials. Refused or truncated provider responses are not treated as complete assessments.

### Verification

Fourteen automated tests pass, including a reproduction of the missing stance/knee-direction entries and Rep 2 frame referenced under Rep 1; the corrected retry must return all 30 findings. Further checks cover unknown IDs, model-generated citations, canonical timestamps, no-rep/no-frame inputs, and retained failure diagnostics. The production build passes.

This addresses output completeness and evidence assignment. It does not establish that a model's visual observation is true, that estimated rep boundaries are perfect, or that a technique judgment follows from the cited source. Those remain separate assessment-quality questions.

Interview explanation: “We initially used free-form JSON plus post-validation. Once a real response showed missing criteria and rep confusion, we expressed deterministic requirements in the generation schema itself, kept local validation, and made failed attempts inspectable. The AI supplies judgments; code controls the required coverage and authoritative metadata.”

### Live verification result

Using the existing Infisical configuration and the saved failing job, the updated contract completed a live assessment on the first request: 26 rep findings and four set findings, with zero local validation errors. All 30 returned results were `cannot assess`; this confirms complete, correctly scoped output, not useful technique discrimination or independently verified visual accuracy. The API supplied 18 labeled raw frames. Local artifact: `.data/jobs/9a15d41e-114c-46b4-9919-d9e9167783c8.assessment-verification.json`. This verification did not overwrite the existing UI job. Restart the application to load the new code and use Retry assessment to refresh that review.

### Terra comparison — 20 December 2026

After the user changed the Infisical model setting, the same saved job and 18 supplied image frames were assessed with `gpt-6.1-terra`. It passed validation on the first attempt with all 26 rep and four set findings present. All 30 remained `cannot assess`, matching the previous mini run's result counts. Example reasons were occluded depth landmarks, an unverified/gapped plate track for bar travel, and uncertain loading/projection for bar-to-midfoot assessment. These are model explanations, not independently verified ground truth.

Changing the model alone did not improve assessment coverage in this single comparison. Next investigate the supplied visual evidence and whether the prompt/skill requirements are appropriately scoped; do not weaken validation or count fewer unknowns as accuracy without checking the images. The verification artifact above now contains the Terra run; the existing UI job was not overwritten.
