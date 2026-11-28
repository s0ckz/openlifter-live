// Acquire exclusivity and validate the capability before touching persisted meet data.
export async function startExclusiveOperator(render: () => void, showError: (message: string) => void) {
  const token = sessionStorage.getItem("openlifter-publish-token");
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch("/api/links", {
      headers: { Authorization: `Bearer ${token || ""}` },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      showError("Acesso do operador inválido. Abra o link restrito fornecido pela organização.");
      return;
    }
  } catch {
    showError(
      "Não foi possível validar o acesso. Confira a internet e recarregue. Os dados locais não foram alterados.",
    );
    return;
  } finally {
    window.clearTimeout(timeout);
  }
  if (!navigator.locks) {
    showError("Use uma versão atual do Chrome, Edge ou Firefox para operar com bloqueio entre abas.");
    return;
  }
  await navigator.locks.request("openlifter-exclusive-operator", { ifAvailable: true }, async (lock) => {
    if (!lock) {
      showError(
        "Já existe uma aba de operador aberta neste navegador. Use essa aba ou feche-a antes de continuar. Os dados não foram alterados.",
      );
      return;
    }
    render();
    // Web Locks releases ownership when this document is destroyed. Never allow
    // another local persistor while this operator document is alive.
    await new Promise<void>(() => {});
  });
}
