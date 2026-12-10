import { Lock } from "lucide-react";
import type { Metadata } from "next";
import { LoginForm } from "@/modules/auth/components/login-form";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm rounded-xl border border-border bg-surface-2 p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-lg border border-gold-line bg-gold-soft text-gold">
            <Lock className="size-4" aria-hidden />
          </span>
          <div>
            <h1 className="text-base font-semibold">Gestão de TI</h1>
            <p className="text-xs text-faint">Entre para continuar.</p>
          </div>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
