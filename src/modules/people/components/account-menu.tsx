"use client";

// Menu da conta na barra superior: quem está no sistema é sempre o dono, então só há o que fazer
// com a própria sessão (abrir as configurações ou sair).
import { LogOut, Settings, UserRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { logoutAction } from "@/modules/auth/actions";

export function AccountMenu({ name }: { name: string | null }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Fecha ao clicar fora ou com Esc.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={`Conta: ${name ?? "não encontrada"}`}
        className="flex items-center gap-2.5 rounded-lg py-1 pr-1.5 pl-1 transition-colors hover:bg-surface-2 sm:pr-2"
      >
        <Avatar name={name} />
        {name && <span className="hidden text-[13px] font-semibold whitespace-nowrap sm:block">{name}</span>}
      </button>

      {open && (
        <div
          role="menu"
          className="animate-fade-in absolute right-0 z-40 mt-2 w-56 overflow-hidden rounded-xl border border-border-strong bg-surface-2 shadow-2xl shadow-black/50"
        >
          <Link
            href="/configuracoes"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-3.5 py-2.5 text-xs text-muted transition-colors hover:bg-surface-3 hover:text-text"
          >
            <Settings className="size-3.5" aria-hidden />
            Configurações
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center gap-2 border-t border-border px-3.5 py-2.5 text-left text-xs text-muted transition-colors hover:bg-surface-3 hover:text-text"
            >
              <LogOut className="size-3.5" aria-hidden />
              Sair do sistema
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export function Avatar({ name, small = false }: { name: string | null; small?: boolean }) {
  const size = small ? "size-7 text-[10px]" : "size-8 text-[11px]";
  if (!name) {
    return (
      <span className={cn("grid shrink-0 place-items-center rounded-full border border-warning/40 bg-warning/10 text-warning", size)}>
        <UserRound className="size-4" aria-hidden />
      </span>
    );
  }
  const parts = name.trim().split(/\s+/);
  const initials = (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-full border border-gold-line bg-gold-soft font-semibold text-gold", size)}
    >
      {initials}
    </span>
  );
}
