// Painéis da Base de Conhecimento nas telas de impressora e de toner. Mostram só o que o usuário pode ler.
import type { User } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { articleScope } from "../domain/rules";
import { getArticlesForPrinter, getArticlesForToner } from "../queries/equipment";
import { RelatedArticles } from "./related-articles";

export async function PrinterKnowledge({
  viewer,
  printer,
}: {
  viewer: User;
  printer: { id: number; modelId: number; model: { name: string; manufacturerId: number; manufacturer: { name: string } } };
}) {
  const scope = articleScope(viewer);
  if (!scope) return null;
  const articles = await getArticlesForPrinter(db, scope, {
    id: printer.id,
    modelId: printer.modelId,
    manufacturerId: printer.model.manufacturerId,
    modelName: printer.model.name,
    manufacturerName: printer.model.manufacturer.name,
  });
  return <RelatedArticles articles={articles} emptyHint="Nenhum artigo publicado trata desta impressora, do modelo ou do fabricante." />;
}

export async function SupplyKnowledge({ viewer, supply }: { viewer: User; supply: { id: number; manufacturerId: number; manufacturer: { name: string } } }) {
  const scope = articleScope(viewer);
  if (!scope) return null;
  const articles = await getArticlesForToner(db, scope, { id: supply.id, manufacturerId: supply.manufacturerId, manufacturerName: supply.manufacturer.name });
  return <RelatedArticles articles={articles} emptyHint="Nenhum artigo publicado trata deste modelo de toner ou do fabricante." />;
}
