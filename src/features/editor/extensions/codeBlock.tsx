import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n/useT';
import { CODE_LANGUAGES, lowlight } from '../lowlight';

function CodeBlockView({ node, updateAttributes }: NodeViewProps) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const language = typeof node.attrs['language'] === 'string' ? node.attrs['language'] : '';
  // A language that is not in the curated list (e.g. imported "elixir") must stay selectable.
  const known = CODE_LANGUAGES.some((l) => l.id === language);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = (): void => {
    void navigator.clipboard
      .writeText(node.textContent)
      .then(() => {
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => undefined);
  };

  return (
    // Code is always left-to-right, even inside an RTL document (identifiers, operators, indentation).
    <NodeViewWrapper className="dc-code" dir="ltr">
      <div className="dc-code-bar" contentEditable={false}>
        <select
          className="dc-code-lang"
          aria-label={t('ed.code.language')}
          value={language}
          onChange={(event) => updateAttributes({ language: event.target.value || null })}
        >
          <option value="">{t('ed.code.plain')}</option>
          {known || language === '' ? null : <option value={language}>{language}</option>}
          {CODE_LANGUAGES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
        <button type="button" className="dc-code-copy" onClick={copy}>
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          <span>{copied ? t('ed.code.copied') : t('ed.code.copy')}</span>
        </button>
      </div>
      <pre spellCheck={false}>
        <NodeViewContent as="code" />
      </pre>
    </NodeViewWrapper>
  );
}

export const CodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView);
  },
}).configure({ lowlight, defaultLanguage: null });
