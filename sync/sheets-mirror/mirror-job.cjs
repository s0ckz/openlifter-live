'use strict';
const fs = require('node:fs'), path = require('node:path'), {randomUUID} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {plan} = require('./mirror-core.cjs');
const root = __dirname, file = name => path.join(root,name);
const read = name => JSON.parse(fs.readFileSync(file(name),'utf8').replace(/^\uFEFF/,''));
const write = (name,data) => {fs.writeFileSync(file(name+'.tmp'),JSON.stringify(data,null,2));fs.renameSync(file(name+'.tmp'),file(name));};
const value = cell => cell?.userEnteredValue?.numberValue ?? cell?.userEnteredValue?.stringValue ?? '';
const permitted = new Set([7,9,10,11,12,13,14,16,17,18,19,20,21,23,24,25,26,27,28]);
function grid(sheet) {
  const target=sheet.sheets.find(s=>s.properties?.sheetId===1963569577&&s.properties.title==='Scoresheet');
  if(!target)throw Error('Aba Scoresheet não encontrada.');
  const cells=new Map();
  for(const b of target.data)for(let r=0;r<b.rowData.length;r++)for(let c=0;c<(b.rowData[r].values||[]).length;c++)cells.set(`${(b.startRow||0)+r}:${(b.startColumn||0)+c}`,b.rowData[r].values[c]);
  return cells;
}
function validatePlan(p,before) {
  if(p.issues.length)throw Error('Plano ambíguo: '+JSON.stringify(p.issues));
  const cells=grid(before);
  if(p.requests.length!==p.changes.length||p.changes.length>200)throw Error('Quantidade inesperada de mudanças.');
  const seen=new Set();
  for(let i=0;i<p.changes.length;i++) {
    const c=p.changes[i], req=p.requests[i], u=req.updateCells, key=`${c.row}:${c.column}`;
    if(seen.has(key)||!permitted.has(c.column)||!Number.isInteger(c.row)||c.row<4||c.row>=60)throw Error('Destino fora do escopo.');seen.add(key);
    if(Object.keys(req).length!==1||!u||u.fields!=='userEnteredValue'||u.range.sheetId!==1963569577||u.range.startRowIndex!==c.row||u.range.endRowIndex!==c.row+1||u.range.startColumnIndex!==c.column||u.range.endColumnIndex!==c.column+1||u.rows.length!==1||u.rows[0].values.length!==1)throw Error('Request fora do escopo.');
    if(cells.get(key)?.userEnteredValue?.formulaValue||value(cells.get(key))!==c.before||value(u.rows[0].values[0])!==c.value)throw Error('Valor/plano diverge das células lidas.');
    if(typeof c.value==='string'&&c.value!==''&&!['S','N'].includes(c.value))throw Error('Indicador inválido.');
    if([9,11,13,16,18,20,23,25,27].includes(c.column)&&c.value!=='') {
      const rule=cells.get(key)?.dataValidation?.condition;
      if(value(cells.get('0:18'))!=='S'||value(cells.get('1:18'))!=='N'||rule?.type!=='ONE_OF_RANGE'||rule.values?.[0]?.userEnteredValue!=='=$S$1:$S$2')throw Error('Validação de tentativa mudou.');
    }
  }
  return true;
}
function verify(p,before,after) {
  validatePlan(p,before);
  const a=grid(before), b=grid(after);
  for(const c of p.changes)if(value(b.get(`${c.row}:${c.column}`))!==c.value)throw Error('Gravação não confirmada.');
  let formulas=0;
  for(const [key,cell] of a)if(cell?.userEnteredValue?.formulaValue){formulas++;if(b.get(key)?.userEnteredValue?.formulaValue!==cell.userEnteredValue.formulaValue)throw Error('Fórmula alterada.');}
  // Identity/row positions must remain stable between planning and read-back.
  for(let row=4;row<60;row++)for(const column of [1,2,3,6])if(value(a.get(`${row}:${column}`))!==value(b.get(`${row}:${column}`)))throw Error('Linhas ou identidades mudaram durante a escrita.');
  return {formulas};
}
function guard(runId) {if(!/^[a-f0-9-]{36}$/.test(runId)||read('job.lock').runId!==runId)throw Error('Outra execução possui o bloqueio.');}
function audit(){const report=JSON.parse(execFileSync(process.execPath,[file('audit-all.cjs')],{encoding:'utf8'}));if(report.diffs.length||report.identities.length||report.extraSheetLots.length)throw Error('Auditoria completa diverge: '+JSON.stringify(report.diffs));return report;}
function main(action,runId) {
  if(action==='begin') {
    const runId=randomUUID(), fd=fs.openSync(file('job.lock'),'wx');fs.writeFileSync(fd,JSON.stringify({runId,startedAt:new Date().toISOString()}));fs.closeSync(fd);return {runId};
  }
  guard(runId);
  if(action==='release'){fs.unlinkSync(file('job.lock'));return {released:true};}
  if(action==='prepare') {
    const before=read('sheet-cells.json'), snapshot=read('received.json');
    const history=fs.existsSync(file('audit.jsonl'))?fs.readFileSync(file('audit.jsonl'),'utf8').split(/\r?\n/).filter(Boolean).map(s=>JSON.parse(s.replace(/^\uFEFF/,''))):[];
    const p=plan(snapshot,before,read('scoresheet-reference.json'),read('checkpoint.json'),history);p.runId=runId;
    validatePlan(p,before);write('sheet-before.json',before);write('plan.json',p);
    return {runId,revision:p.revision,hash:p.hash,changes:p.changes,requests:p.requests};
  }
  if(action==='finalize') {
    const p=read('plan.json'), snapshot=read('received.json');
    if(p.runId!==runId||p.hash!==snapshot.hash||p.revision!==snapshot.revision)throw Error('Plano/origem foi substituído durante a execução.');
    const checks=verify(p,read('sheet-before.json'),read('sheet-cells.json')), report=audit();
    if(report.sourceAthletes!==snapshot.state.registration.entries.length||report.fieldsCompared!==snapshot.state.registration.entries.length*19)throw Error('Auditoria incompleta.');
    const processedAt=new Date().toISOString();
    // Append before checkpoint: if this fails, the next run reconciles safely.
    fs.appendFileSync(file('audit.jsonl'),JSON.stringify({processedAt,runId,revision:p.revision,changes:p.changes,verifiedFields:report.fieldsCompared,deterministic:true})+'\n');
    write('checkpoint.json',{hash:p.hash,revision:p.revision,processedAt,sourceReceivedAt:p.sourceReceivedAt,managed:p.managed});
    return {status:p.changes.length?'updated':'unchanged',revision:p.revision,changes:p.changes,verifiedFields:report.fieldsCompared,preservedFormulas:checks.formulas,deterministic:true};
  }
  throw Error('Operação desconhecida.');
}
module.exports={validatePlan,verify};
if(require.main===module){try{process.stdout.write(JSON.stringify(main(process.argv[2],process.argv[3])));}catch(error){process.stdout.write(JSON.stringify({status:'failed',error:error.message}));process.exitCode=1;}}
