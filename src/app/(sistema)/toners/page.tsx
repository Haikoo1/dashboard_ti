import { redirect } from "next/navigation";

// A visão geral do módulo chega junto com os indicadores; até lá, a entrada é a lista.
export default function TonersPage() {
  redirect("/toners/modelos");
}
