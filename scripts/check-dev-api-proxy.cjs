// Run: node scripts/check-dev-api-proxy.cjs (loopback mock only, no real email/API calls)
const assert = require('node:assert/strict');
const http = require('node:http');
const { createDevApiProxy } = require('./dev-api-proxy.cjs');
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const close = (server) => new Promise((resolve) => server.close(resolve));
(async () => {
  const backend = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      res.setHeader('Set-Cookie', [
        'pendingToken=test; Domain=api.example.test; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600',
        'other=value; Path=/; HttpOnly; Secure; SameSite=Strict',
      ]);
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ url: req.url, body, cookie: req.headers.cookie, origin: req.headers.origin }));
    });
  });
  await listen(backend);
  const app = http.createServer(createDevApiProxy(`http://127.0.0.1:${backend.address().port}`, (_req, res) => res.end('metro')));
  await listen(app);
  try {
    const root = `http://127.0.0.1:${app.address().port}`;
    const result = await fetch(`${root}/api/v1/auth/verify-otp?test=1`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'pendingToken=test', Origin: root },
      body: JSON.stringify({ otp: 'test-only' }),
    });
    assert.equal(result.status, 403);
    const cookies = result.headers.getSetCookie();
    assert.equal(cookies.length, 2);
    assert.match(cookies[0], /HttpOnly/);
    assert.match(cookies[0], /SameSite=Lax/);
    assert.match(cookies[0], /Max-Age=600/);
    assert.doesNotMatch(cookies[0], /Domain=|; Secure/i);
    const payload = await result.json();
    assert.equal(payload.cookie, 'pendingToken=test');
    assert.equal(payload.origin, undefined);
    assert.equal(payload.url, '/api/v1/auth/verify-otp?test=1');
    assert.equal(payload.body, JSON.stringify({ otp: 'test-only' }));
    assert.equal(await (await fetch(`${root}/index.bundle?platform=android`)).text(), 'metro');
    const blocked = await new Promise((resolve, reject) => {
      http.get(`${root}/api/test`, { headers: { Host: '192.168.1.10:5173' } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }).on('error', reject);
    });
    assert.equal(blocked, 403);
    console.log('PASS: body/status/cookies forwarded; local cookie flags retained; Metro native routes unaffected; LAN proxy denied.');
  } finally {
    await close(app);
    await close(backend);
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
