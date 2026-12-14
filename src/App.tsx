import { useMemo, useState } from "react";
import { Home } from "./components/Home";
import { SourceDownload } from "./components/SourceDownload";
import { LessonView } from "./components/LessonView";
import { lessons, roadmap, searchRoadmap } from "./content";
import { fa, lessonHref, lessonLabel, useProgress, useRoute, useTheme } from "./lib";

function Sidebar({
  query,
  setQuery,
  activeId,
  done,
  onNavigate,
}: {
  query: string;
  setQuery: (q: string) => void;
  activeId?: string;
  done: Set<string>;
  onNavigate: () => void;
}) {
  const items = useMemo(() => searchRoadmap(query), [query]);
  const publishedIds = lessons.map((l) => l.id);
  const doneCount = publishedIds.filter((id) => done.has(id)).length;
  const percent = publishedIds.length ? Math.round((doneCount / publishedIds.length) * 100) : 0;

  return (
    <div className="flex h-full flex-col gap-4">
      <div>
        <label htmlFor="search" className="mb-1 block text-xs font-bold text-[var(--muted)]">
          جست‌وجو در دروس
        </label>
        <input
          id="search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="مثلاً Undo، فشار، blend…"
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none placeholder:text-[var(--muted)] focus:border-brand-500"
        />
      </div>

      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3" aria-label="پیشرفت شما">
        <div className="mb-1 flex items-center justify-between text-xs">
          <span className="font-bold">پیشرفت شما</span>
          <span>
            {fa(doneCount)} از {fa(publishedIds.length)} درس منتشرشده
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-2)]" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <div className={`h-full rounded-full bg-gradient-to-l from-emerald-500 to-brand-500 transition-all progress-width-${percent}`} />
        </div>
        <div className="mt-1 text-[11px] text-[var(--muted)]">کل دوره: {fa(roadmap.length)} درس</div>
      </div>

      <nav aria-label="فهرست دروس" className="min-h-0 flex-1 overflow-y-auto pe-1">
        <ol className="m-0 list-none space-y-1 p-0">
          {items.map((item) => {
            const active = item.id === activeId;
            const base = "flex items-center gap-2 rounded-lg px-3 py-2 text-sm";
            return (
              <li key={item.order}>
                {item.published ? (
                  <a
                    href={lessonHref(item.id)}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`${base} ${active ? "bg-brand-600 font-bold text-white" : "hover:bg-[var(--surface-2)]"}`}
                  >
                    <span className={`w-5 text-center text-xs ${active ? "text-white/80" : "text-[var(--muted)]"}`}>{lessonLabel(item.order)}</span>
                    <span className="flex-1">{item.title}</span>
                    {done.has(item.id) && <span aria-label="تمام‌شده">✓</span>}
                  </a>
                ) : (
                  <div className={`${base} cursor-not-allowed opacity-50`} aria-disabled="true" title="در برنامه — هنوز منتشر نشده">
                    <span className="w-5 text-center text-xs">{lessonLabel(item.order)}</span>
                    <span className="flex-1">{item.title}</span>
                    <span className="text-[10px]">به‌زودی</span>
                  </div>
                )}
              </li>
            );
          })}
          {items.length === 0 && <li className="px-3 py-4 text-sm text-[var(--muted)]">نتیجه‌ای یافت نشد.</li>}
        </ol>
      </nav>
    </div>
  );
}

export default function App() {
  const route = useRoute();
  const [dark, toggleTheme] = useTheme();
  const { done, toggle } = useProgress();
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  const lesson = route.name === "lesson" ? lessons.find((l) => l.id === route.id) : undefined;
  const notFound = route.name === "lesson" && !lesson;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur">
        <div className="mx-auto flex max-w-[88rem] items-center gap-3 px-4 py-3">
          <button
            type="button"
            className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm lg:hidden"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-controls="sidebar"
          >
            ☰ دروس
          </button>
          <a href="#/" className="flex items-center gap-2 font-extrabold" onClick={() => setMenuOpen(false)}>
            <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">🎨</span>
            <span className="text-sm sm:text-base">نقاشی با C# و OpenTK</span>
          </a>
          <nav className="ms-auto flex items-center gap-2 text-sm">
            <SourceDownload className="hidden rounded-lg border border-[var(--border)] px-3 py-1.5 hover:border-brand-500 sm:inline-block">source.zip</SourceDownload>
            <a href="./HANDOFF.md" className="hidden rounded-lg border border-[var(--border)] px-3 py-1.5 hover:border-brand-500 sm:inline-block">HANDOFF.md</a>
            <button
              type="button"
              onClick={toggleTheme}
              aria-pressed={dark}
              aria-label={dark ? "تغییر به حالت روشن" : "تغییر به حالت تیره"}
              className="rounded-lg border border-[var(--border)] px-3 py-1.5 hover:border-brand-500"
            >
              {dark ? "☀️ روشن" : "🌙 تیره"}
            </button>
          </nav>
        </div>
      </header>

      <div className="mx-auto flex max-w-[88rem] gap-8 px-4 pt-6">
        <aside
          id="sidebar"
          className={`${
            menuOpen ? "fixed inset-x-0 bottom-0 top-[57px] z-20 block bg-[var(--bg)] p-4" : "hidden"
          } lg:sticky lg:top-20 lg:block lg:h-[calc(100vh-6rem)] lg:w-72 lg:shrink-0 lg:bg-transparent lg:p-0`}
        >
          <Sidebar query={query} setQuery={setQuery} activeId={lesson?.id} done={done} onNavigate={() => setMenuOpen(false)} />
        </aside>

        <main className="min-w-0 flex-1" id="main">
          {lesson ? (
            <LessonView key={lesson.id} lesson={lesson} done={done.has(lesson.id)} onToggleDone={() => toggle(lesson.id)} />
          ) : notFound ? (
            <div className="rounded-2xl border border-dashed border-[var(--border)] p-10 text-center">
              <h1 className="text-2xl font-extrabold">این درس هنوز منتشر نشده</h1>
              <p className="text-[var(--muted)]">فقط درس‌های کامل منتشر می‌شوند. به <a className="text-brand-600 underline" href="#/">صفحه‌ی اصلی</a> برگردید.</p>
            </div>
          ) : (
            <Home query={query} done={done} />
          )}
        </main>
      </div>

      <footer className="mt-8 border-t border-[var(--border)] py-6 text-center text-xs text-[var(--muted)]">
        آموزش‌ها بر پایه‌ی مستندات رسمی Microsoft Learn، OpenTK و Khronos نوشته شده‌اند؛ هرچه تأیید نشد صریحاً علامت خورده است.
      </footer>
    </div>
  );
}
