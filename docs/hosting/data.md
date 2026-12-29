# Data, storage and queue

Implementation: `server/data/`; migration: `migrations/001_jobs.sql`. These modules do not create cloud resources. API/runtime integration lives in `server/hosting-runtime.ts`.

## Database and worker contract

Apply the migration with the deployment migration identity against the selected application database. It is additive and rerunnable for this initial schema; `IF NOT EXISTS` is not a general schema upgrade mechanism. Runtime needs SELECT/INSERT/UPDATE/DELETE on `analysis_jobs`, not schema ownership. Use TLS with certificate verification and an application-specific database and identity; do not reuse AURA resources without authorization.

`createPostgresRepository(pool, maxAttempts=3, maxConcurrent=1)` stores shared Job JSON, immutable owner ID, artifact keys, operation, generation, attempts, lease, dispatch timing and expiration. API `get(id, ownerId)` calls must pass the authenticated Clerk user ID. Omission is for trusted worker code only. Database access is server-side. Reassessment is an owner-scoped conditional update from complete jobs with evidence; it increments generation and resets the retry budget. Attempts remain monotonic across generations, preventing artifact path reuse.

`claim` uses a PostgreSQL transaction and advisory lock to serialize admission across replicas, enforces the global active-lease cap, and atomically issues a lease token. Initial processing plus retries is bounded to three claims per generation. Heartbeat every 30 seconds with a 120-second lease. Saves, completion and retry require the matching unexpired token. A crashed final attempt is marked failed when next claimed. The cap concerns valid leases: a stalled process can briefly continue CPU work after losing its lease, so the worker and hosting layer also enforce cancellation/timeouts and replica limits.

## Private Blob storage

`createAzureBlobStore(accountUrl, containerName, credential)` uses managed identity through DefaultAzureCredential. The container must already exist, remain private, and have anonymous access disabled at account level. Input upload precedes row creation; an interrupted upload/create sequence can leave an orphan handled by lifecycle deletion.

Keys are `jobs/{id}/input` and `jobs/{id}/attempts/{attempt}/{artifact}`. Uploads are create-only. Each attempt has independent playback, result JSON (including evidence and assessment), and diagnostic artifacts. PostgreSQL selects the winning pointers only with a valid lease. Never use original filenames as storage paths or store SAS tokens/account credentials in job records.

`getReadUrl(key)` returns `{url, expiresAt}`: a five-minute, read-only, HTTPS user-delegation SAS for one blob. Authorize ownership first and set `Cache-Control: no-store` on the API response. Treat the URL as a temporary bearer credential and do not log it. Browser Range requests can read directly from Blob storage. Configure Blob CORS for the exact frontend origin and GET/HEAD with required Range headers. API identity needs blob read and account-scope permission to obtain a user-delegation key. Worker needs blob read/write; retention needs delete. Queue access and database roles should be scoped by service responsibility.

## Queue and recovery

`AzureJobQueue(queueClient)` uses a base64 `{v:1,jobId}` envelope with seven-day TTL and one-message receives. Messages contain no media, owner details or secrets. Renewal returns a new pop receipt; acknowledgement must use that receipt after draining renewals. Malformed envelopes are deleted from the private app queue. Delivery is at least once: duplicate delivery is expected, while PostgreSQL decides whether execution can start.

The job row acts as the recoverable outbox. `dispatchPending` sends before marking dispatch, so interruption may duplicate delivery but cannot erase committed work intent. Run `server/dispatch.ts` every minute independently of queue-triggered workers. Dispatch excludes active leases and recovers queued rows and expired processing leases; marked messages are eligible again after 60 seconds if still unclaimed. Stale duplicate messages can trigger the current reassessment generation; the database operation always wins. Commit completion before acknowledging the message. Workers must not infer work from queue payload alone.

## Retention and scratch

Initial retention is seven days from job creation, including reassessment. Confirm this product default before deployment. Expired jobs become unavailable to reads, claims and heartbeats immediately. Run `server/retention.ts` daily: `purgeExpiredJobs` deletes expired blob prefixes before deleting database rows, retaining rows for retry if deletion fails. Cleanup waits for any outstanding lease to expire. Set a separate Blob lifecycle rule for `jobs/` to delete after eight days, including orphan inputs and failed attempts. Align database backups and storage soft-delete retention with the agreed policy; operational deletion does not instantly erase backups.

Decode files are local to each execution in an attempt-specific scratch directory. Worker `finally` cleanup removes them; ephemeral container termination handles unclean exits. Do not share scratch between replicas. Bound ephemeral storage and clean API multipart staging on success and failure. Decoded frames are not durable artifacts unless deliberately uploaded.

## Validation and release requirements

`tests/data.test.ts` validates envelope/path handling and queue receipt renewal without credentials. With `TEST_DATABASE_URL`, it creates a random isolated schema, applies the migration, tests ownership, concurrency, expired-lease fencing, retries, reassessment, dispatch and retention, then drops the schema. Without that variable the PostgreSQL case is explicitly skipped. Use a test database whose identity can create schemas.

Before release, settle the subscription/resource group, region, budget, PostgreSQL server/database/network access, storage account/private container/queue, managed identities and role assignments, frontend origin, seven-day retention choice, and secret delivery. Render deployment templates, apply the migration, schedule dispatcher and cleanup, and configure lifecycle/CORS. Credentialed staging must verify managed-identity Blob/Queue access, signed Range playback, API-to-worker handoff, restart recovery, and expiration. No paid provisioning or public deployment is performed by this workstream.
