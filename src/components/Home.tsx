import { SourceDownload } from "./SourceDownload";
import { lessons, roadmap, searchRoadmap, verification } from "../content";
import { fa, lessonHref, lessonLabel } from "../lib";

const METHOD = [
  "مسئله، هدف و پیش‌نیازها",
  "حداقل دو راه‌حل با مزایا و معایب و دلیل انتخاب",
  "طراحی و نمودار، سپس کد کامل گام‌به‌گام",
  "تغییرات نسبت به درس قبل",
  "تست، خطاهای رایج و راهنمای دیباگ",
  "نکته‌ی مدیریت پروژه (issue، branch، commit، refactor)",
  "تمرین با پاسخ و منابع رسمی",
  "علامت‌گذاری قابلیت‌های .NET 10 و 11 — فقط جایی که لازم بود",
];

export function Home({ query, done }: { query: string; done: Set<string> }) {
  const items = searchRoadmap(query);
  const totalTests = Math.max(0, ...verification.map((v) => v.testsPassed));
  const sdk = verification[0]?.sdk ?? "—";
  const first = lessons[0];

  return (
    <div className="pb-16">
      <section className="overflow-hidden rounded-3xl border border-[var(--border)] bg-gradient-to-br from-brand-600 via-brand-700 to-slate-900 p-6 text-white shadow-lg sm:p-10">
        <p className="m-0 text-sm font-medium text-brand-100">دوره‌ی مهندسی نرم‌افزار — پروژه‌محور</p>
        <h1 className="mt-2 text-3xl font-extrabold leading-snug sm:text-5xl">
          ساخت یک نرم‌افزار نقاشی
          <br />
          <span className="text-brand-100">با C#، WPF، OpenTK و .NET 11</span>
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-8 text-white/85 sm:text-lg">
          برای کسی که کمی C# بلد است ولی هنوز «تفکر مهندسی» و مدیریت یک پروژه‌ی بزرگ را تمرین نکرده. هر درس یک قابلیت واقعی اضافه می‌کند؛
          با طراحی، گزینه‌ها، تست، و صادقانه می‌گوییم چه چیزی اجرا و آزمایش شده و چه چیزی نه.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          {first && (
            <a href={lessonHref(first.id)} className="rounded-xl bg-white px-5 py-3 text-sm font-extrabold text-brand-700 shadow hover:bg-brand-50">
              شروع از درس ۱ ←
            </a>
          )}
          <a href="#roadmap" onClick={(e) => { e.preventDefault(); document.getElementById("roadmap")?.scrollIntoView({ behavior: "smooth" }); }} className="rounded-xl border border-white/40 px-5 py-3 text-sm font-bold hover:bg-white/10">
            نقشه‌ی دوره
          </a>
        </div>
      </section>

      <section className="mt-8 grid gap-4 md:grid-cols-2" aria-label="دانلودها">
        <SourceDownload className="group block w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-start transition hover:border-brand-500">
          <div className="text-lg font-extrabold">⬇ source.zip</div>
          <p className="my-1 text-sm text-[var(--muted)]">کل سورس سایت (TypeScript/Vite) و کدهای دوره‌ی C# به‌صورت پروژه‌ی قابل‌ساخت برای هر درس.</p>
          <span className="code-ltr text-xs text-brand-600 dark:text-brand-400">./source.zip</span>
        </SourceDownload>
        <a href="./HANDOFF.md" className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition hover:border-brand-500">
          <div className="text-lg font-extrabold">📄 HANDOFF.md</div>
          <p className="my-1 text-sm text-[var(--muted)]">معماری، سبک نوشتن، راه افزودن درس، درس‌های تمام‌شده و باقی‌مانده، منابع و موارد تأییدنشده.</p>
          <span className="code-ltr text-xs text-brand-600 dark:text-brand-400">./HANDOFF.md</span>
        </a>
      </section>

      <section className="mt-8 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5" aria-label="وضعیت صادقانه">
        <h2 className="m-0 text-lg font-extrabold">وضعیت صادقانه‌ی این نسخه</h2>
        <ul className="mb-0 mt-2 space-y-1 ps-5 text-sm leading-7">
          <li>
            <strong>{fa(lessons.length)} درس از {fa(roadmap.length)}</strong> کامل و منتشر شده؛ بقیه فقط در نقشه‌ی دوره هستند و عمداً نیمه‌کاره منتشر نشده‌اند.
          </li>
          <li>
            کدهای C# هر درس با .NET SDK <span className="code-ltr">{sdk}</span> کامپایل شده‌اند و <strong>{fa(totalTests)}</strong> تست واحد Core اجرا و موفق بوده است.
          </li>
          <li>
            برنامه‌ی WPF/OpenGL روی <strong>ویندوز با GPU اجرا نشده</strong> است (محیط ساخت لینوکس بود). این مورد کنار هر فایل مربوطه برچسب «آزمایش نشده» دارد.
          </li>
        </ul>
      </section>

      <section id="roadmap" className="mt-10">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <h2 className="m-0 text-2xl font-extrabold">نقشه‌ی دوره</h2>
          {query && (
            <span className="text-sm text-[var(--muted)]">
              {fa(items.length)} نتیجه برای «{query}»
            </span>
          )}
        </div>
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-[var(--muted)]">چیزی پیدا نشد. عبارت دیگری را امتحان کنید.</p>
        ) : (
          <ol className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((item) => {
              const card = (
                <>
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600/10 text-sm font-extrabold text-brand-700 dark:text-brand-100">
                      {lessonLabel(item.order)}
                    </span>
                    <h3 className="m-0 text-base font-bold">{item.title}</h3>
                    {item.published ? (
                      done.has(item.id) ? (
                        <span className="ms-auto text-xs font-bold text-emerald-600">✓ تمام‌شده</span>
                      ) : (
                        <span className="ms-auto rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">منتشرشده</span>
                      )
                    ) : (
                      <span className="ms-auto rounded-full bg-slate-500/15 px-2 py-0.5 text-[11px] text-[var(--muted)]">در برنامه</span>
                    )}
                  </div>
                  <p className="mb-0 mt-2 text-sm text-[var(--muted)]">{item.summary}</p>
                </>
              );
              return (
                <li key={item.order}>
                  {item.published ? (
                    <a href={lessonHref(item.id)} className="block h-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 transition hover:-translate-y-0.5 hover:border-brand-500 hover:shadow">
                      {card}
                    </a>
                  ) : (
                    <div className="h-full rounded-2xl border border-dashed border-[var(--border)] p-4 opacity-70" aria-disabled="true">
                      {card}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="mt-12">
        <h2 className="text-2xl font-extrabold">هر درس شامل چیست؟</h2>
        <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
          {METHOD.map((m) => (
            <li key={m} className="flex gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm">
              <span className="text-brand-500">✓</span>
              {m}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
