// Aba "Preferências": ligar e desligar cada tipo de aviso.
import type { NotificationKind } from "@/generated/prisma/client";
import { cn } from "@/lib/cn";
import { KindSwitch } from "./kind-switch";
import { KIND } from "./kinds";

export function PreferencesPanel({ muted }: { muted: NotificationKind[] }) {
  return (
    <section aria-labelledby="preferencias-avisos" className="rounded-xl border border-border bg-surface">
      <header className="border-b border-border px-4 py-3 sm:px-5">
        <h2 id="preferencias-avisos" className="text-sm font-semibold">
          Quais avisos mostrar
        </h2>
        <p className="mt-0.5 text-xs text-faint">Desligar só esconde do sino e das abertas. Ao religar, os avisos voltam como estavam.</p>
      </header>
      <ul className="divide-y divide-border">
        {(Object.keys(KIND) as NotificationKind[]).map((key) => {
          const kind = KIND[key];
          return (
            <li key={key} className="flex items-start gap-3 px-4 py-3 sm:px-5">
              <kind.icon className={cn("mt-0.5 size-4 shrink-0", kind.tone)} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{kind.label}</p>
                <p className="mt-0.5 text-xs text-muted">{kind.when}</p>
              </div>
              <KindSwitch kind={key} label={kind.label} enabled={!muted.includes(key)} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
