import type { Editor } from '@tiptap/core';
import { useEffect, useRef, useState } from 'react';
import { countWords, goalProgress } from '@/core/editor/wordCount';
import { useT } from '@/i18n/useT';

/**
 * Quiet word-goal indicator. The count is recomputed 300 ms after the last change (never per keystroke).
 * It is a `progressbar` for assistive tech but is NOT a live region: screen readers are told only once,
 * when the goal is reached, so typing is never interrupted.
 */
export function WordGoal({ editor, goal }: { editor: Editor; goal: number }) {
  const t = useT();
  const read = (): number => countWords(editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n', ' '));
  const [words, setWords] = useState(read);
  const [announce, setAnnounce] = useState('');
  const reached = useRef(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => setWords(read()), 300);
    };
    editor.on('update', refresh);
    return () => {
      editor.off('update', refresh);
      clearTimeout(timer);
    };
    // `read` closes over `editor` only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  useEffect(() => {
    if (words >= goal && !reached.current) {
      reached.current = true;
      setAnnounce(t('writing.goal.reached'));
    } else if (words < goal) {
      reached.current = false;
      setAnnounce('');
    }
  }, [words, goal, t]);

  const text = t('writing.goal.progress', { words, goal });
  return (
    <div className="dc-goal" data-print-hide>
      <div role="progressbar" aria-label={t('writing.goal.label')} aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(words, goal)} aria-valuetext={text}>
        <span>{text}</span>
        <span className="dc-goal-bar" aria-hidden="true">
          <span className="dc-goal-fill" style={{ inlineSize: `${goalProgress(words, goal) * 100}%` }} />
        </span>
      </div>
      <span className="sr-only" role="status">
        {announce}
      </span>
    </div>
  );
}
