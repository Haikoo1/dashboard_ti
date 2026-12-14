// Conexão do controle com as TVs: fala com o broker por MQTT, guarda o último status de cada TV e
// avisa quem estiver olhando. Não depende do React nem de uma biblioteca específica: recebe a função
// que cria o cliente (o hook passa o mqtt.js; os testes passam um cliente de mentira).
import {
  encodeCommand,
  brokerUrl,
  parseStatus,
  tvSignal,
  tvTopics,
  type TvCommand,
  type TvId,
  type TvSignal,
  type TvStatus,
} from "./domain/protocol";

export type ConnectionState = "conectando" | "conectado" | "reconectando" | "erro";

export type TvEntry = {
  /** Último status recebido (null enquanto a TV não falou). */
  status: TvStatus | null;
  /** Instante (do relógio do controlador) em que o status chegou. */
  lastSeenAt: number | null;
};

export type RemoteState = {
  connection: ConnectionState;
  /** Frase curta sobre o último problema de conexão (nunca traz o endereço do servidor), ou null. */
  problem: string | null;
  tvs: Record<TvId, TvEntry>;
  signals: Record<TvId, TvSignal>;
  /** Último tempo de rotação informado por uma TV, em segundos. */
  interval: number | null;
};

const TV_IDS: readonly TvId[] = ["tv1", "tv2", "tv3"];

const emptyTvs = (): Record<TvId, TvEntry> => ({
  tv1: { status: null, lastSeenAt: null },
  tv2: { status: null, lastSeenAt: null },
  tv3: { status: null, lastSeenAt: null },
});

export const INITIAL_REMOTE_STATE: RemoteState = {
  connection: "conectando",
  problem: null,
  tvs: emptyTvs(),
  signals: { tv1: "aguardando", tv2: "aguardando", tv3: "aguardando" },
  interval: null,
};

/** O que o controlador usa do cliente MQTT. O mqtt.js tem muito mais, mas só isto importa aqui. */
export type MqttEvents = {
  connect: () => void;
  reconnect: () => void;
  close: () => void;
  offline: () => void;
  error: (error: Error) => void;
  message: (topic: string, payload: Uint8Array) => void;
};

export interface MqttLike {
  readonly connected: boolean;
  on<E extends keyof MqttEvents>(event: E, listener: MqttEvents[E]): unknown;
  subscribe(topic: string, options: { qos: 0 }, callback: (error: Error | null) => void): unknown;
  publish(topic: string, message: string, options: { qos: 0 }): unknown;
  end(force?: boolean): unknown;
}

export type ConnectOptions = {
  clientId: string;
  reconnectPeriod: number;
  connectTimeout: number;
  clean: boolean;
  protocolVersion: 4;
  resubscribe: boolean;
  keepalive: number;
  queueQoSZero: boolean;
};

export type TvController = {
  getState(): RemoteState;
  subscribe(listener: () => void): () => void;
  /** Envia o comando. false = sem conexão agora (nada foi enviado). Comando inválido lança erro. */
  send(command: TvCommand): boolean;
  /** Encerra a conexão e para de avisar. Depois disso o controlador não serve mais. */
  dispose(): void;
};

const RECONNECT_MS = 2000;
const CONNECT_TIMEOUT_MS = 10_000;
const SIGNAL_CHECK_MS = 1000;
// De quanto em quanto se percebe um socket morto (o padrão da biblioteca é 60 s).
const KEEPALIVE_S = 20;
// Intervalo mínimo entre dois avisos à tela: o tópico é público e uma enxurrada não pode travá-la.
const NOTIFY_MS = 200;
// Um status de TV tem cerca de 120 bytes; acima disto nem é lido.
const MAX_PAYLOAD_BYTES = 4000;

const PROBLEM_CONNECT = "Não foi possível falar com o servidor das TVs.";
const PROBLEM_SUBSCRIBE = "Não foi possível receber o status das TVs.";

function newClientId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `tv_remote_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function signalsAt(tvs: Record<TvId, TvEntry>, now: number): Record<TvId, TvSignal> {
  return { tv1: tvSignal(tvs.tv1.lastSeenAt, now), tv2: tvSignal(tvs.tv2.lastSeenAt, now), tv3: tvSignal(tvs.tv3.lastSeenAt, now) };
}

export function createTvController(options: {
  connect: (url: string, options: ConnectOptions) => MqttLike;
  /** true quando a página está em HTTPS (porta com SSL, como a Vercel exige). */
  secure: boolean;
  /** Só para testes: prefixo dos tópicos. Ausente = os tópicos reais das TVs. */
  topicPrefix?: string;
  /** Relógio monotônico (em milissegundos), o mesmo para registrar e conferir o sinal. */
  clock: () => number;
}): TvController {
  const topics = tvTopics(options.topicPrefix);
  const decoder = new TextDecoder();
  const listeners = new Set<() => void>();
  let state = INITIAL_REMOTE_STATE;
  let everConnected = false;
  let disposed = false;
  let pause: ReturnType<typeof setTimeout> | null = null;
  let dirty = false;

  // O primeiro aviso sai na hora; os que vierem logo em seguida são juntados em um só.
  const notify = () => {
    if (pause) {
      dirty = true;
      return;
    }
    listeners.forEach((listener) => listener());
    pause = setTimeout(() => {
      pause = null;
      if (!dirty) return;
      dirty = false;
      notify();
    }, NOTIFY_MS);
  };

  const set = (next: RemoteState) => {
    state = next;
    notify();
  };

  const client = options.connect(brokerUrl(options.secure), {
    clientId: newClientId(),
    reconnectPeriod: RECONNECT_MS,
    connectTimeout: CONNECT_TIMEOUT_MS,
    clean: true,
    protocolVersion: 4,
    // Assinamos nós mesmos a cada "connect", que também vem em toda reconexão.
    resubscribe: false,
    keepalive: KEEPALIVE_S,
    // Sem fila: um comando nunca é entregue atrasado.
    queueQoSZero: false,
  });

  client.on("connect", () => {
    if (disposed) return;
    everConnected = true;
    set({ ...state, connection: "conectado", problem: null });
    client.subscribe(topics.status, { qos: 0 }, (error) => {
      if (!disposed && error) set({ ...state, problem: PROBLEM_SUBSCRIBE });
    });
  });

  client.on("reconnect", () => {
    if (!disposed && everConnected) set({ ...state, connection: "reconectando" });
  });

  const lost = () => {
    if (disposed) return;
    // Cair sem nunca ter conectado é erro: no navegador, uma porta bloqueada só dispara "close",
    // sem "error".
    if (!everConnected) {
      if (state.connection !== "erro") set({ ...state, connection: "erro", problem: PROBLEM_CONNECT });
    } else if (state.connection !== "reconectando") set({ ...state, connection: "reconectando" });
  };
  client.on("close", lost);
  client.on("offline", lost);

  client.on("error", () => {
    if (disposed) return;
    // O texto do erro do cliente traz o endereço do servidor: não é repassado.
    set({ ...state, problem: PROBLEM_CONNECT, connection: everConnected ? state.connection : "erro" });
  });

  client.on("message", (topic, payload) => {
    if (disposed || topic !== topics.status || payload.byteLength > MAX_PAYLOAD_BYTES) return;
    const status = parseStatus(decoder.decode(payload));
    if (!status) return;
    const now = options.clock();
    const tvs = { ...state.tvs, [status.tv]: { status, lastSeenAt: now } };
    set({ ...state, tvs, signals: signalsAt(tvs, now), interval: status.interval ?? state.interval });
  });

  // Sem status por um tempo, a TV passa a "sem sinal": é só o relógio andando, ninguém avisa.
  const timer = setInterval(() => {
    if (disposed) return;
    const signals = signalsAt(state.tvs, options.clock());
    if (TV_IDS.some((tv) => signals[tv] !== state.signals[tv])) set({ ...state, signals });
  }, SIGNAL_CHECK_MS);

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    send(command) {
      // Valida antes de olhar a conexão: um comando inválido é erro do código, com ou sem rede.
      const message = encodeCommand(command);
      if (disposed || !client.connected) return false;
      client.publish(topics.cmd, message, { qos: 0 });
      return true;
    },
    dispose() {
      disposed = true;
      clearInterval(timer);
      if (pause) clearTimeout(pause);
      listeners.clear();
      client.end(true);
    },
  };
}
