const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const html = fs.readFileSync(path.join(__dirname, 'connect.html'), 'utf8');
const code = fs.readFileSync(path.join(__dirname, 'connect.js'), 'utf8');
const token = 'a'.repeat(64);
function page() { return new JSDOM(html, { url: 'https://score.example/connect#publish=' + token, runScripts: 'outside-only' }); }

test('operator link works immediately while the spectator-link request is still pending', () => {
  const dom = page();
  try {
    dom.window.fetch = () => new Promise(() => {});
    dom.window.eval(code);
    assert.equal(dom.window.document.getElementById('operator').href, 'https://score.example/#publish=' + token);
    assert.equal(dom.window.location.hash, '');
    assert.equal(dom.window.document.getElementById('viewer').hidden, true);
  } finally { dom.window.close(); }
});
test('a failed spectator-link request cannot make the operator button inert', async () => {
  const dom = page();
  try {
    dom.window.fetch = () => Promise.reject(new dom.window.TypeError('Failed to fetch'));
    dom.window.eval(code);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(dom.window.document.getElementById('operator').href, 'https://score.example/#publish=' + token);
    assert.match(dom.window.document.getElementById('message').textContent, /operador continua disponível/);
  } finally { dom.window.close(); }
});
test('blocked browser storage gives an explicit message instead of a silent empty button', () => {
  const dom = page();
  try {
    Object.defineProperty(dom.window, 'sessionStorage', { get() { throw new dom.window.DOMException('Blocked', 'SecurityError'); } });
    dom.window.eval(code);
    assert.match(dom.window.document.getElementById('message').textContent, /navegador bloqueou o armazenamento/);
    assert.equal(dom.window.document.getElementById('operator').href, 'https://score.example/#publish=' + token);
  } finally { dom.window.close(); }
});
