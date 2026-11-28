import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assets = {};
function collect(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) collect(file);
    else if (!file.endsWith('.map') && !file.endsWith('.LICENSE.txt')) assets['/' + path.relative(path.join(project, 'build'), file).replaceAll('\\', '/')] = fs.readFileSync(file).toString('base64');
  }
}
collect(path.join(project, 'build'));
for (const file of ['bridge.js', 'connect.html']) assets['/' + file] = fs.readFileSync(path.join(project, 'sync', file)).toString('base64');
const server = fs.readFileSync(path.join(project, 'sync/server.cjs'), 'utf8');
const validation = server.slice(server.indexOf('function validateState('), server.indexOf('function createSyncServer('));
let worker = fs.readFileSync(path.join(project, 'sync/worker.mjs'), 'utf8');
worker = worker.replace('/*VALIDATION*/', validation).replace('/*ASSETS*/ {}', JSON.stringify(assets));
fs.mkdirSync(path.join(project, 'dist/server'), { recursive: true });
fs.mkdirSync(path.join(project, 'dist/.openai'), { recursive: true });
fs.writeFileSync(path.join(project, 'dist/server/index.js'), worker);
fs.copyFileSync(path.join(project, '.openai/hosting.json'), path.join(project, 'dist/.openai/hosting.json'));
console.log('Worker built with ' + Object.keys(assets).length + ' assets, ' + Buffer.byteLength(worker) + ' bytes.');
