"use client";

// Painel da senha na tela do acesso. A senha NÃO vem com a página: só é pedida ao servidor quando
// a pessoa clica em "Mostrar" ou "Copiar" E digita de novo a senha do login. Fica só na memória deste componente, some sozinha em 30
// segundos, ao apertar Esc, ao trocar de aba e ao sair da página.
import { Check, Copy, Eye, EyeOff, KeyRound } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { copyText, copyTextLater } from "@/lib/clipboard";
import { copySecretAction, revealSecretAction } from "../actions";

/** Tempo que a senha fica visível na tela. */
export const SECRET_VISIBLE_MS = 30_000;

type Note = { ok: boolean; text: string };

type Props = {
  accessId: number;
  hasSecret: boolean;
  archived: boolean;
  /** false no banco real sem autenticação: o servidor recusaria, então nem se oferece o botão. */
  vaultAllowed: boolean;
  /** "trocada em 09/12/2026 por Maria", já formatado pelo servidor. */
  updatedLabel: string | null;
  /** Botões de administrador (definir, trocar, apagar). */
  admin?: ReactNode;
};

const buttonClass =
  "inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-2 text-xs font-medium text-muted transition-colors hover:text-text disabled:opacity-50";

export function SecretPanel({ accessId, hasSecret, archived, vaultAllowed, updatedLabel, admin }: Props) {
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState<"show" | "copy" | null>(null);
  // Qual ação está esperando a senha do login (o campo só existe enquanto a pessoa digita).
  const [asking, setAsking] = useState<"show" | "copy" | null>(null);
  const [loginPassword, setLoginPassword] = useState("");
  const [note, setNote] = useState<Note | null>(null);

  // flushSync: ao sair da página ou trocar de aba, a senha precisa sair do DOM antes de o navegador
  // tirar a "foto" da página (cache de voltar/avançar, miniatura do alternador de abas).
  const hide = useCallback(() => flushSync(() => setSecret(null)), []);

  useEffect(() => {
    if (secret === null) return;
    const timer = setTimeout(hide, SECRET_VISIBLE_MS);
    const onVisibility = () => {
      if (document.hidden) hide();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("keydown", onKey);
    window.addEventListener("pagehide", hide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("pagehide", hide);
    };
  }, [secret, hide]);

  async function show(password: string) {
    setBusy("show");
    setNote(null);
    try {
      const result = await revealSecretAction(accessId, password);
      if (result.ok) setSecret(result.secret);
      else setNote({ ok: false, text: result.message });
    } catch {
      setNote({ ok: false, text: "Não foi possível abrir a senha. Verifique a conexão e tente de novo." });
    } finally {
      setBusy(null);
    }
  }

  async function copy(password: string) {
    setBusy("copy");
    setNote(null);
    try {
      // Com a senha já na tela, copia o que está visível (não pede outra revelação ao servidor).
      let failure: string | null = null;
      const copied = secret !== null
        ? await copyText(secret)
        : await copyTextLater(
            revealSecretAction(accessId, password).then((result) => {
              if (!result.ok) {
                failure = result.message;
                throw new Error("sem senha");
              }
              return result.secret;
            }),
          );
      if (failure) {
        setNote({ ok: false, text: failure });
      } else if (!copied) {
        setNote({ ok: false, text: "O navegador não deixou copiar. Use Mostrar e copie à mão." });
      } else {
        const record = await copySecretAction(accessId);
        setNote({
          ok: record.ok,
          text: record.ok
            ? "Senha copiada. Ela fica na área de transferência (e no histórico dela, como o Win+V) até você copiar outra coisa."
            : `Senha copiada, mas o registro da cópia falhou: ${record.message}`,
        });
      }
    } catch {
      setNote({ ok: false, text: "Não foi possível copiar a senha. Verifique a conexão e tente de novo." });
    } finally {
      setBusy(null);
    }
  }

  function ask(action: "show" | "copy") {
    // Com a senha já na tela, copiar não pede de novo.
    if (action === "copy" && secret !== null) {
      void copy("");
      return;
    }
    setNote(null);
    setLoginPassword("");
    setAsking(action);
  }
  function submitPassword(e: FormEvent) {
    e.preventDefault();
    const password = loginPassword;
    const action = asking;
    setLoginPassword("");
    setAsking(null);
    if (action === "show") void show(password);
    else if (action === "copy") void copy(password);
  }
  const canReveal = hasSecret && vaultAllowed && !archived;

  return (
    <section aria-label="Senha" className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <KeyRound className="size-4 text-gold" aria-hidden />
          Senha
        </h3>
        {admin && <div className="flex flex-wrap items-center gap-2">{admin}</div>}
      </header>

      {!hasSecret ? (
        <p className="text-xs text-faint">Nenhuma senha guardada neste acesso.</p>
      ) : archived ? (
        <p className="text-xs text-faint">Acesso arquivado: reative para ver ou copiar a senha.</p>
      ) : !vaultAllowed ? (
        <p className="text-xs text-faint">Senhas bloqueadas: entre de novo no sistema para ver ou copiar.</p>
      ) : (
        <div className="space-y-3">
          <div className="flex min-h-10 items-center rounded-lg border border-border bg-surface-2 px-3 py-2">
            {secret === null ? (
              <span role="img" aria-label="Senha oculta" className="font-mono text-sm tracking-widest text-faint select-none">
                ••••••••••••
              </span>
            ) : (
              <code data-testid="senha-revelada" className="font-mono text-sm break-all text-text select-all">
                {secret}
              </code>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {secret === null ? (
              <button type="button" onClick={() => ask("show")} disabled={busy !== null || !canReveal} className={buttonClass}>
                <Eye className="size-4" aria-hidden />
                {busy === "show" ? "Abrindo…" : "Mostrar"}
              </button>
            ) : (
              <button type="button" onClick={hide} className={buttonClass}>
                <EyeOff className="size-4" aria-hidden />
                Ocultar
              </button>
            )}
            <button type="button" onClick={() => ask("copy")} disabled={busy !== null || !canReveal} className={buttonClass}>
              {note?.ok ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              {busy === "copy" ? "Copiando…" : "Copiar"}
            </button>
          </div>
          {asking !== null && (
            <form onSubmit={submitPassword} className="flex flex-wrap items-end gap-2">
              <label className="text-xs text-muted">
                Senha do login, para confirmar
                <input
                  type="password"
                  name="confirmacao"
                  autoComplete="off"
                  autoFocus
                  required
                  maxLength={200}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="mt-1 block w-64 max-w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-text"
                />
              </label>
              <button type="submit" className={buttonClass}>
                Confirmar
              </button>
              <button type="button" onClick={() => {
                  setLoginPassword("");
                  setAsking(null);
                }} className={buttonClass}>
                Cancelar
              </button>
            </form>
          )}
          <p className="text-[11px] text-faint">
            Cada vez que a senha é mostrada ou copiada, o sistema registra quem foi e quando. Ela some da tela em 30 segundos.
          </p>
        </div>
      )}

      <p role={note && !note.ok ? "alert" : "status"} className={note ? (note.ok ? "mt-3 text-xs text-success" : "mt-3 text-xs text-danger") : "sr-only"}>
        {note?.text}
      </p>
      {updatedLabel && hasSecret && <p className="mt-3 text-[11px] text-faint">{updatedLabel}</p>}
    </section>
  );
}
