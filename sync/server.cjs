// OpenLifter Internet Relay. AGPL-3.0-or-later. Node.js 20+; no dependencies.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');

const equal = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(a || '').digest(), crypto.createHash('sha256').update(b || '').digest());
const allowedOrigins = new Set(['https://www.openlifter.com', 'https://openlifter.com']);
const maxBody = 3 * 1024 * 1024;

function validateState(state) {
  if (!state || typeof state !== 'object' || !state.versions || !state.meet || !state.lifting || !state.registration)
    throw new Error('Estado do OpenLifter incompleto.');
  if (typeof state.meet.name !== 'string' || !Array.isArray(state.meet.platformsOnDays)
      || !Array.isArray(state.registration.entries) || state.registration.entries.length > 5000)
    throw new Error('Formato do campeonato inválido.');
  const ids = new Set();
  const entries = state.registration.entries.map(entry => {
    if (!Number.isSafeInteger(entry.id) || ids.has(entry.id) || typeof entry.name !== 'string' || entry.name.length > 300)
      throw new Error('Atleta inválido ou ID duplicado.');
    ids.add(entry.id);
    for (const field of ['squatKg', 'benchKg', 'deadliftKg'])
      if (!Array.isArray(entry[field]) || entry[field].length !== 5 || entry[field].some(v => typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 2000))
        throw new Error('Pedidas inválidas.');
    for (const field of ['squatStatus', 'benchStatus', 'deadliftStatus'])
      if (!Array.isArray(entry[field]) || entry[field].length !== 5 || entry[field].some(v => ![-1, 0, 1].includes(v)))
        throw new Error('Validade de tentativa inválida.');
    if (!Number.isFinite(entry.bodyweightKg) || entry.bodyweightKg < 0 || entry.bodyweightKg > 1000)
      throw new Error('Peso corporal inválido.');
    // Never publish administrative registration data.
    const publicEntry = {};
    for (const key of ['id', 'day', 'platform', 'flight', 'name', 'sex', 'age', 'country', 'state', 'intendedWeightClassKg', 'equipment', 'divisions', 'events', 'lot', 'team', 'guest', 'bodyweightKg', 'squatRackInfo', 'benchRackInfo', 'squatKg', 'benchKg', 'deadliftKg', 'squatStatus', 'benchStatus', 'deadliftStatus'])
      if (entry[key] !== undefined) publicEntry[key] = entry[key];
    return { ...publicEntry, birthDate: '', notes: '', memberId: '', paid: false, instagram: '' };
  });
  const lookup = {};
  entries.forEach((entry, index) => { lookup[entry.id] = index; });
  return {
    versions: state.versions,
    language: 'pt',
    meet: state.meet,
    lifting: state.lifting,
    registration: { nextEntryId: state.registration.nextEntryId, entries, lookup },
  };
}

function createSyncServer({ directory, buildDir, keys }) {
  fs.mkdirSync(directory, { recursive: true });
  const snapshotPath = path.join(directory, 'state.json');
  let current = null, publisher = null, sequence = 0, chain = Promise.resolve();
  if (fs.existsSync(snapshotPath)) current = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
  function json(res, code, body, extra = {}) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...extra });
    res.end(JSON.stringify(body));
  }
  async function readBody(req) {
    if (Number(req.headers['content-length']) > maxBody) { const error = new Error('Corpo grande demais.'); error.status = 413; throw error; }
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > maxBody) { const error = new Error('Corpo grande demais.'); error.status = 413; throw error; }
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  return http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const origin = req.headers.origin;
    const ownOrigin = `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}`;
    if (origin && origin !== ownOrigin && !allowedOrigins.has(origin)) return json(res, 403, { error: 'Origem não autorizada.' });
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, If-None-Match');
      res.setHeader('Access-Control-Expose-Headers', 'ETag, X-Publisher-Seen');
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    const url = new URL(req.url, 'http://localhost');
    const auth = req.headers.authorization || '';
    const canPublish = equal(auth, `Bearer ${keys.publishToken}`);
    const canView = canPublish || equal(auth, `Bearer ${keys.viewToken}`);
    try {
      if (url.pathname === '/health' && req.method === 'GET') return json(res, 200, { status: 'ready' });
      if (url.pathname === '/api/links' && req.method === 'GET') {
        if (!canPublish) return json(res, 401, { error: 'Não autorizado.' });
        return json(res, 200, { viewToken: keys.viewToken });
      }
      if (url.pathname === '/api/state') {
        if (req.method === 'GET') {
          if (!canView) return json(res, 401, { error: 'Não autorizado.' });
          if (!current) { res.writeHead(204); return res.end(); }
          const headers = { ETag: `"${current.revision}"`, 'X-Publisher-Seen': current.receivedAtUtc };
          if (req.headers['if-none-match'] === headers.ETag) { res.writeHead(304, headers); return res.end(); }
          return json(res, 200, current, headers);
        }
        if (req.method !== 'PUT') return json(res, 405, { error: 'Método não permitido.' });
        if (!canPublish) return json(res, 401, { error: 'Somente o transmissor pode atualizar.' });
        if (!(req.headers['content-type'] || '').startsWith('application/json')) return json(res, 415, { error: 'JSON necessário.' });
        const body = await readBody(req);
        if (typeof body.publisherId !== 'string' || body.publisherId.length < 10 || body.publisherId.length > 100 || !Number.isSafeInteger(body.sequence) || body.sequence < 1)
          return json(res, 400, { error: 'Sequência do transmissor inválida.' });
        const clean = validateState(body.state);
        // Serialize persistence and ownership decisions to reject racing writers safely.
        const task = chain.then(async () => {
          const now = Date.now();
          if (publisher && publisher !== body.publisherId && now - Date.parse(current.receivedAtUtc) < 45_000)
            return json(res, 409, { error: 'Outro transmissor está ativo.' });
          if (publisher === body.publisherId && body.sequence <= sequence)
            return json(res, 409, { error: 'Atualização fora de ordem.' });
          const hash = crypto.createHash('sha256').update(JSON.stringify(clean)).digest('hex');
          const changed = !current || current.hash !== hash;
          const next = { revision: (current?.revision || 0) + (changed ? 1 : 0), hash, receivedAtUtc: new Date(now).toISOString(), state: clean };
          const temporary = snapshotPath + '.tmp';
          await fsp.writeFile(temporary, JSON.stringify(next), { mode: 0o600 });
          await fsp.rename(temporary, snapshotPath);
          current = next; publisher = body.publisherId; sequence = body.sequence;
          return json(res, 200, { accepted: true, revision: current.revision });
        });
        chain = task.catch(() => {});
        return await task;
      }
      if (url.pathname.startsWith('/api/')) return json(res, 404, { error: 'Não encontrado.' });
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Método não permitido.' });
      let target;
      if (url.pathname === '/connect') target = path.join(__dirname, 'connect.html');
      else if (url.pathname === '/bridge.js') target = path.join(__dirname, 'bridge.js');
      else if (url.pathname === '/source.zip') target = path.join(__dirname, 'source.zip');
      else {
        const requested = path.resolve(buildDir, '.' + decodeURIComponent(url.pathname));
        if (!requested.startsWith(path.resolve(buildDir) + path.sep)) {
          if (url.pathname !== '/') return json(res, 404, { error: 'Não encontrado.' });
        }
        target = requested.startsWith(path.resolve(buildDir) + path.sep) && fs.existsSync(requested) && fs.statSync(requested).isFile()
          ? requested : path.join(buildDir, 'index.html');
      }
      if (!fs.existsSync(target)) return json(res, 404, { error: 'Arquivo indisponível.' });
      const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png', '.zip': 'application/zip' };
      const stat = await fsp.stat(target);
      res.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream', 'Content-Length': stat.size });
      if (req.method === 'HEAD') return res.end();
      const stream = fs.createReadStream(target);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    } catch (error) {
      if (!res.headersSent) json(res, error.status || (error instanceof SyntaxError || /inválid|incompleto|duplicado/.test(error.message) ? 400 : 500), { error: error.status === 413 ? 'Corpo grande demais.' : 'Não foi possível processar a atualização.' });
      else res.destroy();
    }
  });
}

if (require.main === module) {
  const directory = path.resolve(process.env.OPENLIFTER_DATA_DIR || path.join(__dirname, 'runtime'));
  fs.mkdirSync(directory, { recursive: true });
  const keysPath = path.join(directory, 'keys.json');
  if (!fs.existsSync(keysPath)) fs.writeFileSync(keysPath, JSON.stringify({ publishToken: crypto.randomBytes(32).toString('hex'), viewToken: crypto.randomBytes(32).toString('hex') }), { mode: 0o600 });
  const keys = JSON.parse(fs.readFileSync(keysPath, 'utf8'));
  createSyncServer({ directory, buildDir: path.join(__dirname, '..', 'build'), keys })
    .listen(Number(process.env.PORT || 18464), process.env.HOST || '127.0.0.1', () => console.log('OpenLifter relay ready. Tokens stay in sync/runtime/keys.json.'));
}
module.exports = { createSyncServer, validateState };
