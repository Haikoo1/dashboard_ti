"use client";

// Liga a tela ao controlador das TVs. A biblioteca MQTT só é baixada quando a tela abre, e a conexão
// fecha quando a tela sai.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createTvController, INITIAL_REMOTE_STATE, type MqttLike, type RemoteState, type TvController } from "../connection";
import type { TvCommand } from "../domain/protocol";

const NEVER_CHANGES = () => () => {};
const INITIAL = () => INITIAL_REMOTE_STATE;
const START_FAILED: RemoteState = {
  ...INITIAL_REMOTE_STATE,
  connection: "erro",
  problem: "Não foi possível iniciar o controle das TVs.",
};

export function useTvRemote(): { state: RemoteState; send: (command: TvCommand) => boolean } {
  const [controller, setController] = useState<TvController | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let created: TvController | null = null;

    import("mqtt")
      .then(({ connect }) => {
        if (cancelled) return;
        created = createTvController({
          connect: (url, options) => connect(url, options) as unknown as MqttLike,
          secure: window.location.protocol === "https:",
          // Só para testes: um prefixo próprio mantém o teste longe das TVs de verdade. Variável
          // ausente = tópicos reais. Vazia ou inválida: o controle não inicia (nunca cai nos tópicos reais).
          topicPrefix: process.env.NEXT_PUBLIC_TVS_TOPIC_PREFIX,
          clock: () => performance.now(),
        });
        setController(created);
      })
      .catch((error: unknown) => {
        console.error(error);
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      created?.dispose();
      setController(null);
    };
  }, []);

  const current = useSyncExternalStore(controller?.subscribe ?? NEVER_CHANGES, controller?.getState ?? INITIAL, INITIAL);
  const send = useCallback((command: TvCommand) => controller?.send(command) ?? false, [controller]);

  return { state: failed ? START_FAILED : current, send };
}
