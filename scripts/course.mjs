#!/usr/bin/env node
/**
 * ابزار دوره — کد C# هر درس «منبع حقیقت»ش داخل src/content/lessons/*.ts است.
 * این اسکریپت همان کدها را به پروژه‌ی واقعی .NET تبدیل می‌کند تا بتوان آن‌ها را کامپایل و تست کرد.
 *
 *   node scripts/course.mjs extract 3        → course-code/lesson-03 (تجمعی: درس ۱ تا ۳)
 *   node scripts/course.mjs verify           → ساخت + تست همه‌ی درس‌ها و نوشتن src/content/verification.json
 *   node scripts/course.mjs verify 2         → فقط تا درس ۲
 *
 * متغیر محیطی DOTNET می‌تواند مسیر dotnet را بدهد.
 */
import { buildSync } from "esbuild";
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const root = resolve(import.meta.dirname, "..");
const dotnet = process.env.DOTNET || "dotnet";

async function loadLessons() {
  const out = join(tmpdir(), `course-bundle-${Date.now()}.mjs`);
  buildSync({
    entryPoints: [join(root, "src/content/lessons/index.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: out,
    logLevel: "error",
  });
  const mod = await import(pathToFileURL(out).href);
  return mod.lessons;
}

const pad = (n) => String(n).padStart(2, "0");

function extract(lessons, upTo) {
  const dir = join(root, "course-code", `lesson-${pad(upTo)}`);
  rmSync(dir, { recursive: true, force: true });
  for (const lesson of lessons.filter((l) => l.order <= upTo).sort((a, b) => a.order - b.order)) {
    for (const step of lesson.steps) {
      for (const f of step.files ?? []) {
        if (f.snippetOnly) continue;
        const target = join(dir, f.path);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, f.code.replace(/^\n/, ""), "utf8");
      }
    }
  }
  return dir;
}

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { code: r.status ?? 1, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  const lessons = await loadLessons();
  const published = lessons.map((l) => l.order).sort((a, b) => a - b);

  if (cmd === "extract") {
    console.log(extract(lessons, Number(arg)));
    return;
  }
  if (cmd === "figures") {
    // node scripts/course.mjs figures 7 → public/figures/*.png (مرجع CPU؛ نه عکس GPU)
    const dir = extract(lessons, Number(arg));
    const out = join(root, "public", "figures");
    mkdirSync(out, { recursive: true });
    const r = run(dotnet, ["run", "--project", "tools/PaintApp.Preview", "-c", "Release", "--", out], dir);
    console.log(r.out.split("\n").slice(-20).join("\n"));
    process.exit(r.code);
  }
  if (cmd !== "verify") {
    console.error("usage: course.mjs extract <n> | verify [n] | figures <n>");
    process.exit(2);
  }

  const sdk = run(dotnet, ["--version"], root).out.trim();
  const targets = arg ? [Number(arg)] : published;
  const resultsPath = join(root, "src/content/verification.json");
  const previous = existsSync(resultsPath) ? JSON.parse(readFileSync(resultsPath, "utf8")) : [];
  const byLesson = new Map(previous.map((e) => [e.lesson, e]));

  for (const n of targets) {
    const lesson = lessons.find((l) => l.order === n);
    const dir = extract(lessons, n);
    console.log(`\n=== درس ${n}: ${lesson.title} → ${dir}`);
    let build = run(dotnet, ["build", "src/PaintApp.Wpf", "-nologo", "-v", "q", "-warnaserror"], dir);
    if (build.code === 0 && existsSync(join(dir, "tools/PaintApp.Preview"))) {
      const tool = run(dotnet, ["build", "tools/PaintApp.Preview", "-nologo", "-v", "q", "-warnaserror"], dir);
      if (tool.code !== 0) build = tool;
    }
    const entry = { lesson: lesson.id, build: build.code === 0 ? "ok" : "failed", testsPassed: 0, testsFailed: 0, sdk, at: new Date().toISOString() };
    if (build.code !== 0) console.log(build.out.split("\n").slice(0, 40).join("\n"));
    else {
      const test = run(dotnet, ["test", "tests/PaintApp.Core.Tests", "-nologo"], dir);
      const m = /Failed:\s+(\d+),\s+Passed:\s+(\d+)/.exec(test.out);
      if (m) {
        entry.testsFailed = Number(m[1]);
        entry.testsPassed = Number(m[2]);
      } else {
        console.log(test.out.split("\n").slice(-40).join("\n"));
        entry.testsFailed = -1;
      }
      if (test.code !== 0) console.log(test.out.split("\n").slice(-40).join("\n"));
    }
    console.log(JSON.stringify(entry));
    byLesson.set(entry.lesson, entry);
  }
  writeFileSync(resultsPath, JSON.stringify([...byLesson.values()], null, 2) + "\n", "utf8");
}

main();
