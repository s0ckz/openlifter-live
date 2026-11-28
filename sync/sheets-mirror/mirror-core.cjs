const fs = require('node:fs');
const path = require('node:path');
const normalize = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
const value = cell => cell?.userEnteredValue?.numberValue ?? cell?.userEnteredValue?.stringValue ?? '';
function plan(snapshot, sheet, reference, checkpoint, history = []) {
  if (snapshot.state.meet.name !== reference.meetName || snapshot.state.meet.date !== reference.date) throw Error('Campeonato da origem mudou; não gravar na planilha.');
  const target = sheet.sheets.find(s => s.properties?.sheetId === 1963569577);
  if (!target || target.properties.title !== 'Scoresheet') throw Error('Aba de destino incorreta.');
  const headerBlock = target.data.find(b => (b.startRow || 0) <= 3 && (b.startRow || 0) + b.rowData.length > 3);
  const header = headerBlock?.rowData[3 - (headerBlock.startRow || 0)]?.values;
  const expected = {1:'Lot',2:'Nome',3:'Sobrenome',7:'Peso',9:'SQ-1',11:'SQ-2',13:'SQ-3',16:'BP-1',18:'BP-2',20:'BP-3',23:'DL-1',25:'DL-2',27:'DL-3'};
  if (!header || Object.entries(expected).some(([column,title]) => value(header[Number(column)]) !== title)) throw Error('Colunas da Scoresheet mudaram; revisar mapeamento antes de escrever.');
  const rows = target.data.flatMap(block => block.rowData.map((row, i) => ({ row: (block.startRow || 0) + i, cells: row.values || [] }))).filter(row => value(row.cells[2]));
  const changes = [], issues = [], managed = {}, lastWrites = new Map();
  for (const record of history) for (const change of record.changes || []) lastWrites.set(`${change.lot}:${change.column}`,change);
  const mapping = [['squatKg', 'squatStatus', [10,12,14], [9,11,13]], ['benchKg', 'benchStatus', [17,19,21], [16,18,20]], ['deadliftKg', 'deadliftStatus', [24,26,28], [23,25,27]]];
  const put = (entry, row, column, desired) => {
    const cell = row.cells[column], key = `${entry.id}:${column}`, before = value(cell);
    if (cell?.userEnteredValue?.formulaValue) throw Error('Tentativa de sobrescrever fórmula.');
    const previous = checkpoint?.managed?.[key], lastWrite = lastWrites.get(`${entry.lot}:${column}`);
    const owned = (previous?.lot === entry.lot && previous.value === before) || (lastWrite && normalize(lastWrite.name) === normalize(entry.name) && lastWrite.value === before);
    if (desired === '' && before !== '' && !owned) { issues.push({lot:entry.lot,column,reason:'Campo removido na origem diverge de valor sem histórico próprio; revisar antes de apagar.'}); return; }
    managed[key] = {lot:entry.lot,column,value:desired};
    if (before !== desired) changes.push({lot:entry.lot,name:entry.name,row:row.row,column,before,value:desired});
  };
  const ids = new Set();
  for (const entry of snapshot.state.registration.entries) {
    if (ids.has(entry.id)) throw Error('ID duplicado na origem.'); ids.add(entry.id);
    const refs = reference.entries.filter(r => r.lot === entry.lot && normalize(r.sourceName) === normalize(entry.name));
    const hits = rows.filter(r => value(r.cells[1]) === entry.lot);
    if (refs.length !== 1 || hits.length !== 1) { issues.push({lot:entry.lot,reason:'Identidade/lote ausente ou ambíguo.'}); continue; }
    const ref = refs[0], row = hits[0];
    if (normalize(value(row.cells[2])) !== normalize(ref.firstName) || normalize(value(row.cells[3])) !== normalize(ref.surname) || String(value(row.cells[6])).slice(0,1) !== entry.sex) { issues.push({lot:entry.lot,reason:'Nome/sexo na linha diverge da referência.'}); continue; }
    if (!Number.isFinite(entry.bodyweightKg) || entry.bodyweightKg < 0 || entry.bodyweightKg > 1000) throw Error('Peso inválido na origem.');
    put(entry,row,7,entry.bodyweightKg > 0 ? entry.bodyweightKg : '');
    for (const [kgKey,statusKey,kgCols,statusCols] of mapping) for (let j=0;j<3;j++) {
      const kg=entry[kgKey][j], status=entry[statusKey][j];
      if (!Number.isFinite(kg) || kg<0 || kg>2000 || ![-1,0,1].includes(status)) throw Error('Valor inválido na origem.');
      if (kg > 0) { put(entry,row,kgCols[j],kg); put(entry,row,statusCols[j],status===1?'S':status===-1?'N':''); }
      else if (status === 0) { put(entry,row,kgCols[j],''); put(entry,row,statusCols[j],''); }
      else issues.push({lot:entry.lot,column:kgCols[j],reason:'Origem informa resultado sem peso; revisar campo.'});
    }
  }
  return {revision:snapshot.revision,hash:snapshot.hash,sourceReceivedAt:snapshot.receivedAtUtc,changes,issues,managed,requests:changes.map(c=>({updateCells:{range:{sheetId:1963569577,startRowIndex:c.row,endRowIndex:c.row+1,startColumnIndex:c.column,endColumnIndex:c.column+1},rows:[{values:[c.value===''?{}:{userEnteredValue:typeof c.value==='number'?{numberValue:c.value}:{stringValue:c.value}}]}],fields:'userEnteredValue'}}))};
}
module.exports = {plan};
if (require.main === module) {
  const read = name => JSON.parse(fs.readFileSync(path.join(__dirname,name),'utf8').replace(/^\uFEFF/,''));
  const checkpointPath = path.join(__dirname,'checkpoint.json');
  const auditPath = path.join(__dirname,'audit.jsonl');
  const history = fs.existsSync(auditPath) ? fs.readFileSync(auditPath,'utf8').split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line.replace(/^\uFEFF/,''))) : [];
  const result = plan(read('received.json'),read('sheet-cells.json'),read('scoresheet-reference.json'),fs.existsSync(checkpointPath)?read('checkpoint.json'):null,history);
  fs.writeFileSync(path.join(__dirname,'plan.json'),JSON.stringify(result,null,2));
  process.stdout.write(JSON.stringify(result));
}
