import { Fragment, memo, useCallback, useId, useMemo, useRef, type ReactNode } from 'react';
import { Lexer, type Token, type Tokens } from 'marked';
import { writeClipboard } from '../clipboard';
import { classifyImage, classifyLink, MAX_NESTING_DEPTH, normalizePackagePath, slugify, truncateMarkdown } from './policy';
import './markdownView.css';

/**
 * Safe Markdown view. The source is lexed by `marked` (tokens only, its HTML renderer is never used) and every token is turned
 * into a React element. There is no `innerHTML`: raw HTML in the source is displayed as text, links and images pass through
 * `policy.ts`.
 */
export interface MarkdownProps {
  source: string;
  /** Returns a `blob:` URL for a package-relative image path (already normalised), or `undefined` while unknown. */
  resolveImage?(path: string): string | undefined;
  /** Called with a validated external URL after the user clicked it. Default: nothing (the host decides: confirm + open). */
  onOpenLink?(url: string): void;
  className?: string;
  /** Test hook / override of the 256 KiB cap. */
  maxBytes?: number;
}

interface RenderContext {
  idPrefix: string;
  resolveImage?(path: string): string | undefined;
  openLink(target: ReturnType<typeof classifyLink>, event: React.MouseEvent): void;
}

const TRUNCATION_NOTICE = 'This document is too large to display completely; the rest was cut off.';

/** Package-relative image paths mentioned in `source` (so the caller can load them before rendering). */
export function collectRelativeImages(source: string): string[] {
  const found = new Set<string>();
  const visit = (tokens: readonly Token[] | undefined): void => {
    for (const token of tokens ?? []) {
      if (token.type === 'image') {
        const decision = classifyImage((token as Tokens.Image).href);
        if (decision.kind === 'package') found.add(decision.path);
      }
      visit((token as Tokens.Generic).tokens);
      const items = (token as Tokens.List).items as readonly Tokens.ListItem[] | undefined;
      if (token.type === 'list' && items) for (const item of items) visit(item.tokens);
      if (token.type === 'table') {
        const table = token as Tokens.Table;
        for (const cell of table.header) visit(cell.tokens);
        for (const row of table.rows) for (const cell of row) visit(cell.tokens);
      }
    }
  };
  visit(safeLex(truncateMarkdown(source).text));
  return [...found];
}

export { normalizePackagePath };

/**
 * Lexes defensively: `marked` recurses per nesting level and overflows the stack on `>>>>…` bombs (found by the XSS corpus).
 * On any failure the document is shown as one plain paragraph instead of breaking the page.
 */
function safeLex(text: string): Token[] {
  try {
    return new Lexer({ gfm: true, breaks: false }).lex(text);
  } catch {
    const fallback: Tokens.Paragraph = { type: 'paragraph', raw: text, text, pre: false, tokens: [{ type: 'text', raw: text, text }] };
    return [fallback];
  }
}

function plainText(tokens: readonly Token[] | undefined): string {
  return (tokens ?? []).map((t) => ('tokens' in t && t.tokens ? plainText(t.tokens) : 'text' in t ? String(t.text) : '')).join('');
}

function renderInline(tokens: readonly Token[] | undefined, ctx: RenderContext): ReactNode[] {
  return (tokens ?? []).map((token, index) => <Fragment key={index}>{renderInlineToken(token, ctx)}</Fragment>);
}

function renderInlineToken(token: Token, ctx: RenderContext): ReactNode {
  switch (token.type) {
    case 'text':
    case 'escape': {
      const t = token as Tokens.Text;
      return t.tokens && t.tokens.length > 0 ? renderInline(t.tokens, ctx) : t.text;
    }
    case 'strong':
      return <strong>{renderInline((token as Tokens.Strong).tokens, ctx)}</strong>;
    case 'em':
      return <em>{renderInline((token as Tokens.Em).tokens, ctx)}</em>;
    case 'del':
      return <del>{renderInline((token as Tokens.Del).tokens, ctx)}</del>;
    case 'codespan':
      return <code className="md-code-inline">{(token as Tokens.Codespan).text}</code>;
    case 'br':
      return <br />;
    case 'html':
      // Raw HTML is never interpreted: show what the author wrote.
      return (token as Tokens.HTML).raw;
    case 'link': {
      const link = token as Tokens.Link;
      const target = classifyLink(link.href);
      const children = renderInline(link.tokens, ctx);
      if (target.kind === 'blocked') {
        return (
          <span className="md-link-blocked" title={`Link blocked: ${target.reason}`}>
            {children}
          </span>
        );
      }
      return (
        <a className="md-link" href={target.kind === 'external' ? target.url : `#${target.id}`} title={link.title ?? undefined} onClick={(e) => ctx.openLink(target, e)}>
          {children}
        </a>
      );
    }
    case 'image':
      return <MarkdownImage image={token as Tokens.Image} ctx={ctx} />;
    default:
      return 'raw' in token ? String(token.raw) : null;
  }
}

function MarkdownImage({ image, ctx }: { image: Tokens.Image; ctx: RenderContext }) {
  const decision = classifyImage(image.href);
  const alt = image.text || 'image';
  if (decision.kind === 'url') return <img className="md-img" src={decision.url} alt={alt} title={image.title ?? undefined} loading="lazy" decoding="async" />;
  if (decision.kind === 'package') {
    const url = ctx.resolveImage?.(decision.path);
    if (url) return <img className="md-img" src={url} alt={alt} title={image.title ?? undefined} loading="lazy" decoding="async" />;
    return <span className="md-img-missing" title={`Image not found in the package: ${decision.path}`}>[{alt}]</span>;
  }
  return <span className="md-img-missing" title={`Image not shown: ${decision.reason}`}>[{alt}]</span>;
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const copy = useCallback(() => void writeClipboard(code), [code]);
  return (
    <div className="md-code-block">
      <div className="md-code-head" dir="ltr">
        <span className="md-code-lang">{lang || 'text'}</span>
        <button type="button" className="md-copy" onClick={copy} aria-label={`Copy ${lang || 'code'} block`}>
          Copy
        </button>
      </div>
      <pre className="md-pre" dir="ltr" tabIndex={0}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderBlocks(tokens: readonly Token[], ctx: RenderContext, depth: number): ReactNode[] {
  return tokens.map((token, index) => <Fragment key={index}>{renderBlock(token, ctx, depth)}</Fragment>);
}

function renderBlock(token: Token, ctx: RenderContext, depth: number): ReactNode {
  if (depth > MAX_NESTING_DEPTH) return <p className="md-p" dir="auto">{token.raw.slice(0, 200)}</p>;
  switch (token.type) {
    case 'space':
      return null;
    case 'heading': {
      const heading = token as Tokens.Heading;
      const level = Math.min(6, Math.max(1, heading.depth));
      const Tag = `h${level}` as 'h1';
      return (
        <Tag className="md-h" dir="auto" id={`${ctx.idPrefix}${slugify(plainText(heading.tokens))}`}>
          {renderInline(heading.tokens, ctx)}
        </Tag>
      );
    }
    case 'paragraph':
      return <p className="md-p" dir="auto">{renderInline((token as Tokens.Paragraph).tokens, ctx)}</p>;
    case 'text': {
      const t = token as Tokens.Text;
      return <p className="md-p" dir="auto">{t.tokens ? renderInline(t.tokens, ctx) : t.text}</p>;
    }
    case 'code': {
      const code = token as Tokens.Code;
      return <CodeBlock code={code.text} lang={(code.lang ?? '').split(/\s/, 1)[0]} />;
    }
    case 'blockquote':
      return <blockquote className="md-quote" dir="auto">{renderBlocks((token as Tokens.Blockquote).tokens, ctx, depth + 1)}</blockquote>;
    case 'hr':
      return <hr className="md-hr" />;
    case 'list': {
      const list = token as Tokens.List;
      const items = list.items.map((item, i) => (
        <li key={i} className="md-li" dir="auto" data-task={item.task || undefined}>
          {item.task && <input type="checkbox" className="md-task" checked={Boolean(item.checked)} readOnly disabled aria-label={item.checked ? 'done' : 'not done'} />}
          {renderBlocks(item.tokens, ctx, depth + 1)}
        </li>
      ));
      return list.ordered ? (
        <ol className="md-list" dir="auto" start={typeof list.start === 'number' ? list.start : undefined}>{items}</ol>
      ) : (
        <ul className="md-list" dir="auto">{items}</ul>
      );
    }
    case 'table': {
      const table = token as Tokens.Table;
      const align = (i: number): 'left' | 'right' | 'center' | undefined => table.align[i] ?? undefined;
      return (
        <div className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {table.header.map((cell, i) => (
                  <th key={i} dir="auto" style={{ textAlign: align(i) }}>{renderInline(cell.tokens, ctx)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, i) => (
                    <td key={i} dir="auto" style={{ textAlign: align(i) }}>{renderInline(cell.tokens, ctx)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case 'html':
      // Raw HTML blocks are shown verbatim as text.
      return <pre className="md-raw-html" dir="ltr">{(token as Tokens.HTML).raw.trim()}</pre>;
    case 'def':
      return null;
    default:
      return 'raw' in token && token.raw.trim() !== '' ? <p className="md-p" dir="auto">{token.raw}</p> : null;
  }
}

export const Markdown = memo(function Markdown({ source, resolveImage, onOpenLink, className, maxBytes }: MarkdownProps) {
  const root = useRef<HTMLDivElement>(null);
  const instance = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const idPrefix = `md-${instance}-`;
  const { tokens, truncated } = useMemo(() => {
    const cut = truncateMarkdown(source, maxBytes);
    return { tokens: safeLex(cut.text), truncated: cut.truncated };
  }, [source, maxBytes]);

  const openLink = useCallback(
    (target: ReturnType<typeof classifyLink>, event: React.MouseEvent): void => {
      event.preventDefault();
      if (target.kind === 'external') onOpenLink?.(target.url);
      else if (target.kind === 'anchor') {
        const slug = target.id.toLowerCase();
        root.current?.querySelector<HTMLElement>(`[id="${CSS.escape(`${idPrefix}${slug}`)}"]`)?.scrollIntoView({ block: 'start' });
      }
    },
    [idPrefix, onOpenLink],
  );

  const ctx = useMemo<RenderContext>(() => ({ idPrefix, resolveImage, openLink }), [idPrefix, resolveImage, openLink]);
  return (
    <div ref={root} className={`md${className ? ` ${className}` : ''}`}>
      {renderBlocks(tokens, ctx, 0)}
      {truncated && <p className="md-truncated" role="note">{TRUNCATION_NOTICE}</p>}
    </div>
  );
});
