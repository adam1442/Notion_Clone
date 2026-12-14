# HANDOFF — دوره‌ی «ساخت نرم‌افزار نقاشی با C#، WPF، OpenTK و .NET 11»

این سند برای کسی است که کار را ادامه می‌دهد. اول بخش «موارد تأییدنشده» را بخوانید.

## ۱. خلاصه‌ی وضعیت

| مورد | وضعیت |
|---|---|
| درس‌های کامل و منتشرشده | **۱۹ درس** (۱ تا ۱۶ مثل قبل، به‌علاوه‌ی **۱۷ لایه‌ها**). شماره‌ی ۱۵ب و ۱۵پ در داده `order: 15.1` و `15.2` است (برچسب را `lessonLabel` در `src/lib.tsx` می‌سازد). |
| درس‌های باقی‌مانده | **۹ درس: ۱۸ تا ۲۶** (گروه/ماسک/Blend Mode … بهینه‌سازی). از مسیر براش فقط «**Blend Mode**» (درس ۱۸؛ اکنون لایه‌ها آماده‌اند) و «**ساخت براش از انتخاب**» (درس ۲۱) مانده‌اند. هیچ درسی حذف نشده. در این نوبت درس ۱۸ **شروع نشد** (سقف ۶۰ فراخوانی برای شروع درس جدید رعایت شد). |
| کامپایل کد C# | درس ۱۷ با SDK `11.0.101` روی لینوکس، با `-warnaserror` و `EnableWindowsTargeting` موفق (Core، Rendering، Wpf و `tools/PaintApp.Preview`). SDK با `dotnet-install.sh --channel 11.0` نصب شد (با `--quality preview` نسخه‌ی `rc.3` می‌آید که با `global.json` نمی‌خواند). |
| تست واحد Core | تجمعی تا درس ۱۷: **۲۶۴ تست اجراشده، همه موفق** (۲۴۴ تا ۱۶ ← **۲۶۴** در ۱۷؛ عدد از `src/content/verification.json`، تولید ماشینی با `node scripts/course.mjs verify 17`، یعنی کد از **متن خود درس** استخراج، ساخته (`-warnaserror`) و تست شد). |
| اجرای WPF/OpenGL روی ویندوز و GPU | **انجام نشده.** هیچ شیدر/XAML این دوره (از جمله شیدرهای درس ۱۲–۱۵) روی GPU یا ویندوز اجرا نشده است. |
| تصاویر قبل/بعد | 44 تصویر در `public/figures/` (جدید: `l17-layers.png`)، خروجی **مرجع CPU** نه عکس برنامه و نه Photoshop. تصویر ۱۷ با چشم دیده شد و با کپشن می‌خواند. بازتولید: `dotnet run --project tools/PaintApp.Preview -c Release -- public/figures` در `course-code/lesson-17`. |
| دیپلوی | **ابزار دیپلوی عمومی در این محیط نیست.** فقط `npm run build` ⇒ `dist/index.html` (+ `HANDOFF.md`، `source.zip`، `figures/`) و تست لینک‌ها روی سرور محلی. **هیچ آدرس عمومی جدیدی ساخته نشد و ادعا نمی‌شود**؛ `dist/` را روی میزبان استاتیک بگذارید. |

## ۲. معماری سایت

- استاتیک، Vite + React + TypeScript + Tailwind v4. خروجی با `vite-plugin-singlefile` در یک `dist/index.html` جمع می‌شود. فایل‌های `public/` (شامل `source.zip` و `HANDOFF.md`) کنار آن در ریشه کپی می‌شوند.
- مسیریابی با hash (`#/lesson/<id>`) تا روی هر میزبان استاتیک بدون تنظیم کار کند.
- RTL: `<html lang="fa" dir="rtl">`. کد و نمودار با کلاس‌های `.code-ltr` و `.diagram` اجباراً چپ‌به‌راست‌اند.
- فونت‌ها از npm و خودمیزبان: `@fontsource-variable/vazirmatn` (متن) و `@fontsource-variable/jetbrains-mono` (کد). به CDN وابسته نیست.
- حالت روشن/تیره: کلاس `dark` روی `<html>`، با اسکریپت درون‌خطی در `index.html` برای جلوگیری از پرش، ذخیره در `localStorage` (`paintcourse.theme`).
- نشان پیشرفت: `localStorage` با کلید `paintcourse.done`.
- جست‌وجو: تمام‌متن روی داده‌ی درس‌ها (`src/content/index.ts` → `searchRoadmap`).
- هایلایت کد: هایلایتر سبک خودساخته در `src/lib.tsx` (بدون وابستگی). دکمه‌ی کپی همیشه کل کد را کپی می‌کند، حتی اگر نمایش جمع شده باشد.

```
src/
  App.tsx                 قالب، سایدبار، سربرگ، حالت تیره
  lib.tsx                 Inline-markup، هایلایت، کپی، hashRouter، تم، پیشرفت
  components/
    Home.tsx              صفحه‌ی اصلی، نقشه‌ی دوره، لینک دانلودها
    LessonView.tsx        رندرر ثابت درس (۱۲ بخش)
    CodeBlock.tsx         بلوک کد، نشان وضعیت راستی‌آزمایی هر فایل
  content/
    types.ts              قرارداد داده‌ی درس (Lesson)
    index.ts              نقشه‌ی ۱۷ درس + جست‌وجو
    verification.json     نتیجه‌ی واقعی ساخت/تست (تولید ماشینی)
    lessons/lessonNN.ts   متن و کد هر درس
    lessons/index.ts      فهرست درس‌های منتشرشده
scripts/course.mjs        استخراج کد → پروژه‌ی .NET، ساخت، تست، نوشتن verification.json
scripts/ssr-smoke.tsx     تست دود: همه‌ی صفحه‌ها را با renderToString رندر می‌کند و خطای React را می‌شمارد
                          (esbuild scripts/ssr-smoke.tsx --bundle --platform=node --format=cjs --outfile=/tmp/ssr.cjs --loader:.css=empty --jsx=automatic && node /tmp/ssr.cjs)
                          — فقط خطای رندر را می‌گیرد؛ ظاهر بصری در مرورگر واقعی بررسی نشده است.
course-code/lesson-NN/    خروجی تولیدی اسکریپت (تجمعی تا درس N)
public/HANDOFF.md         همین سند
public/source.zip         بسته‌ی کل سورس (دستی ساخته می‌شود؛ بخش ۵)
```

## ۳. سبک نوشتن درس

۱. زبان: فارسی روان و فنی؛ اصطلاح انگلیسی (FBO، dab، blend) در همان شکل لاتین و درون `` `بک‌تیک` `` بیاید. اعداد در متن فارسی، در کد لاتین.
۲. هر ادعای «API / نسخه / رفتار» باید یکی از این‌ها باشد: (الف) در منبع رسمی دیده شده و در `resources` با `verified: true` آمده، (ب) با کامپایل و اجرای واقعی تأیید شده، یا (ج) صریحاً با callout از نوع `unverified` علامت خورده. ادعای بدون پشتوانه ننویسید.
۳. هر درس همان ۱۲ بخش ثابت را دارد (مسئله، پیش‌نیاز، راه‌حل‌ها، طراحی، گام‌ها، تغییرات، تست، مدیریت پروژه، تمرین، .NET 10/11، منابع، راستی‌آزمایی). رندرر این‌ها را اجباری می‌کند؛ نوع `Lesson` در `types.ts` همین را در زمان کامپایل چک می‌کند.
۴. حداقل دو راه‌حل با مزایا/معایب؛ دقیقاً یکی `chosen: true` و `decision` که دلیل را بگوید.
۵. کد هر گام کامل است، نه «…». هر فایل کد یک `path` دارد؛ اسکریپت `course.mjs` از روی همین مسیر فایل واقعی می‌سازد. فایل‌های فقط‌نمایشی (دستور shell) `snippetOnly: true` می‌گیرند.
۶. اگر درس فایلی را تغییر می‌دهد، **کل فایل** را دوباره بیاورد (نه diff) و در `note` بنویسد چه چیزی نسبت به درس قبل عوض شده.
۷. قابلیت‌های .NET 10/11 فقط در `dotnetNotes` و فقط اگر واقعاً در کد همان درس استفاده شده‌اند. اگر نبود، `dotnetNoNewNote` بنویسید.
۸. کد پاسخ تمرین‌ها در پروژه‌ی ساخته‌شده نیست؛ رندرر آن را «آزمایش نشده» برچسب می‌زند. اگر پاسخ عددی است، بهتر است یک تست واقعی هم برایش بنویسید (درس‌های ۲، ۴ و ۵ این کار را کرده‌اند).
۹. به عبارت «تست‌شده» فقط وقتی برسید که `dotnet test` واقعاً اجرا شده باشد. نتیجه را دستی ننویسید؛ `verification.json` را اسکریپت می‌نویسد.

## ۴. افزودن درس جدید (دستورالعمل)

۱. فایل `src/content/lessons/lessonNN.ts` را بر پایه‌ی `lesson05.ts` بسازید (نوع `Lesson`). `order` را برابر شماره‌ی درس در نقشه‌ی دوره بگذارید.
۲. آن را در `src/content/lessons/index.ts` import و به آرایه اضافه کنید. عنوان/خلاصه‌ی نقشه‌ی دوره از قبل در `src/content/index.ts` (`planned`) هست؛ در صورت نیاز ویرایشش کنید.
۳. فقط فایل‌های تغییرکرده را (کامل) در `steps[].files` بیاورید. اسکریپت درس‌ها را روی هم می‌ریزد (overlay): فایلی با همان `path` در درس بعد، نسخه‌ی قبلی را جایگزین می‌کند.
۴. ساخت و تست (نیاز به .NET SDK 11):
   ```bash
   export DOTNET=/path/to/dotnet            # اختیاری
   node scripts/course.mjs verify 6         # فقط درس ۶ (و همه‌ی قبلی‌ها را در ساخت لحاظ می‌کند)
   node scripts/course.mjs extract 6        # فقط ساخت course-code/lesson-06
   ```
   تصاویر قبل/بعد: `node scripts/course.mjs figures 7` (خروجی در `public/figures/`).
   روی لینوکس/مک هم ساخت کار می‌کند چون `Directory.Build.props` مقدار `EnableWindowsTargeting=true` دارد؛ **اجرا** فقط ویندوز.
۵. `-warnaserror` فعال است؛ هر هشدار نولیبل یعنی درس منتشر نشود.
۶. چک‌لیست انتشار: ساخت موفق ✓ · تست‌ها سبز ✓ · همه‌ی لینک‌های منابع یا بررسی شده یا `verified:false` ✓ · چیزی که اجرا نشد برچسب خورده ✓ · `npm run build` موفق ✓.
۷. بسته‌ی `source.zip` را دوباره بسازید (بخش ۵).

## ۵. ساخت source.zip و خروجی

```bash
# از ریشه‌ی پروژه (بدون node_modules، dist و خروجی‌های .NET)
find course-code -type d \( -name bin -o -name obj \) -prune -exec rm -rf {} +
rm -f public/source.zip
zip -r public/source.zip . -x "node_modules/*" "dist/*" ".git/*" "public/source.zip" "*/bin/*" "*/obj/*" "package-lock.json.bak"
npm run build        # dist/index.html + dist/source.zip + dist/HANDOFF.md
```

## ۶. درس‌های تمام‌شده و باقی‌مانده

| # | درس | وضعیت |
|---|---|---|
| ۱ | پایه و معماری | ✅ کامل |
| ۲ | براش و پاک‌کن | ✅ کامل |
| ۳ | Undo / Redo | ✅ کامل |
| ۴ | فشار قلم | ✅ کامل |
| ۵ | شفافیت و فلو | ✅ کامل |
| ۶ | معماری انجین براش (Refactor) | ✅ کامل |
| ۷ | شکل نوک براش | ✅ کامل |
| ۸ | منابع کنترل، منحنی پاسخ و Size Dynamics | ✅ کامل |
| ۹ | Shape Dynamics: زاویه، Roundness و Flip | ✅ کامل |
| ۱۰ | Scattering | ✅ کامل |
| ۱۱ | Color Dynamics | ✅ کامل |
| ۱۲ | Transfer (Opacity و Flow Jitter) | ✅ کامل |
| ۱۳ | تکسچر براش | ✅ کامل (فقط «هر نوک»؛ حالت «کل ضربه» ❌) |
| ۱۴ | دوال براش | ✅ کامل (طراحی ما: ماسک سلولی؛ نه الگوریتم Photoshop) |
| ۱۵ | سایر پارامترها — **بخش ۱: smoothing و symmetry** | ✅ بخش ۱ کامل |
| ۱۵ب | Refactor: سه نقطه‌ی الحاق (`IInputFilter`، `IHeldDabSource`، `IStrokeAlphaFilter`، `ParameterSet.With<T>`) | ✅ کامل |
| ۱۵پ | wet edges، build-up (airbrush)، noise، brush pose، protect texture | ✅ کامل (CPU تست‌شده؛ شیدر/UI اجرا نشده). **blend mode ❌ → درس ۱۸** |
| ۱۶ | پریست‌ها (قالب JSON نسخه‌ی ۱، کتابخانه، import/export، پیش‌نمایش) | ✅ کامل (Core تست‌شده؛ `PresetPanel` اجرا نشده؛ نقص حذف فایل ثبت شد) |
| ۱۷ | لایه‌ها | ✅ کامل (Core تست‌شده؛ GPU و `LayerPanel` اجرا نشده؛ **سیم‌کشی به `CanvasRenderer`/`StrokePainter` انجام نشده**) |
| ۱۸ | گروه، ماسک و Blend Mode (قبلاً ۹) | ⏳ **بعدی** (باید با Refactor کوچک «یک نقطه برای فرمول commit» شروع شود؛ بند ۳۰) |
| ۱۹ | ذخیره و بازکردن فایل (قبلاً ۱۰) | ⏳ |
| ۲۰ | Smudge (قبلاً ۱۱) | ⏳ |
| ۲۱ | انتخاب و Transform، شامل «ساخت براش از انتخاب» (قبلاً ۱۲) | ⏳ |
| ۲۲ | آرت‌بورد (قبلاً ۱۳) | ⏳ |
| ۲۳ | اشکال وکتور (قبلاً ۱۴) | ⏳ |
| ۲۴ | ابزار Pen (قبلاً ۱۵) | ⏳ |
| ۲۵ | خروجی (Export) (قبلاً ۱۶) | ⏳ |
| ۲۶ | بهینه‌سازی (قبلاً ۱۷)؛ شامل تست مقایسه‌ی GPU با `CpuStrokeRaster` | ⏳ |

### نکته‌های طراحی برای درس‌های بعد (پیشنهاد، نه تأییدشده)

- **۱۲ Transfer (انجام شد)**: Flow = ضریب روی `dab.Flow`؛ Opacity Jitter = «سقف آخرین مهر صاحب پیکسل» (ADR-0009)، پاس دوم GPU بدون blend. ضعف شناخته‌شده: لبه‌ی دایره‌ی مهرها در spacing کم دیده می‌شود. راه‌حل دقیق‌تر (بافر موقت هر مهر) برای درس بهینه‌سازی.
- **۱۳ و ۱۴ (انجام شد)**: بافت و دوال هر دو روی α هر مهر در شیدر (نه بافر ضربه‌ی دوم)؛ `Dab` با فیلدهای اختیاری انتهایی `Opacity`، `TextureDepth`، `DualSeed` گسترش یافت (۱۶ float در instance). «Texture Each Tip خاموش» و مهر دوالِ مسیر-مستقل پیاده نشدند.
- **۱۵ (بخش ۱ انجام شد)**: نقطه‌ی الحاق ساخته شد: `StrokeSession` = stabilizer ← `StrokeInterpolator` ← `DabPipeline` ← `SymmetryMath.Expand`. تنظیمات `StrokeAssist` سندی‌اند، نه `IBrushParameter`. **باقی‌مانده (۱۵ب)**: wet edges، build-up (به زمان/تایمر نیاز دارد)، noise، protect texture، brush pose، blend mode (پس از لایه‌ها).
- **۱۶ پریست**: `ParameterSet.Items` + خصوصیات کلاس‌ها (reflection یا source generator) برای سریال‌سازی؛ نسخه‌ی قالب از روز اول؛ تست «ضربه‌ی طلایی» با seed ثابت. جهت زاویه (ساعت‌گرد روی صفحه) و ترتیب `Order` جزو قرارداد فایل‌اند.
- **۱۷ و ۱۸ لایه‌ها**: `CanvasRenderer.Canvas` و `CanvasHistorySurface` به یک بوم وابسته‌اند؛ `PixelPatchCommand` باید شناسه‌ی لایه را بشناسد. ADR برای سایه‌ی هر لایه.
- **۱۹ ذخیره**: seed هر ضربه (`StrokeInterpolator.Seed`) را ذخیره کنید اگر ضربه‌ها قابل بازپخش‌اند.
- **۲۰ Smudge**: خواندن از بوم حین رسم (ping-pong)؛ هم‌پوشانی با بافر ضربه.
- **۲۱ انتخاب**: «ساخت براش از انتخاب» همان `TipMask` (آلفای تک‌کاناله، ردیف صفر = بالا) است.
- **۲۶**: کاشی‌بندی تاریخچه، فشرده‌سازی patchها (Zstandard در .NET 11؛ API را از مستندات تأیید کنید)، RGBA16F برای بافر ضربه، تست GPU با پنجره‌ی مخفی.

## ۷. موارد تأییدنشده و محدودیت‌ها (مهم)

۱. **هیچ‌یک از برنامه‌های WPF/OpenGL روی ویندوز اجرا نشده‌اند.** ساخت لینوکسی فقط درستی نحو/نوع‌ها و پیوند بسته‌ها را تضمین می‌کند، نه رفتار GPU.
۲. رفتار اجرایی زیر فقط از روی مستندات/کد منبع استنباط شده و آزموده نشده:
   - دریافت رویدادهای ماوس/Stylus روی `GLWpfControl` (در درس ۲ راه‌حل احتمالی نوشته شده).
   - صحت جهت y در `GlY`، `glReadPixels`، `glTexSubImage2D` و `BlitFramebuffer` (درس ۳).
   - اثر scissor روی `glClear` (درس ۵؛ طبق انتظار مشخصات است، ولی دیده نشده).
   - هم‌ترازی بصری پیش‌نمایش و commit در درس ۵.
   - ترتیب پردازش primitiveها در یک draw call instanced (متن درس ۲ آن را «رفتار رایج» نامیده است).
   - کدام پشته‌ی ورودی قلم (WISP یا WM_POINTER) روی .NET 11 پیش‌فرض است. فقط سوییچ `EnablePointerSupport` برای .NET Framework 4.7 در مستندات رسمی دیده شد.
   - `CaptureStylus` و فرض `StylusDevice == null` برای ماوس واقعی (درس ۴).
۳. فایل `.slnx`: در SDK 11.0.101 دستور `dotnet new sln` فایل `.slnx` ساخت؛ این‌که از چه نسخه‌ای پیش‌فرض شد بررسی نشد.
۴. **صفحات مرجع Khronos** (`registry.khronos.org/OpenGL-Refpages`) با ابزار این محیط بازیابی نشد (خطای 403/ناموجود). به‌جایش از ویکی Khronos و نتایج جست‌وجوی آن استفاده شد: صفحات Blending و Framebuffer Object و `glBlendFuncSeparate` (wikis.khronos.org). متن صفحه‌ی کامل `glScissor`/`glReadPixels` مستقیم خوانده نشد.
۵. منابع «جامعه» با `verified:false` علامت خورده‌اند: refactoring.guru (الگوی Command) و یادداشت docs.sevenpens.com درباره‌ی مسیر ورودی قلم. محتوای این دو را در صفحه‌ی دقیق بررسی نکردم.
۶. RenderDoc (درس ۱) و بازه‌ی پیشنهادی α برای هموارسازی فشار (درس ۴) پیشنهاد شخصی نویسنده‌اند، نه ادعای منبع.
۷. Zstandard در .NET 11: فقط وجودش در اعلان رسمی دیده شد؛ نام کلاس‌ها بررسی نشد و در کد استفاده نشده است.
۸. پاسخ کدی تمرین‌ها (به‌جز مواردی که تست مستقل دارند) کامپایل هم نشده‌اند.
۹. لینک‌های خارجی در زمان نگارش (دسامبر ۲۰۲۶ بر اساس ساعت محیط) بررسی شدند؛ ممکن است بعداً تغییر کنند.
۱۰. نسخه‌ها: `OpenTK 4.9.4`، `OpenTK.GLWpfControl 4.3.6` (وابستگی `OpenTK [4.9.4, 5.0.0)`)، `xunit 2.9.3`، `xunit.runner.visualstudio 4.0.2`، `Microsoft.NET.Test.Sdk 18.13.0`؛ همه از NuGet API در همین محیط خوانده شدند. OpenTK 5 هنوز pre-release است و استفاده نشده.

11. **(درس ۶ تا ۱۱)** هیچ شیدر GLSL و هیچ XAML جدید روی ویندوز/GPU اجرا نشده است: `BrushRenderer` (۸ و سپس ۱۲ float برای هر dab، چرخش/roundness/flip، تکسچر R8، رنگ instance)، `TipShapePanel`، `ShapeDynamicsPanel`، `ScatteringPanel`، `ColorDynamicsPanel`، `DynamicValueEditor`، `ParamSlider`، `ParameterPanel.Bind`، `TipMaskLoader`.
12. **مقایسه‌ی CPU/GPU انجام نشده.** `TipMath`/`CpuStrokeRaster` مرجع‌اند؛ پهنای anti-alias آن تقریب `1.5·fwidth` است. اختلاف جزئی لبه با GPU محتمل است. جهت زاویه (ساعت‌گرد روی صفحه)، ردیف صفر تصویر نوک (بالا) و `UnpackAlignment=1` فقط از روی استدلال نوشته شده‌اند.
13. `StylusPointReader` (tilt/twist) روی هیچ قلم واقعی آزموده نشده و در `MainWindow.xaml.cs` سیم‌کشی نشده (یک خط دستی: `commands/08-mainwindow-wiring.txt` در درس ۸). نرمال‌سازی tilt بر پایه‌ی `Minimum/Maximum` اعلامی دستگاه است؛ واحد این مقادیر در صفحه‌ی خوانده‌شده‌ی Microsoft Learn نیامده بود.
14. **صفحات راهنمای Adobe (helpx.adobe.com) با ابزار این محیط باز نشد** (سه آدرس امتحان شد). رفتار Photoshop فقط از روی متن‌های بازنشرشده/آموزشی دیده‌شده در نتایج جست‌وجو (PDF کتابخانه‌ی Curry که متن Adobe را بازنشر کرده، Wacom Community، 99designs، PhotoshopEssentials) توصیف شده؛ همه `verified:false`. هر فرمول این دوره «طراحی ما» است نه فرمول Photoshop.
15. نکته‌های ناسازگار/مقایسه‌نشده با Photoshop: جهت مثبت زاویه، شکل لبه‌ی hardness، اثر roundness روی spacing (ما: مستقل)، سقف Scatter=۱۰ (۱۰۰۰٪)، درون‌یابی FG/BG در sRGB، Fade (ما: بر پایه‌ی شماره‌ی dab، مقدار پیش‌فرض ۲۵ گام).
16. مسیر قدیمی «فشار → اندازه/فلو» (`BrushSettings`، درس ۴) هنوز هست و با Control=Pressure در Shape Dynamics دو بار اعمال می‌شود؛ بدهی فنی ثبت‌شده (درس ۸).
17. (به‌روز شد در ۱۵ب–۱۶) پیاده‌شده: Flow/Opacity Jitter، تکسچر، دوال، smoothing، symmetry، wet edges، build-up، noise، brush pose، protect texture، پریست. **هنوز پیاده نشده**: blend mode (درس ۱۸) و ساخت براش از انتخاب (درس ۲۱).
18. تست‌های آماری `DabRandomTests` و برخی تست‌های jitter با seed ثابت هستند (قطعی)؛ حاشیه‌ها حدود ۴–۵ سیگما انتخاب شدند.
19. `Initial Direction`، `Stylus Wheel/Dial` و `Brush Projection` پیاده نشده‌اند.
20. کد پاسخ تمرین‌های درس ۶ تا ۱۱ مثل قبل «آزمایش نشده» برچسب دارد (مگر آن‌که صریحاً بگوید تست دارد).

21. **(درس ۱۲)** پاس سقف شفافیت (`uPass=1`)، فرض «ترتیب رسترایز instanceها = ترتیب بافر» و فرمول سقف در سه کپی (CPU، commit، پیش‌نمایش) روی GPU اجرا نشده‌اند. ظاهر Opacity Jitter (لبه‌ی دایره‌ها) با Photoshop مقایسه نشده؛ فرمول «طراحی ما» است.
22. **(درس ۱۳)** شیدر بافت (`textured`)، بافت R8 با `Repeat/Nearest`، هم‌راستایی ردیف‌های الگو و مرز texel (مثلاً Scale=۰٫۵) آزموده نشده‌اند. `TexturePattern.Cell` از همان الگوی XOR-ضرب استفاده می‌کند که در درس ۱۴ نقص آماری‌اش با تست آشکار شد؛ در نویز ۸×۸ فقط تست‌های ساختاری دارد و کیفیت آماری‌اش سنجیده نشده. وارد کردن تصویر کاربر در UI (`Preset=Custom`) فقط با کد ممکن است.
23. **(درس ۱۴)** ماسک دوال تحلیلی (سلولی) است و الگوریتم Photoshop نیست؛ فقط دو Mode؛ `Spacing ≥ ۰٫۵`. شیدر (`uint` با سرریز، ivec3 uniform، حلقه‌های تودرتو) اجرا نشده و مقایسه‌ی عددی CPU/GPU انجام نشده. نقص hash اولیه را تست `Hash_IsDeterministicInRangeAndVaried` گرفت (رفع شد).
24. **(درس ۱۵)** `MainWindow` به `StrokeSession` سیم‌کشی شد (کامپایل‌شده، اجرانشده)؛ **`AssistPanel` در XAML میزبانی نشده** (دو خط دستی در `commands/15-wiring.txt`). `Axis` پیش‌فرض (۰،۰) است. الگوریتم smoothing/symmetry «طراحی ما» است؛ رفتار Photoshop بررسی نشد.
25. **منابع این نوبت**: helpx.adobe.com همچنان ۴۰۳ داد (curl با User-Agent هم)؛ `www.khronos.org` با curl خطای SSL/۴۰۳ داد و `wikis.khronos.org` با ابزار باز نشد. تعریف `GL_MAX` فقط از متن خلاصه‌ی نتیجه‌ی جست‌وجو (ویکی Khronos و یک بازنشر man page) خوانده شد؛ در منابع `verified:false` است.
26. **منبع ورودی این نوبت**: `source.zip` از لینک filebin داده‌شده دانلود شد، نه از ریشه‌ی سایت (ریشه‌ی سایت در این محیط در دسترس نبود). لینک filebin ممکن است منقضی شود؛ نسخه‌ی تازه در `public/source.zip` است.
27. پاسخ کدی تمرین‌های درس ۱۲ تا ۱۵ مثل قبل «آزمایش نشده» است.
28. (به‌روز شد) پریست‌ها (۱۶) و ۱۵ب/۱۵پ **انجام شدند**؛ درس‌های ۱۷ تا ۲۶ انجام نشدند. «ساخت براش از انتخاب» همچنان منتظر درس انتخاب است.

29. **(۱۵ب)** بررسی معماری با خواندن کد: گروه‌های ۱ تا ۸ و smoothing/symmetry با خط‌لوله‌ی قبلی جا می‌شدند؛ Brush Pose (ورودی)، Build-up (زمان) و Wet Edges (کل ضربه) نه ⇒ درس Refactor. ترتیب hookهای هم‌نوع فقط بر اساس `Key` است (بدهی: `Order` برای رابط‌ها). فیلتر کل ضربه فقط در CPU باز است؛ دوقلوی GPU دستی است.
30. **(۱۵پ)** شیدر Noise (`uNoise`، `vNoiseSeed` در `aExtra.z`)، متن GLSL مشترک Wet Edges (`WetEdgesGlsl`، پاس‌دادن `sampler2D` به تابع، `texelFetch`، `textureSize`) در دو شیدر، و تایمر `DispatcherTimer` در `MainWindow` **کامپایل شدند ولی اجرا نشدند**. مقایسه‌ی عددی CPU/GPU انجام نشده. `FinishPanel` در XAML پنجره میزبانی نشده. Wet Edges روی GPU تا ۲۸۹ خواندن بافت برای پیکسل رنگی دارد (نسخه‌ی جداپذیر برای درس ۲۶).
31. **(۱۵پ)** رفتار Photoshop برای Noise/Wet Edges/Build-up/Protect Texture/Brush Pose فقط از **منابع دست‌دوم** (dummies.com، PDF کتابخانه‌ی Curry، آموزش دانشگاه هنر وین) خوانده شد؛ `helpx.adobe.com/photoshop/using/brush-options.html` با `web_fetch` باز نشد. همه `verified:false`. فرمول‌ها «طراحی ما»‌اند. تفاوت‌های ما: Tilt یک عدد ۰..۱ (Photoshop: Tilt X/Y)، قفل هر پنل ندارد، الگوریتم زمان‌بندی Airbrush مستند نیست.
32. **(۱۶)** قالب پریست و کدک بازتابی «طراحی ما»‌اند؛ `.abr` Adobe بررسی نشد. **نقص شناخته‌شده**: `PresetPanel.OnDelete` فایل را پاک نمی‌کند (پریست پس از راه‌اندازی برمی‌گردد). **ریسک**: اندازه‌ی تصویر و فایل پریست محدود نشده. فایل طلایی ذخیره‌شده در مخزن نداریم (فقط تست رفت‌وبرگشت). کارایی بازتاب اندازه‌گیری نشد. `PresetPanel` (دیالوگ فایل، `BitmapSource.Create`) اجرا نشده.
33. **منبع ورودی این نوبت**: فقط لینک filebin داده‌شده (`brush-engine-development-roadmap.zip`) دانلود شد. `HANDOFF.md` از داخل همان zip (`public/HANDOFF.md`) خوانده شد؛ فایل جداگانه‌ی `source.zip` یا `HANDOFF.md` از «ریشه‌ی سایت» در دسترس نبود (آدرس سایت داده نشده بود). لینک filebin ممکن است منقضی شود.
34. پاسخ کدی تمرین‌های ۱۵ب، ۱۵پ و ۱۶ مثل قبل «آزمایش نشده» است؛ پاسخ‌های عددی با تست مرتبط‌اند (مثلاً `1−0.8¹¹` در تست Build-up).
35. شماره‌ی کسری درس (`15.1`, `15.2`) در `types.ts` فقط `number` است؛ دایرکتوری‌های `course-code/lesson-15.1`, `lesson-15.2` ساخته می‌شوند و فایل‌های داده `lesson15b.ts` / `lesson15c.ts` هستند (خروجی `embed.mjs` باید دستی از `lesson15.1.code.ts` به `lesson15b.code.ts` تغییر نام یابد).

## ۸. منابع اصلی (بررسی‌شده)

- Announcing .NET 11 — https://devblogs.microsoft.com/dotnet/announcing-dotnet-11/ (C# 15، STS با دو سال پشتیبانی؛ WPF: فقط رفع اشکال)
- What's new in C# 14 — https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14
- What's new in C# 15 — https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-15
- What's new in .NET 10 — https://learn.microsoft.com/en-us/dotnet/core/whats-new/dotnet-10/overview
- OpenTK.GLWpfControl — https://github.com/opentk/GLWpfControl (README، `GLWpfControl.cs`، `GLWpfControlSettings.cs`، مثال MainWindow)
- OpenTK Learn — https://opentk.net/learn/index.html
- OpenGL Wiki: Blending، Framebuffer Object — https://www.khronos.org/opengl/wiki/Blending ، https://www.khronos.org/opengl/wiki/Framebuffer_Object
- StylusPoint.PressureFactor، StylusDevice.GetStylusPoints — Microsoft Learn (لینک‌ها در درس ۴)

## ۹. نکته‌های فنی ساخت

- Node 20، Vite 7، Tailwind 4.1، React 19. `package.json` و `vite.config.ts` دست‌نخورده‌اند؛ فقط دو بسته‌ی فونت اضافه شد.
- `npx tsc --noEmit` بدون خطا؛ `npm run build` موفق.
- اسکریپت `course.mjs` از `esbuild` (وابستگی Vite) برای بارگذاری داده‌ی TypeScript درس‌ها استفاده می‌کند؛ بسته‌ی اضافه لازم نیست.

## ۱۰. موتور براش: معماری و جدول وضعیت همه‌ی پارامترها

### معماری (درس ۶ تا ۱۱)

- `StrokePoint(pos, pressure, tilt, rotation)` → `StrokeInterpolator` (فاصله‌گذاری، جهت، مسافت، شاخص dab، seed؛ مسیر خطی یا Hermite علّی) → `DabPipeline.Emit` → یک یا چند `Dab` → `BrushRenderer`.
- هر پارامتر یک کلاس `BrushParameter<T>` است (`Order`, `Enabled`, `Apply(ref DabDraft, in DabContext)`) و در `BrushSettings.Parameters` (نوع‌محور) ثبت می‌شود. **افزودن پارامتر = یک کلاس + یک پنل XAML؛ موتور و `BrushSettings` تغییر نمی‌کنند** (تست `CustomStage_NeedsNoEngineChange...`).
- قرارداد Order: ۵۰ Brush Pose (فقط hook ورودی)، ۱۰۰ نوک، ۲۰۰ Shape Dynamics، ۳۰۰ Scatter، ۴۰۰ Transfer، ۵۰۰ رنگ، ۶۰۰ تکسچر، **۶۵۰ Noise**، ۷۰۰ دوال، **۸۰۰ Wet Edges** و **۹۰۰ Build-up** (این دو فقط hook).
- (۱۵ب) نقطه‌های الحاق: `IInputFilter` (پیش از stabilizer)، `IHeldDabSource` (`StrokeSession.Tick(dt)`، زمان از بیرون)، `IStrokeAlphaFilter` (پس از سقف Opacity؛ CPU مرجع، GPU دوقلوی دستی). پیدا کردن: `ParameterSet.With<T>()` (کش‌شده، به ترتیب Key).
- (۱۶) پریست: `PresetCodec` بازتابی (+ تست `Skipped` خالی)، `PresetJson`، `ParameterRegistry`، `PresetLibrary`، `PresetPreview`. افزودن پارامتر جدید = یک کلاس؛ ذخیره/بارگذاری خودکار (تست `ANewParameter_…`).
- تصادفی: `DabRandom.Value(index, copy, channel)` (counter-based، بدون حالت) ⇒ تکرارپذیر با seed، مستقل از ترتیب فراخوانی؛ `RandomChannel.Of("نام")` برای هر پارامتر.
- فرمول مشترک پارامترهای پویا: `f = Min + (1−Min)·منحنی(منبع)·(1−J·u)` (`DynamicValue`، درس ۸)؛ زاویه دوقطبی (درس ۹).
- گسترش مدل خروجی (`Dab`): فقط فیلد اختیاری انتهایی + تغییر هم‌زمان `BrushRenderer` و `CpuStrokeRaster` (درس ۱۱ نمونه است).
- (درس ۱۲–۱۵) `Dab` اکنون: `Opacity` (سقف هر مهر)، `TextureDepth`، `DualSeed` (منفی = بدون Dual). instance GPU ۱۶ float. الگوی ثابت هر پارامتر پیکسلی: «پارامتر فقط یک عدد/seed به dab می‌دهد؛ ریاضی پیکسلی در تابع خالص Core (مرجع تست‌شده) و کپی GLSL است». ورودی UI → `StrokeSession` (stabilizer ← interpolator ← pipeline ← symmetry).
- قاعده‌ی تصمیم: CPU ویژگی‌های نهایی هر dab را حساب می‌کند؛ GPU فقط می‌کشد (دلیل: spacing، Undo/ذخیره، تست‌پذیری).

### جدول وضعیت پارامترها (به‌روز: پس از درس ۱۶)

راهنما: **تست CPU** = منطق در Core با تست واحد اجراشده · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ❌ = پیاده نشده · ⏭ = موکول به درس بعدی با دلیل.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | نوک گرد، مربع | ۷ | تست CPU ✅ · شیدر GPU آزمایش‌نشده |
| ۱ | نوک تصویری | ۷ | تست CPU ✅ · تکسچر R8 و بارگذاری در UI آزمایش‌نشده (در UI فقط با کد) |
| ۱ | ساخت براش از انتخاب | ۲۱ | ⏭ ظرف `TipMask` آماده؛ منتظر درس انتخاب |
| ۱ | size | ۲، ۴ | تست CPU ✅ |
| ۱ | hardness، roundness، angle، flip X/Y | ۷ | تست CPU ✅ · GPU/UI آزمایش‌نشده |
| ۱ | spacing | ۲، ۷ | تست CPU ✅ (کسری از قطر؛ مستقل از roundness) |
| ۱ | درون‌یابی (خطی، Hermite علّی) | ۷ | تست CPU ✅ |
| ۲ Shape Dynamics | size jitter، minimum diameter | ۸ | تست CPU ✅ · UI آزمایش‌نشده |
| ۲ | angle jitter | ۹ | تست CPU ✅ |
| ۲ | roundness jitter، minimum roundness | ۹ | تست CPU ✅ |
| ۲ | flip X/Y jitter | ۹ | تست CPU ✅ |
| ۲ | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار | ۴، ۸ | تست CPU ✅ |
| ۳ | tilt، چرخش قلم | ۸ | منطق: تست CPU ✅ · خواندن از قلم واقعی: **آزمایش‌نشده و سیم‌کشی نشده** |
| ۳ | جهت حرکت | ۸، ۹ | تست CPU ✅ |
| ۳ | Initial Direction، Stylus Wheel/Dial | — | ❌ |
| ۳ | fade | ۸ | تست CPU ✅ |
| ۳ | منحنی پاسخ | ۸ | تست CPU ✅ (ویرایشگر گرافیکی ❌) |
| ۴ Scattering | scatter، both axes، count، count jitter، کنترل scatter | ۱۰ | تست CPU ✅ · UI آزمایش‌نشده |
| ۵ Transfer | flow jitter، opacity jitter و حداقل‌ها | ۱۲ | تست CPU ✅ · پاس سقف در GPU آزمایش‌نشده |
| ۶ Color Dynamics | FG/BG jitter، hue، saturation، brightness، purity، هر نوک/هر ضربه | ۱۱ | تست CPU ✅ · رنگ instance در GPU آزمایش‌نشده |
| ۷ Texture | scale، brightness، contrast، depth، depth jitter، mode، invert (هر نوک) | ۱۳ | تست CPU ✅ · شیدر GPU آزمایش‌نشده · «کل ضربه» ❌ |
| ۸ Dual Brush | mode (دو حالت)، size، spacing، scatter، count | ۱۴ | تست CPU ✅ (ماسک سلولی؛ طراحی ما) · GPU آزمایش‌نشده |
| ۹ سایر | smoothing | ۴، ۱۵ | تست CPU ✅ (`PositionStabilizer`، `PressureSmoother`) |
| ۹ | symmetry (عمودی، افقی، چهارگانه، radial) | ۱۵ | تست CPU ✅ |
| ۹ | **wet edges** | ۱۵پ | تست CPU ✅ (SAT = محاسبه‌ی مستقیم، حاشیه/وسط، کم‌فلو بی‌اثر) · شیدر (کامیت+پیش‌نمایش) و UI **اجرا نشده** |
| ۹ | **build-up (airbrush)** | ۱۵ب، ۱۵پ | تست CPU ✅ (`Tick`، نرخ، تأخیر، سقف) · `DispatcherTimer` اجرا نشده |
| ۹ | **noise** | ۱۵پ | تست CPU ✅ · شیدر **اجرا نشده** |
| ۹ | **protect texture** | ۱۵پ | تست CPU ✅ (`BrushSelector`) · چک‌باکس در `FinishPanel` (میزبانی‌نشده) · قفل هر پنل ❌ |
| ۹ | **brush pose** (فشار، tilt، چرخش) | ۱۵ب، ۱۵پ | تست CPU ✅ · Tilt X/Y جدا ❌ |
| ۹ | blend mode | ۱۸ | ⏭ نیاز به لایه و خواندن بوم |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export (تک و بسته)، پیش‌نمایش خط | ۱۶ | تست CPU ✅ (رفت‌وبرگشت با پیکسل برابر، پوشه‌ی ایمن) · `PresetPanel` اجرا نشده · نقص حذف فایل · حد اندازه‌ی ورودی ❌ · فایل طلایی ❌ · `.abr` ❌ |

## ۱۱. میزبانی همین سایت و بسته‌ی ساخت

- این سایت Vite استاتیک است (بخش ۲). برای پیش‌نمایش در پلتفرم، `dist/index.html` (تک‌فایل) به‌صورت `public/course.html` در پروژه‌ی Next.js گذاشته شد و `src/app/route.ts` آن را در `/` برمی‌گرداند. `HANDOFF.md`، `source.zip` و `figures/` از `public/` پروژه‌ی Next در ریشه سرو می‌شوند.
- `source.zip` خودِ پروژه‌ی Vite + `course-code/` + `scripts/` است (بدون `node_modules`، `dist`، `bin`، `obj`). برای ادامه: unzip، `npm ci`، `export DOTNET=/path/to/dotnet`، `node scripts/course.mjs verify` و `npm run build`.
- ابزار ساخت تصاویر: `node scripts/course.mjs figures <n>` (نیاز به .NET SDK 11).
- گردش‌کار نوشتن درس در این نوبت: متن درس (`lessonNN.ts`) منبع حقیقت کد است ⇒ `node scripts/course.mjs verify N` ⇒ رفع خطا ⇒ `figures N`.

### گردش‌کار ساخت درس در نوبت درس ۱۲–۱۵

- منبع حقیقت هنوز `lessonNN.ts` است، ولی کد C# دیگر دستی در آن تایپ نمی‌شود: کد را در `course-code/lesson-NN` (کپی درس قبل) می‌نویسید، `dotnet build/test` می‌زنید، سپس `node scripts/embed.mjs NN <مسیر فایل‌های تغییرکرده…>` فایل `lessonNN.code.ts` را از **همان فایل‌های کامپایل‌شده** می‌سازد و `lessonNN.ts` با تابع `f(path, note)` آن‌ها را در گام‌ها می‌گذارد. `node scripts/course.mjs verify NN` دوباره همان کد را استخراج و می‌سازد و `verification.json` را به‌روز می‌کند (این کار برای ۱۲ تا ۱۵ انجام شد).
- نصب SDK در محیط بدون dotnet: `curl -sSL https://dot.net/v1/dotnet-install.sh -o i.sh && bash i.sh --channel 11.0 --install-dir /tmp/dotnet` و `export DOTNET=/tmp/dotnet/dotnet`.
- ساخت `source.zip` در این نوبت با Python (`zipfile`) انجام شد، با همان فهرست حذف بخش ۵.

### گردش‌کار نوبت ۱۵ب تا ۱۶ (اضافه شد)

- کد را در `course-code/lesson-15.1` (کپی ۱۵) → `lesson-15.2` → `lesson-16` نوشتیم و ساختیم؛ فایل‌های تغییرکرده با `cmp` مقایسه و با `node scripts/embed.mjs <n> <فایل‌ها…>` در `lessonNN.code.ts` قرار گرفتند؛ سپس `node scripts/course.mjs verify 15.1|15.2|16` همان کد را از متن درس دوباره استخراج، ساخت و تست کرد و `verification.json` را نوشت.
- هشدار: `course.mjs extract/verify/figures` پوشه‌ی هدف را **پاک و از متن درس بازسازی می‌کند**؛ پیش از اجرای آن، همه‌ی فایل‌ها باید embed شده باشند.
- `source.zip` در این نوبت با Python (`zipfile`) ساخته شد (فهرست حذف بخش ۵).

### گردش‌کار نوبت ۱۷ (اضافه شد)

- ورودی: `brush-engine-development-roadmap (1).zip` از لینک filebin (ریشه‌ی سایت در دسترس نبود؛ **خود `source.zip` داخل آن بسته نبود** و فقط سورس پروژه + `public/HANDOFF.md` بود). لینک ممکن است منقضی شود؛ نسخه‌ی تازه `public/source.zip` است.
- مسیر کار: `course-code/lesson-17` (کپی ۱۶) ← نوشتن و ساخت ← `node scripts/embed.mjs 17 <فایل‌ها…>` ← `lesson17.ts` ← `node scripts/course.mjs verify 17` (استخراج مجدد از متن، ساخت، تست).
- ابزار `create_file`/`edit_file` فقط مسیر **نسبی** می‌پذیرد (مسیر مطلق خطا می‌دهد).

## ۸. جدول وضعیت همه‌ی پارامترهای براش (به‌روز در نوبت ۱۷)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع؛ شیدر/UI اجرا نشده (بند ۱ بخش ۷). ⚠ = بخشی پیاده شده. ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه (`TipMask`) | ۷ | ✅ (انتخاب تصویر در UI فقط با کد) |
| | size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ |
| | ساخت براش از انتخاب | ۲۱ | ❌ (منتظر درس انتخاب؛ `TipMask` آماده است) |
| ۲ Shape Dynamics | size/angle/roundness jitter، flip jitter، minimum diameter و roundness | ۸، ۹ | ✅ |
| ۳ منبع کنترل | فشار، tilt، چرخش قلم، جهت حرکت، fade، منحنی پاسخ فشار | ۸ | ✅ (خواندن tilt/twist روی قلم واقعی آزموده نشده و سیم‌کشی نشده) |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ (سقف scatter=۱۰ ما) |
| ۵ Transfer | opacity و flow jitter و حداقل‌ها | ۱۲ | ✅ (فرمول «سقف مهر» طراحی ماست) |
| ۶ Color Dynamics | FG/BG، hue، saturation، brightness، purity، هر نوک/هر خط | ۱۱ | ✅ |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ حالت «کل ضربه» ❌ |
| ۸ Dual Brush | mode، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی)، دو Mode، `Spacing ≥ 0.5` |
| ۹ سایر | smoothing، symmetry | ۱۵ | ✅ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ | ✅ |
| | Brush Projection | — | ❌ |
| | **blend mode** (براش و لایه) | ۱۸ | ❌ (لایه‌ها اکنون هست؛ فرمول‌ها از W3C §10 خوانده شده‌اند) |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش خط | ۱۶ | ✅ (حذف فایل پریست نقص دارد) |
| زیرساخت | لایه‌ها: افزودن/حذف/کپی/جابه‌جایی/شفافیت/پنهان/قفل/merge down + Undo | ۱۷ | ✅ Core؛ GPU/UI اجرا نشده و **به برنامه وصل نیست** |

## ۹. موارد تأییدنشده و بدهی‌های نوبت ۱۷

30. **بررسی معماری براش**: با خواندن کد و این سند نتیجه شد پارامترهای گروه ۱ تا ۱۰ با `ParameterSet` و سه نقطه‌ی الحاق جا می‌شوند؛ دو مورد ناقص (Blend Mode، براش از انتخاب) به درس‌های بعدی وابسته‌اند و درس Refactor پیش از ۱۷ لازم نشد. **ریسک**: فرمول commit چند نسخه دارد (CPU در `LayerPainter`، shader commit در `StrokePainter`، shader پیش‌نمایش در `CanvasRenderer`)؛ `StrokePainter.cs` در این نوبت دوباره خوانده نشد و این برآورد از بند ۲۱ همین سند است. درس ۱۸ باید با جمع‌کردن آن‌ها شروع شود.
31. **(۱۷)** `GpuLayerSurface`/`GpuLayerCompositor`/`LayerPanel` فقط کامپایل شدند. برابری عددی با `LayerCompositor` (CPU) و جهت y آزموده نشده.
32. **(۱۷)** سیم‌کشی انجام نشد (`commands/17-wiring.txt`): `CanvasRenderer.Canvas` هنوز یک بافت است و `StrokePainter` روی آن می‌کشد؛ **برنامه‌ی WPF فعلی لایه ندارد**.
33. **(۱۷)** پیش‌نمایش ضربه روی لایه‌ی میانی بالای لایه‌های رویی دیده می‌شود تا commit. نشتی بافت GPU لایه‌ی حذف‌شده (تاریخچه `Dispose` نمی‌کند). سایه‌ی تاریخچه‌ی هر لایه حافظه را دوبرابر می‌کند. `MergeDown` فقط CPU و فقط وقتی Opacity لایه‌ی پایین ۱ است معادل تصویر ترکیب‌شده است.
34. **(۱۷)** رفتار لایه‌های Photoshop مقایسه نشد: `helpx.adobe.com/photoshop/using/layers.html` باز نشد (بار دیگر). فرمول ترکیب از W3C Compositing and Blending Level 1 (§5.1) خوانده شد؛ بقیه «طراحی ما» است (رد painting روی لایه‌ی پنهان/قفل، تعریف merge).
35. **(۱۷)** صفحه‌ی Khronos Blending این نوبت باز نشد؛ `verified:false`. صفحات مستندات `field` (C# 14) و collection expression این نوبت خوانده نشد.
36. پاسخ کدی تمرین‌های ۱۷ «آزمایش نشده» است.
37. **نوبت بعد**: درس ۱۸ (بخش ۱: Blend Mode لایه و براش با فرمول‌های W3C §10 و Refactor نقطه‌ی commit؛ بخش ۲: گروه و ماسک). فرمول‌های separable (multiply، screen، overlay، darken، lighten، color-dodge، color-burn، hard-light، soft-light، difference، exclusion) و non-separable (hue، saturation، color، luminosity) و `Cr = (1−αb)·Cs + αb·B(Cb,Cs)` از W3C خوانده شد؛ **blend روی رنگ straight (نه premultiplied)** انجام می‌شود.
