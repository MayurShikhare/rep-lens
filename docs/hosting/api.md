# API and finite workers

Prepared for a Vercel static client talking directly to Azure Container Apps. The API must listen on 0.0.0.0:3001 behind Azure HTTPS ingress. Set exact frontend origins in API_ALLOWED_ORIGINS and Clerk authorized parties. Do not proxy 150 MB multipart uploads through Vercel functions.

One image contains Node 22, FFmpeg/ffprobe, CPU ONNX Runtime, Sharp, source skill and PDF. The model downloader verifies the pinned SHA-256 at build time. Run as unprivileged node; only .data is writable scratch. Build on linux/amd64 for Azure, not host macOS native dependencies. No credentials are copied into the image.

Initial sizing to benchmark, not a provisioned or cost-approved commitment: API 0.5 CPU / 1 GiB, worker 2 CPU / 4 GiB, one concurrent processing slot; API replicas 0–2, worker finite executions 0–1 initially. Worker process handles one queue delivery then exits. Queue delivery is at least once: database lease/fencing and immutable attempt artifacts must prevent stale workers publishing results. Retry budget 3; assessment failures remain visible without discarding tracking evidence.

Container Apps job settings: parallelism=1, replicaCompletionCount=1, replicaRetryLimit=1, replicaTimeout=900 seconds, azure-queue event scaler queueLength=1, pollingInterval=30, minExecutions=0, maxExecutions=1. Max executions is not itself a global lock; enforce the worker slot limit in PostgreSQL. Configure a scheduled outbox dispatcher so interrupted API queue publication recovers even with no subsequent requests.

Provisioning prerequisites: explicit subscription/resource group/region, approved monthly budget, separate project resources, registry/image tag, Container Apps environment, PostgreSQL hostname/database/TLS access, Blob container and queue, managed identity role assignments, Clerk application and allowed origins, OpenAI secrets. Do not modify AURA resources. Decide private networking, retention period, log retention and scale-to-zero latency with the owner.

Validation outstanding: Docker CLI exists but local daemon was stopped on inspection; no Linux image build or cloud integration run yet. Benchmark common and unsuitable videos for runtime, memory, scratch peak and assessment cost before final sizing. Database baseline, registry/logging, storage/egress and worker duration all affect spend; no cost estimate is approved.

References: https://learn.microsoft.com/en-us/azure/container-apps/jobs and https://learn.microsoft.com/en-us/azure/container-apps/tutorial-event-driven-jobs .

## Local checks and commands

`npm run build` and all 27 tests passed after integration; local smoke returned health 200, rejected an untrusted browser origin with 403 and loaded 17 criteria. Subsequent storage-specific integration tests are tracked by the data chat.

For the original local data workflow, explicitly use `NODE_ENV=development AUTH_MODE=local HOST=127.0.0.1 npm run start:api` and `VITE_AUTH_MODE=local npm run dev:client`. The API optional `.env.local` loader supports Clerk CLI local configuration; backend publishable key falls back to `VITE_CLERK_PUBLISHABLE_KEY`. Local filesystem data is never exposed in Clerk mode. Production commands are `npm run start:api`, `npm run start:worker`, and `npm run dispatch`; inject environment through Azure, with no Infisical binary required in the image.

Apply the data migration before starting the API. Render `deploy/*.template.yaml` with approved resource IDs, identities, registry access and environment/secret references. These files deliberately contain placeholders and are not ready to submit to Azure unchanged. Blob read URLs require the API identity to obtain user delegation keys; storage RBAC and network access must be checked before deployment. Configure the dispatch Schedule job in addition to the event worker, or committed work can stall after a queue publication failure.
