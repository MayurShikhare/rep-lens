import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type {Server} from 'node:http';
import {canAccessOwnedResource, createAuthentication, createLocalAuthentication, getIdentity, requireAdmin, validateAuthenticationConfig} from '../server/auth.js';

const config = {secretKey: 'sk_test_not-a-real-key', publishableKey: `pk_test_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`, authorizedParties: ['https://replens.example']};
async function withServer(app: express.Express, run: (url: string) => Promise<void>) {
  const server: Server = await new Promise(resolve => {const server = app.listen(0, '127.0.0.1', () => resolve(server));});
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {await run(`http://127.0.0.1:${address.port}`);}
  finally {await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));}
}

test('owners can access their resources; other users and admins cannot', () => {
  for (const isAdmin of [false, true]) {
    assert.equal(canAccessOwnedResource({userId: 'user_a', isAdmin}, 'user_a'), true);
    assert.equal(canAccessOwnedResource({userId: 'user_a', isAdmin}, 'user_b'), false);
    assert.equal(canAccessOwnedResource({userId: 'user_a', isAdmin}, undefined), false);
    assert.equal(canAccessOwnedResource({userId: 'user_a', isAdmin}, null), false);
    assert.equal(canAccessOwnedResource({userId: '', isAdmin}, ''), false);
  }
});

test('Clerk configuration fails closed without keys or exact trusted origins', () => {
  assert.doesNotThrow(() => validateAuthenticationConfig(config));
  for (const invalid of [
    {...config, secretKey: ''}, {...config, publishableKey: ''}, {...config, authorizedParties: []},
    ...['*', 'https://*.example.com', 'https://example.com/path', 'https://example.com/', 'http://example.com', 'https://user:pass@example.com'].map(origin => ({...config, authorizedParties: [origin]})),
  ]) assert.throws(() => validateAuthenticationConfig(invalid));
  assert.doesNotThrow(() => validateAuthenticationConfig({...config, authorizedParties: ['http://127.0.0.1:5173']}));
});

test('API refuses missing, cookie-only, query, and malformed bearer credentials', async () => {
  const app = express();
  app.use(...createAuthentication(config));
  app.get('/private', (_req, res) => res.json({private: true}));
  await withServer(app, async url => {
    for (const headers of [{}, {cookie: '__session=untrusted'}, {authorization: 'Basic abc'}, {authorization: 'Bearer a b'}]) {
      const res = await fetch(`${url}/private?token=untrusted`, {headers: headers as Record<string,string>});
      assert.equal(res.status, 401);
      assert.match((await res.json()).error, /Sign in/);
    }
  });
});

test('local mode requires explicit development environment and loopback bind', () => {
  for (const nodeEnv of [undefined, 'production', 'test']) assert.throws(() => createLocalAuthentication({nodeEnv, host: '127.0.0.1'}));
  assert.throws(() => createLocalAuthentication({nodeEnv: 'development', host: '0.0.0.0'}));
  assert.doesNotThrow(() => createLocalAuthentication({nodeEnv: 'development', host: '127.0.0.1'}));
});

test('local mode rejects non-loopback peers even when the listener is configured correctly', () => {
  const [middleware] = createLocalAuthentication({nodeEnv: 'development', host: '127.0.0.1'});
  let status: number | undefined;
  let proceeded = false;
  const res = {status(value: number) {status = value; return this;}, json() {return this;}};
  middleware({socket: {remoteAddress: '203.0.113.2'}} as any, res as any, () => {proceeded = true;});
  assert.equal(status, 403); assert.equal(proceeded, false);
});

test('local identity is stable and never receives admin access', async () => {
  const app = express();
  app.use(...createLocalAuthentication({nodeEnv: 'development', host: '127.0.0.1'}));
  app.get('/identity', (_req, res) => res.json(getIdentity(res)));
  app.get('/admin', requireAdmin, (_req, res) => res.json({ok: true}));
  await withServer(app, async url => {
    assert.deepEqual(await (await fetch(`${url}/identity`)).json(), {userId: 'local-development', isAdmin: false});
    assert.equal((await fetch(`${url}/admin`)).status, 403);
  });
});

test('a missing middleware identity is an integration error', () => {
  assert.throws(() => getIdentity({locals: {}} as any), /Authentication middleware/);
});
