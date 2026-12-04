"use client";

import { useState } from "react";
import { Notice } from "@/modules/people/components/panel-parts";
import type { MovementSupplyChoices } from "../queries/movements";
import { MovementDialog } from "./movement-dialog";

export function MovementsToolbar({ supplies, canAdjust }: { supplies: MovementSupplyChoices; canAdjust: boolean }) {
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <MovementDialog supplies={supplies} canAdjust={canAdjust} onSuccess={setNotice} />
      </div>
      {notice && (
        <div className="overflow-hidden rounded-xl border border-border">
          <Notice message={notice} onClose={() => setNotice(null)} />
        </div>
      )}
    </div>
  );
}
