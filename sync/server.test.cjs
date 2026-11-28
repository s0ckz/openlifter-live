const { test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createSyncServer, validateState } = require('./server.cjs');

function fixture() {
  return { versions: { stateVersion: '1', releaseVersion: '1.4' }, language: 'pt', meet: { name: 'Teste sintético', platformsOnDays: [1] }, lifting: {}, registration: { nextEntryId: 2, entries: [{ id: 1, name: 'Atleta de Teste', bodyweightKg: 62.5, age: 30, birthDate: '1996-01-01', notes: 'privado', memberId: 'privado', paid: true, instagram: 'privado', squatKg: [100, 110, 120, 0, 0], benchKg: [50, 0, 0, 0, 0], deadliftKg: [120, 0, 0, 0, 0], squatStatus: [1, -1, 0, 0, 0], benchStatus: [0, 0, 0, 0, 0], deadliftStatus: [0, 0, 0, 0, 0] }], lookup: { 999: 99 } } };
}
test('sanitizes administrative data and reconstructs lookup without changing attempts', () => {
  const clean = validateState(fixture());
  assert.deepEqual(clean.registration.lookup, { 1: 0 });
  assert.equal(clean.registration.entries[0].notes, '');
  assert.equal(clean.registration.entries[0].birthDate, '');
  assert.deepEqual(clean.registration.entries[0].squatStatus, [1, -1, 0, 0, 0]);
  const unknown = fixture(); unknown.registration.entries[0].secretFutureField = 'must not be published';
  assert.equal(validateState(unknown).registration.entries[0].secretFutureField, undefined);
});
test('rejects impossible statuses and duplicate athlete ids', () => {
  const state = fixture(); state.registration.entries[0].squatStatus[0] = 8;
  assert.throws(() => validateState(state));
  const duplicate = fixture(); duplicate.registration.entries.push(duplicate.registration.entries[0]);
  assert.throws(() => validateState(duplicate));
});
test('relay enforces separate publisher/viewer capabilities, order, persistence and reconnect', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'openlifter-sync-test-'));
  const keys = { publishToken: 'publisher-test-secret', viewToken: 'viewer-test-secret' };
  const server = createSyncServer({ directory, buildDir: directory, keys });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await fs.rm(directory, { recursive: true }); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const auth = token => ({ Authorization: 'Bearer ' + token });
  const put = (token, state, seq = 1, publisherId = 'main-publisher') => fetch(base + '/api/state', { method: 'PUT', headers: { ...auth(token), 'Content-Type': 'application/json' }, body: JSON.stringify({ state, sequence: seq, publisherId }) });
  assert.equal((await fetch(base + '/api/state')).status, 401);
  assert.equal((await fetch(base + '/api/state', { headers: auth(keys.viewToken) })).status, 204);
  assert.equal((await put(keys.viewToken, fixture())).status, 401);
  assert.equal((await put(keys.publishToken, fixture())).status, 200);
  const first = await fetch(base + '/api/state', { headers: auth(keys.viewToken) });
  const saved = await first.json();
  assert.equal(saved.revision, 1);
  assert.equal(saved.state.registration.entries[0].squatKg[1], 110);
  assert.equal((await fetch(base + '/api/state', { headers: { ...auth(keys.viewToken), 'If-None-Match': first.headers.get('etag') } })).status, 304);
  assert.equal((await put(keys.publishToken, fixture(), 1)).status, 409);
  assert.equal((await put(keys.publishToken, fixture(), 2, 'another-publisher')).status, 409);
  const update = fixture(); update.registration.entries[0].benchStatus[0] = 1;
  assert.equal((await put(keys.publishToken, update, 2)).status, 200);
  assert.equal((await put(keys.publishToken, update, 3)).status, 200);
  const persisted = JSON.parse(await fs.readFile(path.join(directory, 'state.json'), 'utf8'));
  assert.equal(persisted.revision, 2);
  assert.equal(persisted.state.registration.entries[0].benchStatus[0], 1);
  assert.equal((await fetch(base + '/api/links', { headers: auth(keys.viewToken) })).status, 401);
  assert.equal((await fetch(base + '/api/state', { headers: { ...auth(keys.viewToken), Origin: 'https://attacker.example' } })).status, 403);
  const preflight = await fetch(base + '/api/state', { method: 'OPTIONS', headers: { Origin: 'https://www.openlifter.com', 'Access-Control-Request-Method': 'PUT' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://www.openlifter.com');
  assert.equal((await fetch(base + '/sync/runtime/keys.json')).status, 404);
});
