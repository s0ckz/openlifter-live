// Execute this trusted file in functions.exec; tool calls and targets are fixed.
// Google authentication stays in the connected native tools. No OAuth tokens are copied.
const ROOT = '__CONFIGURE_LOCAL_DIRECTORY__';
const SHEET = '__CONFIGURE_SPREADSHEET_ID__';
const RANGES = ['Scoresheet!A4:AG20','Scoresheet!A21:AG40','Scoresheet!A41:AG60','Scoresheet!S1:S2'];
let runId, result;
async function shell(cmd) {
  const r=await tools.exec_command({cmd,max_output_tokens:12000});
  if(r.session_id)throw Error('Processo não terminou; rodada não confirmada.');
  if(r.exit_code!==0)throw Error(r.output.slice(0,1200));
  return JSON.parse(r.output.trim().replace(/^\uFEFF/,''));
}
async function job(action) {return shell(`node '${ROOT}/mirror-job.cjs' ${action}${runId?` '${runId}'`:''}`);}
async function saveSheet(data) {
  const target=data.sheets?.find(s=>s.properties?.sheetId===1963569577&&s.properties.title==='Scoresheet');
  if(!target||data.spreadsheetId!==SHEET)throw Error('Resposta de outra planilha/aba.');
  const serialized=JSON.stringify(data);
  for(let offset=0;offset<serialized.length;offset+=24000) {
    const operation=offset===0?'writeFile':'appendFile';
    const code=`await (await import('node:fs/promises')).${operation}('${ROOT}/sheet-cells.json.transfer', ${JSON.stringify(serialized.slice(offset,offset+24000))}, 'utf8'); nodeRepl.write('Bloco local salvo.');`;
    const r=await tools.mcp__node_repl__js({code,title:'Salvando leitura para comparação determinística'});
    if(r.isError)throw Error('Não foi possível salvar um bloco da leitura.');
  }
  const completed=await tools.mcp__node_repl__js({code:`await (await import('node:fs/promises')).rename('${ROOT}/sheet-cells.json.transfer','${ROOT}/sheet-cells.json'); nodeRepl.write('Leitura completa salva.');`,title:'Concluindo leitura local'});
  if(completed.isError)throw Error('Não foi possível concluir a leitura local.');
  store('mirror_current_sheet_file_content',data);
}
async function readSheet() {
  const r=await tools.mcp__codex_apps__google_drive_get_spreadsheet_cells({spreadsheet_id:SHEET,ranges:RANGES,cell_fields:'userEnteredValue,dataValidation'});
  if(r.isError||!r.structuredContent)throw Error('Falha ao ler células; nenhuma confirmação será registrada.');
  return r.structuredContent;
}
try {
  ({runId}=await job('begin'));
  const source=await shell(`$summary=& '${ROOT}/Fetch-Snapshot.ps1' | ConvertFrom-Json; $summary | Select-Object revision,hash,receivedAtUtc,unchanged,athletes | ConvertTo-Json -Compress`);
  if(source.unchanged) result={status:'unchanged',revision:source.revision,deterministic:true};
  else {
    const metadata=await tools.mcp__codex_apps__google_drive_get_spreadsheet_metadata({spreadsheet_id:SHEET});
    if(metadata.isError||!metadata.structuredContent?.sheets?.some(s=>s.properties.sheetId===1963569577&&s.properties.title==='Scoresheet'))throw Error('Metadados do destino não conferem.');
    await saveSheet(await readSheet());
    const prepared=await job('prepare');
    if(prepared.hash!==source.hash||prepared.revision!==source.revision)throw Error('Origem mudou durante a preparação.');
    let writeFailure;
    if(prepared.requests.length) {
      try {
        const written=await tools.mcp__codex_apps__google_drive_batch_update_spreadsheet({spreadsheet_id:SHEET,requests:prepared.requests,include_spreadsheet_in_response:false});
        if(written.isError)writeFailure=true;
      } catch {writeFailure=true;}
      // Never replay an uncertain write. Verify actual provider state instead.
      await saveSheet(await readSheet());
    }
    result=await job('finalize');
    if(writeFailure)result.writeConfirmedByReadback=true;
  }
} catch(error) {result={status:'failed',error:String(error.message||error),deterministic:true};}
finally {
  if(runId) {
    try {await job('release');}
    catch(error){result={...result,lockReleaseError:String(error.message||error)};}
  }
}
store('openlifter_deterministic_result',result);
text(result);
