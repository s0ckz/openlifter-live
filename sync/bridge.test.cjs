const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { webcrypto, randomUUID } = require('node:crypto');
const { validateState, samePublicState } = require('../src/validation/publicMeet.js');
const fixture = require('./fixture.cjs');

async function exercise(local, remote) {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://score.example/', runScripts: 'outside-only' });
  const window = dom.window;
  Object.defineProperty(window, 'crypto', { configurable: true, value: { randomUUID, subtle: webcrypto.subtle } });
  const script = window.document.createElement('script');
  script.src = 'https://score.example/bridge.js#publish=' + 'a'.repeat(64);
  window.document.body.appendChild(script);
  Object.defineProperty(window.document, 'currentScript', { configurable: true, value: script });
  window.__openlifterReadState = () => validateState(local);
  window.__openlifterMatchesState = samePublicState;
  const puts = [];
  window.fetch = async (url, options = {}) => {
    if (url.endsWith('/api/links')) return Response.json({ viewToken: 'b'.repeat(64) });
    if (options.method === 'PUT') {
      puts.push(JSON.parse(options.body));
      return Response.json({ accepted: true, revision: 7 });
    }
    return Response.json({ revision: 7, state: validateState(remote) });
  };
  window.eval(fs.readFileSync(path.join(__dirname, 'bridge.js'), 'utf8'));
  await new Promise(resolve => setTimeout(resolve, 40));
  return { window, puts, close: () => dom.window.close() };
}

test('reopening an old persisted meet never overwrites newer confirmed results', async () => {
  const local = fixture(), remote = fixture();
  remote.registration.entries[0].squatKg[0] = 105;
  const run = await exercise(local, remote);
  try {
    assert.equal(run.puts.length, 0);
    assert.match(run.window.document.body.textContent, /cópia local diverge/);
    assert.equal(local.registration.entries[0].squatKg[0], 100);
  } finally { run.close(); }
});

test('an aligned operator publishes only against the confirmed remote revision', async () => {
  const state = fixture();
  const run = await exercise(state, state);
  try {
    assert.equal(run.puts.length, 1);
    assert.equal(run.puts[0].expectedRevision, 7);
    assert.equal(run.puts[0].state.registration.entries[0].notes, '');
    assert.equal(run.puts[0].state.registration.entries[0].squatKg[0], 100);
  } finally { run.close(); }
});
