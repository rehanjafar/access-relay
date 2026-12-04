import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const data = await mkdtemp(join(tmpdir(), 'rehearsal-'));
const env = { ...process.env, HOST: '127.0.0.1', PORT: '0', DATA_DIR: data };
for (const key of Object.keys(env)) {
  if (/^(ALTER_|COORDINATOR_TOKEN$|EXPECTED_PARROT_|WINDOW_RUN_TOKEN$|TRACEROOT_|EDSL_)/.test(key)) delete env[key];
}
const server = spawn(process.execPath, ['server.mjs'], { cwd: root, env, stdio: ['ignore', 'pipe', 'inherit'] });
const lines = createInterface({ input: server.stdout });
let deadline;
try {
  const [line] = await Promise.race([
    once(lines, 'line'),
    once(server, 'exit').then(([code]) => { throw Error(`Server exited (${code})`); }),
    new Promise((_, reject) => { deadline = setTimeout(() => reject(Error('Timed out waiting for server')), 5000); })
  ]);
  const port = line.match(/port: (\d+)/)?.[1];
  assert.ok(port, line);
  const base = 'http://127.0.0.1:' + port;
  const get = path => fetch(base + path, { signal: AbortSignal.timeout(5000) });
  const post = (path, body, headers = {}) => fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body), signal: AbortSignal.timeout(5000)
  });
  const page = await get('/');
  assert.equal(page.status, 200, 'Build dist first');
  const html = await page.text();
  const script = html.match(/<script[^>]*src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(script, 'Served HTML should reference the compiled entry point');
  assert.equal((await get(script)).status, 200);
  const read = async () => (await get('/api/state')).json();
  assert.equal((await read()).publicRoute.name, 'North concourse');
  const incident = await post('/api/report', { route: 'north', description: 'Fictional elevator out of service' });
  assert.equal(incident.status, 201);
  const stored = await read();
  assert.equal(stored.publicRoute, null);
  const replacement = { route: 'east', revision: stored.revision, checked: true };
  assert.equal((await post('/api/publish', replacement, { 'x-demo-role': 'volunteer' })).status, 403);
  assert.equal((await post('/api/publish', replacement, { 'x-demo-role': 'coordinator' })).status, 200);
  assert.equal((await read()).publicRoute.name, 'East gallery');
  console.log('Built site and local HTTP rehearsal passed.');
} finally {
  clearTimeout(deadline);
  lines.close();
  if (server.exitCode === null && server.signalCode === null) {
    const closed = once(server, 'close');
    server.kill();
    await closed;
  }
  await rm(data, { recursive: true, force: true });
}
