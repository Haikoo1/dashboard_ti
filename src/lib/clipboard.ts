// Copia texto para a área de transferência. Devolve false se o navegador recusar.
/** Área de transferência moderna; se o navegador recusar, tenta o método antigo. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      area.remove();
    }
  }
}

/**
 * Copia um texto que ainda está sendo obtido (ex.: pedido ao servidor). A cópia é iniciada na hora do
 * clique, com uma promessa: Safari e Firefox exigem que a escrita comece enquanto o gesto da pessoa
 * ainda vale, e um `await` antes dela faria a cópia falhar.
 */
export async function copyTextLater(text: Promise<string>): Promise<boolean> {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]);
      return true;
    } catch {
      // cai no método comum abaixo
    }
  }
  try {
    return await copyText(await text);
  } catch {
    return false;
  }
}
