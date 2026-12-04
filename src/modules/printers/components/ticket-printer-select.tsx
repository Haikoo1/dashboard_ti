// Caixa "Impressora" dos formulários de PR: primeiro as do setor do chamado.
import type { SelectHTMLAttributes } from "react";
import type { TicketPrinterOption } from "../queries/tickets";

type Props = Omit<SelectHTMLAttributes<HTMLSelectElement>, "name" | "children"> & { options: TicketPrinterOption[]; sectorName?: string };

export function TicketPrinterSelect({ options, sectorName, ...select }: Props) {
  const own = options.filter((p) => p.sectorName === sectorName);
  const others = options.filter((p) => p.sectorName !== sectorName);
  const items = (list: TicketPrinterOption[]) =>
    list.map((p) => (
      <option key={p.id} value={p.id}>
        {[p.name, p.sectorName, [p.location, p.room].filter(Boolean).join(", ")].filter(Boolean).join(" — ")}
      </option>
    ));
  return (
    <select name="printerId" {...select}>
      <option value="">Nenhuma</option>
      {own.length > 0 ? (
        <>
          <optgroup label={`Do setor ${sectorName}`}>{items(own)}</optgroup>
          {others.length > 0 && <optgroup label="Outros setores">{items(others)}</optgroup>}
        </>
      ) : (
        items(others)
      )}
    </select>
  );
}
