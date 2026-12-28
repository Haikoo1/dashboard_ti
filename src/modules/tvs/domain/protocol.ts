// Protocolo do controle das TVs. Função pura: não abre conexão, não lê nem grava nada.
//
// O Index (exibicao_tvs/index.html) roda nas TVs e NÃO muda: ele assina os comandos e publica o status
// por MQTT num broker público. Tudo aqui repete exatamente o que o Index espera. Mudar broker, tópicos
// ou formato das mensagens deixaria as TVs sem resposta.

// ───────────────────────── Broker e tópicos ─────────────────────────

export const BROKER_HOST = "broker.hivemq.com";
/** Porta de WebSocket sem SSL (página aberta em HTTP, como no computador local). */
export const BROKER_PORT = 8000;
/** Porta de WebSocket com SSL (página aberta em HTTPS, como na Vercel). */
export const BROKER_PORT_SECURE = 8884;
const BROKER_PATH = "/mqtt";

export function brokerUrl(secure: boolean): string {
  return `${secure ? "wss" : "ws"}://${BROKER_HOST}:${secure ? BROKER_PORT_SECURE : BROKER_PORT}${BROKER_PATH}`;
}

/** Prefixo dos tópicos que o Index usa. Só os testes devem trocá-lo (veja resolveTopicPrefix). */
export const DEFAULT_TOPIC_PREFIX = "sua_empresa_pbi_painel_99";

const TOPIC_PREFIX_FORMAT = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/;

/**
 * Só um prefixo AUSENTE (undefined) significa o tópico real. Qualquer valor presente, inclusive vazio ou
 * com espaços, é conferido e recusado se inválido, nunca trocado pelo tópico real: uma variável de
 * teste em branco ou digitada errado mandaria comandos para as TVs de verdade.
 */
export function resolveTopicPrefix(raw: string | undefined): string {
  if (raw === undefined) return DEFAULT_TOPIC_PREFIX;
  if (raw.length < 3 || raw.length > 80 || !TOPIC_PREFIX_FORMAT.test(raw)) {
    throw new Error("Prefixo de tópico inválido: use de 3 a 80 letras, números, _ ou -, separados por /.");
  }
  return raw;
}

export function tvTopics(prefix?: string): { cmd: string; status: string } {
  const base = resolveTopicPrefix(prefix);
  return { cmd: `${base}/cmd`, status: `${base}/status` };
}

// ───────────────────────── TVs e telas ─────────────────────────

export type TvId = "tv1" | "tv2" | "tv3";
export type TvTarget = TvId | "all";

export const TV_SCREENS = [
  { id: "producao", label: "Produção" },
  { id: "qualidade", label: "Qualidade" },
  { id: "originacao", label: "Originação" },
  { id: "recebimentos", label: "Recebimentos" },
  { id: "novo_bi", label: "Expedição" },
  { id: "rankings", label: "Rankings" },
] as const;

export type ScreenId = (typeof TV_SCREENS)[number]["id"];

/** Da esquerda para a direita, como as TVs ficam na parede. */
const TV_DEFS = [
  { id: "tv1", title: "TV 1 (Esquerda)", subtitle: "Produção / Qualidade / Rankings" },
  { id: "tv3", title: "TV 3 (Centro)", subtitle: "Qualidade / Recebimentos / Expedição" },
  { id: "tv2", title: "TV 2 (Direita)", subtitle: "Originação / Recebimentos / Expedição" },
] as const satisfies readonly { id: TvId; title: string; subtitle: string }[];

export type TvDef = (typeof TV_DEFS)[number];

/** A TV 3 (centro) só aparece quando o modo de 3 TVs está ligado. */
export function visibleTvs(threeTvs: boolean): readonly TvDef[] {
  return threeTvs ? TV_DEFS : TV_DEFS.filter((tv) => tv.id !== "tv3");
}

const isTvId = (value: unknown): value is TvId => value === "tv1" || value === "tv2" || value === "tv3";
const isTvTarget = (value: unknown): value is TvTarget => value === "all" || isTvId(value);
const isScreenId = (value: unknown): value is ScreenId => TV_SCREENS.some((screen) => screen.id === value);

/** Nome da tela para mostrar. Tela desconhecida aparece como veio; vazia vira "---". */
export function screenLabel(screen: string): string {
  return TV_SCREENS.find((s) => s.id === screen)?.label ?? (screen || "---");
}

// ───────────────────────── Comandos ─────────────────────────

export const INTERVAL_MIN_SECONDS = 10;
export const INTERVAL_MAX_SECONDS = 600;
/** Passo e valor inicial do controle deslizante do Remote original. */
export const INTERVAL_STEP_SECONDS = 5;
export const INTERVAL_DEFAULT_SECONDS = 120;

export const INTERVAL_PRESETS = [
  { seconds: 30, label: "30 Segundos" },
  { seconds: 60, label: "1 Minuto" },
  { seconds: 120, label: "2 Minutos" },
  { seconds: 300, label: "5 Minutos" },
] as const;

export type TvCommand =
  | { tv: TvTarget; action: "pause" | "resume" | "reload" }
  | { tv: TvId; action: "switch"; screen: ScreenId }
  | { tv: "all"; action: "set_interval"; interval: number };

export function switchCommand(tv: TvId, screen: ScreenId): TvCommand {
  if (!isTvId(tv)) throw new Error(`TV desconhecida: ${String(tv)}`);
  if (!isScreenId(screen)) throw new Error(`Tela desconhecida: ${String(screen)}`);
  return { tv, action: "switch", screen };
}

/** O tempo de rotação vale para todas as TVs, inteiro e entre 10 e 600 segundos (o limite do controle original). */
export function intervalCommand(seconds: number): { tv: "all"; action: "set_interval"; interval: number } {
  if (!Number.isFinite(seconds)) throw new Error("Tempo de rotação inválido.");
  const interval = Math.min(INTERVAL_MAX_SECONDS, Math.max(INTERVAL_MIN_SECONDS, Math.round(seconds)));
  return { tv: "all", action: "set_interval", interval };
}

/** Texto enviado ao broker: os mesmos campos, na mesma ordem, do Remote original. */
export function encodeCommand(command: TvCommand): string {
  const { tv, action } = command as { tv: unknown; action: unknown };
  if (!isTvTarget(tv)) throw new Error(`Destino desconhecido: ${String(tv)}`);
  if (action === "pause" || action === "resume" || action === "reload") return JSON.stringify({ tv, action });
  if (action === "switch") {
    const { screen } = command as { screen: unknown };
    if (!isTvId(tv) || !isScreenId(screen)) throw new Error("Troca de tela inválida.");
    return JSON.stringify({ tv, action, screen });
  }
  if (action === "set_interval") {
    const { interval } = command as { interval: unknown };
    if (tv !== "all" || typeof interval !== "number" || !Number.isInteger(interval)) {
      throw new Error("Tempo de rotação inválido.");
    }
    if (interval < INTERVAL_MIN_SECONDS || interval > INTERVAL_MAX_SECONDS) throw new Error("Tempo de rotação fora do limite.");
    return JSON.stringify({ tv, action, interval });
  }
  throw new Error(`Ação desconhecida: ${String(action)}`);
}

// ───────────────────────── Status das TVs ─────────────────────────

export type TvStatus = {
  /** Cartão da tela: tv1_2tvs aparece como tv1 e tv2_2tvs como tv2. */
  tv: TvId;
  /** Modo exato em que a TV foi aberta. */
  mode: string;
  /** Tela no ar, como a TV informou ("" se ainda não escolheu ou se o texto não é um nome simples). */
  screen: string;
  paused: boolean;
  /** Contador de rotação, "mm:ss". */
  timer: string;
  /** Tempo de rotação em segundos (null se a TV não informou um valor aceitável). */
  interval: number | null;
};

const CARD_OF_MODE = new Map<string, TvId>([
  ["tv1", "tv1"],
  ["tv2", "tv2"],
  ["tv3", "tv3"],
  ["tv1_2tvs", "tv1"],
  ["tv2_2tvs", "tv2"],
]);

const MAX_PAYLOAD_CHARS = 1000;
const SCREEN_NAME = /^[A-Za-z0-9_-]{1,40}$/;
const NO_TIMER = "--:--";

/**
 * Lê uma mensagem do tópico de status. O broker é público: qualquer pessoa pode publicar ali, então
 * tudo é conferido e o que não for de uma TV conhecida é ignorado (null).
 */
export function parseStatus(payload: string): TvStatus | null {
  if (payload.length > MAX_PAYLOAD_CHARS) return null;
  let data: unknown;
  try {
    data = JSON.parse(payload);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;

  const mode = typeof d.tv === "string" ? d.tv : "";
  const tv = CARD_OF_MODE.get(mode);
  if (!tv || typeof d.is_paused !== "boolean") return null;

  const interval = d.rotate_interval;
  return {
    tv,
    mode,
    // Só nomes simples (letras, números, _ e -): texto com caracteres de controle ou de inversão de
    // direção, que poderia enganar quem lê a tela, vira "".
    screen: typeof d.active_screen === "string" && SCREEN_NAME.test(d.active_screen) ? d.active_screen : "",
    paused: d.is_paused,
    timer: typeof d.tv_timer === "string" && /^\d{1,3}:\d{2}$/.test(d.tv_timer) ? d.tv_timer : NO_TIMER,
    interval:
      typeof interval === "number" && Number.isInteger(interval) && interval >= INTERVAL_MIN_SECONDS && interval <= INTERVAL_MAX_SECONDS
        ? interval
        : null,
  };
}

/** A TV publica o status a cada segundo. Sem nada por tanto tempo, ela está sem sinal. */
export const STATUS_TIMEOUT_MS = 10_000;

export type TvSignal = "aguardando" | "online" | "sem_sinal";

/** `lastSeenAt` e `now` devem vir do mesmo relógio, de preferência o monotônico (`performance.now()`). */
export function tvSignal(lastSeenAt: number | null, now: number): TvSignal {
  if (lastSeenAt === null) return "aguardando";
  return now - lastSeenAt > STATUS_TIMEOUT_MS ? "sem_sinal" : "online";
}

// ───────────────────────── Textos e preferências ─────────────────────────

export function formatSecondsText(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "---";
  const total = Math.floor(seconds);
  if (total < 60) return `${total} ${total === 1 ? "Segundo" : "Segundos"}`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (rest === 0) return `${minutes} ${minutes === 1 ? "Minuto" : "Minutos"} (${total}s)`;
  return `${minutes}m ${rest}s (${total}s)`;
}

/** Mesma chave do Remote original: quem já escolheu 3 TVs não precisa escolher de novo. */
export const THREE_TVS_STORAGE_KEY = "mode3TVs";

export const parseThreeTvsPreference = (raw: string | null): boolean => raw === "true";
export const serializeThreeTvsPreference = (enabled: boolean): string => (enabled ? "true" : "false");
