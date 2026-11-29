const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { webcrypto, randomUUID } = require('node:crypto');
const { validateState, samePublicState } = require('../src/validation/publicMeet.js');
const fixture = require('./fixture.cjs');

async function exercise(local, remote, options = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://score.example/', runScripts: 'outside-only' });
  const window = dom.window;
  Object.defineProperty(window, 'crypto', { configurable: true, value: { randomUUID, subtle: webcrypto.subtle } });
  const script = window.document.createElement('script');
  script.src = 'https://score.example/bridge.js#publish=' + 'a'.repeat(64);
  window.document.body.appendChild(script);
  Object.defineProperty(window.document, 'currentScript', { configurable: true, value: script });
  window.__openlifterReadState = () => validateState(local);
  window.__openlifterBackupState = () => local;
  window.__openlifterMatchesState = samePublicState;
  const puts = [], replacements = [], downloads = [];
  let replacementFailures = options.replacementFailures || 0;
  window.confirm = () => options.confirm !== false;
  window.Blob = Blob;
  window.URL.createObjectURL = blob => { downloads.push(blob); return 'blob:backup'; };
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function() {};
  window.fetch = async (url, options = {}) => {
    if (url.endsWith('/api/links')) return Response.json({ viewToken: 'b'.repeat(64) });
    if (options.method === 'PUT') {
      puts.push(JSON.parse(options.body));
      return Response.json({ accepted: true, revision: 7 });
    }
    if (url.endsWith('/api/replace')) {
      assert.equal(downloads.length, 1, 'backup download starts before a replacement is sent');
      replacements.push(JSON.parse(options.body));
      if (replacementFailures-- > 0) throw new TypeError('Response lost');
      return Response.json({ accepted: true, revision: 8 });
    }
    return Response.json({ revision: 7, state: validateState(remote) });
  };
  window.eval(fs.readFileSync(path.join(__dirname, 'bridge.js'), 'utf8'));
  await new Promise(resolve => setTimeout(resolve, 40));
  return { window, puts, replacements, downloads, close: () => dom.window.close() };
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

test('explicit recovery preserves a full local backup and publishes the edited public state', async () => {
  const local = fixture(), remote = fixture();
  local.registration.entries[0].squatKg[0] = 115;
  local.registration.entries[0].notes = 'private local registration';
  const run = await exercise(local, remote);
  try {
    const button = [...run.window.document.querySelectorAll('button')].find(b => b.textContent === 'Publicar dados deste PC');
    assert.equal(button.style.display, 'inline-block');
    assert.equal(run.replacements.length, 0);
    await button.onclick();
    assert.equal(run.replacements.length, 1);
    assert.equal(run.replacements[0].expectedRevision, 7);
    assert.equal(run.replacements[0].confirmation, 'REPLACE_WITH_THIS_PC');
    assert.equal(run.replacements[0].state.registration.entries[0].squatKg[0], 115);
    assert.equal(run.replacements[0].state.registration.entries[0].notes, '');
    assert.equal(JSON.parse(await run.downloads[0].text()).registration.entries[0].notes, 'private local registration');
    assert.equal(JSON.parse(run.window.localStorage.getItem('openlifter-recovery-local-backup')).registration.entries[0].squatKg[0], 115);
    assert.equal(JSON.parse(run.window.localStorage.getItem('openlifter-remote-backup-revision-7')).revision, 7);
    assert.equal(run.window.localStorage.getItem('openlifter-pending-replacement'), null);
    assert.match(run.window.document.body.textContent, /Transmissão retomada/);
  } finally { run.close(); }
});

test('canceling recovery leaves remote and local data untouched', async () => {
  const local = fixture(), remote = fixture();
  local.registration.entries[0].squatKg[0] = 115;
  const run = await exercise(local, remote, { confirm: false });
  try {
    await [...run.window.document.querySelectorAll('button')].find(b => b.textContent === 'Publicar dados deste PC').onclick();
    assert.equal(run.replacements.length, 0);
    assert.equal(run.downloads.length, 0);
    assert.equal(local.registration.entries[0].squatKg[0], 115);
  } finally { run.close(); }
});

test('a backup storage failure prevents remote replacement', async () => {
  const local = fixture(), remote = fixture();
  local.registration.entries[0].squatKg[0] = 115;
  const run = await exercise(local, remote);
  try {
    run.window.Storage.prototype.setItem = () => { throw new Error('Quota exceeded'); };
    await [...run.window.document.querySelectorAll('button')].find(b => b.textContent === 'Publicar dados deste PC').onclick();
    assert.equal(run.replacements.length, 0);
    assert.equal(run.downloads.length, 0);
    assert.equal(local.registration.entries[0].squatKg[0], 115);
  } finally { run.close(); }
});

test('lost replacement response retains the owner request and original remote backup', async () => {
  const local = fixture(), remote = fixture();
  local.registration.entries[0].squatKg[0] = 115;
  const run = await exercise(local, remote, { replacementFailures: 1 });
  try {
    const button = [...run.window.document.querySelectorAll('button')].find(b => b.textContent === 'Publicar dados deste PC');
    await button.onclick();
    assert.equal(run.replacements.length, 1);
    const pending = JSON.parse(run.window.localStorage.getItem('openlifter-pending-replacement'));
    const originalBackup = run.window.localStorage.getItem('openlifter-remote-backup-revision-7');
    assert.equal(pending.publisherId, run.replacements[0].publisherId);
    await button.onclick();
    assert.equal(run.replacements.length, 2);
    assert.deepEqual(run.replacements[1], { ...pending, acknowledgeOnly: true });
    assert.equal(run.downloads.length, 1, 'acknowledging a lost response does not replace the backup');
    assert.equal(run.window.localStorage.getItem('openlifter-remote-backup-revision-7'), originalBackup);
    assert.equal(run.window.localStorage.getItem('openlifter-pending-replacement'), null);
    assert.equal(run.window.localStorage.getItem('openlifter-publisher-id'), pending.publisherId);
  } finally { run.close(); }
});
