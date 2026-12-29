-- Apply once with the deployment migration identity, never from a request handler.
CREATE TABLE IF NOT EXISTS analysis_jobs (
 id text PRIMARY KEY,
 owner_id text NOT NULL,
 job jsonb NOT NULL,
 input_key text NOT NULL,
 playback_key text,
 result_key text,
 mode text NOT NULL DEFAULT 'full' CHECK (mode IN ('full','assessment')),
 status text NOT NULL CHECK(status IN ('queued','analyzing','assessing','complete','failed')),
 attempt integer NOT NULL DEFAULT 0 CHECK(attempt >= 0),
 retry_count integer NOT NULL DEFAULT 0,
 generation integer NOT NULL DEFAULT 1,
 lease_token uuid,
 lease_until timestamptz,
 available_at timestamptz NOT NULL DEFAULT now(),
 dispatch_after timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
 CHECK(job->>'id' = id),
 CHECK(job->>'status' = status)
);
CREATE INDEX IF NOT EXISTS analysis_jobs_owner ON analysis_jobs(owner_id,created_at DESC);
CREATE INDEX IF NOT EXISTS analysis_jobs_dispatch ON analysis_jobs(dispatch_after) WHERE status IN ('queued','analyzing','assessing');
CREATE INDEX IF NOT EXISTS analysis_jobs_expiration ON analysis_jobs(expires_at);
