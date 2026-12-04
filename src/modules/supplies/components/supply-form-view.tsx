// Monta, no servidor, os dados do formulário de suprimento.
import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { canRegisterSupplies } from "../domain/rules";
import { getManufacturerChoices } from "../queries/catalog";
import { SuppliesAccessDenied, getSuppliesAccess } from "./supplies-access";
import { SupplyForm, type SupplyFormValues } from "./supply-form";

/** id ausente = cadastro novo. */
export async function SupplyFormView({ id }: { id?: string }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getSuppliesAccess();
  if (!access.allowed) return <SuppliesAccessDenied viewer={access.viewer} />;
  if (!canRegisterSupplies(access.viewer.role)) return <PrintersNotice title="Cadastro restrito" message="Somente administradores cadastram suprimentos." />;

  const supply = id !== undefined && /^\d{1,9}$/.test(id) ? await db.tonerModel.findUnique({ where: { id: Number(id) } }) : null;
  if (id !== undefined && !supply) return <PrintersNotice title="Suprimento não encontrado" message="Confira o endereço ou volte à lista de modelos." />;

  const manufacturers = await getManufacturerChoices(db, supply?.manufacturerId);
  if (manufacturers.length === 0) return <PrintersNotice title="Falta um cadastro antes" message="Cadastre um fabricante no Catálogo de impressoras." />;

  const initial: SupplyFormValues = supply
    ? {
        ...Object.fromEntries(Object.entries(supply).map(([k, v]) => [k, v === null ? "" : String(v)])),
        active: supply.active ? "on" : "",
        expectedUpdatedAt: supply.updatedAt.toISOString(),
      }
    : { type: "TONER" };

  return (
    <>
      <h3 className="text-base font-semibold">{supply ? `Editar ${supply.name}` : "Novo suprimento"}</h3>
      <SupplyForm key={initial.expectedUpdatedAt ?? "novo"} initial={initial} manufacturers={manufacturers} />
    </>
  );
}
