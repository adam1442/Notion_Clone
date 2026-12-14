import type { ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { isTauri } from "@tauri-apps/api/core";
import { CodeBlock } from "./CodeBlock";
import { lessons, verificationFor } from "../content";
import type { Callout, Lesson } from "../content/types";
import { fa, Inline, lessonHref, lessonLabel } from "../lib";

const calloutStyle: Record<Callout["kind"], { label: string; cls: string }> = {
  tip: { label: "نکته", cls: "border-emerald-500/40 bg-emerald-500/10" },
  warn: { label: "هشدار", cls: "border-rose-500/40 bg-rose-500/10" },
  net: { label: "قابلیت جدید .NET", cls: "border-brand-500/40 bg-brand-500/10" },
  unverified: { label: "تأییدنشده / آزمایش‌نشده", cls: "border-amber-500/50 bg-amber-500/10" },
  info: { label: "یادآوری", cls: "border-sky-500/40 bg-sky-500/10" },
};

function CalloutBox({ c }: { c: Callout }) {
  const s = calloutStyle[c.kind];
  return (
    <aside className={`my-4 rounded-xl border-s-4 border px-4 py-3 text-sm ${s.cls}`}>
      <div className="mb-1 font-bold">
        {s.label}
        {c.title ? ` — ${c.title}` : ""}
      </div>
      <p className="m-0 leading-8">
        <Inline text={c.text} />
      </p>
    </aside>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="mt-12">
      <h2 className="mb-4 border-b border-[var(--border)] pb-2 text-2xl font-extrabold">{title}</h2>
      {children}
    </section>
  );
}

function Bullets({ items, mark }: { items: string[]; mark?: string }) {
  return (
    <ul className="m-0 list-none space-y-2 p-0">
      {items.map((t, i) => (
        <li key={i} className="flex gap-2">
          <span aria-hidden className="mt-0.5 select-none text-brand-500">
            {mark ?? "•"}
          </span>
          <span>
            <Inline text={t} />
          </span>
        </li>
      ))}
    </ul>
  );
}

const SECTIONS: [string, string][] = [
  ["problem", "مسئله و هدف"],
  ["prereq", "پیش‌نیازها"],
  ["solutions", "راه‌حل‌ها و انتخاب"],
  ["design", "طراحی و نمودار"],
  ["steps", "کد گام‌به‌گام"],
  ["changes", "تغییرات نسبت به درس قبل"],
  ["testing", "تست، خطاها و دیباگ"],
  ["pm", "مدیریت پروژه"],
  ["exercises", "تمرین با پاسخ"],
  ["dotnet", "قابلیت‌های .NET 10 و 11"],
  ["resources", "منابع"],
  ["verify", "وضعیت راستی‌آزمایی"],
];

export function LessonView({
  lesson,
  done,
  onToggleDone,
}: {
  lesson: Lesson;
  done: boolean;
  onToggleDone: () => void;
}) {
  const v = verificationFor(lesson);
  const idx = lessons.findIndex((l) => l.id === lesson.id);
  const prev = idx > 0 ? lessons[idx - 1] : undefined;
  const next = idx < lessons.length - 1 ? lessons[idx + 1] : undefined;

  return (
    <div className="flex gap-8">
      <article className="min-w-0 flex-1 pb-16">
        <header>
          <p className="text-sm font-bold text-brand-600 dark:text-brand-400">درس {lessonLabel(lesson.order)} از {fa(26)}</p>
          <h1 className="mt-1 text-3xl font-extrabold leading-snug sm:text-4xl">{lesson.title}</h1>
          <p className="mt-2 text-lg text-[var(--muted)]">{lesson.subtitle}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1">⏱ حدود {fa(lesson.minutes)} دقیقه</span>
            {lesson.tags.map((t) => (
              <span key={t} className="rounded-full bg-brand-500/10 px-3 py-1 text-brand-700 dark:text-brand-100">
                {t}
              </span>
            ))}
          </div>

          <div
            className={`mt-5 rounded-xl border px-4 py-3 text-sm ${
              v?.build === "ok" ? "border-emerald-500/40 bg-emerald-500/10" : "border-amber-500/50 bg-amber-500/10"
            }`}
          >
            {v?.build === "ok" ? (
              <>
                <strong>صداقت درباره‌ی کد:</strong> کدهای C# این درس با .NET SDK {v.sdk} <strong>کامپایل شده‌اند</strong> (روی لینوکس با
                <code className="inline-code mx-1">EnableWindowsTargeting</code>) و <strong>{fa(v.testsPassed)}</strong> تست واحد Core (تجمعی تا این
                درس) اجرا و موفق بوده‌اند. برنامه‌ی WPF/OpenGL روی ویندوز و GPU واقعی <strong>اجرا نشده</strong> است.
              </>
            ) : (
              <>نتیجه‌ی ساخت این درس تأیید نشده است.</>
            )}
          </div>
        </header>

        <Section id="problem" title="۱. مسئله و هدف">
          {lesson.problem.story.map((p, i) => (
            <p key={i} className="my-3">
              <Inline text={p} />
            </p>
          ))}
          <h3 className="mb-2 mt-5 font-bold">هدف‌های این درس</h3>
          <Bullets items={lesson.problem.goals} mark="◆" />
        </Section>

        <Section id="prereq" title="۲. پیش‌نیازها">
          <Bullets items={lesson.prerequisites} mark="✓" />
        </Section>

        <Section id="solutions" title="۳. راه‌حل‌ها، مزایا و معایب، و دلیل انتخاب">
          <div className="grid gap-4 lg:grid-cols-1">
            {lesson.solutions.map((s) => (
              <div
                key={s.name}
                className={`rounded-xl border p-4 ${
                  s.chosen ? "border-brand-500 bg-brand-500/5 ring-1 ring-brand-500/40" : "border-[var(--border)] bg-[var(--surface)]"
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="m-0 text-lg font-bold">{s.name}</h3>
                  {s.chosen && <span className="rounded-full bg-brand-600 px-2.5 py-0.5 text-xs font-bold text-white">انتخاب‌شده</span>}
                </div>
                <p className="my-2 text-[var(--muted)]">
                  <Inline text={s.description} />
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 text-sm font-bold text-emerald-700 dark:text-emerald-300">مزایا</div>
                    <Bullets items={s.pros} mark="＋" />
                  </div>
                  <div>
                    <div className="mb-1 text-sm font-bold text-rose-700 dark:text-rose-300">معایب</div>
                    <Bullets items={s.cons} mark="－" />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-xl border border-brand-500/40 bg-brand-500/10 p-4">
            <strong>دلیل انتخاب: </strong>
            <Inline text={lesson.decision} />
          </div>
        </Section>

        <Section id="design" title="۴. طراحی و نمودار">
          {lesson.design.text.map((p, i) => (
            <p key={i} className="my-3">
              <Inline text={p} />
            </p>
          ))}
          <figure className="my-5">
            <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-4" tabIndex={0} role="region" aria-label="نمودار">
              <pre className="diagram m-0 min-w-max text-[12.5px]">{lesson.design.diagram.replace(/^\n/, "").replace(/\s+$/, "")}</pre>
            </div>
            <figcaption className="mt-2 text-center text-sm text-[var(--muted)]">{lesson.design.diagramCaption}</figcaption>
          </figure>
        </Section>

        <Section id="steps" title="۵. ساخت گام‌به‌گام با کد کامل">
          {lesson.steps.map((step, i) => (
            <div key={step.title} className="mt-8">
              <h3 className="mb-2 text-xl font-bold">
                <span className="me-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 align-middle text-sm text-white">
                  {fa(i + 1)}
                </span>
                {step.title}
              </h3>
              {step.body.map((p, j) => (
                <p key={j} className="my-2">
                  <Inline text={p} />
                </p>
              ))}
              {step.figures?.map((fig) => (
                <figure key={fig.src} className="my-4 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                  <img src={fig.src} alt={fig.alt} loading="lazy" className="mx-auto h-auto max-w-full rounded-lg" />
                  <figcaption className="mt-2 text-center text-sm text-[var(--muted)]">
                    <Inline text={fig.caption} />
                  </figcaption>
                </figure>
              ))}
              {step.files?.map((f) => <CodeBlock key={f.path} file={f} verification={v} />)}
              {step.callouts?.map((c, k) => <CalloutBox key={k} c={c} />)}
            </div>
          ))}
        </Section>

        <Section id="changes" title="۶. تغییرات نسبت به درس قبل">
          <Bullets items={lesson.changes} />
        </Section>

        <Section id="testing" title="۷. تست، خطاهای رایج و دیباگ">
          <h3 className="mb-2 font-bold">تست دستی</h3>
          <Bullets items={lesson.testing.manual} mark="☐" />
          <h3 className="mb-2 mt-6 font-bold">تست خودکار</h3>
          <Bullets items={lesson.testing.automated} mark="▸" />
          <h3 className="mb-2 mt-6 font-bold">خطاهای رایج</h3>
          <div className="space-y-3">
            {lesson.testing.commonErrors.map((e) => (
              <div key={e.error} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="font-bold text-rose-700 dark:text-rose-300">
                  <Inline text={e.error} />
                </div>
                <p className="my-1 text-sm">
                  <span className="font-bold">علت: </span>
                  <Inline text={e.cause} />
                </p>
                <p className="m-0 text-sm">
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">رفع: </span>
                  <Inline text={e.fix} />
                </p>
              </div>
            ))}
          </div>
          <h3 className="mb-2 mt-6 font-bold">راهنمای دیباگ</h3>
          <Bullets items={lesson.testing.debug} mark="🔍" />
        </Section>

        <Section id="pm" title="۸. نکته‌ی مدیریت پروژه">
          <h3 className="mb-2 font-bold">{lesson.projectManagement.title}</h3>
          <Bullets items={lesson.projectManagement.points} mark="◆" />
          {lesson.projectManagement.example && <CodeBlock file={lesson.projectManagement.example} verification={v} />}
        </Section>

        <Section id="exercises" title="۹. تمرین با پاسخ">
          <p className="text-sm text-[var(--muted)]">
            ابتدا خودتان حل کنید، بعد پاسخ را باز کنید. توجه: کدِ پاسخ تمرین‌ها جزو پروژه‌ی ساخته‌شده نیست و مگر خلاف آن نوشته شده باشد،
            <strong> آزمایش نشده </strong>است.
          </p>
          {lesson.exercises.map((ex, i) => (
            <div key={i} className="my-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="font-bold">
                تمرین {fa(i + 1)}: <Inline text={ex.q} />
              </div>
              {ex.hint && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-amber-700 dark:text-amber-300">راهنمایی</summary>
                  <p className="mt-1">
                    <Inline text={ex.hint} />
                  </p>
                </details>
              )}
              <details className="mt-2">
                <summary className="cursor-pointer font-medium text-brand-600 dark:text-brand-400">نمایش پاسخ</summary>
                <p className="mt-2">
                  <Inline text={ex.answer} />
                </p>
                {ex.answerCode && (
                  <CodeBlock file={{ path: `exercise-${i + 1}.cs`, lang: "csharp", code: ex.answerCode }} isExercise />
                )}
              </details>
            </div>
          ))}
        </Section>

        <Section id="dotnet" title="۱۰. قابلیت‌های جدید .NET 10 و 11 (فقط جاهایی که واقعاً استفاده شد)">
          {lesson.dotnetNotes.length > 0 ? (
            <div className="space-y-3">
              {lesson.dotnetNotes.map((n) => (
                <div key={n.feature} className="rounded-xl border border-brand-500/40 bg-brand-500/5 p-4">
                  <span className="me-2 rounded-md bg-brand-600 px-2 py-0.5 text-xs font-bold text-white">.NET {n.version}</span>
                  <strong>{n.feature}</strong>
                  <p className="my-1 text-sm">
                    <span className="font-bold">کجا استفاده شد: </span>
                    <Inline text={n.usedWhere} />
                  </p>
                  <a className="code-ltr text-xs text-brand-600 underline dark:text-brand-400" href={n.url} target="_blank" rel="noreferrer noopener" onClick={(event) => { if (isTauri()) { event.preventDefault(); void openUrl(n.url); } }}>
                    {n.url}
                  </a>
                </div>
              ))}
            </div>
          ) : null}
          {lesson.dotnetNoNewNote && (
            <p className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
              <Inline text={lesson.dotnetNoNewNote} />
            </p>
          )}
        </Section>

        <Section id="resources" title="۱۱. منابع">
          <ul className="m-0 list-none space-y-2 p-0">
            {lesson.resources.map((r) => (
              <li key={r.url} className="flex flex-wrap items-baseline gap-2">
                <a href={r.url} target="_blank" rel="noreferrer noopener" onClick={(event) => { if (isTauri()) { event.preventDefault(); void openUrl(r.url); } }} className="font-medium text-brand-600 underline dark:text-brand-400">
                  {r.title}
                </a>
                <span className="rounded border border-[var(--border)] px-1.5 text-[10px] text-[var(--muted)]">{r.kind === "official" ? "رسمی" : "جامعه"}</span>
                <span
                  className={`rounded px-1.5 text-[10px] ${
                    r.verified ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  {r.verified ? "بررسی‌شده" : "تأییدنشده"}
                </span>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="verify" title="۱۲. وضعیت راستی‌آزمایی این درس">
          <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
            <table className="w-full text-sm">
              <tbody>
                <tr className="border-b border-[var(--border)]">
                  <th className="bg-[var(--surface-2)] p-3 text-start">کامپایل (‎-warnaserror‎)</th>
                  <td className="p-3">{v?.build === "ok" ? "موفق ✓" : "تأییدنشده"}</td>
                </tr>
                <tr className="border-b border-[var(--border)]">
                  <th className="bg-[var(--surface-2)] p-3 text-start">تست واحد Core</th>
                  <td className="p-3">{v ? `${fa(v.testsPassed)} موفق، ${fa(Math.max(0, v.testsFailed))} ناموفق` : "—"}</td>
                </tr>
                <tr className="border-b border-[var(--border)]">
                  <th className="bg-[var(--surface-2)] p-3 text-start">SDK</th>
                  <td className="code-ltr p-3">{v?.sdk ?? "—"}</td>
                </tr>
                <tr className="border-b border-[var(--border)]">
                  <th className="bg-[var(--surface-2)] p-3 text-start">اجرا روی ویندوز و GPU</th>
                  <td className="p-3 font-bold text-amber-700 dark:text-amber-300">انجام نشده</td>
                </tr>
                <tr>
                  <th className="bg-[var(--surface-2)] p-3 text-start">تاریخ بررسی</th>
                  <td className="p-3">{v ? new Date(v.at).toLocaleDateString("fa-IR") : "—"}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-sm text-[var(--muted)]">
            این اعداد را اسکریپت <code className="inline-code">scripts/course.mjs verify</code> از خروجی واقعی <code className="inline-code">dotnet build/test</code> می‌نویسد؛
            دستی تایپ نشده‌اند.
          </p>
        </Section>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-6">
          <button
            type="button"
            onClick={onToggleDone}
            className={`rounded-xl px-5 py-2.5 text-sm font-bold transition ${
              done ? "bg-emerald-600 text-white hover:bg-emerald-700" : "bg-brand-600 text-white hover:bg-brand-700"
            }`}
          >
            {done ? "✓ تکمیل‌شده (برای برداشتن بزنید)" : "علامت‌گذاری به‌عنوان تمام‌شده"}
          </button>
          <nav className="flex gap-3 text-sm" aria-label="پیمایش درس‌ها">
            {prev && (
              <a href={lessonHref(prev.id)} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 hover:border-brand-500">
                → درس قبل: {prev.title}
              </a>
            )}
            {next ? (
              <a href={lessonHref(next.id)} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 hover:border-brand-500">
                درس بعد: {next.title} ←
              </a>
            ) : (
              <span className="rounded-xl border border-dashed border-[var(--border)] px-4 py-2 text-[var(--muted)]">درس بعدی هنوز منتشر نشده است</span>
            )}
          </nav>
        </div>
      </article>

      <aside className="sticky top-20 hidden h-fit w-56 shrink-0 xl:block" aria-label="فهرست این درس">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
          <div className="mb-2 font-bold">در این درس</div>
          <ul className="m-0 list-none space-y-1.5 p-0">
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); }} className="text-[var(--muted)] hover:text-brand-600 dark:hover:text-brand-400">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
