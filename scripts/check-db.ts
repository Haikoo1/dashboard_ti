// Conferência de integridade dos bancos real e de demonstração (SOMENTE LEITURA).
// Reconstrói cada PR a partir do histórico e compara com o que está gravado,
// confere a numeração, os comentários e as regras do banco.
//
// Uso: npm run db:check   (o banco precisa estar ligado: npm run db:up)
import "dotenv/config";
import { createPrismaClient } from "../src/lib/db";
import { checkAccessIntegrity } from "../src/modules/access/service/integrity";
import { checkKnowledgeIntegrity } from "../src/modules/knowledge/queries/integrity";
import { checkPrinterIntegrity } from "../src/modules/printers/queries/integrity";
import { checkSupplyIntegrity } from "../src/modules/supplies/queries/integrity";
import { checkIntegrity } from "../src/modules/tickets/queries/integrity";

const TARGETS = [
  { label: "real (gestao_ti)", url: process.env.DATABASE_URL },
  { label: "demonstração (gestao_ti_demo)", url: process.env.DEMO_DATABASE_URL },
];

async function main() {
  let failed = false;
  for (const target of TARGETS) {
    if (!target.url) {
      console.log(`\n• ${target.label}: endereço não configurado no .env, ignorado.`);
      continue;
    }
    const db = createPrismaClient(target.url);
    try {
      const [users, sectors, priorities, categories] = await Promise.all([
        db.user.count(),
        db.sector.count(),
        db.priority.count(),
        db.category.count(),
      ]);
      const report = await checkIntegrity(db, new Date());
      const printers = await checkPrinterIntegrity(db);
      const supplies = await checkSupplyIntegrity(db);
      const knowledge = await checkKnowledgeIntegrity(db);
      const vault = await checkAccessIntegrity(db);
      const ok =
        report.ticketProblems.length === 0 &&
        report.generalProblems.length === 0 &&
        printers.problems.length === 0 &&
        supplies.problems.length === 0 &&
        knowledge.problems.length === 0 &&
        vault.problems.length === 0;
      failed ||= !ok;

      console.log(`\n${ok ? "✔" : "✖"} Banco ${target.label}`);
      console.log(`  Cadastros: ${users} usuários, ${sectors} setores, ${priorities} prioridades, ${categories} categorias`);
      console.log(`  PRs: ${report.tickets} · eventos: ${report.events} · comentários: ${report.comments}`);
      console.log(`  Impressoras: ${printers.printers} · eventos: ${printers.events} · manutenções: ${printers.maintenances}`);
      console.log(`  Suprimentos: ${supplies.supplies} · movimentações: ${supplies.movements}`);
      if (knowledge.installed) {
        console.log(`  Base de Conhecimento: ${knowledge.articles} artigos · versões: ${knowledge.versions} · avaliações: ${knowledge.ratings} · sugestões: ${knowledge.suggestions}`);
      } else {
        console.log("  Base de Conhecimento: migrations ainda não aplicadas neste banco (nada a conferir).");
      }
      if (vault.installed) {
        console.log(`  Cofre de acessos: ${vault.accesses} acessos · senhas guardadas: ${vault.secrets} · eventos: ${vault.events} · chaves em uso: ${vault.keyIds.length}`);
      } else {
        console.log("  Cofre de acessos: migrations ainda não aplicadas neste banco (nada a conferir).");
      }
      for (const p of vault.problems.slice(0, 20)) console.log(`  ✖ Acesso ${p.name}: ${p.problems.join("; ")}`);
      for (const p of knowledge.problems.slice(0, 20)) console.log(`  ✖ Artigo ${p.name}: ${p.problems.join("; ")}`);
      for (const p of supplies.problems.slice(0, 20)) console.log(`  ✖ ${p.name}: ${p.problems.join("; ")}`);
      for (const p of printers.problems.slice(0, 20)) console.log(`  ✖ ${p.name}: ${p.problems.join("; ")}`);
      for (const p of report.generalProblems) console.log(`  ✖ ${p}`);
      for (const t of report.ticketProblems.slice(0, 20)) {
        console.log(`  ✖ ${t.number}`);
        for (const p of t.problems) console.log(`      - ${p}`);
      }
      if (report.ticketProblems.length > 20) console.log(`  … e mais ${report.ticketProblems.length - 20} PRs com problemas.`);
      if (ok) console.log("  Histórico íntegro: PRs, impressoras, saldos de estoque e versões da Base e senhas do cofre (presença e arquivamento) refeitos pelo histórico conferem com o gravado.");
    } finally {
      await db.$disconnect();
    }
  }
  if (failed) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
