# RepLens — local squat review

Project folder: `/Users/mayur/dev/replens`. The former `/Users/mayur/dev/squat-analysis` location is a compatibility symlink for existing Codex chats and saved absolute media/evidence paths.

A vanilla React interface and separate Node.js/Express backend. All video analysis runs server-side in TypeScript. No database or hosted deployment is required.

## Run locally

Requires Node.js 22+, the Infisical CLI, FFmpeg/ffprobe, and the analysis package's model/dependencies (see `analysis/`).

```sh
npm install
npm ci --prefix analysis
npm run download-model --prefix analysis
```

Create an Infisical project for this application. In its **dev** environment, at the root path **/**, add:

| Setting | Value |
| --- | --- |
| `OPENAI_API_KEY` | Your OpenAI API key |
| `OPENAI_MODEL` | `gpt-5.4-mini-2026-03-17` (current project choice) |
| `PORT` | `3001` (matches the Vite development proxy) |
| `OPENAI_BASE_URL` | Optional; defaults to `https://api.openai.com/v1` |

The key-free template is `config/infisical.env.example`. It documents names and suggested non-secret values; the app does not load it or a local `.env` file.

After creating the project, authenticate and link this directory:

```sh
# Complete the authentication URL in your regular Chrome browser.
infisical login
infisical init
npm run dev
```

Choose the new project during initialization. The installed CLI writes a non-secret project link (`.infisical.json`; newer CLI versions may use `.infisical.yaml`). Do not put API keys or access tokens in that file. If using EU Cloud or a self-hosted instance, use its domain for login and initialization as described in the [Infisical CLI documentation](https://infisical.com/docs/cli/reference).

`npm run dev` wraps only the Express backend in `infisical run --env=dev --path=/`. The Vite frontend and builds run without Infisical secret injection. `npm start` uses the same local dev environment for the combined production-build preview; it does not select Infisical's prod environment. Failed authentication or an unlinked project prevents backend startup rather than silently falling back to local secret files.

Open http://127.0.0.1:5173. The API listens on http://127.0.0.1:3001. Keep `PORT=3001` while using the current development proxy. After changing Infisical values, restart the server, reopen the saved review URL, and click **Retry assessment**. Do not use a `VITE_` variable for the API key. The selected model must support image input and Chat Completions with strict JSON Schema structured output; the current snapshot is documented [here](https://developers.openai.com/api/docs/models/gpt-5.4-mini). Its suitability for this squat task still needs live evaluation.

```sh
npm test
npm run build
npm start
```

After building, `npm start` serves the UI and API together at http://127.0.0.1:3001.

### Development without rebuilding

For everyday changes, run `npm run dev` and open http://127.0.0.1:5173. Vite updates React/CSS on save, and `tsx watch` automatically restarts the backend when server, shared, or analysis source files change. Reload to fetch updated backend data; no build is needed. In development, saved review links on port 3001 redirect to port 5173, preserving the job query, so an old production build cannot hide frontend edits. Port 5173 must be free rather than silently switching to another port.

If you were running `npm start`, stop it and switch to `npm run dev` once. Production preview (`npm start`) still uses the built `dist` files. Infisical values are loaded at process startup, so changes made in Infisical still require restarting `npm run dev`. A backend restart interrupts an in-progress analysis; completed reviews remain on disk, and existing assessments are not automatically regenerated when code changes.

## Flow and boundaries

Upload a short clip (target approximately 10 seconds; maximum duration 15 seconds, maximum upload 150 MB). This is an input-length target, not a processing-time guarantee. Express queues analysis locally, the browser polls job state, and the result synchronizes estimated body points/bar proxies with video time. Click a rep or finding timestamp to seek. Every finding links to its reference pages. Unknown criteria remain unknown, without an overall numerical grade.

`analysis/` owns inference and measurements. `server/analysis-adapter.ts` maps that package into the UI evidence contract. `server/assessment.ts` loads the skill and all references on every assessment, sends their actual contents to the model, and validates criterion coverage, IDs and timestamps. The provider response uses a strict JSON Schema with one required finding key for every rep/criterion pair and every set criterion. Evidence IDs are constrained to the corresponding rep interval; timestamps and citation metadata are attached by the backend from existing records. Unassessable criteria still require an explicit finding. The UI/export keeps the existing finding arrays. Unknown criteria and model-supplied source fields are rejected, and the UI/export still receives full citations. The model receives derived evidence plus up to 24 labeled raw sampled frames, prioritizing candidate bottoms. Sparse frames do not establish whole-rep visual continuity; that limitation remains explicit. No configured model means no AI assessment, rather than a simulated result. Retry assessment after configuring credentials or editing the skill.

Runtime rulebook: `skills/assess-low-bar-squat/`. Each completed assessment records version/content hash, criteria loaded, evidence IDs, model, response attempts and findings in `.data/jobs/<id>.audit.json`. After repeated validation failure, response text and field-level errors are saved locally in `.data/jobs/<id>.assessment-failure.json` with restrictive file permissions; request images and credentials are not included. Retry requests include the rejected answer and concrete validation errors. These local diagnostics contain user-related assessment text and are not committed to source control. The JSON export contains the review and evidence. Files are stored locally in `.data`; completed jobs are restored after a server restart. The review URL contains the job ID so a refresh can reopen it. Interrupted jobs are marked failed rather than silently rerun. Original videos are retained locally until you remove them. Derived evidence and selected raw frames are sent to your configured model provider for assessment.

This prototype binds only to loopback, rejects external browser origins, limits upload size and processes one video at a time. It is intended for local review, not a public multi-user deployment. After analysis, FFmpeg creates a silent H.264 MP4 for browser playback, preserving the video time axis and display orientation. Original uploads remain unchanged.

## Verification status

Automated validation tests cover real skill loading, complete unknown coverage, fabricated citations/evidence, duplicate/missing criteria, and out-of-rep timestamps. Browser upload, normalized playback, rep seeking/overlay, refresh/restart recovery, and unsuitable-crop behavior were exercised on the real local app; records and screenshots are in `verification/`. Analysis accuracy checks are documented in `analysis/VERIFICATION.md`. A live assessment rerun on 19 December 2026 passed the structured coverage/source/evidence checks for the saved two-rep sample (26 rep findings and four set findings, all cannot assess). This verifies response integration, not the substantive accuracy or usefulness of the judgments. See `docs/ENGINEERING_BLOCKERS.md` for details. Automated provider tests use mocks. A successful frontend build is not evidence that tracking or AI conclusions are accurate.

## Verify assessment after configuration changes

To assess an already-analyzed local job with the current code without changing its saved review:

```sh
infisical run --env=dev --path=/ -- node --import tsx scripts/verify-assessment.ts <job-uuid>
```

This makes a live provider request. It stores the result/audit in `.data/jobs/<job-uuid>.assessment-verification.json` and prints only counts and the artifact location. Restart the application and use **Retry assessment** to update the review shown in the UI.

The response contract follows [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs). Schema adherence is not proof that a visual observation or technique judgment is correct; source/evidence validation and substantive review remain necessary.
