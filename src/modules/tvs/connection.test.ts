import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTvController, type MqttEvents, type MqttLike } from "./connection";

// Cliente MQTT de mentira: guarda os ouvintes e deixa o teste disparar os eventos do broker.
class FakeClient implements MqttLike {
  connected = false;
  handlers: Record<string, ((...args: unknown[]) => void)[]> = {};
  subscribed: string[] = [];
  published: { topic: string; message: string; options: unknown }[] = [];
  ended: boolean | undefined;
  subscribeError: Error | null = null;

  on<E extends keyof MqttEvents>(event: E, listener: MqttEvents[E]) {
    (this.handlers[event] ??= []).push(listener as unknown as (...args: unknown[]) => void);
    return this;
  }
  subscribe(topic: string, _options: { qos: 0 }, callback: (error: Error | null) => void) {
    this.subscribed.push(topic);
    callback(this.subscribeError);
  }
  publish(topic: string, message: string, options: { qos: 0 }) {
    this.published.push({ topic, message, options });
  }
  end(force?: boolean) {
    this.ended = force;
    this.connected = false;
  }

  // Eventos vindos do broker.
  private emit(event: keyof MqttEvents, ...args: unknown[]) {
    this.handlers[event]?.forEach((handler) => handler(...args));
  }
  connect() {
    this.connected = true;
    this.emit("connect");
  }
  drop() {
    this.connected = false;
    this.emit("close");
  }
  offline() {
    this.emit("offline");
  }
  reconnecting() {
    this.emit("reconnect");
  }
  fail(message: string) {
    this.emit("error", new Error(message));
  }
  message(topic: string, payload: string) {
    const bytes = new TextEncoder().encode(payload);
    this.emit("message", topic, bytes);
  }
}

const STATUS = "sua_empresa_pbi_painel_99/status";
const CMD = "sua_empresa_pbi_painel_99/cmd";
const status = (tv: string, extra = "") =>
  `{"tv":"${tv}","active_screen":"producao","is_paused":false,"tv_timer":"01:42","rotate_interval":120${extra}}`;

let client: FakeClient;
let now: number;
let connectArgs: { url: string; options: Record<string, unknown> };

function setup(overrides: { secure?: boolean; topicPrefix?: string } = {}) {
  client = new FakeClient();
  now = 1_000;
  const controller = createTvController({
    connect: (url, options) => {
      connectArgs = { url, options };
      return client;
    },
    secure: overrides.secure ?? true,
    topicPrefix: overrides.topicPrefix,
    clock: () => now,
  });
  return controller;
}

/** Faz o relógio andar e dispara a conferência de sinal que roda a cada segundo. */
function advance(ms: number) {
  now += ms;
  vi.advanceTimersByTime(ms);
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("conexão com o broker", () => {
  it("conecta em wss quando a página é HTTPS e em ws quando é HTTP, com reconexão automática", () => {
    setup({ secure: true });
    expect(connectArgs.url).toBe("wss://broker.hivemq.com:8884/mqtt");
    expect(connectArgs.options).toMatchObject({ reconnectPeriod: 2000, clean: true, protocolVersion: 4 });
    expect(String(connectArgs.options.clientId)).toMatch(/^tv_remote_[0-9a-f]{8}$/);
    setup({ secure: false });
    expect(connectArgs.url).toBe("ws://broker.hivemq.com:8000/mqtt");
  });

  it("começa conectando, assina o status ao conectar e assina de novo a cada reconexão", () => {
    const c = setup();
    expect(c.getState().connection).toBe("conectando");
    client.connect();
    expect(c.getState().connection).toBe("conectado");
    expect(client.subscribed).toEqual([STATUS]);
    client.drop();
    client.reconnecting();
    client.connect();
    expect(client.subscribed).toEqual([STATUS, STATUS]);
  });

  it("perda de conexão vira 'reconectando' e a volta vira 'conectado'", () => {
    const c = setup();
    client.connect();
    client.drop();
    expect(c.getState().connection).toBe("reconectando");
    client.reconnecting();
    expect(c.getState().connection).toBe("reconectando");
    client.connect();
    expect(c.getState().connection).toBe("conectado");
    expect(c.getState().problem).toBeNull();
  });

  it("erro antes da primeira conexão aparece como erro, sem mostrar o endereço do broker", () => {
    const c = setup();
    client.fail("connect ECONNREFUSED broker.hivemq.com:8884");
    expect(c.getState().connection).toBe("erro");
    expect(c.getState().problem).toBe("Não foi possível falar com o servidor das TVs.");
    expect(JSON.stringify(c.getState())).not.toContain("hivemq");
    client.reconnecting();
    expect(c.getState().connection).toBe("erro");
    client.connect();
    expect(c.getState().connection).toBe("conectado");
    expect(c.getState().problem).toBeNull();
  });

  it("porta bloqueada no navegador (close, offline e reconnect, sem error) vira erro com aviso", () => {
    const c = setup();
    client.drop();
    client.offline();
    client.reconnecting();
    expect(c.getState().connection).toBe("erro");
    expect(c.getState().problem).toBe("Não foi possível falar com o servidor das TVs.");
  });

  it("falha ao assinar o status avisa, mas a conexão segue ligada", () => {
    const c = setup();
    client.subscribeError = new Error("negado");
    client.connect();
    expect(c.getState().connection).toBe("conectado");
    expect(c.getState().problem).toBe("Não foi possível receber o status das TVs.");
  });
});

describe("envio de comandos", () => {
  it("sem conexão não envia nada e avisa com false", () => {
    const c = setup();
    expect(c.send({ tv: "all", action: "pause" })).toBe(false);
    expect(client.published).toEqual([]);
  });

  it("conectado, publica o JSON do protocolo no tópico de comandos, sem confirmação (QoS 0)", () => {
    const c = setup();
    client.connect();
    expect(c.send({ tv: "tv1", action: "switch", screen: "producao" })).toBe(true);
    expect(client.published).toEqual([
      { topic: CMD, message: '{"tv":"tv1","action":"switch","screen":"producao"}', options: { qos: 0 } },
    ]);
  });

  it("comando inválido é erro de programação: não vai para o broker", () => {
    const c = setup();
    client.connect();
    expect(() => c.send({ tv: "tv1", action: "explodir" } as never)).toThrow();
    expect(client.published).toEqual([]);
  });
});

describe("status das TVs", () => {
  it("guarda o status de cada TV, com tv1_2tvs no cartão tv1, e o tempo de rotação informado", () => {
    const c = setup();
    client.connect();
    client.message(STATUS, status("tv1_2tvs"));
    client.message(STATUS, status("tv2", ',"x":1').replace("producao", "originacao"));
    const state = c.getState();
    expect(state.tvs.tv1.status).toMatchObject({ screen: "producao", timer: "01:42", paused: false });
    expect(state.tvs.tv2.status).toMatchObject({ screen: "originacao" });
    expect(state.tvs.tv3.status).toBeNull();
    expect(state.signals).toEqual({ tv1: "online", tv2: "online", tv3: "aguardando" });
    expect(state.interval).toBe(120);
  });

  it("ignora o que não é status válido: outro tópico, lixo, TV desconhecida, mensagem enorme", () => {
    const c = setup();
    client.connect();
    const before = c.getState();
    client.message(CMD, status("tv1"));
    client.message(STATUS, "não é json");
    client.message(STATUS, status("tv9"));
    client.message(STATUS, status("tv1", `,"x":"${"a".repeat(2000)}"`));
    expect(c.getState()).toBe(before);
  });

  it("sem status por mais de 10 s a TV fica 'sem sinal', e volta a 'online' quando fala de novo", () => {
    const c = setup();
    client.connect();
    client.message(STATUS, status("tv1"));
    advance(10_000);
    expect(c.getState().signals.tv1).toBe("online");
    advance(2_000);
    expect(c.getState().signals.tv1).toBe("sem_sinal");
    // O último status continua guardado, só o sinal muda.
    expect(c.getState().tvs.tv1.status?.screen).toBe("producao");
    client.message(STATUS, status("tv1"));
    expect(c.getState().signals.tv1).toBe("online");
  });

  it("só avisa quem escuta quando algo mudou, não a cada segundo", () => {
    const c = setup();
    client.connect();
    client.message(STATUS, status("tv1"));
    advance(1_000);
    const listener = vi.fn();
    c.subscribe(listener);
    advance(4_000);
    expect(listener).not.toHaveBeenCalled();
    advance(7_000);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("uma enxurrada de mensagens vira poucos avisos, e o último status prevalece", () => {
    const c = setup();
    client.connect();
    advance(1_000);
    const listener = vi.fn();
    c.subscribe(listener);
    for (let i = 0; i < 500; i++) client.message(STATUS, status("tv1"));
    client.message(STATUS, status("tv1").replace("producao", "qualidade"));
    expect(listener).toHaveBeenCalledTimes(1);
    advance(200);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(c.getState().tvs.tv1.status?.screen).toBe("qualidade");
  });

  it("quem deixa de escutar não é mais avisado", () => {
    const c = setup();
    const listener = vi.fn();
    const stop = c.subscribe(listener);
    stop();
    client.connect();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("tópico de teste e encerramento", () => {
  it("usa o prefixo de teste nos dois tópicos e recusa um prefixo inválido", () => {
    const c = setup({ topicPrefix: "teste_tvs_abc" });
    client.connect();
    expect(client.subscribed).toEqual(["teste_tvs_abc/status"]);
    c.send({ tv: "all", action: "reload" });
    expect(client.published[0]?.topic).toBe("teste_tvs_abc/cmd");
    // O status do tópico real não vale quando o prefixo é de teste.
    client.message(STATUS, status("tv1"));
    expect(c.getState().tvs.tv1.status).toBeNull();
    expect(() => setup({ topicPrefix: "" })).toThrow();
  });

  it("dispose encerra a conexão na hora, para a conferência de sinal e ignora eventos tardios", () => {
    const c = setup();
    client.connect();
    client.message(STATUS, status("tv1"));
    const listener = vi.fn();
    c.subscribe(listener);
    c.dispose();
    expect(client.ended).toBe(true);
    client.message(STATUS, status("tv2"));
    client.connect();
    advance(30_000);
    expect(listener).not.toHaveBeenCalled();
    expect(c.getState().tvs.tv2.status).toBeNull();
    expect(c.send({ tv: "all", action: "pause" })).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
