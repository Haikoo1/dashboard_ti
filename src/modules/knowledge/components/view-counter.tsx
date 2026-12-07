"use client";

// Registra uma consulta por artigo a cada sessão do navegador (não conta recarregamentos).
import { useEffect } from "react";
import { registerViewAction } from "../actions";

export function ViewCounter({ articleId }: { articleId: number }) {
  useEffect(() => {
    const key = `kb-view-${articleId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Sem sessionStorage: conta mesmo assim.
    }
    void registerViewAction(articleId);
  }, [articleId]);
  return null;
}
