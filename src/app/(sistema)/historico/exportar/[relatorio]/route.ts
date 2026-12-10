// Download dos relatórios do Histórico: /historico/exportar/listagem?formato=xlsx&status=encerrados
// Somente leitura. Só a equipe de TI (técnicos e administradores) pode exportar;
// os comentários internos só aparecem nesses arquivos, nunca para solicitantes.
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireLogin } from "@/modules/auth/require-login";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { canAccessHistory } from "@/modules/history/domain/access";
import { EXPORT_FORMATS, EXPORT_KINDS, buildReport, renderReport, type ExportFormat, type ExportKind } from "@/modules/history/export";
import { getCurrentUser } from "@/modules/people/current-user";

export async function GET(request: NextRequest, ctx: RouteContext<"/historico/exportar/[relatorio]">) {
  await requireLogin();
  const { relatorio } = await ctx.params;
  if (!(EXPORT_KINDS as readonly string[]).includes(relatorio)) return text(404, "Relatório não encontrado.");
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const format = params.formato;
  if (!(EXPORT_FORMATS as readonly string[]).includes(format)) return text(400, "Formato inválido: use formato=xlsx ou formato=pdf.");

  if (!(await isDatabaseReachable(db))) return text(503, "O banco de dados está desligado. Rode npm run db:up e tente novamente.");
  const viewer = await getCurrentUser();
  if (!viewer || !canAccessHistory(viewer)) {
    return text(403, "Exportação restrita à equipe de TI. Escolha um técnico ou administrador como usuário atual.");
  }

  const report = await buildReport(db, relatorio as ExportKind, params, viewer, new Date());
  if (!report) return text(404, "PR não encontrado.");
  const file = await renderReport(report, format as ExportFormat);
  return new Response(new Uint8Array(file.body), {
    headers: {
      "Content-Type": file.contentType,
      // PDF abre no navegador (e pode ser salvo); os botões usam "download" para baixar direto.
      "Content-Disposition": `${format === "pdf" ? "inline" : "attachment"}; filename="${file.fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}

function text(status: number, message: string) {
  return new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
