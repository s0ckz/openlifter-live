import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!fs.existsSync(path.join(project, 'build/index.html')) || !fs.existsSync(path.join(project, 'build/static/js'))) {
  throw new Error('Complete the React production build before packaging the Worker.');
}
const assets = {};
function collect(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) collect(file);
    else if (!file.endsWith('.map')) assets['/' + path.relative(path.join(project, 'build'), file).replaceAll('\\', '/')] = fs.readFileSync(file).toString('base64');
  }
}
collect(path.join(project, 'build'));
for (const file of ['bridge.js', 'connect.html', 'connect.js']) assets['/' + file] = fs.readFileSync(path.join(project, 'sync', file)).toString('base64');
const validation = fs.readFileSync(path.join(project, 'src/validation/publicMeet.js'), 'utf8')
  .replace(/const\s*\{\s*isValidMeetState\s*\}\s*=\s*require\([^;]+;/, '')
  .replace(/module\.exports\s*=\s*\{[^}]+\};?/, '');
const contract = fs.readFileSync(path.join(project, 'src/validation/meetShape.js'), 'utf8').replace(/module\.exports\s*=\s*\{\s*isValidMeetState\s*\};?/, '');
let worker = fs.readFileSync(path.join(project, 'sync/worker.mjs'), 'utf8');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: project, encoding: 'utf8' }).trim();
worker = worker.replace('/*VALIDATION*/', contract + '\n' + validation).replace('/*ASSETS*/ {}', JSON.stringify(assets))
  .replace("/*SOURCE_URL*/ 'https://github.com/s0ckz/openlifter-live'", JSON.stringify('https://github.com/s0ckz/openlifter-live/archive/' + revision + '.zip'));
fs.mkdirSync(path.join(project, 'dist/server'), { recursive: true });
fs.mkdirSync(path.join(project, 'dist/.openai'), { recursive: true });
fs.writeFileSync(path.join(project, 'dist/server/index.js'), worker);
fs.copyFileSync(path.join(project, '.openai/hosting.json'), path.join(project, 'dist/.openai/hosting.json'));
console.log('Worker built with ' + Object.keys(assets).length + ' assets, ' + Buffer.byteLength(worker) + ' bytes.');
