import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { HomeRoute, NotFound, PageView } from '@/features/page/PageView';
import { AppShell } from './AppShell';

/*
 * The Design Gallery (#/_design) is dev tooling: it exists only under `vite` dev or
 * `vite build --mode gallery`. The condition is a compile-time constant, so production builds
 * tree-shake the dynamic import and ship none of it.
 */
const Gallery =
  import.meta.env.DEV || import.meta.env.MODE === 'gallery'
    ? lazy(() => import('@/features/gallery/DesignGallery'))
    : null;

const AgendaPage = lazy(() => import('@/features/agenda/AgendaPage'));

/** HashRouter routes: works from any static host/path and from file:// without server rewrites. */
export function AppRoutes() {
  return (
    <Routes>
      {Gallery ? (
        <Route
          path="_design"
          element={
            <Suspense fallback={null}>
              <Gallery />
            </Suspense>
          }
        />
      ) : null}
      <Route element={<AppShell />}>
        <Route index element={<HomeRoute />} />
        <Route path="p/:id" element={<PageView />} />
        <Route
          path="my-day"
          element={
            <Suspense fallback={null}>
              <AgendaPage />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
