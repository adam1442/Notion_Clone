import { useEffect, useRef, useState } from 'react';
import { executeAction } from '@/actions/registry';
import { Button } from '@/ui/Button';
import { Markdown } from '@/ui/markdown';
import { GUIDE } from '../strings.guide';
import { Skeleton } from '../ui/kit/kit';
import { ARTICLES, loadArticle } from './articles';
import { useLearn } from './learnStore';

const T = GUIDE.learn;

export default function LearnDrawer() {
  const article = useLearn((s) => s.article);
  const { show, close } = useLearn.getState();
  const [doc, setDoc] = useState<Awaited<ReturnType<typeof loadArticle>> | 'failed' | null>(null);
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.focus();
    return () => before?.focus();
  }, []);
  useEffect(() => {
    let dead = false;
    setDoc(null);
    if (article) void loadArticle(article).then((d) => { if (!dead) setDoc(d); }, () => { if (!dead) setDoc('failed'); });
    return () => { dead = true; };
  }, [article]);
  return (
    <aside ref={root} tabIndex={-1} className="kp-learn" aria-label={T.title} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      <header className="kp-row">
        {article ? <Button size="sm" onClick={() => show(null)}>{T.back}</Button> : <h3>{T.title}</h3>}
        <span className="kp-head-grow" />
        <Button size="sm" variant="ghost" onClick={close}>{T.close}</Button>
      </header>
      <div className="kp-learn-body">
        {!article ? (
          <ul className="kp-learn-list">{ARTICLES.map((a) => <li key={a.id}><button type="button" onClick={() => show(a.id)}>{a.title}</button></li>)}</ul>
        ) : doc === 'failed' ? <p role="alert">{T.failed}</p> : !doc ? <><p className="kp-muted" role="status">{T.loading}</p><Skeleton rows={6} height={14} /></> : (
          <Markdown source={doc.text} resolveImage={(p) => doc.images[p]} />
        )}
      </div>
      <footer><Button size="sm" onClick={() => void executeAction('profiler.playground')}>{T.playground}</Button></footer>
    </aside>
  );
}
