import { lazy, Suspense, useEffect } from 'react';
import { contextKeys } from '@/actions/contextKeys';
import './search.css';
import { usePopup } from './popupStore';

const SearchEverywhere = lazy(() => import('./SearchEverywhere'));
const ListPopup = lazy(() => import('./ListPopup'));
const Switcher = lazy(() => import('./Switcher'));
const FindPopup = lazy(() => import('./find/FindPopup'));

/** Renders the single open popup. Popups mount on open and unmount on close (no hidden DOM). */
export function SearchHost() {
  const p = usePopup((s) => s.current);
  const token = usePopup((s) => s.token);
  useEffect(() => {
    if (!p) {
      contextKeys.set('popupOpen', false);
      contextKeys.set('searchEverywhereOpen', false);
    }
  }, [p]);
  if (!p) return null;
  return (
    <Suspense fallback={null}>
      {p.kind === 'se' ? <SearchEverywhere key={token} tab={p.tab} initial={p.initial} /> : null}
      {p.kind === 'list' ? <ListPopup key={token} spec={p.spec} /> : null}
      {p.kind === 'switcher' ? <Switcher key={token} reverse={p.reverse} /> : null}
      {p.kind === 'find' ? <FindPopup key={token} replace={p.replace} initial={p.initial} /> : null}
    </Suspense>
  );
}
