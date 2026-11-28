/* OpenLifter hosted bridge. AGPL-3.0-or-later. Never alters meet data. */
(() => {
  "use strict";
  const script=document.currentScript, url=new URL(script.src);
  const token=new URLSearchParams(url.hash.slice(1)).get("publish"); script.remove();
  if(url.origin!==location.origin||!token||token.length<32||typeof window.__openlifterReadState!=="function")return;
  if(window.__openlifterBroadcast)window.__openlifterBroadcast.stop();
  const controller=new AbortController();
  const readMeta=k=>{try{return localStorage.getItem(k)||sessionStorage.getItem(k);}catch{return sessionStorage.getItem(k);}};
  const remember=(k,v)=>{try{localStorage.setItem(k,v);}catch{if(window.__openlifterReportSaveError)window.__openlifterReportSaveError();}try{sessionStorage.setItem(k,v);}catch{if(window.__openlifterReportSaveError)window.__openlifterReportSaveError();}};
  let publisherId=readMeta("openlifter-publisher-id")||crypto.randomUUID();
  remember("openlifter-publisher-id",publisherId);
  let sequence=Number(readMeta("openlifter-publisher-sequence"))||0;
  let last="",lastSent=0,timer,stopped=false,blockedPayload="",bootBlocked="",ownershipBlocked=false;
  let revision=null,acceptedState=null,uncertainState=null;
  const badge=document.createElement("div"),label=document.createElement("span"),stop=document.createElement("button"),claim=document.createElement("button");
  Object.assign(badge.style,{position:"fixed",top:"8px",right:"8px",zIndex:2147483646,background:"#163a2b",color:"white",padding:"8px 12px",borderRadius:"8px",font:"14px system-ui",maxWidth:"calc(100vw - 16px)",display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"flex-end",gap:"8px"});
  // Reserve a separate top row so the online controls never cover navigation
  // or the attempt buttons. Keep this row accurate when a warning wraps.
  const spacer=document.createElement("div"),layout=document.createElement("style");
  layout.textContent=".navbar.sticky-top{top:var(--openlifter-online-offset,0px)}";
  document.head.append(layout);document.body.prepend(spacer);
  function place(){const height=(badge.offsetHeight||36)+16;spacer.style.height=height+"px";document.documentElement.style.setProperty("--openlifter-online-offset",height+"px");}
  const observer=typeof ResizeObserver==="undefined"?null:new ResizeObserver(place);
  observer?.observe(badge);window.addEventListener("resize",place);
  stop.textContent="Parar transmissão";claim.textContent="Assumir com backup atualizado";
  stop.style.marginLeft=claim.style.marginLeft="12px";claim.style.display="none";
  badge.append(label,stop,claim);document.body.append(badge);
  function status(text,ok){label.textContent=text;badge.style.background=ok&&!window.__openlifterLocalSaveError?"#163a2b":"#783b10";place();}
  const api={stop(){stopped=true;clearTimeout(timer);controller.abort();observer?.disconnect();window.removeEventListener("resize",place);badge.remove();spacer.remove();layout.remove();document.documentElement.style.removeProperty("--openlifter-online-offset");delete window.__openlifterBroadcast;}};
  window.__openlifterBroadcast=api;stop.onclick=api.stop;
  async function request(path,options={}){
    const pending=new AbortController(),abort=()=>pending.abort();
    controller.signal.addEventListener("abort",abort,{once:true});const timeout=setTimeout(abort,10000);
    try{const r=await fetch(url.origin+path,{...options,signal:pending.signal,headers:{Authorization:"Bearer "+token,...(options.headers||{})}});const data=r.status===204?null:await r.json();return {ok:r.ok,status:r.status,data};}
    finally{clearTimeout(timeout);controller.signal.removeEventListener("abort",abort);}
  }
  function read(){
    const state=JSON.parse(JSON.stringify(window.__openlifterReadState()));
    state.registration.entries=state.registration.entries.map(entry=>{
      const p={};
      for(const k of ["id","day","platform","flight","name","sex","age","resolvedAge","country","state","intendedWeightClassKg","equipment","divisions","events","lot","team","guest","bodyweightKg","squatRackInfo","benchRackInfo","squatKg","benchKg","deadliftKg","squatStatus","benchStatus","deadliftStatus"])if(entry[k]!==undefined)p[k]=entry[k];
      return {...p,birthDate:"",notes:"",memberId:"",paid:false,instagram:""};
    });
    if(!state.registration.entries.length)throw new Error("Carregue a competição para transmitir. O placar remoto não será apagado.");
    return state;
  }
  claim.onclick=async()=>{
    if(!confirm("Pare a transmissão anterior e use o backup atualizado. Só será possível assumir após 45 segundos sem sinal e se os dados coincidirem com o placar. Continuar?"))return;
    claim.disabled=true;
    try{
      const current=await request("/api/state");if(!current.ok)throw new Error("Não foi possível conferir o placar.");
      const snapshot=current.data;
      const nextPublisherId=crypto.randomUUID();
      const r=await request("/api/claim",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({publisherId:nextPublisherId,expectedRevision:snapshot.revision,state:read()})});
      if(!r.ok)throw new Error(r.data.error||"O backup diverge do placar. Preserve seu arquivo local.");
      publisherId=nextPublisherId;remember("openlifter-publisher-id",publisherId);
      sequence=0;remember("openlifter-publisher-sequence","0");last="";claim.style.display="none";
      revision=snapshot.revision;acceptedState=snapshot.state;uncertainState=null;ownershipBlocked=false;bootBlocked="";
      status("Transmissão assumida. Aguardando confirmação do envio…",false);
    }catch(e){status(e.message||"Não foi possível assumir.",false);}finally{claim.disabled=false;}
  };
  async function tick(){
    try{
      const state=read(),serialized=JSON.stringify(state);
      if(ownershipBlocked||serialized===bootBlocked)return;
      if(revision===null){
        const current=await request("/api/state");
        if(current.status===204){revision=0;acceptedState=null;uncertainState=null;}
        else{
          if(!current.ok)throw new Error("Não foi possível conferir o placar. Nenhum dado foi publicado.");
          const remote=current.data;
          const matches=window.__openlifterMatchesState;
          if(!matches(state,remote.state)&&!(acceptedState&&matches(acceptedState,remote.state))&&!(uncertainState&&matches(uncertainState,remote.state))){
            bootBlocked=serialized;
            throw new Error("A cópia local diverge do placar. Salve seu arquivo e carregue/reconcilie o backup atualizado antes de transmitir.");
          }
          revision=remote.revision;acceptedState=remote.state;uncertainState=null;
        }
      }
      if(serialized===blockedPayload||(serialized===last&&Date.now()-lastSent<15000))return;
      remember("openlifter-publisher-sequence",String(++sequence));
      uncertainState=state;
      const r=await request("/api/state",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({publisherId,sequence,expectedRevision:revision,state})});
      if(!r.ok){
        uncertainState=null;
        if(r.status===409){claim.style.display="inline-block";ownershipBlocked=true;}
        if(r.status===413)blockedPayload=serialized;
        throw new Error(r.status===409?"Outra sessão possui a transmissão. Nenhum dado remoto foi substituído.":r.status===413?"Campeonato grande demais para o placar online. Salve seu arquivo local.":"Envio não confirmado ("+r.status+"). Tentando novamente…");
      }
      revision=r.data.revision;acceptedState=state;uncertainState=null;
      last=serialized;lastSent=Date.now();claim.style.display="none";
      status(window.__openlifterLocalSaveError?"Placar online; falha ao salvar no navegador — exporte backup agora.":"Placar online · "+new Date().toLocaleTimeString("pt-BR"),!window.__openlifterLocalSaveError);
    }catch(e){if(uncertainState)revision=null;if(!stopped)status(e.name==="AbortError"?"Envio sem resposta. Tentando reconectar…":e.message||"Sem conexão. Tentando novamente…",false);}
    finally{if(!stopped)timer=setTimeout(tick,1000);}
  }
  const view=document.createElement("a");view.textContent="Link dos atletas";view.target="_blank";view.rel="noreferrer";view.style.color="#c5fff0";view.style.marginLeft="12px";badge.append(view);
  request("/api/links").then(r=>r.ok?r.data:Promise.reject()).then(data=>view.href=url.origin+"/results#view="+encodeURIComponent(data.viewToken)).catch(()=>view.remove());
  const source=document.createElement("a");source.textContent="Código-fonte";source.href="/source.zip";source.target="_blank";source.rel="noreferrer";source.style.color="#c5fff0";source.style.marginLeft="12px";badge.append(source);
  status("Conectando placar…",false);tick();
})();
