"use client";

// Controle remoto das TVs: um cartão por TV (o que está no ar e os botões) e as ações para todas.
import {
  Archive,
  ChartColumn,
  Factory,
  Pause,
  Play,
  RotateCw,
  Target,
  Trophy,
  Wheat,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { SectionCard } from "@/modules/dashboard/components/section-card";
import type { ConnectionState, TvEntry } from "../connection";
import {
  INTERVAL_DEFAULT_SECONDS,
  INTERVAL_MAX_SECONDS,
  INTERVAL_MIN_SECONDS,
  INTERVAL_PRESETS,
  INTERVAL_STEP_SECONDS,
  THREE_TVS_STORAGE_KEY,
  TV_SCREENS,
  formatSecondsText,
  intervalCommand,
  parseThreeTvsPreference,
  screenLabel,
  serializeThreeTvsPreference,
  switchCommand,
  visibleTvs,
  type ScreenId,
  type TvCommand,
  type TvDef,
  type TvSignal,
} from "../domain/protocol";
import { useTvRemote } from "./use-tv-remote";

const SCREEN_ICONS: Record<ScreenId, LucideIcon> = {
  producao: Factory,
  qualidade: Target,
  originacao: Wheat,
  recebimentos: Archive,
  novo_bi: ChartColumn,
  rankings: Trophy,
};

const CONNECTION: Record<ConnectionState, { label: string; tone: string }> = {
  conectando: { label: "Conectando…", tone: "text-muted" },
  conectado: { label: "Conectado", tone: "text-success" },
  reconectando: { label: "Reconectando…", tone: "text-warning" },
  erro: { label: "Sem conexão", tone: "text-danger" },
};

// ───── Preferência de 2 ou 3 TVs, guardada no navegador ─────

const PREFERENCE_EVENT = "tvs:preferencia";
let fallbackPreference = false;

function readPreference(): boolean {
  try {
    return parseThreeTvsPreference(window.localStorage.getItem(THREE_TVS_STORAGE_KEY));
  } catch {
    return fallbackPreference;
  }
}

function writePreference(enabled: boolean) {
  fallbackPreference = enabled;
  try {
    window.localStorage.setItem(THREE_TVS_STORAGE_KEY, serializeThreeTvsPreference(enabled));
  } catch {
    // Navegador sem armazenamento: a escolha vale até fechar a página.
  }
  window.dispatchEvent(new Event(PREFERENCE_EVENT));
}

function subscribePreference(listener: () => void) {
  window.addEventListener(PREFERENCE_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(PREFERENCE_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

// ───── Tela ─────

export function TvRemoteView() {
  const { state, send } = useTvRemote();
  const threeTvs = useSyncExternalStore(subscribePreference, readPreference, () => false);
  const offline = state.connection !== "conectado";
  const connection = CONNECTION[state.connection];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className={cn("flex items-center gap-2 text-sm font-medium", connection.tone)}>
          <span aria-hidden className="size-2 rounded-full bg-current" />
          {connection.label}
          {state.problem && <span className="font-normal text-muted">{state.problem}</span>}
        </p>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={threeTvs} onChange={(e) => writePreference(e.target.checked)} className="size-4 accent-[var(--gold)]" />
          3 TVs
        </label>
      </div>

      <div className={cn("grid gap-4 md:grid-cols-2", threeTvs && "xl:grid-cols-3")}>
        {visibleTvs(threeTvs).map((tv) => (
          <TvCard key={tv.id} tv={tv} entry={state.tvs[tv.id]} signal={state.signals[tv.id]} disabled={offline} send={send} />
        ))}
      </div>

      <SectionCard id="tvs-todas" title="Todas as TVs">
        <div className="grid gap-2 sm:grid-cols-3">
          <ActionButton icon={Pause} disabled={offline} onClick={() => send({ tv: "all", action: "pause" })}>
            Pausar todas
          </ActionButton>
          <ActionButton icon={Play} disabled={offline} onClick={() => send({ tv: "all", action: "resume" })}>
            Retomar todas
          </ActionButton>
          <ActionButton icon={RotateCw} disabled={offline} onClick={() => send({ tv: "all", action: "reload" })}>
            Recarregar todas
          </ActionButton>
        </div>
        <RotationControl interval={state.interval} disabled={offline} send={send} />
      </SectionCard>
    </div>
  );
}

function TvCard({
  tv,
  entry,
  signal,
  disabled,
  send,
}: {
  tv: TvDef;
  entry: TvEntry;
  signal: TvSignal;
  disabled: boolean;
  send: (command: TvCommand) => boolean;
}) {
  // Sem a conexão do controle não dá para saber o estado da TV: o problema não é dela.
  const unknown = disabled && signal !== "aguardando";
  const online = !unknown && signal === "online";
  const paused = entry.status?.paused ?? false;
  const badge = unknown
    ? { label: "Desconhecido", tone: "border-border text-faint" }
    : signal === "aguardando"
      ? { label: "Aguardando…", tone: "border-border text-faint" }
      : signal === "sem_sinal"
        ? { label: "Sem sinal", tone: "border-danger text-danger" }
        : paused
          ? { label: "Pausado", tone: "border-warning text-warning" }
          : { label: "Rodando", tone: "border-success text-success" };

  return (
    <SectionCard
      id={`${tv.id}-titulo`}
      title={tv.title}
      subtitle={tv.subtitle}
      actions={<span className={cn("rounded-md border px-2 py-1 text-[11px] font-medium", badge.tone)}>{badge.label}</span>}
    >
      <dl className="grid grid-cols-2 gap-3 rounded-lg bg-surface-2 p-3">
        <div className="min-w-0">
          <dt className="text-[11px] text-faint">Tela ativa</dt>
          <dd className="truncate text-sm font-semibold">{screenLabel(entry.status?.screen ?? "")}</dd>
        </div>
        <div className="text-right">
          <dt className="text-[11px] text-faint">Próxima troca</dt>
          <dd className="text-lg font-semibold tabular-nums">{online ? entry.status?.timer : "--:--"}</dd>
        </div>
      </dl>

      <div role="group" aria-label={`Telas da ${tv.title}`} className="mt-3 grid grid-cols-2 gap-2">
        {TV_SCREENS.map((screen) => (
          <ActionButton
            key={screen.id}
            icon={SCREEN_ICONS[screen.id]}
            disabled={disabled}
            pressed={online && entry.status?.screen === screen.id}
            onClick={() => send(switchCommand(tv.id, screen.id))}
          >
            {screen.label}
          </ActionButton>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3">
        <ActionButton icon={Pause} disabled={disabled} onClick={() => send({ tv: tv.id, action: "pause" })}>
          Pausar
        </ActionButton>
        <ActionButton icon={Play} disabled={disabled} onClick={() => send({ tv: tv.id, action: "resume" })}>
          Retomar
        </ActionButton>
        <ActionButton icon={RotateCw} disabled={disabled} className="col-span-2" onClick={() => send({ tv: tv.id, action: "reload" })}>
          Recarregar {tv.title.split(" (")[0]}
        </ActionButton>
      </div>
    </SectionCard>
  );
}

// Depois de enviar, o controle mantém o valor escolhido até a TV informar o novo tempo.
const HOLD_MS = 2500;

function RotationControl({ interval, disabled, send }: { interval: number | null; disabled: boolean; send: (command: TvCommand) => boolean }) {
  const [draft, setDraft] = useState<number | null>(null);
  const slider = useRef<HTMLInputElement>(null);
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Desconectado, o que foi escolhido não chegou a lugar nenhum. null = nenhuma TV informou o tempo.
  const known = disabled ? interval : (draft ?? interval);
  const value = known ?? INTERVAL_DEFAULT_SECONDS;

  // Soltar o controle no mesmo valor não dispara "change": sem isto, a tela ficaria presa no rascunho.
  const release = () => {
    clearTimeout(hold.current);
    hold.current = setTimeout(() => setDraft(null), HOLD_MS);
  };

  const apply = (seconds: number) => {
    clearTimeout(hold.current);
    const command = intervalCommand(seconds);
    setDraft(send(command) ? command.interval : null);
    hold.current = setTimeout(() => setDraft(null), HOLD_MS);
  };

  // O "change" do navegador só dispara ao soltar o controle (o onChange do React dispara enquanto
  // arrasta): é quando o Remote original enviava o comando.
  const applyRef = useRef(apply);
  useEffect(() => {
    applyRef.current = apply;
  });
  useEffect(() => {
    const element = slider.current;
    const commit = () => applyRef.current(Number(element?.value));
    element?.addEventListener("change", commit);
    return () => {
      element?.removeEventListener("change", commit);
      clearTimeout(hold.current);
    };
  }, []);

  return (
    <div className="mt-4 border-t border-border pt-4">
      <p className="text-xs text-faint">Tempo de rotação</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {INTERVAL_PRESETS.map((preset) => (
          <ActionButton key={preset.seconds} disabled={disabled} pressed={known === preset.seconds} onClick={() => apply(preset.seconds)}>
            {preset.label}
          </ActionButton>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-xs">
        <label htmlFor="tvs-rotacao" className="text-muted">
          Ajuste personalizado
        </label>
        <span className="font-medium tabular-nums">{known === null ? "---" : formatSecondsText(known)}</span>
      </div>
      <input
        ref={slider}
        id="tvs-rotacao"
        type="range"
        min={INTERVAL_MIN_SECONDS}
        max={INTERVAL_MAX_SECONDS}
        step={INTERVAL_STEP_SECONDS}
        value={value}
        aria-valuetext={known === null ? "Tempo ainda não informado" : formatSecondsText(known)}
        disabled={disabled}
        onPointerUp={release}
        onPointerCancel={release}
        onBlur={release}
        onChange={(e) => {
          clearTimeout(hold.current);
          setDraft(Number(e.target.value));
        }}
        className="mt-2 w-full accent-[var(--gold)] disabled:opacity-50"
      />
    </div>
  );
}

function ActionButton({
  icon: Icon,
  disabled,
  pressed,
  className,
  onClick,
  children,
}: {
  icon?: LucideIcon;
  disabled: boolean;
  /** Só para os botões que mostram uma escolha (tela no ar, tempo de rotação). */
  pressed?: boolean;
  className?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className={cn(
        "flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-50",
        pressed ? "border-gold bg-gold-soft text-gold-bright" : "border-border bg-surface-2 enabled:hover:border-border-strong enabled:hover:bg-surface-3",
        className,
      )}
    >
      {Icon && <Icon className="size-4 shrink-0" aria-hidden />}
      <span>{children}</span>
    </button>
  );
}
