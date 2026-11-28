/* Connection UI. AGPL-3.0-or-later. Operator access is validated again before persistence. */
(() => {
  const message = document.getElementById("message");
  const operator = document.getElementById("operator");
  const params = new URLSearchParams(location.hash.slice(1));
  let token = params.get("publish");
  try { token = token || sessionStorage.getItem("openlifter-publish-token"); }
  catch { message.textContent = "Este navegador bloqueou o armazenamento. Abra o link completo no Chrome ou Edge."; }
  if (!token) { message.textContent = "Abra o link completo e restrito da organização para entrar como operador."; return; }
  // Give the operator a real destination immediately. A slow or failed request
  // for spectator links must never leave this button inert.
  operator.href = location.origin + "/#publish=" + encodeURIComponent(token);
  try {
    sessionStorage.setItem("openlifter-publish-token", token);
    if (params.has("publish")) history.replaceState(null, "", location.pathname + location.search);
  } catch {
    message.textContent = "Este navegador bloqueou o armazenamento. Abra o link completo no Chrome ou Edge.";
    return;
  }
  message.textContent = "O operador está disponível. Conferindo o link dos atletas…";
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 10000);
  fetch("/api/links", { headers: { Authorization: "Bearer " + token }, signal: controller.signal })
    .then(async response => {
      if (!response.ok) throw new Error(response.status === 401 ? "A chave de acesso não foi aceita. Abra novamente o link completo da organização." : "Não foi possível consultar o link dos atletas. Você pode tentar abrir o operador acima.");
      const { viewToken } = await response.json();
      const viewer = location.origin + "/results#view=" + encodeURIComponent(viewToken);
      document.getElementById("viewer").href = viewer;
      document.getElementById("viewer").hidden = false;
      const copy = document.getElementById("copy"); copy.disabled = false;
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(viewer); message.textContent = "Link dos atletas copiado."; }
        catch { message.textContent = viewer; }
      };
      message.textContent = "Conexão pronta. Abra o operador para carregar a competição.";
    })
    .catch(error => { message.textContent = error.name === "AbortError" ? "A consulta demorou. O botão Abrir operador continua disponível para tentar a entrada direta." : error.name === "TypeError" ? "Não foi possível consultar o link dos atletas. O botão Abrir operador continua disponível para tentar a entrada direta." : error.message; })
    .finally(() => clearTimeout(timeout));
})();
