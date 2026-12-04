// Nomes exibidos para os valores gravados.
import type { PrintTechnology, PrinterConnection, PrinterKind, TonerColor } from "@/generated/prisma/enums";

export const KIND_LABEL: Record<PrinterKind, string> = {
  IMPRESSORA: "Impressora",
  MULTIFUNCIONAL: "Multifuncional",
  ETIQUETAS: "Etiquetas / cupom",
  PLOTTER: "Plotter",
  OUTRO: "Outro",
};

export const TECHNOLOGY_LABEL: Record<PrintTechnology, string> = {
  LASER: "Laser",
  LED: "LED",
  JATO_DE_TINTA: "Jato de tinta / tanque",
  TERMICA: "Térmica",
  MATRICIAL: "Matricial",
  OUTRA: "Outra",
};

export const CONNECTION_LABEL: Record<PrinterConnection, string> = { REDE: "Rede", USB: "USB", OUTRA: "Outra" };

export const TONER_COLOR_LABEL: Record<TonerColor, string> = {
  PRETO: "Preto",
  CIANO: "Ciano",
  MAGENTA: "Magenta",
  AMARELO: "Amarelo",
  TRICOLOR: "Tricolor",
  OUTRA: "Outra",
};

/** Suprimentos sem cor (cilindro, kit de manutenção etc.) mostram um traço. */
export const tonerColorLabel = (color: TonerColor | null) => (color ? TONER_COLOR_LABEL[color] : "—");

export const colorLabel = (color: boolean | null) => (color === null ? "Não informado" : color ? "Colorida" : "Monocromática");
