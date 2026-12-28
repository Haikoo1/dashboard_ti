import { describe, expect, it } from "vitest";
import {
  DEFAULT_TOPIC_PREFIX,
  INTERVAL_DEFAULT_SECONDS,
  INTERVAL_MAX_SECONDS,
  INTERVAL_MIN_SECONDS,
  INTERVAL_STEP_SECONDS,
  INTERVAL_PRESETS,
  STATUS_TIMEOUT_MS,
  THREE_TVS_STORAGE_KEY,
  TV_SCREENS,
  brokerUrl,
  encodeCommand,
  formatSecondsText,
  intervalCommand,
  parseStatus,
  parseThreeTvsPreference,
  resolveTopicPrefix,
  screenLabel,
  serializeThreeTvsPreference,
  switchCommand,
  tvSignal,
  tvTopics,
  visibleTvs,
  type TvCommand,
} from "./protocol";

// Estes testes congelam o "contrato" com o Index (exibicao_tvs/index.html), que não pode mudar:
// qualquer diferença aqui deixaria as TVs sem resposta.

describe("endereço do broker e tópicos", () => {
  it("usa a porta 8884 com SSL em HTTPS e a 8000 sem SSL, como o Remote original", () => {
    expect(brokerUrl(true)).toBe("wss://broker.hivemq.com:8884/mqtt");
    expect(brokerUrl(false)).toBe("ws://broker.hivemq.com:8000/mqtt");
  });

  it("os tópicos padrão são exatamente os que o Index assina e publica", () => {
    expect(DEFAULT_TOPIC_PREFIX).toBe("sua_empresa_pbi_painel_99");
    expect(tvTopics()).toEqual({ cmd: "sua_empresa_pbi_painel_99/cmd", status: "sua_empresa_pbi_painel_99/status" });
  });

  it("aceita um prefixo de teste e nunca cai no tópico real por engano", () => {
    expect(tvTopics("teste_tvs_abc")).toEqual({ cmd: "teste_tvs_abc/cmd", status: "teste_tvs_abc/status" });
    expect(resolveTopicPrefix(undefined)).toBe(DEFAULT_TOPIC_PREFIX);
    expect(resolveTopicPrefix("teste_tvs_abc")).toBe("teste_tvs_abc");
    // Só "ausente" é o tópico real. Variável de teste em branco ou com espaços é recusada, em vez de
    // voltar ao tópico real.
    for (const bad of ["", "  ", " sua_empresa_pbi_painel_99 ", "a#", "a+b", "a b", "/inicio", "fim/", "a//b", "ab", "x".repeat(81), "çedilha"]) {
      expect(() => resolveTopicPrefix(bad), bad).toThrow();
    }
  });
});

describe("comandos enviados às TVs", () => {
  it("geram exatamente o JSON do Remote original (mesma ordem de campos)", () => {
    expect(encodeCommand({ tv: "tv1", action: "switch", screen: "producao" })).toBe(
      '{"tv":"tv1","action":"switch","screen":"producao"}',
    );
    expect(encodeCommand({ tv: "all", action: "pause" })).toBe('{"tv":"all","action":"pause"}');
    expect(encodeCommand({ tv: "tv3", action: "resume" })).toBe('{"tv":"tv3","action":"resume"}');
    expect(encodeCommand({ tv: "tv2", action: "reload" })).toBe('{"tv":"tv2","action":"reload"}');
    expect(encodeCommand({ tv: "all", action: "set_interval", interval: 120 })).toBe(
      '{"tv":"all","action":"set_interval","interval":120}',
    );
  });

  it("switchCommand monta a troca de tela e recusa TV ou tela que o Index não conhece", () => {
    expect(switchCommand("tv1", "rankings")).toEqual({ tv: "tv1", action: "switch", screen: "rankings" });
    expect(switchCommand("tv3", "novo_bi")).toEqual({ tv: "tv3", action: "switch", screen: "novo_bi" });
    expect(() => switchCommand("tv9" as never, "producao")).toThrow();
    expect(() => switchCommand("tv1", "outra" as never)).toThrow();
    // "all" também troca de tela no Index, mas o Remote original nunca envia isso.
    expect(() => switchCommand("all" as never, "producao")).toThrow();
  });

  it("as cinco telas do Index estão disponíveis, na ordem do Remote original", () => {
    expect(TV_SCREENS.map((s) => s.id)).toEqual(["producao", "qualidade", "originacao", "recebimentos", "novo_bi", "rankings"]);
    expect(TV_SCREENS.map((s) => s.label)).toEqual(["Produção", "Qualidade", "Originação", "Recebimentos", "Expedição", "Rankings"]);
  });

  it("o intervalo vai sempre para todas as TVs, inteiro e dentro de 10 a 600 s", () => {
    expect(INTERVAL_MIN_SECONDS).toBe(10);
    expect(INTERVAL_MAX_SECONDS).toBe(600);
    expect(intervalCommand(120)).toEqual({ tv: "all", action: "set_interval", interval: 120 });
    expect(intervalCommand(3)).toEqual({ tv: "all", action: "set_interval", interval: 10 });
    expect(intervalCommand(9999).interval).toBe(600);
    expect(intervalCommand(45.6).interval).toBe(46);
    expect(() => intervalCommand(Number.NaN)).toThrow();
    expect(() => intervalCommand(Number.POSITIVE_INFINITY)).toThrow();
  });

  it("os atalhos de tempo são os do Remote original", () => {
    expect(INTERVAL_PRESETS).toEqual([
      { seconds: 30, label: "30 Segundos" },
      { seconds: 60, label: "1 Minuto" },
      { seconds: 120, label: "2 Minutos" },
      { seconds: 300, label: "5 Minutos" },
    ]);
  });

  it("encodeCommand recusa o que o Index ignoraria ou interpretaria errado", () => {
    expect(() => encodeCommand({ tv: "tv1", action: "explodir" } as unknown as TvCommand)).toThrow();
    expect(() => encodeCommand({ tv: "tv1", action: "set_interval", interval: 60 } as unknown as TvCommand)).toThrow();
    expect(() => encodeCommand({ tv: "all", action: "switch", screen: "producao" } as unknown as TvCommand)).toThrow();
    for (const interval of [5, 601, 12.5, Number.NaN]) {
      expect(() => encodeCommand({ tv: "all", action: "set_interval", interval }), String(interval)).toThrow();
    }
    expect(encodeCommand({ tv: "all", action: "set_interval", interval: 10 })).toContain('"interval":10');
    expect(encodeCommand({ tv: "all", action: "set_interval", interval: 600 })).toContain('"interval":600');
  });

  it("o controle deslizante começa em 120 s e anda de 5 em 5, como o original", () => {
    expect(INTERVAL_DEFAULT_SECONDS).toBe(120);
    expect(INTERVAL_STEP_SECONDS).toBe(5);
  });
});

describe("status recebido das TVs", () => {
  // Exatamente o que o Index publica em sendStatus().
  const fromIndex = '{"tv":"tv1_2tvs","active_screen":"producao","is_paused":false,"tv_timer":"01:42","rotate_interval":120}';

  it("lê o status do Index e mapeia tv1_2tvs e tv2_2tvs para os cartões tv1 e tv2", () => {
    expect(parseStatus(fromIndex)).toEqual({
      tv: "tv1",
      mode: "tv1_2tvs",
      screen: "producao",
      paused: false,
      timer: "01:42",
      interval: 120,
    });
    expect(parseStatus(fromIndex.replace("tv1_2tvs", "tv2_2tvs"))?.tv).toBe("tv2");
    expect(parseStatus(fromIndex.replace("tv1_2tvs", "tv3"))).toMatchObject({ tv: "tv3", mode: "tv3" });
    expect(parseStatus(fromIndex.replace("tv1_2tvs", "tv2"))?.tv).toBe("tv2");
  });

  it("ignora o que não é status de uma TV conhecida (o broker é público: qualquer um publica ali)", () => {
    expect(parseStatus("não é json")).toBeNull();
    expect(parseStatus("[1,2]")).toBeNull();
    expect(parseStatus("null")).toBeNull();
    expect(parseStatus('"texto"')).toBeNull();
    expect(parseStatus(fromIndex.replace("tv1_2tvs", "tv9"))).toBeNull();
    expect(parseStatus(fromIndex.replace("tv1_2tvs", "constructor"))).toBeNull();
    expect(parseStatus(fromIndex.replace("false", '"não"'))).toBeNull();
    expect(parseStatus(`{"tv":"tv1","is_paused":false,"x":"${"a".repeat(2000)}"}`)).toBeNull();
    // Limite exato de 1000 caracteres.
    const base = '{"tv":"tv1","is_paused":false,"x":""}';
    const pad = (n: number) => base.replace('"x":""', `"x":"${"a".repeat(n - base.length)}"`);
    expect(pad(1000)).toHaveLength(1000);
    expect(parseStatus(pad(1000))).not.toBeNull();
    expect(parseStatus(pad(1001))).toBeNull();
  });

  it("chaves herdadas como __proto__ não enganam a leitura", () => {
    const evil = '{"__proto__":{"is_paused":true},"tv":"tv1","is_paused":false}';
    expect(parseStatus(evil)).toMatchObject({ tv: "tv1", paused: false });
    expect(parseStatus('{"__proto__":{"tv":"tv1","is_paused":false}}')).toBeNull();
  });

  it("campos fora do formato viram valores neutros, sem derrubar a tela", () => {
    const odd = parseStatus('{"tv":"tv1","active_screen":42,"is_paused":true,"tv_timer":"<b>oi</b>","rotate_interval":"x"}');
    expect(odd).toEqual({ tv: "tv1", mode: "tv1", screen: "", paused: true, timer: "--:--", interval: null });
    expect(parseStatus(fromIndex.replace('"rotate_interval":120', '"rotate_interval":0'))?.interval).toBeNull();
    expect(parseStatus(fromIndex.replace('"rotate_interval":120', '"rotate_interval":99999'))?.interval).toBeNull();
    expect(parseStatus(fromIndex.replace('"rotate_interval":120', '"rotate_interval":12.5'))?.interval).toBeNull();
    // Tempo fora de 10 a 600 s (o limite do controle) não é aceito como tempo de rotação.
    expect(parseStatus(fromIndex.replace('"rotate_interval":120', '"rotate_interval":5'))?.interval).toBeNull();
    expect(parseStatus(fromIndex.replace('"rotate_interval":120', '"rotate_interval":601'))?.interval).toBeNull();
    expect(parseStatus(fromIndex.replace('"rotate_interval":120', '"rotate_interval":10'))?.interval).toBe(10);
    expect(parseStatus(fromIndex.replace('"rotate_interval":120', '"rotate_interval":600'))?.interval).toBe(600);
  });

  it("a tela só é aceita como nome simples: texto longo, com controle ou com inversão de direção vira vazio", () => {
    expect(parseStatus(fromIndex.replace("producao", "tela_nova-2"))?.screen).toBe("tela_nova-2");
    expect(parseStatus(fromIndex.replace("producao", "x".repeat(40)))?.screen).toHaveLength(40);
    expect(parseStatus(fromIndex.replace("producao", "x".repeat(41)))?.screen).toBe("");
    expect(parseStatus(fromIndex.replace("producao", "a\\u202eb"))?.screen).toBe("");
    expect(parseStatus(fromIndex.replace("producao", "a\\nb"))?.screen).toBe("");
    expect(parseStatus(fromIndex.replace("producao", "<b>x</b>"))?.screen).toBe("");
  });

  it("nome da tela: conhecido, desconhecido ou vazio", () => {
    expect(screenLabel("novo_bi")).toBe("Expedição");
    expect(screenLabel("producao")).toBe("Produção");
    expect(screenLabel("tela_nova")).toBe("tela_nova");
    expect(screenLabel("")).toBe("---");
  });

  it("sinal da TV: aguardando, online ou sem sinal", () => {
    expect(STATUS_TIMEOUT_MS).toBe(10_000);
    expect(tvSignal(null, 5_000)).toBe("aguardando");
    expect(tvSignal(1_000, 3_000)).toBe("online");
    expect(tvSignal(1_000, 1_000 + STATUS_TIMEOUT_MS)).toBe("online");
    expect(tvSignal(1_000, 1_000 + STATUS_TIMEOUT_MS + 1)).toBe("sem_sinal");
    // Relógio que andou para trás: continua online em vez de dar erro.
    expect(tvSignal(5_000, 1_000)).toBe("online");
  });
});

describe("textos e preferências do controle", () => {
  it("formata o tempo de rotação como o Remote original", () => {
    expect(formatSecondsText(30)).toBe("30 Segundos");
    expect(formatSecondsText(1)).toBe("1 Segundo");
    expect(formatSecondsText(60)).toBe("1 Minuto (60s)");
    expect(formatSecondsText(120)).toBe("2 Minutos (120s)");
    expect(formatSecondsText(90)).toBe("1m 30s (90s)");
    expect(formatSecondsText(600)).toBe("10 Minutos (600s)");
    expect(formatSecondsText(Number.NaN)).toBe("---");
    expect(formatSecondsText(-5)).toBe("---");
  });

  it("mostra TV 1 (esquerda), TV 3 (centro) e TV 2 (direita) com 3 TVs, e só TV 1 e TV 2 com 2", () => {
    expect(visibleTvs(true).map((t) => t.id)).toEqual(["tv1", "tv3", "tv2"]);
    expect(visibleTvs(false).map((t) => t.id)).toEqual(["tv1", "tv2"]);
    expect(visibleTvs(true).map((t) => t.title)).toEqual(["TV 1 (Esquerda)", "TV 3 (Centro)", "TV 2 (Direita)"]);
    expect(visibleTvs(true).map((t) => t.subtitle)).toEqual([
      "Produção / Qualidade / Rankings",
      "Qualidade / Recebimentos / Expedição",
      "Originação / Recebimentos / Expedição",
    ]);
  });

  it("guarda a escolha de 2 ou 3 TVs com a mesma chave e os mesmos valores do original", () => {
    expect(THREE_TVS_STORAGE_KEY).toBe("mode3TVs");
    expect(serializeThreeTvsPreference(true)).toBe("true");
    expect(serializeThreeTvsPreference(false)).toBe("false");
    expect(parseThreeTvsPreference("true")).toBe(true);
    expect(parseThreeTvsPreference("false")).toBe(false);
    expect(parseThreeTvsPreference(null)).toBe(false);
    expect(parseThreeTvsPreference("qualquer")).toBe(false);
  });
});
