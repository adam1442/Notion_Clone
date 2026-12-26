# Agents.md — وبسایت آموزشی Kekenik Profiler (تحویل)

## درخواست کاربر
سایت آموزشی فارسی، کامل و تصویری (اسکرین‌شات واقعی) دربارهٔ پروفایلر https://github.com/adam1442/Kekenik-Code برای تازه‌کارها.
main نباید تغییر کند. توکن را هرگز در فایل ننویس. سقف کاربر: حدود ۷۰ tool call.

## وضعیت: نسخهٔ کامل اول ساخته شده و build می‌شود
- سایت: `src/App.tsx` (همهٔ فصل‌ها در آرایهٔ `chapters`)، تصاویر: `src/assets/shots` (فقط استفاده‌شده‌ها)، `index.html`.
- ۱۷ فصل + چک‌لیست + بزرگ‌نمایی تصویر.

## محیط تصویرگیری
شاخهٔ `docs/profiler-tutorial-harness` در ریپو، پوشهٔ `tools/tutorial-harness` (bridge.mjs، bridgePlatform.ts، vite.config.ts، driver.mjs، اسکریپت‌ها، demo/).
1. .NET 10 SDK در /tmp/dotnet (dotnet-install.sh)؛ Playwright + ws در /tmp/pw؛ `npm ci --ignore-scripts`.
2. `dotnet publish tools/ProfilerHost -c Release -o /tmp/ide/tools/profiler-host` و کپی `ProfilerHost` به `ProfilerHost.exe`.
3. demo/ShopDemo و demo/sim را در /tmp/work بگذار؛ اول sim را build کن.
4. ۴GB swap (`sudo /sbin/swapon`)، `npx vite build -c tools/tutorial-harness/vite.config.ts --outDir /tmp/dist`، سپس scripts/restart.sh.
نکته‌ها: `pkill -f` می‌تواند خود شِل را بکشد؛ تصویر را هم‌زمان با تولیدش نخوان؛ WPF روی لینوکس نیست و Dispatcher شبیه‌سازی شده (در سایت گفته شده).

## کارهای اختیاری باقی‌مانده
- تصویر اختصاصی برای Why alive?، Retained size محاسبه‌شده، Startup، Lock waits، Thread pool، Simple mode، تنظیمات Settings، Playground (این‌ها فقط متنی توضیح داده شده‌اند).
- بازبینی روی ویندوز واقعی با Playground.
- بررسی چشمی صفحهٔ ساخته‌شده (موبایل/دسکتاپ).
