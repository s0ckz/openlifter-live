# OpenLifter com acompanhamento pela internet

Derivação não oficial de [OpenPowerlifting/OpenLifter](https://gitlab.com/openpowerlifting/openlifter), preservando o código de cálculo e as telas de resultado originais. Licença AGPL-3.0-or-later; ver LICENSE e AUTHORS.md.

Um PC opera o campeonato nesta versão hospedada, mantendo a operação e os cálculos originais do OpenLifter. Dois ou mais computadores abrem um link de **somente leitura** e recebem os resultados a cada dois segundos. Nenhuma IA, OCR, screenshot ou senha Google é necessária para o placar. Não há edição concorrente: só um transmissor pode publicar por vez.

## Uso

1. Salve um arquivo de backup no OpenLifter que contém o campeonato atual.
2. Abra `/connect#publish=CHAVE_DO_TRANSMISSOR` no PC operador e clique em Abrir OpenLifter do operador.
3. Use Carregar de arquivo para importar o campeonato. Uma etiqueta indica conexão, falhas e o botão para parar a transmissão.
4. Abra o Link dos atletas em outro PC, celular ou navegador. Ele só pode consultar o placar.

Como alternativa opcional, a página de conexão fornece um favorito para transmitir a partir do site original, sem importação. O app hospedado não precisa desse favorito: a ponte inicia automaticamente depois que o estado local termina de carregar.

A ponte lê `persist:root` da versão 1.4, sem escrever no armazenamento local nem controlar o app. Ela envia mudanças aproximadamente a cada segundo e heartbeat a cada 15 segundos. No modo opcional de favorito, recarregar a aba exige clicar no favorito novamente. A origem de publicação pode ser a própria hospedagem, `https://www.openlifter.com` ou `https://openlifter.com`. É preciso ter internet nos PCs. Se uma política do navegador bloquear favoritos com JavaScript, use o app hospedado; não desative proteções do navegador.

O relay remove anotações administrativas, filiação, pagamentos, Instagram e datas de nascimento. Idade necessária aos cálculos é derivada no PC de origem. Links contêm credenciais por capacidade: compartilhe só o link de visualização e mantenha o de transmissão com a organização. O código fica disponível em `/source.zip` para todos os usuários da versão modificada.

## Desenvolvimento / hospedagem

Requer Node 20+ e npm. Instalação do upstream contém dependências antigas; não se faz atualização de framework nesta alteração.

```powershell
npm ci --ignore-scripts --legacy-peer-deps
$env:REACT_APP_SYNC_VIEWER='true'
$env:REACT_APP_VERSION='1.4-sync'
$env:REACT_APP_ROUTER_BASENAME='/'
$env:CI='false'
npm run build
node --test sync/server.test.cjs
node sync/server.cjs
```

### Hospedagem Sites / Cloudflare Worker

O adaptador de produção usa Cloudflare Worker e D1. Depois do build React, `node sync/build-worker.mjs` gera `dist/server/index.js` com assets incorporados. `.openai/hosting.json` declara o binding `DB`; a migração em `drizzle/` cria uma tabela única para o snapshot do placar. Os segredos `PUBLISH_TOKEN` e `VIEW_TOKEN` são configurados apenas no ambiente de hospedagem. Nenhum segredo aparece no bundle ou no Git. O Worker arbitra transmissão por um UPSERT condicional atômico: outra sessão só assume após 45 segundos sem sinal do operador anterior.

O link com `#publish` é restrito à organização e permite publicar a cópia do placar. O link com `#view` é para os atletas. Sem credencial, a API não entrega dados; a credencial de visualização não autoriza PUT. Trocar apenas o fragmento para tentar abrir a interface de operação não concede permissão de escrita no servidor.

O estado completo de operação continua em localStorage no navegador de origem e nos arquivos de backup exportados. O servidor armazena apenas a cópia filtrada do placar. O link de operador em um navegador novo não restaura informações administrativas do servidor: importe o backup para transferir o campeonato.

O relay escuta somente em `127.0.0.1:18464`. A primeira execução cria duas chaves aleatórias em `sync/runtime/keys.json`. Configure um reverse proxy HTTPS para disponibilizá-lo pela internet. `PORT`, `HOST` e `OPENLIFTER_DATA_DIR` podem ser definidos no ambiente. Nunca versione a pasta runtime.

No Windows, para um teste temporário, `cloudflared tunnel --url http://127.0.0.1:18464` disponibiliza um endereço que deixa de existir ao encerrar o processo e muda a cada execução. Em produção, use hospedagem persistente, HTTPS e backups. O recebimento persiste em state.json com renomeação atômica; uma conexão que caiu mostra o último estado recebido e o aviso sem sinal recente.

Dados do campeonato permanecem no OpenLifter original. O relay guarda uma cópia para visualização. Não substitua o hábito de salvar o arquivo da competição no OpenLifter.

## Verificação e limites

Testes cobrem autorização separada de leitura/escrita, rejeição de segundo transmissor, sequência fora de ordem, tentativas, resultados válidos/inválidos, privacidade, CORS, snapshots atômicos e consultas sem mudanças. Os testes do adaptador de produção executam o SQL real em SQLite. Há também teste de importação do progresso e bloqueio de ações Redux no visualizador. As fórmulas e ordenação continuam sendo as do upstream; não se recalculam resultados no relay. A validação de ponta a ponta com o campeonato real depende da conexão feita pelo operador no outro PC.

Esta alteração é apenas o placar online. Para espelhar na Google Sheets, o assistente pode consumir `sync/runtime/state.json` diretamente, preservando as fórmulas existentes, em vez de interpretar fotos. Nenhuma escrita na planilha é feita pelo relay ou pelo visualizador.
