# OpenLifter com acompanhamento pela internet

Derivação não oficial de [OpenPowerlifting/OpenLifter](https://gitlab.com/openpowerlifting/openlifter), preservando o código de cálculo e as telas de resultado originais. Licença AGPL-3.0-or-later; ver LICENSE e AUTHORS.md.

Um PC opera o campeonato nesta versão hospedada, mantendo a operação e os cálculos originais do OpenLifter. Dois ou mais computadores abrem um link de **somente leitura** e recebem os resultados a cada dois segundos. Nenhuma IA, OCR, screenshot ou senha Google é necessária para o placar. Não há edição concorrente: só um transmissor pode publicar por vez.

## Uso

1. Salve um arquivo de backup no OpenLifter que contém o campeonato atual.
2. Abra `/connect#publish=CHAVE_DO_TRANSMISSOR` no PC operador e clique em Abrir OpenLifter do operador.
3. Use Carregar de arquivo para importar o campeonato. Uma etiqueta indica conexão, falhas e o botão para parar a transmissão.
4. Abra o Link dos atletas em outro PC, celular ou navegador. Ele só pode consultar o placar.

O botão de entrada do operador recebe seu destino assim que o link restrito é lido, sem depender da consulta do link dos espectadores. Essa consulta mostra progresso/erro e não bloqueia a entrada direta. O acesso ainda é validado no servidor antes de abrir os dados locais. Navegadores que bloqueiam armazenamento recebem uma orientação explícita para abrir o link completo no Chrome/Edge.

A chave é validada no servidor e um Web Lock exclusivo é adquirido antes de criar a store persistente do operador. Outra aba do mesmo navegador é bloqueada sem tocar no campeonato salvo. Use Chrome, Edge ou Firefox atual, em HTTPS.

A ponte lê diretamente a store em memória da aba titular, sem reler uma chave compartilhada do navegador. Envia mudanças aproximadamente a cada segundo e heartbeat a cada 15 segundos, com limite de dez segundos por requisição. O próprio OpenLifter continua salvando localmente. Uma falha de quota ou de armazenamento gera aviso explícito para exportar backup; não é tratada como salvamento bem-sucedido. Publicação a partir de outros sites foi removida para reduzir a superfície de acesso.

Para mudar de PC ou de sessão do operador, pare a transmissão anterior e carregue um backup atualizado. Após 45 segundos sem sinal, clique em **Assumir com backup atualizado**. O servidor só transfere a titularidade se a revisão e o snapshot filtrado coincidirem. Um arquivo com edições ainda não transmitidas ou com dados antigos será recusado: preserve esse arquivo e reconcilie com o backup mais recente; nunca há substituição silenciosa. Uma sessão antiga não reassume automaticamente quando a rede volta.

A identidade e a sequência do operador são mantidas no perfil local após a autenticação e o lock, para que fechar/reabrir a aba no mesmo PC não troque a titularidade nem perca edições locais ainda não publicadas. Se o armazenamento estiver indisponível, o aviso de salvamento permanece visível e o arquivo exportado é necessário para recuperação. A hospedagem contém um único campeonato por implantação; novos eventos devem usar uma nova implantação/credenciais ou uma migração deliberada da organização.

Antes do primeiro envio de uma aba reaberta, a ponte confere sua cópia com o snapshot do servidor. Se divergir, não publica. Isso impede que uma cópia antiga do navegador apague resultados confirmados após falha de quota. Preserve/exporte a cópia local divergente, carregue uma cópia privada compatível com o placar atual e, depois de retomar, reaplique as edições offline a partir do arquivo preservado. Se não houver uma cópia compatível, é necessária reconciliação assistida; não há autorrecuperação prometida. Cada envio também informa a revisão esperada, verificada atomicamente pelo servidor.

O relay remove anotações administrativas, filiação, pagamentos, Instagram e datas de nascimento, e usa listas de campos permitidos em todas as fatias do estado. A idade bruta é preservada para os filtros originais; `resolvedAge` reproduz o cálculo original com o dia do atleta para os coeficientes, sem expor nascimento. Links contêm credenciais por capacidade: compartilhe só o link de visualização e mantenha o de transmissão com a organização. O fragmento de publicação é retirado da barra/histórico assim que capturado. `/source.zip` oferece o commit exato do build e os avisos de terceiros acompanham o JavaScript.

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

O adaptador de produção usa Cloudflare Worker e D1. Faça o commit dos fontes e o build React; então `node sync/build-worker.mjs` gera `dist/server/index.js` com assets incorporados e fonte pinado nesse SHA. `.openai/hosting.json` declara o binding `DB`; a migração em `drizzle/` cria uma tabela única para o snapshot do placar. Os segredos `PUBLISH_TOKEN` e `VIEW_TOKEN` são configurados apenas no ambiente de hospedagem. Nenhum segredo aparece no bundle ou no Git. Publicação e retomada usam condições atômicas de titularidade, sequência, revisão e hash.

O link com `#publish` é restrito à organização e permite publicar a cópia do placar. O link com `#view` é para os atletas. Sem credencial, a API não entrega dados; a credencial de visualização não autoriza PUT. Trocar apenas o fragmento para tentar abrir a interface de operação não concede permissão de escrita no servidor.

O estado completo de operação continua em localStorage no navegador de origem e nos arquivos de backup exportados. O servidor armazena apenas a cópia filtrada do placar. O link de operador em um navegador novo não restaura informações administrativas do servidor: importe o backup para transferir o campeonato.

O relay escuta somente em `127.0.0.1:18464`. A primeira execução cria duas chaves aleatórias em `sync/runtime/keys.json`. Configure um reverse proxy HTTPS para disponibilizá-lo pela internet. `PORT`, `HOST` e `OPENLIFTER_DATA_DIR` podem ser definidos no ambiente. Nunca versione a pasta runtime.

No Windows, para um teste temporário, `cloudflared tunnel --url http://127.0.0.1:18464` disponibiliza um endereço que deixa de existir ao encerrar o processo e muda a cada execução. Em produção, use hospedagem persistente, HTTPS e backups. O recebimento persiste em state.json com renomeação atômica; uma conexão que caiu mostra o último estado recebido e o aviso sem sinal recente.

Dados do campeonato permanecem no OpenLifter original. O relay guarda uma cópia para visualização. Não substitua o hábito de salvar o arquivo da competição no OpenLifter.

## Verificação e limites

A referência de nomes/anos da Scoresheet fica somente no segredo de runtime `SCORESHEET_REFERENCE_GZIP`, fora do Git e dos assets públicos. O GET `/api/scoresheet-reference` requer a credencial de acompanhamento ou de operação e não aceita gravações; não modifica o snapshot, sua revisão nem a titularidade do operador. Ausência ou falha nessa referência deixa o ano indisponível, sem estimá-lo.

O acompanhamento apresenta uma ficha por grupo em ordem alfabética com as colunas da Scoresheet: grupo, lote, nome, sobrenome, equipe, ano de nascimento, divisão, peso, categoria, SQ1–3/Best SQ, BP1–3/Best BP, DL1–3/Best DL, TOTAL, IPF GL Pts. e IPF GL Coeff. Os indicadores de validade ficam na própria célula da tentativa. Não mostra colocação. Melhores e totais consideram somente tentativas válidas, enquanto o coeficiente GL é arredondado a seis casas antes de multiplicar pelo total, como na planilha. Os nomes abreviados e anos são a referência pública da Scoresheet deste campeonato e só se aplicam quando nome do campeonato, data, lote e nome completo da fonte coincidem; não há estimativa de ano. Pesos, tentativas, resultados, equipe e divisão vêm ao vivo do operador. O filtro de grupo e a busca são locais ao React, sem ações Redux, gravação ou publicação. A tabela se ajusta à área disponível e pode entrar em tela cheia, mantendo o aviso de conexão visível. Os links antigos de acompanhamento abrem essa mesma ficha.

Testes cobrem autorização separada de leitura/escrita, rejeição de segundo transmissor, sequência fora de ordem, retomada explícita com backup atualizado, rejeição de sessão antiga após expiração, tentativas, resultados válidos/inválidos, privacidade, CORS, snapshots atômicos e consultas sem mudanças. O SQL de produção é executado em SQLite nos testes. A revisão independente com Astra High reproduziu e orientou correções para interferência entre abas, tentativa pendente que não atualizava no espectador, credencial no histórico, arquivos incompletos, idade e reconexão. Há testes de regressão para os cenários corrigidos.

Arquivos incompletos/incompatíveis são recusados antes de substituir o campeonato local. O snapshot sanitizado aceita até 1.800.000 bytes UTF-8, abaixo do limite da linha D1; um campeonato maior recebe HTTP 413 sem alterar a revisão anterior e precisa de armazenamento particionado em uma futura ampliação. As regras de pontuação e classificação permanecem as originais. A verificação com o campeonato real depende da importação feita pelo operador no outro PC.

Esta alteração é apenas o placar online. Para espelhar na Google Sheets, o assistente pode consumir `sync/runtime/state.json` diretamente, preservando as fórmulas existentes, em vez de interpretar fotos. Nenhuma escrita na planilha é feita pelo relay ou pelo visualizador.
