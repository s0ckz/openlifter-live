// Cloudflare Worker adapter; all write authorization is enforced server-side.
// AGPL-3.0-or-later. Static assets and shared validation are inserted at build.
/*VALIDATION*/
const assets = /*ASSETS*/ {};
const sourceUrl = /*SOURCE_URL*/ 'https://github.com/s0ckz/openlifter-live';
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const sha = async text => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), byte => byte.toString(16).padStart(2, '0')).join('');
async function authorized(actual, expected) {
  if (!expected || expected.length < 32) return false;
  const left = await sha(actual || ''), right = await sha('Bearer ' + expected);
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}
async function readJson(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Body required');
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 3 * 1024 * 1024) { await reader.cancel(); const error = new Error('Body too large'); error.status = 413; throw error; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes));
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = new Headers({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' });
    headers.set('Content-Security-Policy', "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
    const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: new Headers([...headers, ['Content-Type', 'application/json; charset=utf-8']]) });
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return json({ error: 'Origem não autorizada.' }, 403);
    if (origin) {
      headers.set('Access-Control-Allow-Origin', origin);
      headers.set('Vary', 'Origin');
      headers.set('Access-Control-Allow-Methods', 'GET, PUT, POST, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, If-None-Match');
      headers.set('Access-Control-Expose-Headers', 'ETag, X-Publisher-Seen');
    }
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try {
      if (url.pathname === '/health') return json({ status: 'ready' });
      const publisher = await authorized(request.headers.get('Authorization'), env.PUBLISH_TOKEN);
      if (url.pathname === '/api/links') return publisher ? json({ viewToken: env.VIEW_TOKEN }) : json({ error: 'Não autorizado.' }, 401);
      if (url.pathname === '/api/scoresheet-reference') {
        if (!publisher && !(await authorized(request.headers.get('Authorization'), env.VIEW_TOKEN))) return json({ error: 'Não autorizado.' }, 401);
        if (request.method !== 'GET') return json({ error: 'Método não permitido.' }, 405);
        if (!env.SCORESHEET_REFERENCE_GZIP) return json(null);
        const bytes = Uint8Array.from(atob(env.SCORESHEET_REFERENCE_GZIP), c => c.charCodeAt(0));
        const reference = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
        return json(reference);
      }
      if (url.pathname === '/api/replace' && request.method === 'POST') {
        if (!publisher) return json({ error: 'Somente o operador pode publicar.' }, 401);
        const body = await readJson(request);
        if (body.confirmation !== 'REPLACE_WITH_THIS_PC' || typeof body.publisherId !== 'string' || body.publisherId.length < 10 || body.publisherId.length > 100 || !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 1) return json({ error: 'Confirmação ou revisão inválida.' }, 400);
        const clean = validateState(body.state);
        if (!clean.registration.entries.length) return json({ error: 'Carregue a competição antes de publicar.' }, 400);
        const stateJson = JSON.stringify(clean), hash = await sha(stateJson), now = Date.now();
        if (new TextEncoder().encode(stateJson).byteLength > 1_800_000) return json({ error: 'Campeonato grande demais para o placar online; salve seu arquivo local.' }, 413);
        const existing = await env.DB.prepare('SELECT revision, hash, state_json, publisher_id, sequence FROM live_snapshot WHERE id = 1').first();
        // An identical retry can acknowledge a committed recovery whose response was lost.
        // It never rewrites data, extends the lease, or changes the revision.
        if (existing && existing.publisher_id === body.publisherId && existing.revision === body.expectedRevision + 1 && existing.sequence === 0 && existing.hash === hash) return json({ accepted: true, revision: existing.revision });
        if (body.acknowledgeOnly === true) return json({ error: 'O envio anterior não corresponde ao estado salvo. Confira os dados atuais antes de publicar.' }, 409);
        if (!existing || existing.revision !== body.expectedRevision) return json({ error: 'O placar mudou. Confira novamente antes de publicar.' }, 409);
        const previous = JSON.parse(existing.state_json);
        if (clean.meet.name !== previous.meet.name || clean.meet.date !== previous.meet.date) return json({ error: 'Este arquivo pertence a outro campeonato ou data. Nenhum dado foi substituído.' }, 409);
        // Explicit recovery only: keep CAS and reject takeover of an active operator.
        const saved = await env.DB.prepare(`UPDATE live_snapshot SET revision = revision + 1, hash = ?, state_json = ?, publisher_id = ?, sequence = 0, last_seen = ?
          WHERE id = 1 AND revision = ? AND hash = ? AND last_seen < ? RETURNING revision`)
          .bind(hash, stateJson, body.publisherId, now, body.expectedRevision, existing.hash, now - 45_000).first();
        return saved ? json({ accepted: true, revision: saved.revision }) : json({ error: 'Outro operador enviou dados recentemente. Pare a transmissão anterior e aguarde 45 segundos.' }, 409);
      }
      if (url.pathname === '/api/claim' && request.method === 'POST') {
        if (!publisher) return json({ error: 'Não autorizado.' }, 401);
        const body = await readJson(request);
        if (typeof body.publisherId !== 'string' || body.publisherId.length < 10 || body.publisherId.length > 100 || !Number.isSafeInteger(body.expectedRevision)) return json({ error: 'Dados inválidos.' }, 400);
        const existing = await env.DB.prepare('SELECT hash, state_json FROM live_snapshot WHERE id = 1 AND revision = ?').bind(body.expectedRevision).first();
        if (!existing || !samePublicState(body.state, JSON.parse(existing.state_json))) return json({ error: 'O backup diverge do placar. Preserve seu arquivo e reconcilie os dados antes de assumir.' }, 409);
        const hash = existing.hash;
        const claimed = await env.DB.prepare(`UPDATE live_snapshot SET publisher_id = ?, sequence = 0, last_seen = ?
          WHERE id = 1 AND revision = ? AND hash = ? AND last_seen < ? AND publisher_id <> ? RETURNING revision`)
          .bind(body.publisherId, Date.now(), body.expectedRevision, hash, Date.now() - 45_000, body.publisherId).first();
        return claimed ? json({ accepted: true }) : json({ error: 'O operador anterior ainda está ativo ou o backup diverge do placar. Preserve seu arquivo e carregue o backup atualizado.' }, 409);
      }
      if (url.pathname === '/api/state') {
        if (request.method === 'GET') {
          if (!publisher && !(await authorized(request.headers.get('Authorization'), env.VIEW_TOKEN))) return json({ error: 'Não autorizado.' }, 401);
          const row = await env.DB.prepare('SELECT revision, hash, last_seen FROM live_snapshot WHERE id = 1').first();
          if (!row) return new Response(null, { status: 204, headers });
          headers.set('ETag', '"' + row.revision + '"');
          headers.set('X-Publisher-Seen', new Date(row.last_seen).toISOString());
          if (request.headers.get('If-None-Match') === headers.get('ETag')) return new Response(null, { status: 304, headers });
          const payload = await env.DB.prepare('SELECT state_json FROM live_snapshot WHERE id = 1 AND revision = ?').bind(row.revision).first();
          if (!payload) return json({ error: 'Placar atualizado durante a consulta; tente novamente.' }, 409);
          return json({ revision: row.revision, hash: row.hash, receivedAtUtc: new Date(row.last_seen).toISOString(), state: JSON.parse(payload.state_json) });
        }
        if (request.method !== 'PUT') return json({ error: 'Método não permitido.' }, 405);
        if (!publisher) return json({ error: 'Somente o operador pode publicar.' }, 401);
        if (!request.headers.get('Content-Type')?.startsWith('application/json')) return json({ error: 'JSON necessário.' }, 415);
        const body = await readJson(request);
        if (typeof body.publisherId !== 'string' || body.publisherId.length < 10 || body.publisherId.length > 100 || !Number.isSafeInteger(body.sequence) || body.sequence < 1 || !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 0) return json({ error: 'Sequência ou revisão inválida.' }, 400);
        const clean = validateState(body.state);
        if (clean.registration.entries.length === 0) return json({ error: 'Carregue a competição antes de transmitir.' }, 400);
        const stateJson = JSON.stringify(clean), hash = await sha(stateJson), now = Date.now();
        if (new TextEncoder().encode(stateJson).byteLength > 1_800_000) return json({ error: 'Campeonato grande demais para o placar online; salve seu arquivo local.' }, 413);
        // This single conditional UPSERT arbitrates ownership and sequence atomically in D1.
        const saved = await env.DB.prepare(`INSERT INTO live_snapshot (id, revision, hash, state_json, publisher_id, sequence, last_seen)
          SELECT 1, 1, ?, ?, ?, ?, ? WHERE ? = 0 OR EXISTS (SELECT 1 FROM live_snapshot WHERE id = 1)
          ON CONFLICT(id) DO UPDATE SET
            revision = live_snapshot.revision + CASE WHEN live_snapshot.hash <> excluded.hash THEN 1 ELSE 0 END,
            hash = excluded.hash, state_json = excluded.state_json, publisher_id = excluded.publisher_id,
            sequence = excluded.sequence, last_seen = excluded.last_seen
          WHERE live_snapshot.publisher_id = excluded.publisher_id AND live_snapshot.sequence < excluded.sequence AND live_snapshot.revision = ?
          RETURNING revision`).bind(hash, stateJson, body.publisherId, body.sequence, now, body.expectedRevision, body.expectedRevision).first();
        return saved ? json({ accepted: true, revision: saved.revision }) : json({ error: 'Outro operador está transmitindo ou a atualização está fora de ordem.' }, 409);
      }
      if (url.pathname.startsWith('/api/')) return json({ error: 'Não encontrado.' }, 404);
      if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'Método não permitido.' }, 405);
      if (url.pathname === '/source.zip') return Response.redirect(sourceUrl, 302);
      const name = url.pathname === '/connect' ? '/connect.html' : url.pathname;
      const asset = assets[name] || (!name.includes('.') ? assets['/index.html'] : null);
      if (!asset) return json({ error: 'Não encontrado.' }, 404);
      const extension = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '.html';
      headers.set('Content-Type', mime[extension] || 'application/octet-stream');
      const binary = atob(asset);
      const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
      return new Response(request.method === 'HEAD' ? null : bytes, { headers });
    } catch (error) {
      // No payloads, tokens or private meet state are written to logs.
      const invalid = /inválid|incompleto|duplicado|Body|JSON|Unexpected/.test(error.message);
      return json({ error: error.status === 413 ? 'Campeonato grande demais para o placar online; salve seu arquivo local.' : invalid ? 'Dados de competição inválidos.' : 'Falha de armazenamento; a competição local foi preservada.' }, error.status === 413 ? 413 : invalid ? 400 : 503);
    }
  }
};
