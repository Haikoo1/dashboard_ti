"use client";

// Barra de formatação do editor: insere a sintaxe Markdown no campo de texto.
import { Bold, Code, FileCode2, Heading2, Italic, Link2, List, ListOrdered, Quote, Table2, type LucideIcon } from "lucide-react";
import type { RefObject } from "react";
import { applyFormat, type FormatKind } from "../domain/toolbar";

const BUTTONS: { kind: FormatKind; label: string; icon: LucideIcon }[] = [
  { kind: "heading", label: "Título de seção", icon: Heading2 },
  { kind: "bold", label: "Negrito", icon: Bold },
  { kind: "italic", label: "Itálico", icon: Italic },
  { kind: "list", label: "Lista", icon: List },
  { kind: "numbered", label: "Lista numerada", icon: ListOrdered },
  { kind: "quote", label: "Citação", icon: Quote },
  { kind: "code", label: "Código em linha", icon: Code },
  { kind: "codeblock", label: "Bloco de código", icon: FileCode2 },
  { kind: "link", label: "Link", icon: Link2 },
  { kind: "table", label: "Tabela", icon: Table2 },
];

export function MarkdownToolbar({ target }: { target: RefObject<HTMLTextAreaElement | null> }) {
  function apply(kind: FormatKind) {
    const el = target.current;
    if (!el) return;
    const { value, start, end } = applyFormat(el.value, el.selectionStart, el.selectionEnd, kind);
    // O setter nativo mantém o formulário e o React em sincronia com o novo texto.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.focus();
    el.setSelectionRange(start, end);
  }

  return (
    <div role="toolbar" aria-label="Formatação do texto" className="flex flex-wrap gap-1 rounded-t-lg border border-b-0 border-border-strong bg-surface-3 p-1">
      {BUTTONS.map(({ kind, label, icon: Icon }) => (
        <button
          key={kind}
          type="button"
          title={label}
          aria-label={label}
          onClick={() => apply(kind)}
          className="rounded-md p-1.5 text-muted hover:bg-surface hover:text-text"
        >
          <Icon className="size-4" aria-hidden />
        </button>
      ))}
    </div>
  );
}
