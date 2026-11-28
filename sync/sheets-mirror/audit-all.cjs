const fs=require('node:fs'), path=require('node:path');
const read=f=>JSON.parse(fs.readFileSync(path.join(__dirname,f),'utf8').replace(/^\uFEFF/,''));
const source=read('received.json'),sheet=read('sheet-cells.json').sheets.find(s=>s.properties.sheetId===1963569577);
const val=c=>c?.userEnteredValue?.numberValue??c?.userEnteredValue?.stringValue??'';
const blocks=sheet.data.filter(b=>(b.startColumn||0)===0),rows=blocks.flatMap(b=>b.rowData.map((r,i)=>({row:(b.startRow||0)+i+1,cells:r.values}))).filter(r=>val(r.cells[2])&&typeof val(r.cells[1])==='number');
const history=fs.readFileSync(path.join(__dirname,'audit.jsonl'),'utf8').split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line.replace(/^\uFEFF/,'')));
const diffs=[],identities=[],used=new Set();
const mappings=[['squatKg','squatStatus',[10,12,14],[9,11,13],'SQ'],['benchKg','benchStatus',[17,19,21],[16,18,20],'BP'],['deadliftKg','deadliftStatus',[24,26,28],[23,25,27],'DL']];
function check(e,r,c,desired,field){const actual=val(r.cells[c]);if(actual===desired)return;diffs.push({lot:e.lot,name:e.name,row:r.row,column:c,field,sheet:actual,source:desired,lastWrite:history.flatMap(h=>(h.changes||[]).filter(x=>x.lot===e.lot&&x.column===c).map(x=>({revision:h.revision,processedAt:h.processedAt,value:x.value}))).slice(-1)[0]});}
for(const e of source.state.registration.entries){const hits=rows.filter(r=>val(r.cells[1])===e.lot);if(hits.length!==1){identities.push({lot:e.lot,count:hits.length});continue;}used.add(e.lot);const r=hits[0];check(e,r,7,e.bodyweightKg>0?e.bodyweightKg:'','Peso');for(const [kg,ss,cc,cs,label]of mappings)for(let i=0;i<3;i++){check(e,r,cc[i],e[kg][i]>0?e[kg][i]:'',label+(i+1));check(e,r,cs[i],e[ss][i]===1?'S':e[ss][i]===-1?'N':'',label+(i+1)+' status');}}
const result={revision:source.revision,sourceAthletes:source.state.registration.entries.length,sheetAthletes:rows.length,fieldsCompared:source.state.registration.entries.length*19,diffs,identities,extraSheetLots:rows.filter(r=>!used.has(val(r.cells[1]))).map(r=>val(r.cells[1]))};
fs.writeFileSync(path.join(__dirname,'full-audit.json'),JSON.stringify(result,null,2));process.stdout.write(JSON.stringify(result));
