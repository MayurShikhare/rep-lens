import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ApiError, createApiClient} from '../src/api.ts';

test('API uses fresh bearer tokens and leaves multipart content type to the browser', async () => {
  const original = globalThis.fetch;
  const requests: {url: string; options?: RequestInit}[] = [];
  globalThis.fetch = async (url, options) => {
    requests.push({url: String(url), options});
    return Response.json({id: 'job'});
  };
  try {
    let count = 0;
    const api = createApiClient('https://api.example.test/', async () => `token-${++count}`);
    const body = new FormData(); body.append('video', new Blob(['video']), 'clip.mp4');
    await api.json('/api/jobs', {method: 'POST', body});
    await api.json('/api/jobs/job');
    assert.equal(requests[0].url, 'https://api.example.test/api/jobs');
    assert.equal(new Headers(requests[0].options?.headers).get('authorization'), 'Bearer token-1');
    assert.equal(new Headers(requests[1].options?.headers).get('authorization'), 'Bearer token-2');
    assert.equal(new Headers(requests[0].options?.headers).get('content-type'), null);
    assert.equal(requests[0].options?.credentials, 'omit');
    assert.equal(requests[0].options?.cache, 'no-store');
  } finally { globalThis.fetch = original; }
});

test('missing session fails before sending and API paths cannot target other hosts', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('must not send'); };
  try {
    const api = createApiClient('', async () => null);
    await assert.rejects(api.json('/api/jobs'), (e: unknown) => e instanceof ApiError && e.status === 401);
    await assert.rejects(api.json('https://elsewhere.test/api/jobs'), /Invalid API path/);
    assert.throws(() => createApiClient('https://api.test/api', async () => null), /origin/);
  } finally { globalThis.fetch = original; }
});

test('HTTP auth failures and HTML misrouting produce usable errors', async () => {
  const original = globalThis.fetch;
  try {
    const api = createApiClient('', async () => 'token');
    globalThis.fetch = async () => new Response('Forbidden', {status: 403});
    await assert.rejects(api.blob('/api/source'), (e: unknown) => e instanceof ApiError && e.status === 403);
    globalThis.fetch = async () => new Response('<html></html>', {headers: {'content-type': 'text/html'}});
    await assert.rejects(api.json('/api/jobs/job'), /unexpected response/);
  } finally { globalThis.fetch = original; }
});

test('explicit local development permits no bearer token', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    assert.equal(new Headers(options?.headers).has('authorization'), false);
    return Response.json({ok: true});
  };
  try { await createApiClient('', async () => null, true).json('/api/health'); }
  finally { globalThis.fetch = original; }
});
