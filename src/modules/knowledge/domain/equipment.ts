// Vínculo de artigos com equipamentos: impressoras, modelos de impressora, modelos de toner e fabricantes.
export const MAX_EQUIPMENT_LINKS = 50;

export const EQUIPMENT_KINDS = ["printers", "printerModels", "tonerModels", "manufacturers"] as const;
export type EquipmentKind = (typeof EQUIPMENT_KINDS)[number];

export const EQUIPMENT_LABEL: Record<EquipmentKind, string> = {
  printers: "Impressoras",
  printerModels: "Modelos de impressora",
  tonerModels: "Modelos de toner",
  manufacturers: "Fabricantes",
};

export type EquipmentIds = Record<EquipmentKind, number[]>;

/** "3, 5 7" → [3, 5, 7]: só inteiros positivos, sem repetição. Texto fora do formato vira `invalid`. */
export function parseIdList(text: string | undefined): { ids: number[]; invalid: boolean } {
  const ids: number[] = [];
  let invalid = false;
  for (const raw of (text ?? "").split(/[\s,;]+/)) {
    if (!raw) continue;
    if (!/^\d{1,9}$/.test(raw) || Number(raw) < 1) invalid = true;
    else if (!ids.includes(Number(raw))) ids.push(Number(raw));
  }
  return { ids, invalid };
}

export const emptyEquipment = (): EquipmentIds => ({ printers: [], printerModels: [], tonerModels: [], manufacturers: [] });

export const equipmentTotal = (e: EquipmentIds) => EQUIPMENT_KINDS.reduce((sum, k) => sum + e[k].length, 0);
