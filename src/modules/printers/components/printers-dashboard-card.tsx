// Resumo discreto das impressoras no Dashboard. Só para a equipe de TI e quando
// houver equipamentos; mostra a situação atual, independente do período.
import { ArrowRight, Printer } from "lucide-react";
import Link from "next/link";
import { db } from "@/lib/db";
import { formatNumber } from "@/modules/dashboard/domain/format";
import { getPrinterOverview } from "../queries/overview";
import { getPrintersAccess } from "./printers-access";

export async function PrintersDashboardCard({ now }: { now: Date }) {
  const access = await getPrintersAccess();
  if (!access.allowed) return null;
  const data = await getPrinterOverview(db, now);
  if (data.total === 0) return null;
  const parts = [
    `${formatNumber(data.total)} ${data.total === 1 ? "cadastrada" : "cadastradas"}`,
    `${formatNumber(data.byStatus.MANUTENCAO)} em manutenção`,
    `${formatNumber(data.byStatus.INDISPONIVEL)} ${data.byStatus.INDISPONIVEL === 1 ? "indisponível" : "indisponíveis"}`,
  ];
  return (
    <Link href="/impressoras" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-border bg-surface px-4 py-3 text-xs transition-colors hover:border-gold-line">
      <Printer className="size-4 text-gold" aria-hidden />
      <span className="font-semibold text-text">Impressoras agora</span>
      <span className="text-muted">{parts.join(" · ")}</span>
      <span className={data.attention.length > 0 ? "text-warning" : "text-faint"}>
        {data.attention.length === 0 ? "nenhuma precisa de atenção" : `${formatNumber(data.attention.length)} ${data.attention.length === 1 ? "precisa" : "precisam"} de atenção`}
      </span>
      <ArrowRight className="ml-auto size-3.5 text-gold" aria-hidden />
    </Link>
  );
}
