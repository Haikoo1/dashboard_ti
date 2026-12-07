// Mostra o Markdown de um artigo. Monta elementos React a partir da árvore (nunca HTML),
// então o texto digitado não executa nada. Serve na leitura e na pré-visualização do editor.
import type { ReactNode } from "react";
import { parseMarkdown, type Block, type Inline } from "../domain/markdown";
import { CopyButton } from "./copy-button";

export function MarkdownView({ source }: { source: string }) {
  return <div className="space-y-4 text-sm leading-relaxed text-muted">{parseMarkdown(source).map((block, i) => renderBlock(block, i))}</div>;
}

function renderInline(nodes: Inline[]): ReactNode {
  return nodes.map((n, i) => {
    switch (n.t) {
      case "text":
        return n.v;
      case "br":
        return <br key={i} />;
      case "code":
        return (
          <code key={i} className="rounded bg-surface-3 px-1.5 py-0.5 font-mono text-[12px] text-text">
            {n.v}
          </code>
        );
      case "strong":
        return (
          <strong key={i} className="font-semibold text-text">
            {renderInline(n.c)}
          </strong>
        );
      case "em":
        return <em key={i}>{renderInline(n.c)}</em>;
      case "link": {
        const external = !n.href.startsWith("/");
        return (
          <a
            key={i}
            href={n.href}
            className="text-gold underline decoration-gold-line underline-offset-2 hover:text-gold-bright"
            {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {renderInline(n.c)}
          </a>
        );
      }
      case "image":
        // Imagem externa por endereço: sem enviar a origem da página e carregada sob demanda.
        // eslint-disable-next-line @next/next/no-img-element
        return <img key={i} src={n.src} alt={n.alt} loading="lazy" referrerPolicy="no-referrer" className="my-2 max-h-[28rem] max-w-full rounded-lg border border-border" />;
    }
  });
}

const HEADING_CLASS = {
  2: "mt-6 text-lg font-semibold tracking-tight text-text first:mt-0",
  3: "mt-5 text-base font-semibold text-text",
  4: "mt-4 text-sm font-semibold text-text",
} as const;

function renderBlock(block: Block, key: number): ReactNode {
  switch (block.type) {
    case "heading": {
      // A página já tem h1 (barra superior) e h2 (título do artigo): as seções começam em h3.
      const Tag = `h${block.level + 1}` as "h3" | "h4" | "h5";
      return (
        <Tag key={key} id={block.id} className={`${HEADING_CLASS[block.level]} scroll-mt-20`}>
          {renderInline(block.inline)}
        </Tag>
      );
    }
    case "paragraph":
      return <p key={key}>{renderInline(block.inline)}</p>;
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag key={key} className={`space-y-1.5 pl-5 ${block.ordered ? "list-decimal" : "list-disc"} marker:text-gold-dim`}>
          {block.items.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </Tag>
      );
    }
    case "quote":
      return (
        <blockquote key={key} className="space-y-3 border-l-2 border-gold-line bg-surface-2/60 py-2 pr-3 pl-4 text-muted">
          {block.blocks.map((b, i) => renderBlock(b, i))}
        </blockquote>
      );
    case "code":
      return (
        <figure key={key} className="overflow-hidden rounded-lg border border-border-strong bg-surface-2">
          <figcaption className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
            <span className="font-mono text-[11px] text-faint">{block.lang ?? "texto"}</span>
            <CopyButton text={block.text} />
          </figcaption>
          <pre className="overflow-x-auto p-3 font-mono text-[12.5px] leading-relaxed text-text">
            <code>{block.text}</code>
          </pre>
        </figure>
      );
    case "table":
      return (
        <div key={key} className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[420px] border-collapse text-left text-xs">
            <thead className="bg-surface-2 text-faint">
              <tr>
                {block.header.map((cell, i) => (
                  <th key={i} className="border-b border-border px-3 py-2 font-medium">
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className="border-b border-border/60 last:border-0">
                  {row.map((cell, c) => (
                    <td key={c} className="px-3 py-2 align-top">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "rule":
      return <hr key={key} className="border-border" />;
  }
}
