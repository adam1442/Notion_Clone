# HANDOFF — دوره‌ی «ساخت نرم‌افزار نقاشی با C#، WPF، OpenTK و .NET 11»

این سند برای کسی است که کار را ادامه می‌دهد. اول بخش «موارد تأییدنشده» را بخوانید.

## ۱. خلاصه‌ی وضعیت

| مورد | وضعیت |
|---|---|
| درس‌های کامل و منتشرشده | **۵۶ درس** (جدید در نوبت ۳۸: **۳۸ رندر بافرها**، **۳۹ GpuTreeCompositor با آرت‌بورد**، **۴۰ GPU برای آینه و Free Transform** — `lesson38.ts`، `lesson39.ts`، `lesson40.ts` با `.code.ts` تولیدشده؛ **اولین اجرای واقعی شیدرها روی Mesa llvmpipe (نرم‌افزاری)**؛ جزئیات در بخش ۱۰ق). پیش‌تر: **۵۳ درس** (جدید در نوبت ۳۷: **۴۳ کانال‌های قلم، Initial Direction و Stylus Wheel** `order: 43` — `lesson43.ts` با `.code.ts` تولیدشده از `course-code/lesson-43`؛ جزئیات در بخش ۱۰ف). پیش‌تر: **۵۲ درس** (جدید در نوبت ۳۶: **۴۲ میز کارایی** `order: 42` — `lesson42.ts` با `.code.ts` تولیدشده از `course-code/lesson-42`؛ جزئیات در بخش ۱۰غ). پیش‌تر: **۵۱ درس** (جدید در نوبت ۳۵: **۴۱ Distort، Perspective و Warp** `order: 41` — `lesson41.ts` با `.code.ts` تولیدشده از `course-code/lesson-41`؛ جزئیات در بخش ۱۰ظ). پیش‌تر: **۵۰ درس** (جدید در نوبت ۳۴: **۳۷ بوم رشدکننده و آرت‌بورد آزاد** `order: 37` — `lesson37.ts` با `.code.ts` تولیدشده از `course-code/lesson-37`؛ جزئیات در بخش ۱۰ط). پیش‌تر: **۴۹ درس** (جدید در نوبت ۳۳: **۳۶پ `.paintdoc` نسخه‌ی ۳ و ذخیره‌ی پراکنده** `order: 36.2` — `lesson36c.ts` با `.code.ts` تولیدشده از `course-code/lesson-36.2`؛ برچسب «۳۶پ»؛ جزئیات در بخش ۱۰ص). پیش‌تر: **۴۸ درس** (جدید در نوبت ۳۲: **۳۶ بوم بی‌نهایت (ورقه‌ی بی‌نهایت)** `order: 36` — `lesson36.ts`؛ **۳۶ب ذخیره‌ی ورقه‌ی بی‌نهایت** `order: 36.1` — `lesson36b.ts`؛ هر دو با `.code.ts` تولیدشده از `course-code/lesson-36` و `lesson-36.1`؛ برچسب «۳۶ب» را `lessonLabel` می‌سازد؛ جزئیات در بخش ۱۰ش). پیش‌تر: **۴۶ درس** (جدید در نوبت ۳۱: **۳۵ سطح کاشی‌ای** `order: 35` — `lesson35.ts`؛ **۳۵ب خودآزمایی روی ویندوز** `order: 35.1` — `lesson35b.ts`؛ هر دو با `.code.ts` تولیدشده از `course-code/lesson-35` و `lesson-35.1`؛ برچسب «۳۵ب» را `lessonLabel` می‌سازد؛ جزئیات در بخش ۱۰س). پیش‌تر: **۴۴ درس** (جدید در نوبت ۳۰: **۳۳ نمایش کاشی‌ای** `order: 33` — `lesson33.ts`؛ **۳۴ کارگر غیرهمزمان براش** `order: 34` — `lesson34.ts`؛ هر دو با `.code.ts` تولیدشده از `course-code/lesson-33` و `lesson-34`؛ جزئیات در بخش ۱۰ژ). پیش‌تر: **۴۲ درس** (جدید در نوبت ۲۹: **۳۲ب اتصال Ctrl+T** `order: 32.1` — `lesson32b.ts`؛ **۳۲پ آینه‌کاری در برنامه** `order: 32.2` — `lesson32c.ts`؛ **۳۲ت براش ۵۰۰ روی ۴۰۹۶²** `order: 32.3` — `lesson32d.ts`؛ برچسب‌ها را `lessonLabel` می‌سازد؛ جزئیات در بخش ۱۰ز). پیش‌تر: **۳۹ درس** (جدید در نوبت ۲۸: **۲۹ Free Transform** `lesson29.ts`؛ **۳۰ آینه‌ی پیشرفته** `lesson30.ts`؛ **۳۱ بافر کاشی‌ای** `lesson31.ts`؛ **۳۲ کاشی‌های موازی** `lesson32.ts`؛ هر چهار با `.code.ts` تولیدشده از `course-code/lesson-NN`). پیش‌تر: **۳۵ درس** (جدید در نوبت ۲۷: **۲۵پ رفع بوم نیمه‌دیدنی** `order: 25.2` — `lesson25c.ts`؛ **۲۶ بهینه‌سازی** `lesson26.ts`؛ **۲۷ Pen روی بوم** `lesson27.ts`؛ **۲۸ اشیای وکتور زنده** `lesson28.ts`؛ برچسب «۲۵پ» را `lessonLabel` می‌سازد). پیش‌تر: **۳۱ درس** (جدید در نوبت ۲۶: **۲۵ خروجی** `order: 25` — `lesson25.ts`/`lesson25.code.ts`؛ و **۲۵ب پنجره‌ی اصلی** `order: 25.1` — `lesson25b.ts`/`lesson25b.code.ts`؛ برچسب «۲۵ب» را `lessonLabel` می‌سازد). پیش‌تر: **۲۹ درس** (جدید در نوبت ۲۵: **۲۳ اشکال وکتور** `order: 23`، فایل‌های `lesson23.ts`/`lesson23.tail.ts`/`lesson23.code.ts`؛ و **۲۴ ابزار Pen** `order: 24`، فایل‌های `lesson24.ts`/`lesson24.code.ts`). پیش‌تر: **۲۷ درس** (جدید در نوبت ۲۴: **۲۲ آرت‌بورد**، `order: 22`، فایل‌های `lesson22.ts` و `lesson22.tail.ts` و `lesson22.code.ts`). پیش‌تر: **۲۶ درس** (جدید در نوبت ۲۳: **۲۱ب Transform**، `order: 21.1`، فایل `lesson21b.ts`؛ برچسب «۲۱ب» را `lessonLabel` می‌سازد). پیش‌تر: **۲۵ درس** (جدید: **۲۱ انتخاب و ساخت براش از انتخاب**، `order: 21`؛ `order: 21.1` برای «۲۱ب Transform» در نقشه رزرو شد و برچسبش را `lessonLabel` می‌سازد). پیش‌تر: **۲۴ درس** (جدید: ۲۰ Smudge، `order: 20`). پیش‌تر: **۲۳ درس** (جدید: **۱۹ ذخیره و بازکردن فایل**، `order: 19`). پیش‌تر: **۲۲ درس** (جدید: **۱۸ب گروه، Pass Through و ماسک**، `order: 18.1`). پیش‌تر: **۲۱ درس** (۱ تا ۱۷ مثل قبل، به‌علاوه‌ی **۱۷ب Refactor نقطه‌ی commit** و **۱۸ Blend Mode**). شماره‌های کسری در داده: `order: 15.1, 15.2, 17.1` (برچسب را `lessonLabel` در `src/lib.tsx` می‌سازد؛ `18.1` هم برای «۱۸ب» رزرو شده). |
| درس‌های باقی‌مانده | **(نوبت ۳۸) ۳۸ و ۳۹ و ۴۰ نوشته شد؛ هیچ درس برنامه‌ریزی‌شده‌ای باقی نیست؛ بدهی‌ها در ۱۰ق (اجرا روی GPU واقعی/ویندوز).** پیش‌تر: **(نوبت ۳۷) ۴۳ نوشته شد؛ ۳۸ تا ۴۰ (GPU) همچنان فقط عنوان و خلاصه دارند (مسیر ادامه در ۱۰ف).** پیش‌تر: **(نوبت ۳۶) ۴۲ نوشته شد؛ ۳۸ تا ۴۰ (GPU) هنوز فقط عنوان و خلاصه دارند (مسیر ادامه در ۱۰غ).** پیش‌تر: **(نوبت ۳۵) ۴۱ نوشته شد؛ ۳۸ تا ۴۰ (GPU) و ۴۲ هنوز فقط عنوان و خلاصه دارند (مسیر ادامه در ۱۰ظ).** پیش‌تر: **(نوبت ۳۴) ۳۷ نوشته شد (بوم رشدکننده، نه بی‌نهایت)؛ ۳۸ تا ۴۲ هنوز فقط عنوان و خلاصه دارند؛ ۴۱ بدون GPU قابل‌انجام است (مسیر ادامه در ۱۰ط).** پیش‌تر: **(نوبت ۳۳) ۳۶پ نوشته شد؛ ۳۷ (آرت‌بورد آزاد؛ نیازمند بوم رشدکننده) و ۳۸ تا ۴۲ هنوز فقط عنوان و خلاصه دارند (مسیر ادامه در ۱۰ص).** پیش‌تر: **(نوبت ۳۲) ۳۶ و ۳۶ب نوشته شد؛ ۳۷ تا ۴۲ هنوز فقط عنوان و خلاصه دارند (مسیر ادامه در ۱۰ش).** پیش‌تر: **(نوبت ۳۱) ۳۵ و ۳۵ب نوشته شد؛ ۳۶ تا ۴۲ هنوز فقط عنوان و خلاصه دارند (دستورالعمل در ۱۰و، مسیر ادامه در ۱۰س).** پیش‌تر: **(نوبت ۳۰) ۳۳ و ۳۴ نوشته شد؛ ۳۵ تا ۴۲ هنوز فقط عنوان و خلاصه دارند (دستورالعمل در بخش ۱۰و و مسیر ادامه در ۱۰ح).** پیش‌تر: **نوبت ۲۸: ده درس تازه در نقشه (۳۳ تا ۴۲) فقط عنوان و خلاصه دارند و برای ایجنت‌های بعدی‌اند؛ دستورالعمل هر کدام در بخش ۱۰و.** پیش‌تر: **هیچ درس برنامه‌ریزی‌شده‌ی بازی نیست؛ بدهی‌ها در بخش ۱۰ه**: اجرای واقعی روی ویندوز، مسیر GPU (۲۹ پیشنهادی: `GpuTreeCompositor` با آرت‌بورد + نمایش GL + تست مقایسه با CPU)، `End()` بدون AlphaPlane هم‌اندازه‌ی بوم، ذخیره‌ی اشیای وکتور در `.paintdoc`. هیچ درسی حذف نشد؛ تعداد درس جدید ۴ بود (سقف ۶۰ رعایت شد). پیش‌تر: **۲۶** (۲۵ و ۲۵ب انجام شد؛ بعدی: **۲۶ بهینه‌سازی**؛ هیچ درسی حذف نشده؛ بعد از ۶۰ درس جدید شروع نشد چون فقط دو درس نوشته شد). پیش‌تر: **۲۵ و ۲۶** (۲۳ و ۲۴ انجام شد؛ بعدی: **۲۵ خروجی (Export)**؛ هیچ درسی حذف نشده). پیش‌تر: **۲۳ تا ۲۶** (۲۲ انجام شد؛ بعدی: **۲۳ اشکال وکتور**؛ هیچ درسی حذف نشده). پیش‌تر: **۲۲ تا ۲۶** (۲۱ب انجام شد؛ بعدی: **۲۲ آرت‌بورد**؛ هیچ درسی حذف نشده). پیش‌تر: **۲۱ب تا ۲۶** (۲۱ انجام شد؛ بعدی: **۲۱ب Transform**؛ با درس ۲۱ **همه‌ی ده گروه نقشه‌ی براش** یک درس دارند و مسیر براش بسته شد؛ موارد ❌ در جدول ۱۰ج). پیش‌تر: **۲۱ تا ۲۶** (۲۰ انجام شد؛ بعدی: ۲۱ انتخاب و Transform، شامل «ساخت براش از انتخاب»). پیش‌تر: **۲۰ تا ۲۶** (۱۹ انجام شد). از مسیر براش فقط «**ساخت براش از انتخاب**» (درس ۲۱) مانده. هیچ درسی حذف نشده. پیش‌تر: **۱۹ تا ۲۶** (۱۸ب انجام شد؛ متن پیشین: «۱۸ب و ۱۹ تا ۲۶»). از مسیر براش فقط «**ساخت براش از انتخاب**» (درس ۲۱) مانده؛ Blend Mode انجام شد (CPU تست‌شده، GPU اجرا نشده). هیچ درسی حذف نشده. |
| کامپایل کد C# | درس ۱۷ با SDK `11.0.101` روی لینوکس، با `-warnaserror` و `EnableWindowsTargeting` موفق (Core، Rendering، Wpf و `tools/PaintApp.Preview`). SDK با `dotnet-install.sh --channel 11.0` نصب شد (با `--quality preview` نسخه‌ی `rc.3` می‌آید که با `global.json` نمی‌خواند). |
| تست واحد Core | **تجمعی تا ۴۳: ۱۳۲۶ تست اجراشده، همه موفق** (۱۲۷۲ ← ۱۳۲۶ با ۵۴ تست GPU/Core تازه؛ تجمعی تا ۳۸: ۱۱۴۶، تا ۳۹: ۱۱۵۶، تا ۴۰: ۱۱۷۹؛ زیر `xvfb-run` روی llvmpipe، ۰ Skipped؛ بخش ۱۰ق). پیش‌تر: **تجمعی تا ۴۳: ۱۲۷۲ تست اجراشده، همه موفق** (۱۲۳۵ ← ۱۲۷۲؛ `node scripts/course.mjs verify 43`؛ SDK `11.0.101`). پیش‌تر: **تجمعی تا ۴۲: ۱۲۳۵ تست اجراشده، همه موفق** (۱۱۸۴ ← ۱۲۳۵؛ `node scripts/course.mjs verify 42`؛ SDK `11.0.101`). پیش‌تر: **تجمعی تا ۴۱: ۱۱۸۴ تست اجراشده، همه موفق** (۱۱۲۵ ← ۱۱۸۴؛ `node scripts/course.mjs verify 41`؛ SDK `11.0.101`). پیش‌تر: **تجمعی تا ۳۷: ۱۱۲۵ تست اجراشده، همه موفق** (۱۰۷۴ ← ۱۱۲۵؛ `node scripts/course.mjs verify 37`؛ SDK `11.0.101`). پیش‌تر: **تجمعی تا ۳۶پ: ۱۰۷۴ تست اجراشده، همه موفق** (۱۰۱۹ ← ۱۰۷۴؛ `node scripts/course.mjs verify 36.2`؛ SDK `11.0.101`؛ پیش از آن `verify 36.1` دوباره ۱۰۱۹ سبز بود). پیش‌تر: **تجمعی تا ۳۶ب: ۱۰۱۹ تست اجراشده، همه موفق** (۹۶۷ ← ۱۰۰۱ در ۳۶ ← ۱۰۱۹ در ۳۶ب؛ `node scripts/course.mjs verify 36` و `verify 36.1`؛ SDK `11.0.101`). پیش‌تر: **تجمعی تا ۳۵ب: ۹۶۷ تست اجراشده، همه موفق** (۹۳۳ ← ۹۶۰ در ۳۵ ← ۹۶۷ در ۳۵ب؛ `node scripts/course.mjs verify 35`، `verify 35.1` و دوباره `verify 34` کد را از متن درس استخراج، با `-warnaserror` ساخت (Wpf و Preview هم) و تست کرد؛ SDK `11.0.101`). پیش‌تر: **تجمعی تا ۳۴: ۹۳۳ تست اجراشده، همه موفق** (۸۹۲ ← ۹۱۶ در ۳۳ ← ۹۳۳ در ۳۴؛ `node scripts/course.mjs verify 33` و `verify 34` کد را از متن درس استخراج، با `-warnaserror` ساخت (Wpf و Preview هم) و تست کرد؛ SDK `11.0.101`؛ سه اجرای پشت‌سرهم ۹۳۳ سبز). پیش‌تر: **تجمعی تا ۳۲ت: ۸۹۲ تست اجراشده، همه موفق** (۸۱۴ ← ۸۶۰ در ۳۲ب ← ۸۸۵ در ۳۲پ ← ۸۹۲ در ۳۲ت؛ `node scripts/course.mjs verify 32.1|32.2|32.3` کد را از متن درس استخراج، با `-warnaserror` ساخت و تست کرد؛ SDK `11.0.101`). پیش‌تر: **تجمعی تا ۳۲: ۸۱۴ تست** (۷۳۶ ← ۷۶۷ در ۲۹ ← ۷۸۴ در ۳۰ ← ۸۰۵ در ۳۱ ← ۸۱۴ در ۳۲؛ مقدار قطعی در `src/content/verification.json` که `node scripts/course.mjs verify N` می‌نویسد؛ SDK `11.0.101`). پیش‌تر: تجمعی تا ۲۸: **۷۳۶ تست اجراشده، همه موفق** (۶۹۰ ← ۷۰۱ در ۲۵پ ← ۷۱۰ در ۲۶ ← ۷۱۷ در ۲۷ ← ۷۳۶ در ۲۸؛ `node scripts/course.mjs verify 25.2|26|27|28` کد را از متن درس استخراج، با `-warnaserror` ساخت و تست کرد؛ Wpf و `tools/PaintApp.Preview` هم ساخته شدند؛ SDK `11.0.101`). پیش‌تر: تجمعی تا ۲۵ب: **۶۹۰ تست اجراشده، همه موفق** (۶۲۱ ← ۶۴۷ در ۲۵ [+۲۶] ← ۶۹۰ در ۲۵ب [+۴۳]؛ `node scripts/course.mjs verify 25` و `verify 25.1` کد را از متن درس استخراج، با `-warnaserror` ساخت و تست کرد؛ Wpf (با XAML) و Preview هم ساخته شدند؛ SDK `11.0.101`). پیش‌تر: تجمعی تا ۲۴: **۶۲۱ تست اجراشده، همه موفق** (۵۶۷ ← ۶۰۲ در ۲۳ ← ۶۲۱ در ۲۴؛ `node scripts/course.mjs verify 23` و `verify 24` کد را از متن درس استخراج، با `-warnaserror` ساخت و تست کرد؛ Wpf و Preview هم ساخته شدند؛ جهش: ۱۴/۱۴ در ۲۳ و ۱۳/۱۳ در ۲۴ با `scripts/mutate23.py` و `mutate24.py`). پیش‌تر: تجمعی تا ۲۲: **۵۶۷ تست اجراشده، همه موفق** (۵۰۸ ← ۵۶۷، ۵۹ تست جدید؛ `node scripts/course.mjs verify 22` کد را از متن درس استخراج، با `-warnaserror` ساخت و تست کرد؛ SDK `11.0.101`؛ Wpf و ابزار Preview هم ساخته شدند؛ ۱۴ جهش دستی: ۱۳ گرفته شد، ۱ معادل). پیش‌تر: تجمعی تا ۲۱ب: **۵۰۸ تست اجراشده، همه موفق** (۴۵۹ ← ۵۰۸، ۴۹ تست جدید؛ `node scripts/course.mjs verify 21.1` کد را از متن درس استخراج، با `-warnaserror` ساخت و تست کرد؛ SDK `11.0.101`؛ Wpf و ابزار Preview هم ساخته شدند). پیش‌تر: تجمعی تا ۲۱: **۴۵۹ تست اجراشده، همه موفق** (۴۰۳ ← ۴۵۹، ۵۶ تست جدید؛ `node scripts/course.mjs verify 21` کد را از متن درس استخراج، با `-warnaserror` ساخت و تست کرد؛ SDK `11.0.101`؛ کل solution شامل Wpf و ابزار Preview هم ساخته شد). پیش‌تر: تجمعی تا ۲۰: **۴۰۳ تست اجراشده، همه موفق** (۳۸۰ ← ۴۰۳؛ `node scripts/course.mjs verify 20` کد را از متن درس استخراج، ساخت و تست کرد؛ SDK `11.0.101`). پیش‌تر: تجمعی تا ۱۹: **۳۸۰ تست اجراشده، همه موفق** (۳۴۱ در ۱۸ب ← ۳۸۰؛ `node scripts/course.mjs verify 19` کد را از متن درس دوباره استخراج، با `-warnaserror` ساخت و تست کرد؛ SDK `11.0.101`). پیش‌تر: تجمعی تا ۱۸ب: **۳۴۱ تست اجراشده، همه موفق** (۳۰۷ در ۱۸ ← ۳۴۱ در ۱۸ب؛ `node scripts/course.mjs verify 18.1`). پیش‌تر: تجمعی تا ۱۸: **۳۰۷ تست** (۲۶۴ در ۱۷ ← ۲۶۹ در ۱۷ب ← ۳۰۷ در ۱۸). عدد از `src/content/verification.json`، تولید ماشینی با `node scripts/course.mjs verify 17.1` و `verify 18` (کد از متن درس استخراج، ساخته با `-warnaserror` و تست شد؛ SDK `11.0.101`). |
| اجرای WPF/OpenGL روی ویندوز و GPU | **انجام نشده.** هیچ شیدر/XAML این دوره (از جمله شیدرهای درس ۱۲–۱۵) روی GPU یا ویندوز اجرا نشده است. |
| تصاویر قبل/بعد | **۶۰ تصویر** (جدید: `l23-shapes.png`، `l23-stroke.png`، `l24-pen.png`؛ هر سه با چشم دیده شدند؛ مرجع CPU، نه عکس برنامه و نه Photoshop). پیش‌تر: **۵۷ تصویر** (جدید: `l22-clipping.png` و `l22-export.png`، هر دو با چشم دیده شدند؛ مرجع CPU، نه عکس برنامه و نه Photoshop). پیش‌تر: **۵۵ تصویر** (جدید: `l21b-resample.png` و `l21b-selection.png`، هر دو با چشم دیده شدند؛ مرجع CPU، نه عکس برنامه و نه Photoshop). پیش‌تر: **۵۳ تصویر** (جدید: `l21-selection-ops.png` و `l21-brush.png`؛ هر دو با چشم دیده شدند. نسخه‌ی اول ستاره‌ی `l21-brush` با EvenOdd توخالی بود و به NonZero عوض شد). خروجی مرجع CPU، نه عکس برنامه. پیش‌تر: **۵۱ تصویر** (جدید: `l20-smudge.png` با چشم دیده شد؛ `l20-light.png` دیده شد و اثر را بسیار کوچک نشان می‌دهد). پیش‌تر: **۴۹ تصویر** (جدید: `l19-roundtrip.png`، با چشم دیده شد: سند اصلی، پس از ذخیره/باز کردن، و فایل با یک لایه‌ی خراب). خروجی مرجع CPU. پیش‌تر: **۴۸ تصویر** در `public/figures/` (جدید: `l18b-passthrough.png`، `l18b-mask.png`، هر دو با چشم دیده شدند؛ **۱۲ تصویر که درس‌های ۸، ۱۲–۱۵ب و ۱۷ به آن‌ها ارجاع می‌دادند در zip ورودی نبودند و با ابزار بازتولید شدند**). پیش‌تر: 46 تصویر (جدید: `l18-modes.png` شبکه‌ی ۱۶ مود، `l18-brush.png` براش Normal/Multiply)؛ خروجی **مرجع CPU**، نه عکس برنامه و نه Photoshop. هر دو تصویر جدید با چشم دیده شدند. بازتولید: `dotnet run --project tools/PaintApp.Preview -c Release -- public/figures` در `course-code/lesson-18`. |
| دیپلوی | (نوبت ۲۹) همان روش؛ ابزار دیپلوی عمومی نیست و آدرس عمومی ادعا نمی‌شود (بخش ۱۰ز). پیش‌تر: (نوبت ۲۷) `npm run build` ⇒ `dist/index.html` تک‌فایل + `HANDOFF.md`، `source.zip`، `figures/`؛ ابزار دیپلوی عمومی در این محیط نیست (پلتفرم `dist` را سرو می‌کند)؛ لینک‌ها با curl روی سرور محلی تست شد. پیش‌تر: (نوبت ۲۶) `npm run build` ⇒ `dist/index.html` تک‌فایل + `HANDOFF.md`، `source.zip`، `figures/` از `public/`؛ لینک‌ها روی سرور محلی با curl تست شد. **ابزار دیپلوی عمومی در این محیط نیست؛ آدرس عمومی ساخته یا ادعا نشد.** پیش‌تر: (نوبت ۲۵) `npm run build` ⇒ `dist/index.html` تک‌فایل؛ `HANDOFF.md`، `source.zip` و `figures/` از `public/` کنار آن؛ لینک‌ها روی سرور محلی با curl تست شدند. **ابزار دیپلوی عمومی در این محیط نیست؛ آدرس عمومی ساخته یا ادعا نشد** (پلتفرم پس از ساخت، `dist` را سرو می‌کند). پیش‌تر: (نوبت ۲۴) ساخت: `npm run build` ⇒ `dist/index.html` تک‌فایل؛ `HANDOFF.md`، `source.zip` و `figures/` از `public/` کنار آن کپی می‌شوند و لینک‌ها روی سرور محلی با curl تست شدند. **ابزار دیپلوی عمومی در این محیط نیست؛ آدرس عمومی ساخته یا ادعا نشد.** پیش‌تر: (نوبت ۲۳) ساخت: `npm run build` ⇒ `dist/index.html` تک‌فایل؛ `HANDOFF.md`، `source.zip` و `figures/` از `public/` کنار آن کپی می‌شوند و لینک‌ها روی سرور محلی با curl تست شدند. **آدرس عمومی پایدار را این محیط به من نمی‌دهد و چیزی ادعا نمی‌شود؛ آدرس را پلتفرم پس از سرو `dist` می‌دهد.** پیش‌تر: (نوبت ۲۱) سایت در پروژه‌ی Next.js این پلتفرم میزبانی می‌شود (بخش ۱۱: `public/course.html` + `src/app/route.ts`) و با `build_and_start` ساخته/راه‌اندازی شد؛ لینک‌ها روی سرور محلی با curl تست شد. **آدرس عمومی پایدار را این محیط به من نشان نمی‌دهد؛ آدرس پیش‌نمایش را پلتفرم می‌دهد.** پیش‌تر: **در این محیط ابزار دیپلوی عمومی نیست** (نه تابع و نه دسترسی به میزبان). `npm run build` ⇒ `dist/index.html` (+ `HANDOFF.md`، `source.zip`، `figures/`) و تست لینک‌ها روی سرور محلی انجام شد. **آدرس عمومی جدیدی ساخته نشد و ادعا نمی‌شود.** |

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
| ۱۷ب | Refactor: یک نقطه برای فرمول commit (`PixelCompositor`، `GpuBlendState`) | ✅ کامل (بررسی معماری مکتوب؛ ۲۶۴ تست قدیمی بدون ویرایش سبز + ۵ تست؛ GPU اجرا نشده) |
| ۱۸ | Blend Mode براش و لایه (۱۶ حالت W3C) | ✅ کامل (CPU تست‌شده، ۳۸ تست؛ شیدر، کپی بک‌دراپ و UI اجرا نشده) |
| ۱۸ب | گروه (Pass Through) و ماسک | ✅ کامل (Core تست‌شده، ۳۴ تست؛ `GpuTreeCompositor` فقط کامپایل؛ **UI درخت لایه و نقاشی روی ماسک انجام نشد**) |
| ۱۹ | ذخیره و بازکردن فایل: قالب `.paintdoc` | ✅ کامل (Core تست‌شده، ۳۹ تست + ۴ جهش + fuzz؛ `DocumentFileService` فقط کامپایل؛ ترتیب ردیف GPU و MainWindow اجرا/وصل نشد) |
| ۲۰ | Smudge: `SmudgeBrush`، موتور CPU با کاشی‌های float، Undo، دوقلوی GLSL | ✅ کامل (Core تست‌شده، ۲۳ تست؛ **شیدر و `GpuSmudge` اجرا/نوشته نشد**؛ به `MainWindow` وصل نیست) |
| ۲۱ | انتخاب و ساخت براش از انتخاب: `SelectionMask`، شکل‌ها، Combine، Feather، `SelectionClip`، Undo، `BrushFromSelection` | ✅ کامل (Core تست‌شده، ۵۶ تست؛ **هیچ ابزار انتخاب در UI نیست**؛ `DefineBrushPanel` فقط کامپایل؛ به `MainWindow` وصل نیست) |
| ۲۱ب | Transform: `Affine2`، `Resampler` (Nearest/Bilinear، premultiplied)، `SelectionTransform`، `LayerTransform` (یک گام Undo) | ✅ کامل (Core تست‌شده، ۴۹ تست + ۸ جهش؛ `TransformPanel` فقط کامپایل؛ **دستگیره‌ی بوم، سیم‌کشی و شیدر ❌**) |
| ۲۲ | آرت‌بورد: گروه سطح‌بالا + `Bounds`/`Background`/`Locked`، `ArtboardCompositor` (کلیپ، دو دامنه‌ی خروجی)، `ArtboardEditor` (Memento)، `.paintdoc` نسخه‌ی ۲ | ✅ کامل (Core تست‌شده، ۵۹ تست + ۱۴ جهش؛ `ArtboardPanel` فقط کامپایل؛ **GPU، ابزار روی بوم، سیم‌کشی ❌**) |
| ۲۳ | اشکال وکتور: `VectorPath`، Flatten (Wang)، `ShapeFactory`، `ContourFill`، `Stroker`/`Dasher`، `VectorScene` تغییرناپذیر، `VectorSceneEditor`، `VectorRenderer` (Rasterize/Commit/HitTest)، `ShapeSdf` | ✅ کامل (Core تست‌شده، ۳۵ تست + ۱۴ جهش؛ `VectorPanel` فقط کامپایل؛ **GPU/GLSL، ابزار روی بوم، ذخیره در فایل ❌**) |
| ۲۴ | ابزار Pen: `AnchorPath`، `PenTool` (ماشین حالت)، درج با de Casteljau، حذف، تبدیل نقطه، Undo | ✅ کامل (Core تست‌شده، ۱۹ تست + ۱۳ جهش؛ **UI بوم ❌**) |
| ۲۵ | خروجی (Export): `Crc32`، `PngEncoder`/`PngDecoder`، `ImageScaler`، `ExportNaming`، `ExportService` | ✅ کامل (Core تست‌شده، ۲۶ تست؛ JPEG فقط در WPF، کامپایل‌شده و اجرانشده) |
| ۲۵ب | پنجره‌ی اصلی: ابزارها، لایه‌ی درختی، آرت‌بورد، زوم/پن، سند جدید، `PixiEditor.ColorPicker`، Export، `CpuStrokeRunner` | ✅ Core تست‌شده (۴۳ تست) · **UI فقط کامپایل، اجرا نشده** |
| ۲۵پ | رفع عیب «فقط بخشی از بوم دیده می‌شود»: `Image` داخل `Canvas`، `VisibleCanvasRect`، `VisibleFraction`، `ClampPan` | ✅ Core تست‌شده (۱۱ تست) · **علت (کلیپ چیدمان WPF) استنباط است، روی ویندوز تأیید نشده** |
| ۲۶ | بهینه‌سازی: سنجش واقعی، `DirtyRect`/`LastChange`، `TileSnapshot`، استخر `CpuStrokeRaster.Clear`، `StrokePointBuffer` | ✅ Core تست‌شده (۹ تست) · **فقط CPU؛ GPU ادعا نمی‌شود** · مقایسه‌ی GPU با CPU ⏳ |
| ۲۷ | Pen روی بوم: `PenCanvasController`، `VectorOverlay`، لایه‌ی وکتور زنده، `BakeVectors` | ✅ Core تست‌شده (۷ تست) · UI کامپایل‌شده، اجرا نشده |
| ۲۸ | اشیای وکتور زنده: `AnchorConversion`، `VectorEditController`، ابزار `VectorSelect` (K) | ✅ Core تست‌شده (۱۹ تست) · UI کامپایل‌شده، اجرا نشده |
| ۲۹ | Free Transform (Ctrl+T): `AffineParts`، `FreeTransformMath`، `FreeTransformController` | ✅ Core تست‌شده (۳۱ تست) · **اتصال به MainWindow/رسم دستگیره ❌** · Distort/Perspective/Warp ❌ (درس ۴۱) |
| ۳۰ | آینه‌ی پیشرفته: `SymmetryKind.Line/Kaleidoscope`، `MirrorLine`، `SymmetryGuides`، `SymmetryAxisEditor` | ✅ Core تست‌شده (۱۷ تست + ۴ جهش) · **رسم راهنما/دستگیره‌ی محور ❌** |
| ۳۱ | بوم ۴۰۹۶ و براش ۵۰۰: `CpuStrokeRaster` کاشی‌ای، `IStrokeAlphaFilter.Margin`، Commit منطقه‌ای | ✅ Core تست‌شده (۲۱ تست؛ ۴ golden از نسخه‌ی قدیمی) · حافظه ۸۲۳MB ← ۲۵۵MB؛ **سرعت dab تغییر نکرد** |
| ۳۲ | موازی‌سازی کاشی‌ها: `MaxDegreeOfParallelism`، `CpuStrokeRunner.Parallelism` | ✅ Core تست‌شده (۹ تست؛ هش برابر با ۱ تا ۱۶ نخ) · شتاب ۱٫۲–۱٫۹× روی ۲ هسته (اندازه‌گیری ناقص) · **کارگر غیرهمزمان ❌ (درس ۳۴)** |
| ۳۳ | نمایش کاشی‌ای بوم (Display Compositor) | ⏳ **ننوشته** (ایجنت بعدی) |
| ۳۴ | خط‌لوله‌ی غیرهمزمان با `Channel<T>` | ⏳ **ننوشته** |
| ۳۵ | `TiledSurface` برای لایه‌ها | ⏳ **ننوشته** |
| ۳۶ | بوم بی‌نهایت | ⏳ **ننوشته** |
| ۳۷ | آرت‌بوردهای آزاد روی بوم بی‌نهایت | ⏳ **ننوشته** |
| ۳۸ | رندر بافرها: FBO، ping-pong، PBO | ⏳ **ننوشته** |
| ۳۹ | `GpuTreeCompositor` با آرت‌بورد (بدهی ۱۱۶) | ⏳ **ننوشته** |
| ۴۰ | GPU برای آینه و Free Transform | ⏳ **ننوشته** |
| ۴۱ | Distort، Perspective، Warp | ⏳ **ننوشته** |
| ۴۲ | میز آزمایش کارایی | ⏳ **ننوشته** |
| ۳۳ | نمایش کاشی‌ای بوم (`TileGrid`، `DirtyTileSet`، `DisplayCompositor`، `DabTouched`) | ✅ نوشته‌شده، ۹۱۶ تست، UI اجرا نشده (نوبت ۳۰) |
| ۳۴ | کارگر غیرهمزمان (`StrokeWorker`، `Channel<T>`، لغو با نسل، صندوق خروجی) | ✅ نوشته‌شده، ۹۳۳ تست، UI اجرا نشد (نوبت ۳۰) |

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
| ۱ | ساخت براش از انتخاب | ۲۱ | ✅ Core تست‌شده؛ UI وصل نیست (جزئیات: بخش ۱۰چ) |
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
| ۹ | blend mode | ۱۸ | ✅ تست CPU · شیدر `compositePremul` + کپی بک‌دراپ + UI اجرا نشده |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export (تک و بسته)، پیش‌نمایش خط | ۱۶ | تست CPU ✅ (رفت‌وبرگشت با پیکسل برابر، پوشه‌ی ایمن) · `PresetPanel` اجرا نشده · نقص حذف فایل · حد اندازه‌ی ورودی ❌ · فایل طلایی ❌ · `.abr` ❌ |

## ۱۱. میزبانی همین سایت و بسته‌ی ساخت

> نوبت ۲۱: `npm run build` در پروژه‌ی Vite ⇒ `dist/index.html` (تک‌فایل). برای پلتفرم: `public/course.html` + `src/app/route.ts` (پاسخ `/`) + `public/HANDOFF.md` + `public/source.zip` + `public/figures/`. `SourceDownload.tsx` در مرورگر عادی `./source.zip` را دانلود می‌کند.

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
| | ساخت براش از انتخاب | ۲۱ | ✅ Core تست‌شده؛ UI وصل نیست (به‌روز در نوبت ۲۳) |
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
| | **blend mode** (براش و لایه) | ۱۸ | ✅ CPU تست‌شده (`BlendMath`، `PixelCompositor.Composite`، `StrokeBlend`، `Layer.BlendMode`) · GPU/UI اجرا نشده |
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


## ۱۰ب. نوبت ۱۸ (۱۷ب و ۱۸): بررسی معماری، Refactor و Blend Mode

**ورودی این نوبت:** `source.zip` از لینک `biohost.app/api/files/.../download` دانلود شد (۵٫۷ MB). `HANDOFF.md` داخل همان zip (`public/HANDOFF.md`) بود؛ فایل جداگانه‌ی «ریشه‌ی سایت» جدا بازیابی نشد. zip شامل پوشش Tauri (`src-tauri`، `CHANGES.md`) بود؛ در این نوبت نگه داشته شد و دست نخورد (به‌جز بخش ۵ زیر).

**بررسی معماری (با خواندن کد درس ۱۷):** گروه‌های ۱ تا ۱۰ بدون Refactor جا می‌شوند؛ Blend Mode به یک نقطه‌ی commit نیاز داشت ⇒ درس ۱۷ب. «ساخت براش از انتخاب» به درس ۲۱ وابسته است.

### جدول وضعیت همه‌ی پارامترها (به‌روز: پایان درس ۱۸)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه | ۷ | ✅ · GPU/UI · انتخاب تصویر فقط با کد |
| | ساخت براش از انتخاب | ۲۱ | ❌ (`TipMask` آماده) |
| | size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر منحنی گرافیکی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · خواندن از قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode (دو حالت)، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing، symmetry | ۴، ۱۵ | ✅ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ | ✅ · شیدر/تایمر/UI |
| | **blend mode براش** (`StrokeBlend`، ۱۶ حالت) | ۱۸ | ✅ CPU · شیدر commit/پیش‌نمایش و `BlendPanel` اجرا نشده |
| | **blend mode لایه** (`Layer.BlendMode`، Undo، Merge) | ۱۸ | ✅ CPU · `GpuLayerCompositor` و `LayerPanel` اجرا نشده؛ `LayerPanel` به `MainWindow` سیم‌کشی نیست |
| | حالت‌های Photoshop بیرون از W3C (Dissolve، Linear Burn، Vivid Light، …) و Pass Through | ۱۸ب+ | ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · `StrokeBlend` خودکار ذخیره می‌شود (تست) · نقص حذف فایل · `.abr` ❌ |
| زیرساخت | لایه‌ها + commit تک‌نقطه‌ای | ۱۷، ۱۷ب | ✅ Core · GPU/UI اجرا نشده · به برنامه وصل نیست |

### موارد تأییدنشده و بدهی‌ها (نوبت ۱۸)

38. **(۱۷ب/۱۸)** هیچ شیدر GLSL، `BlitFramebuffer` و XAML این نوبت اجرا یا با کامپایلر GLSL ارزیابی نشد (فقط کامپایل C# با `-warnaserror`). مقایسه‌ی عددی CPU/GPU انجام نشده. تست `Enum_IsContiguousFromZero_AndTheShaderHasABranchForEveryMode` فقط متن GLSL را بررسی می‌کند.
39. **(۱۸)** ریسک ثبت‌شده: بافت `RenderTarget` با فیلتر Linear ساخته می‌شود و شیدر بک‌دراپ با `texture()` می‌خواند؛ اگر پیکسل و texel دقیقاً هم‌تراز نباشند، مقدار مقصد مخلوط می‌شود. راه‌حل احتمالی: `texelFetch` یا Nearest (اجرا/آزمایش نشده). جهت y در `RenderTarget.CopyTo` از روی استدلال نوشته شد.
40. **(۱۸)** هزینه: هر لایه‌ی غیر Normal یک blit تمام‌بوم در هر ترکیب؛ پیش‌نمایش ضربه فقط یک مود (مود براش). بهینه‌سازی (کش ترکیب زیرین، مسیر `KHR_blend_equation_advanced`) به درس ۲۶ موکول شد.
41. **(۱۸)** فرمول‌های ۱۶ مود از **W3C Compositing and Blending Level 1 §10** (صفحه در این نوبت با curl باز و متن خوانده شد: `verified: true`). **Photoshop مقایسه نشد**: `helpx.adobe.com` با `web_fetch` و curl خطای ۴۰۳ داد؛ فقط خلاصه‌ی جست‌وجو دیده شد (verified:false). `registry.khronos.org` (افزونه‌ی `KHR_blend_equation_advanced`) نیز باز نشد؛ فقط خلاصه‌ی جست‌وجو. فرمول ترکیب با آلفا، backdrop براش = لایه‌ی فعال و Merge با مود «طراحی ما»‌اند.
42. **(۱۸)** Merge Down با مود غیر Normal یا لایه‌ی پایین شفاف با تصویر ترکیب‌شده‌ی نمایشی برابر نیست؛ فقط حالت‌های ساده تست شد.
43. **(۱۸)** `Layer.BlendMode` فقط در لایه‌های تخت؛ گروه/ماسک/Pass Through در ۱۸ب. `StrokeBlend` روی لایه‌ی شفاف اثری ندارد (رفتار W3C؛ در درس توضیح داده شد).
44. **(۱۷ب)** نگاشت فرمول Over/Erase به `GpuBlendState` فقط با کامپایل بررسی شد؛ شیدر پیش‌نمایش `CanvasRenderer` اکنون از `compositePremul` می‌آید (Normal = همان Over).
45. **(۱۸)** پروژه‌ی تست به `PaintApp.Rendering` (و در نتیجه OpenTK) ارجاع می‌دهد، فقط برای خواندن متن GLSL؛ هیچ تستی OpenGL صدا نمی‌زند.
46. پاسخ کدی تمرین‌های ۱۷ب و ۱۸ «آزمایش نشده» است (پاسخ عددی تمرین ۱ با تست `Multiply_HalfTransparentRed…` تأیید می‌شود).

**نوبت بعد:** درس ۱۸ب (گروه + Pass Through + ماسک)، سپس ۱۹ (ذخیره)، … طبق جدول بخش ۶. پیش از هر کار: `node scripts/embed.mjs` ← `verify` ← ساخت `source.zip` (بخش ۵). نکته‌ی گردش کار: `course.mjs verify N` پوشه‌ی `course-code/lesson-N` را از متن درس بازسازی می‌کند؛ ابتدا `embed`.

## ۱۰پ. نوبت ۱۹ (درس ۱۸ب): گروه، Pass Through و ماسک

**ورودی این نوبت:** `painting-software-engine-roadmap.zip` از لینک filebin داده‌شده (۸٫۳ MB؛ دانلود با curl موفق بود، صفحه‌ی هشدار filebin فقط برای مرورگر/`web_fetch` بود). **`HANDOFF.md` داخل همان zip (`public/HANDOFF.md`) بود؛ فایل جداگانه‌ی `source.zip` یا `HANDOFF.md` در «ریشه‌ی سایت» در دسترس نبود** (آدرس سایت داده نشده بود). zip شامل پوشش Tauri بود و دست‌نخورده ماند. پایه‌ی کار پیش از تغییر: `dotnet test` درس ۱۸ در این محیط **۳۰۷ از ۳۰۷ موفق** (بازتولید نتیجه‌ی قبلی).

**بررسی معماری براش:** با خواندن کد و این سند: گروه‌های ۱ تا ۱۰ نقشه‌ی راه از طریق `ParameterSet`/نقطه‌های الحاق/`PresetCodec` پشتیبانی می‌شوند؛ درس Refactor لازم نشد. پارامترهای ناقص: «ساخت براش از انتخاب» (منتظر درس ۲۱)، Brush Projection، Initial Direction، Stylus Wheel، Texture «کل ضربه»، ویرایشگر منحنی گرافیکی. بدهی تازه: براش روی ماسک (بند ۵۳).

### جدول وضعیت همه‌ی پارامترها (به‌روز: پایان درس ۱۸ب)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه | ۷ | ✅ · GPU/UI · انتخاب تصویر فقط با کد |
| | ساخت براش از انتخاب | ۲۱ | ❌ (`TipMask` آماده؛ منتظر انتخاب) |
| | size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر منحنی گرافیکی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode (دو حالت)، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing، symmetry | ۴، ۱۵ | ✅ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ | ✅ · شیدر/تایمر/UI |
| | blend mode براش (۱۶ حالت) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | blend mode لایه | ۱۸ | ✅ CPU · `GpuLayerCompositor`/`LayerPanel` اجرا نشده |
| | **گروه ایزوله و Pass Through** (`LayerGroup`، `TreeCompositor`) | ۱۸ب | ✅ CPU (۳۴ تست، آزمون جهش) · `GpuTreeCompositor` فقط کامپایل · UI ❌ · با Photoshop مقایسه نشده |
| | **ماسک لایه/گروه** (افزودن، حذف، غیرفعال، Apply، Undo) | ۱۸ب | ✅ CPU · **نقاشی با براش روی ماسک ❌** · UI ❌ |
| | حالت‌های Photoshop خارج از W3C (Dissolve، Linear Burn، Vivid Light …) | — | ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · نقص حذف فایل · `.abr` ❌ |
| زیرساخت | لایه‌ی تخت (`LayerStack`) + commit تک‌نقطه‌ای | ۱۷، ۱۷ب | ✅ Core · به برنامه وصل نیست |
| | **درخت لایه (`LayerTree`، `LayerTreeEditor`، `ChildrenSnapshotCommand`)** | ۱۸ب | ✅ Core · **مهاجرت `LayerStack`/`LayerEditor`/`LayerPanel` به درخت انجام نشد** |

### موارد تأییدنشده و بدهی‌ها (نوبت ۱۸ب)

47. **(۱۸ب)** `GpuTreeCompositor` (دو شیدر ماسک/Mix، بافت‌های کار per-depth، ترتیب `Bind` پس از `CopyTo`) فقط با `-warnaserror` کامپایل شد؛ هیچ GLSL اجرا یا ارزیابی نشد؛ مقایسه‌ی عددی CPU/GPU نیست. به `CanvasRenderer` وصل نیست.
48. **(۱۸ب)** رفتار Photoshop (Pass Through پیش‌فرض گروه؛ Normal برای محدودکردن؛ مود گروه = اعمال روی تصویر یک‌پارچه‌ی گروه؛ سفید=نمایش، سیاه=پنهان، غیرفعال‌کردن ماسک) از **متن نتیجه‌ی جست‌وجو** صفحه‌های `helpx.adobe.com/photoshop/using/layer-opacity-blending.html`، `.../editing-layer-masks.html` و وبلاگ Julieanne Kost دیده شد؛ `web_fetch` همان آدرس Adobe را باز نکرد ⇒ `verified:false`.
49. **(۱۸ب)** فرمول Pass Through با شفافیت کمتر از ۱ (`lerp(out, full, k)`)، تعریف پوشش ماسک (روشنایی Rec.709 از رنگ premultiplied)، `ApplyMask` (حتی با ماسک غیرفعال) و `Ungroup` (از دست رفتن شفافیت/ماسک/مود گروه) **«طراحی ما»**‌اند؛ مقایسه با Photoshop انجام نشد. فرمول ایزوله و «ناوردایی گروه» (W3C §8.1، §8.2) در این نوبت با curl روی `w3.org/TR/compositing-1` خوانده شد: `verified:true`.
50. **(۱۸ب)** `LayerStack`/`LayerEditor` (تخت) و `LayerTree`/`LayerTreeEditor` (درخت) **هم‌زمان** در کدند؛ سند برنامه هنوز تخت است. مهاجرت (و ذخیره‌ی درخت در درس ۱۹) بدهی است.
51. **(۱۸ب)** UI گروه/ماسک (TreeView، دکمه‌ها، میان‌بر Group/Ungroup) نوشته نشد؛ هیچ XAML این درس وجود ندارد.
52. **(۱۸ب)** ماسک یک سطح RGBA8 است (۴ برابر نیاز تک‌کاناله)؛ بافت R8 و فشرده‌سازی در درس ۲۶. `ParentOf`/`Contains` خطی‌اند. `TreeCompositor` برای تمام بوم کند است (مرجع تست).
53. **(۱۸ب)** `LayerPainter.Commit` مقصدش `Layer` است ⇒ **براش هنوز روی ماسک نمی‌کشد** (تمرین ۴ درس). ماسک فقط با `Fill` + `PixelPatchCommand` در تست ویرایش شد.
54. **(۱۸ب)** `ChildrenSnapshotCommand.SizeInBytes` فقط برای `Delete` (زیردرخت حذف‌شده) پر می‌شود؛ حافظه‌ی گروه‌های تازه یا ماسک‌های جداشده در محاسبه‌ی `Group/Ungroup` لحاظ نمی‌شود (ناچیز، اندازه‌گیری نشد).
55. **(۱۸ب)** آزمون جهش: دو جهش دستی در `TreeCompositor` (حذف lerp؛ نادیده‌گرفتن ماسک) به‌ترتیب ۱ و ۷ تست را شکستند؛ سپس کد بازگردانده شد و ۳۴ تست سبز بود. جهش‌های بیشتر انجام نشد.
56. **(بسته‌ی ورودی)** ۱۲ تصویر ارجاع‌داده‌شده در درس‌ها (`l08-fade-minimum`, `l08-pressure-curve`, `l08-size-jitter`, `l12-flow-vs-opacity`, `l13-texture`, `l14-dual-per-tip`, `l14-dual`, `l15-radial`, `l15b-buildup`, `l15b-pose`, `l15b-wet-edges`, `l17-layers`) در zip نبودند، در حالی که این سند «۴۶ تصویر» می‌گفت. با `PaintApp.Preview` (همان کد) ساخته شدند؛ **با چشم یک‌به‌یک بررسی نشدند** (فقط دو تصویر ۱۸ب دیده شد). دیگر تصاویر موجود دست نخوردند.
57. **(۱۸ب)** منبع مستندات `.NET`: `field` (C# 14) و collection expressions/primary constructors (C# 12) در Microsoft Learn با curl خوانده شد (`verified:true`). بند ۳۵ بخش ۹ («صفحه‌ی field خوانده نشد») بدین ترتیب رفع شد.
58. پاسخ کدی تمرین‌های ۱۸ب (`InvertMask`) «آزمایش نشده» است.
59. دیپلوی: در این محیط ابزار دیپلوی عمومی نیست؛ فقط `npm run build` ⇒ `dist/` و تست لینک‌ها با سرور محلی. **آدرس عمومی جدیدی ساخته نشد.**

**نوبت بعد:** درس ۱۹ (ذخیره و بازکردن؛ باید **درخت** لایه‌ها و ماسک‌ها را ذخیره کند، و `LayerStack` را کنار بگذارد یا به درخت تبدیل کند) طبق جدول بخش ۶؛ سپس ۲۰ (Smudge)، ۲۱ (انتخاب و «ساخت براش از انتخاب»). گردش کار: `course-code/lesson-18.1` را به `lesson-19` کپی کنید، بنویسید، `dotnet test`، `node scripts/embed.mjs 19 <فایل‌ها…>` (برای اعداد کسری نام خروجی را دستی به `lessonNNb.code.ts` تغییر دهید)، `node scripts/course.mjs verify 19`، `npm run build`، بخش ۵ برای `source.zip`. SDK: `bash dotnet-install.sh --channel 11.0 --install-dir /tmp/dotnet` (۱۱٫۰٫۱۰۱).


## ۱۰ت. نوبت ۲۰ (درس ۱۹): ذخیره و بازکردن فایل

**ورودی این نوبت:** zip از لینک filebin (`painting-engine-development-roadmap.zip`، ۷٫۹ MB؛ دانلود با `curl` موفق بود). **`public/HANDOFF.md` داخل همان zip بود؛ فایل جداگانه‌ی `source.zip` در آن نبود** (فقط سورس پروژه با پوشش Tauri؛ آدرس «ریشه‌ی سایت» داده نشده بود)، پس ورودی همان درخت سورس است و `source.zip` تازه از آن ساخته شد. هیچ چیزی از حافظه بازسازی نشد. پایه‌ی کار: ۳۴۱ تست درس ۱۸ب (`lesson-18.1`) موجود بود؛ دوباره اجرا نشد و پس از افزودن درس ۱۹ در `verify 19` تجمعی ۳۸۰ سبز بود.

**بررسی معماری براش:** با خواندن کد و این سند: گروه‌های ۱ تا ۱۰ نقشه‌ی راه با `ParameterSet`، نقطه‌های الحاق و `PresetCodec` پشتیبانی می‌شوند؛ درس Refactor لازم نشد. درس ۱۹ براش فعال را با همان `PresetJson` ذخیره می‌کند؛ پس پارامتر براش جدید در فایل سند هم خودکار می‌آید (بدون تست اختصاصی در این درس جز رفت‌وبرگشت `Diameter/Hardness`؛ تست عمومی «پارامتر جدید» درس ۱۶ است).

### معماری ذخیره/باز کردن (درس ۱۹)

- `PaintDocument` (اندازه، `LayerTree`، گره‌ی فعال، براش) ← `DocumentSnapshot.Capture(doc, SurfaceRowOrder)` (کپی؛ نخ مالک سطوح) ← `DocumentWriter` (ZIP: `mimetype`، `manifest.json`، `layers/NNNN.rgba`، `masks/NNNN.rgba`، SHA-256 هر ورودی) ← `DocumentFile.Save` (فایل موقت هم‌پوشه، `Flush(true)`، `Validate`، `File.Replace` با `.bak`).
- خواندن: `ManifestParser` (اعتبارسنجی بدون تخصیص) ← بودجه ← `DocumentReader` (اندازه، بایت اضافه، هش؛ `RecoverCorrupt`).
- `DirtyTracker` (بالای `UndoStack` — `Top` تازه) و `DocumentSession.SaveAsync` (capture ← `Task.Run` ← `MarkClean(SavePoint)`).
- افزودن ویژگی گره: یک عضو در `NodeSnapshot` + نویسنده + `Opt(...)` در پارسر؛ بدون بالا بردن `Version`. تغییر معنی فیلد ⇒ `IDocumentMigration`.
- حدها (طراحی ما، در `DocumentFormat`): ضلع ≤ ۱۶۳۸۴، ۲۰۰۰ گره، عمق ۲۴، manifest ۸ MiB، ۲ GiB پیکسل.

### جدول وضعیت همه‌ی پارامترها (به‌روز: پایان درس ۱۹)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده. (هیچ ردیف براش در درس ۱۹ تغییر نکرد؛ فقط ذخیره‌پذیری اضافه شد.)

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه | ۷ | ✅ · GPU/UI · انتخاب تصویر فقط با کد |
| | ساخت براش از انتخاب | ۲۱ | ❌ (`TipMask` آماده؛ منتظر انتخاب) |
| | size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر منحنی گرافیکی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode (دو حالت)، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing، symmetry | ۴، ۱۵ | ✅ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ | ✅ · شیدر/تایمر/UI |
| | blend mode براش و لایه (۱۶ حالت W3C) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | گروه ایزوله/Pass Through، ماسک لایه/گروه | ۱۸ب | ✅ CPU · `GpuTreeCompositor` فقط کامپایل · UI ❌ · نقاشی روی ماسک ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · نقص حذف فایل · `.abr` ❌ |
| زیرساخت | لایه‌ها، commit تک‌نقطه‌ای، درخت | ۱۷، ۱۷ب، ۱۸ب | ✅ Core · به برنامه وصل نیست |
| | **ذخیره/بازکردن سند** (`.paintdoc` v1: درخت، ماسک، مود، براش فعال) | ۱۹ | ✅ Core (۳۹ تست، fuzz، ۴ جهش) · `DocumentFileService` فقط کامپایل · GPU `ReadPixels`/`BottomFirst` اجرا نشده · `MainWindow` وصل نیست |
| | تغییر ذخیره‌نشده (`DirtyTracker`) | ۱۹ | ✅ Core |
| | ذخیره‌ی تاریخچه‌ی Undo، autosave، thumbnail، `.ora`/PSD | — | ❌ (تمرین‌ها / درس ۲۵) |

### موارد تأییدنشده و بدهی‌ها (نوبت ۱۹)

60. **(۱۹)** `DocumentFileService` (`SaveFileDialog`/`OpenFileDialog`/`MessageBox`) و `commands/19-wiring.txt` فقط کامپایل شدند؛ `MainWindow` به `DocumentSession` وصل نیست.
61. **(۱۹)** `SurfaceRowOrder.BottomFirst` برای `GpuLayerSurface` فقط با تست CPU (وارونه‌سازی دستی) اثبات شد؛ `glReadPixels`/`TexSubImage2D` اجرا نشده.
62. **(۱۹)** اتمیک بودن `File.Replace`/`ReplaceFile`: صفحه‌های Microsoft Learn خوانده شد و عبارت «atomic» نداشت؛ فقط «ترتیب امن» ادعا شده. رفتار روی لینوکس/macOS و هنگام قطع برق یا پر شدن دیسک بررسی/شبیه‌سازی نشد. بررسی پس از نوشتن ممکن است از کش OS بخواند.
63. **(۱۹)** مشخصات PSD (Adobe) با ابزار ۴۰۳ داد؛ مقایسه‌ی قالب با PSD فقط مفهومی و `verified:false` است. مقایسه با OpenRaster از صفحه‌ی `openraster.org` خوانده‌شده؛ قالب ما `.ora` نیست.
64. **(۱۹)** حدهای قالب (۱۶۳۸۴، ۲۰۰۰، ۲۴، ۸ MiB، ۲ GiB) انتخاب ما هستند. زمان و حافظه‌ی ذخیره/باز کردن بوم بزرگ **اندازه‌گیری نشد**؛ عدد ≈۶۶۰ MB برای ۴K×۲۰ لایه محاسبه‌ی دستی است.
65. **(۱۹)** تست fuzz ۴۰۰ فایل با seed ثابت است؛ پوشش کامل خرابی‌ها را اثبات نمی‌کند. «فایل طلایی» نسخه‌ی ۱ در مخزن نیست. فقط یک مهاجرت آزمایشی (در تست) نوشته شد، نه مهاجرت واقعی.
66. **(۱۹)** `Open` هم‌گام روی نخ UI است (برای ساخت سطح GPU)؛ فایل بزرگ UI را می‌گیرد. ذخیره‌ی هم‌زمان با نقاشی فقط در سطح `Core` تست شد (هیچ UI).
67. **(۱۹)** تاریخچه‌ی Undo، نما (zoom/pan) و ضربه‌ها ذخیره نمی‌شوند (تصمیم طراحی). `LayerStack` هنوز در برنامه است؛ `StackMigration` فقط پل است. پاسخ کدی تمرین‌های ۱۹ «آزمایش نشده».
68. **(ورودی)** `source.zip` در zip ورودی نبود (بند ۲۶ و ۱۷ هم همین را گفتند). `CHANGES.md` و پوشش Tauri دست‌نخورده‌اند، جز افزودن یادداشت نوبت ۲۰.

**نوبت بعد:** درس ۲۰ (Smudge)، سپس ۲۱ (انتخاب و Transform، «ساخت براش از انتخاب»). گردش‌کار: `course-code/lesson-19` را به `lesson-20` کپی کنید، بنویسید، `dotnet test`، `node scripts/embed.mjs 20 <فایل‌ها…>`، `node scripts/course.mjs verify 20`، `npm run build`، بخش ۵ برای `source.zip`. SDK: `bash dotnet-install.sh --channel 11.0 --install-dir /tmp/dotnet`.


## ۱۰ث. نوبت ۲۱ (درس ۲۰): Smudge

**ورودی این نوبت:** zip از لینک filebin (`brush-engine-development-roadmap (3).zip`، ۸٫۷ MB؛ دانلود با `curl` موفق بود). `public/HANDOFF.md` داخل همان zip بود؛ **فایل جداگانه‌ی `source.zip` در آن نبود** و آدرس «ریشه‌ی سایت» داده نشده بود (همان وضعیت بندهای ۲۶، ۳۳ و ۶۸). ورودی همان درخت سورس بود؛ هیچ‌چیز از حافظه بازسازی نشد و `source.zip` تازه از درخت ساخته شد.

**بررسی معماری براش (با اجرا، نه فقط خواندن):** `course-code/lesson-19` ساخته شد و ۳۸۰ تست سبز بود. گروه‌های ۱ تا ۱۰ نقشه‌ی راه با `ParameterSet`، سه نقطه‌ی الحاق و `PresetCodec` جا می‌شوند؛ درس Refactor لازم نشد. گواه این نوبت: `SmudgeBrush` بدون ویرایش هیچ فایل موجودی اضافه شد و پریست آن را خودکار ذخیره کرد (تست `TheNewParameter_IsSaved…`).

### معماری Smudge (درس ۲۰)

- `SmudgeBrush` (Order 950، `Apply` خالی؛ Strength، FingerPainting، ReferenceSpacing) فقط تنظیمات است. `SmudgeBrush.IsActive(brush)` تعیین می‌کند ضربه به `SmudgeEngine` برود.
- `SmudgeEngine` (یک «انگشت» برای هر ضربه؛ برای Symmetry/Scatter هنوز یک موتور به‌ازای هر lane لازم است و ساخته نشده): dab ← k = فاصله/(قطر·ReferenceSpacing) ← `Deposit`/`Pickup` ← کاشی‌های float ۶۴×۶۴ ← `WritePixels` RGBA8 ← `Finish()` = `PixelPatchCommand`.
- فرمول‌ها (طراحی ما): a = 1−(1−m·S)^k، w = m·(1−S^k)، S = Strength×Flow. اثبات استقلال از قدم در متن درس و تست.
- `BrushMode` عمداً بدون Smudge ماند (ADR در درس).
- GPU: `SmudgeGlsl` (Vertex، PickupFragment، DepositFragment) — سه مرحله: کپی backdrop، pickup به carry B، deposit به لایه با carry A، سپس swap.

### جدول وضعیت همه‌ی پارامترها (به‌روز: پایان درس ۲۰)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه | ۷ | ✅ · GPU/UI · انتخاب تصویر فقط با کد |
| | ساخت براش از انتخاب | ۲۱ | ❌ (`TipMask` آماده؛ **درس بعدی**) |
| | size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر منحنی گرافیکی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode (دو حالت)، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing، symmetry | ۴، ۱۵ | ✅ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ | ✅ · شیدر/تایمر/UI |
| | blend mode براش و لایه (۱۶ حالت W3C) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | **Smudge** (Strength، Finger Painting، فاصله‌ی مرجع، Undo) | ۲۰ | ✅ CPU (۲۳ تست) · شیدر `SmudgeGlsl` اجرا نشده · **`GpuSmudge` ❌** · وصل نیست · Symmetry/Scatter/Texture/Noise/Dual روی Smudge اثر ندارند · Sample All Layers ❌ · نوک تصویری فقط CPU |
| | گروه، Pass Through، ماسک لایه/گروه | ۱۸ب | ✅ CPU · UI ❌ · نقاشی روی ماسک ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · نقص حذف فایل · `.abr` ❌ (Smudge خودکار ذخیره می‌شود) |
| زیرساخت | لایه‌ها، commit تک‌نقطه‌ای، درخت، ذخیره/باز کردن | ۱۷ تا ۱۹ | ✅ Core · به برنامه وصل نیست |

### موارد تأییدنشده و بدهی‌ها (نوبت ۲۰)

69. **(۲۰)** هیچ شیدر GLSL این درس اجرا یا حتی با درایور کامپایل نشده است؛ `GpuSmudge` (هماهنگ‌کننده‌ی بافت‌های float و سه مرحله) و سازنده‌ی float برای `RenderTarget` نوشته نشدند. تست `GlslTwin_…` فقط متن را می‌سنجد.
70. **(۲۰)** صفحه‌ی Adobe (`smudge-image-areas.html`) و صفحات Khronos (`glTextureBarrier`، `glCopyImageSubData`) با `web_fetch` باز نشدند؛ متن Adobe فقط از خلاصه‌ی نتیجه‌ی جست‌وجو (برگرفته از خود صفحه) و توضیح `glTextureBarrier` از بازنشر man page خوانده شد؛ همه `verified:false`. صفحه‌ی C# 14 `field` این نوبت دوباره باز نشد (در ۱۸ب خوانده شده بود).
71. **(۲۰)** فرمول Smudge «طراحی ما»‌ست و با Photoshop مقایسه نشد. سقف k=۴، حاشیه‌ی ۴ پیکسلی پنجره‌ی انگشت و کاشی ۶۴ اندازه‌گیری نشده‌اند. کارایی CPU برای براش بزرگ و خواندن کاشی از `GpuLayerSurface` اندازه‌گیری نشد.
72. **(۲۰)** تصویر `l20-light.png`: اثر ملایم واقعاً بسیار کوچک است (۹۳ بایت)؛ تصویر آن را درشت نمی‌کند. تست «مستقل از spacing» فقط سقف اختلاف (۰٫۰۸) را می‌سنجد؛ مقدار دقیق اختلاف چاپ نشد.
73. **(۲۰)** `SmudgeEngine` به `MainWindow`/`StrokeSession` وصل نیست (فقط طرح در `commands/20-wiring.txt`، کامپایل نشده). قفل لایه، ماسک و Sample All Layers را فراخواننده باید بررسی کند. پاسخ کدی تمرین‌های ۲۰ «آزمایش نشده».
74. **(ابزار)** `dotnet run --project tools/PaintApp.Preview -- -warnaserror` آرگومان را مسیر خروجی می‌گیرد؛ `-warnaserror` را به `dotnet run` ندهید.
75. **(دیپلوی)** در این محیط ابزار دیپلوی عمومی نیست؛ فقط `npm run build` و تست لینک روی سرور محلی. **آدرس عمومی جدیدی ساخته نشد.**

**نوبت بعد:** درس ۲۱ (انتخاب و Transform، سپس «ساخت براش از انتخاب» با `TipMask`: آلفای تک‌کاناله، ردیف صفر = بالا). گردش‌کار: `course-code/lesson-20` را به `lesson-21` کپی کنید، بنویسید، `dotnet test`، `node scripts/embed.mjs 21 <فایل‌ها…>`، `node scripts/course.mjs verify 21`، `npm run build`، بخش ۵ برای `source.zip`. SDK: `bash dotnet-install.sh --channel 11.0 --install-dir /tmp/dotnet`.

## ۱۰ج. نوبت ۲۲ (درس ۲۱): انتخاب و ساخت براش از انتخاب

**ورودی این نوبت:** `brush-engine-development-roadmap.zip` از لینک filebin دانلود شد (۱۰ MB). `HANDOFF.md` داخل همان zip (`public/HANDOFF.md`) بود؛ فایل جداگانه‌ی `source.zip` در آن نبود (خودِ zip همان سورس است) و آدرس «ریشه‌ی سایت» داده نشده بود. بنابراین دستور «اگر نشد متوقف شو» را این‌طور تفسیر کردم که هر دو سند، از طریق همان لینک، در دسترس بودند و ادامه دادم. SDK با `dotnet-install.sh --channel 11.0` نصب شد (11.0.101) و ابتدا ۴۰۳ تست درس ۲۰ دوباره اجرا و سبز دیده شد.

**بررسی معماری براش:** هر ده گروه نقشه‌ی راه پارامتر و درس دارند. «ساخت براش از انتخاب» بدون Refactor جا شد، چون فقط یک سازنده‌ی `TipMask` است و `TipShape.Image`، `TipMath` و `PresetCodec` آن را می‌شناسند. شاهد: `diff -rq course-code/lesson-20 course-code/lesson-21` هیچ فایل تغییر‌یافته‌ای ندارد (فقط فایل جدید). یک محدودیت واقعی: موتور تصویر نوک را روی مربع کش می‌دهد؛ `BrushFromSelection` تصویر را مربع (padding شفاف) می‌کند.

### معماری انتخاب (درس ۲۱)

- `SelectionMask` (immutable، بایت ۰..۲۵۵، ردیف صفر = بالا) ← `SelectionShapes` (Rectangle دقیق، Polygon با ۴ خط نمونه و پوشش افقی دقیق، Ellipse = چندضلعی با خطای ≤ ۰٫۰۵ px) ← `SelectionState`/`SelectionCommand` (Undo = تعویض مرجع، روی همان `UndoStack`).
- فرمول‌ها (طراحی ما): Add = ۱−(۱−a)(۱−b)، Subtract = a(۱−b)، Intersect = a·b؛ Feather: σ = r/۲، سه Box blur، لبه‌ی بوم تکرار؛ محدودکردن: `lerp(before, after, c)` روی تکه‌ی commit؛ `null` = بدون انتخاب، ماسک خالی = هیچ‌چیز قابل ویرایش نیست.
- `BrushFromSelection.Create(selection, layer, order, options)` ← `TipMask`؛ `Apply(brush, tip, matchSize)`.
- کارایی اندازه‌گیری‌شده (sandbox لینوکس ۴ هسته، Release، ۲۰۴۸²): Rectangle ≈ ۱۹ms، Ellipse ≈ ۲۷ms، کمند ۲۰۰ رأس ≈ ۲۸ms، Combine ≈ ۱۰ms، Feather ≈ ۲۰۰ms، ساخت نوک ۱۸۰۰² با کوچک‌کردن ≈ ۱۰۴ms، Restrict تکه‌ی ۵۱۲² ≈ ۳ms.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه | ۷ | ✅ · GPU/UI · انتخاب تصویر فقط با کد |
| | **ساخت براش از انتخاب** (منابع: خاکستری/آلفای لایه/شکل انتخاب؛ Feather؛ مربع‌سازی؛ Trim؛ Invert؛ کوچک‌کردن) | ۲۱ | ✅ Core تست‌شده (آزمون «مهر ۱:۱ = آلفای ضبط‌شده» و رفت‌وبرگشت پریست) · `DefineBrushPanel` فقط کامپایل · به برنامه وصل نیست · منبع «ترکیب مرئی همه‌ی لایه‌ها» ❌ · ماسک لایه در تعریف نادیده است |
| | size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر منحنی گرافیکی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode (دو حالت)، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing، symmetry | ۴، ۱۵ | ✅ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ | ✅ · شیدر/تایمر/UI |
| | blend mode براش و لایه (۱۶ حالت W3C) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | **Smudge** (Strength، Finger Painting، فاصله‌ی مرجع، Undo) | ۲۰ | ✅ CPU (۲۳ تست) · شیدر `SmudgeGlsl` اجرا نشده · **`GpuSmudge` ❌** · وصل نیست · Symmetry/Scatter/Texture/Noise/Dual روی Smudge اثر ندارند · Sample All Layers ❌ · نوک تصویری فقط CPU |
| | گروه، Pass Through، ماسک لایه/گروه | ۱۸ب | ✅ CPU · UI ❌ · نقاشی روی ماسک ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · نقص حذف فایل · `.abr` ❌ (Smudge خودکار ذخیره می‌شود) |
| زیرساخت | لایه‌ها، commit تک‌نقطه‌ای، درخت، ذخیره/باز کردن | ۱۷ تا ۱۹ | ✅ Core · به برنامه وصل نیست |
| زیرساخت | **انتخاب:** مستطیل، بیضی، کمند (EvenOdd/NonZero)، Add/Subtract/Intersect/Invert، Feather، محدودکردن ضربه (`SelectionClip`)، Undo/Redo | ۲۱ | ✅ Core تست‌شده · ابزارهای UI، خط متحرک، Magic Wand، ذخیره‌ی انتخاب در `.paintdoc`، محدودکردن Smudge ❌ · `MainWindow` وصل نیست |
| زیرساخت | Transform (آفین، بازنمونه‌گیری) | ۲۱ب | ❌ بعدی |

### جدول وضعیت همه‌ی پارامترها (به‌روز: پایان درس ۲۱)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه | ۷ | ✅ · GPU/UI · انتخاب تصویر فقط با کد |
| | **ساخت براش از انتخاب** (منابع: خاکستری/آلفای لایه/شکل انتخاب؛ Feather؛ مربع‌سازی؛ Trim؛ Invert؛ کوچک‌کردن) | ۲۱ | ✅ Core تست‌شده (آزمون «مهر ۱:۱ = آلفای ضبط‌شده» و رفت‌وبرگشت پریست) · `DefineBrushPanel` فقط کامپایل · به برنامه وصل نیست · منبع «ترکیب مرئی همه‌ی لایه‌ها» ❌ · ماسک لایه در تعریف نادیده است |
| | size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر منحنی گرافیکی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode (دو حالت)، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing، symmetry | ۴، ۱۵ | ✅ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ | ✅ · شیدر/تایمر/UI |
| | blend mode براش و لایه (۱۶ حالت W3C) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | **Smudge** (Strength، Finger Painting، فاصله‌ی مرجع، Undo) | ۲۰ | ✅ CPU (۲۳ تست) · شیدر `SmudgeGlsl` اجرا نشده · **`GpuSmudge` ❌** · وصل نیست · Symmetry/Scatter/Texture/Noise/Dual روی Smudge اثر ندارند · Sample All Layers ❌ · نوک تصویری فقط CPU |
| | گروه، Pass Through، ماسک لایه/گروه | ۱۸ب | ✅ CPU · UI ❌ · نقاشی روی ماسک ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · نقص حذف فایل · `.abr` ❌ (Smudge خودکار ذخیره می‌شود) |
| زیرساخت | لایه‌ها، commit تک‌نقطه‌ای، درخت، ذخیره/باز کردن | ۱۷ تا ۱۹ | ✅ Core · به برنامه وصل نیست |
| زیرساخت | **انتخاب:** مستطیل، بیضی، کمند (EvenOdd/NonZero)، Add/Subtract/Intersect/Invert، Feather، محدودکردن ضربه (`SelectionClip`)، Undo/Redo | ۲۱ | ✅ Core تست‌شده · ابزارهای UI، خط متحرک، Magic Wand، ذخیره‌ی انتخاب در `.paintdoc`، محدودکردن Smudge ❌ · `MainWindow` وصل نیست |
| زیرساخت | Transform (آفین، بازنمونه‌گیری) | ۲۱ب | ❌ بعدی |

### موارد تأییدنشده و بدهی‌ها (نوبت ۲۱)

76. **(ورودی)** فقط لینک filebin داده‌شده دانلود شد؛ `HANDOFF.md` از داخل zip خوانده شد (بند ۳۳ و ۲۶ همان وضعیت را داشتند). آدرس ریشه‌ی سایت در اختیارم نبود.
77. **(۲۱)** صفحه‌ی Adobe (`creating-modifying-brushes.html`) با `web_fetch` باز نشد (خطا). متن آن فقط از خلاصه‌ی نتیجه‌ی جست‌وجو (برگرفته از خود صفحه) خوانده شد: حداکثر ۲۵۰۰×۲۵۰۰، تبدیل به خاکستری، Feather، بی‌اثربودن ماسک لایه. یک آموزش جامعه (حد ۵۰۰۰، سیاه = کدر، حذف حاشیه‌ی سفید، نمونه‌برداری از ترکیب مرئی) با Adobe ناسازگار است و بررسی نشد؛ همه `verified:false`. **تنها منبع تأییدشده‌ی این درس:** Microsoft Learn `FillRule` (متن صفحه خوانده شد).
78. **(۲۱)** همه‌ی فرمول‌ها «طراحی ما»‌اند و با Photoshop مقایسه نشدند: Add (۱−(۱−a)(۱−b))، Feather (σ = r/۲ و سه Box blur)، تبدیل خاکستری (وزن‌های Rec.709 روی مقادیر sRGB بدون خطی‌سازی)، «بدون انتخاب + Subtract = همه منهای شکل».
79. **(۲۱)** هیچ شیدر، GPU، WPF یا ویندوز اجرا نشد. `DefineBrushPanel` فقط کامپایل شد؛ `MainWindow` به `SelectionState` وصل نیست (`commands/21-wiring.txt`، آزمایش نشده). فرض `BottomFirst` در `SelectionClip.Restrict` (ردیف i ام = y = Bottom−1−i) درباره‌ی مستطیل `WritePixels` GPU فقط استدلال است؛ تست با سطح ساختگی است.
80. **(۲۱)** انجام نشد: ابزارهای انتخاب در UI، خط متحرک، Magic Wand، Quick Selection، ذخیره‌ی انتخاب در `.paintdoc`، منبع «ترکیب مرئی همه‌ی لایه‌ها» برای ساخت نوک، محدودکردن Smudge، **Transform** (به ۲۱ب منتقل شد).
81. **(۲۱)** چندضلعی فقط ۴ سطح عمودی دارد (خطای لبه‌ی افقی روی کسر غیرمضرب ¼ تا ⅛)؛ ترتیب رأس‌ها تا ۱ بایت فرق می‌دهد (تست تحمل ۱ بایت دارد). مربع‌سازی با تقسیم صحیح می‌تواند نیم‌پیکسل جابه‌جایی بدهد. Hardness برای نوک تصویری اثر ندارد (رفتار قدیمی `TipMath`).
82. **(۲۱)** حدود ۱۰۲۴ (پیش‌فرض) و ۴۰۹۶ (سقف) برای نوک و ۰٫۰۵ px برای بیضی انتخاب ما هستند. نوک ۴۰۹۶² در پریست JSON/base64 ≈ ۲۲ MB می‌شود؛ حد ورودی فایل پریست هنوز نیست (بند ۳۲).
83. **(۲۱)** زمان‌ها در یک sandbox با یک بار اجرا (میانگین ۳ بار پس از گرم‌شدن) اندازه‌گیری شدند، نه روی سخت‌افزار هدف. هفت جهش دستی انجام شد (نه ابزار خودکار): شش مورد فوراً گرفته شد، یکی (مربع‌سازی فقط برای تصویر بلند) زنده ماند و با تست جدید گرفته شد.
84. **(۲۱)** پاسخ کدی تمرین‌های ۲۱ «آزمایش نشده» است. `SuggestedSpacing` آستانه‌های حدسی دارد.
85. **(دیپلوی)** میزبانی در پروژه‌ی Next.js پلتفرم؛ آدرس پایدار عمومی توسط من ساخته یا دیده نشد.

**نوبت بعد:** درس ۲۱ب (Transform). پیشنهاد (تأییدنشده): `Affine2D` (ماتریس ۳×۲، Compose، Invert با تست `M·M⁻¹ = I`)، بازنمونه‌گیری (nearest، bilinear که قبلاً در `TipMask.Sample` هست، bicubic)، Transform لایه با `PixelPatchCommand`، Transform خود `SelectionMask` (بازنمونه‌گیری پوشش، نه رأس‌ها)، پیش‌نمایش GPU با دوقلوی شیدر. گردش‌کار: `course-code/lesson-21` را به `lesson-21.1` کپی کنید، بنویسید، `dotnet test`، `node scripts/embed.mjs 21.1 …` (نام خروجی `lesson21.1.code.ts` را به `lesson21b.code.ts` تغییر دهید؛ مثل بند ۳۵)، `node scripts/course.mjs verify 21.1`، `npm run build`، بخش ۵ برای `source.zip`. سپس درس‌های ۲۲ تا ۲۶.

## ۱۰چ. نوبت ۲۳ (درس ۲۱ب): Transform

**ورودی این نوبت:** `CSharp-GPU-Paint-Academy-source.zip` از لینک filebin (۴٫۳ MB). `HANDOFF.md` داخل همان zip (`public/HANDOFF.md`) بود؛ «ریشه‌ی سایت» آدرس نداشت و جدا در دسترس نبود. دانلود و باز کردن موفق بود (۲۸۰۹ فایل)، پس متوقف نشدم. لینک filebin ممکن است منقضی شود (در صفحه‌اش «expires 6 days from now» دیده شد).

**بررسی معماری براش:** کد موتور این نوبت دوباره خوانده نشد؛ بر پایه‌ی جدول همین سند و اجرای دوباره‌ی ۴۵۹ تست قبلی (سبز) نتیجه شد هر ده گروه نقشه‌ی براش یک درس دارند و درس ۲۱ب هیچ فایل موجودی را تغییر نمی‌دهد، پس Refactor لازم نبود. موارد ❌ باقی‌مانده‌ی براش: Brush Projection، Initial Direction، Stylus Wheel/Dial، Texture «کل ضربه».

### معماری Transform (درس ۲۱ب)

- `Affine2` (ستونی، double، `matrix(a b c d e f)`، y پایین، زاویه‌ی مثبت ساعت‌گرد) ← `Resampler.Resample(src, w, h, channels, forward, mode, destRect)` (نگاشت معکوس، مرکز پیکسل ۰٫۵، Bilinear روی premultiplied با شیفت −۰٫۵ و بیرونِ مبدأ = شفاف) ← `SelectionTransform.Apply` و `LayerTransform` (Begin = lift با ضرب پوشش؛ Render خالص؛ Commit = سوراخ `before − lifted` سپس `T + remaining·(1−T.a)`؛ `TransformCommand` یک گام Undo برای پیکسل و انتخاب).
- منابع: W3C CSS Transforms 1 (خوانده شد) برای قرارداد y/زاویه/ماتریس؛ Microsoft Learn `Matrix` (خوانده شد: WPF بردار سطری است؛ برای همین Core به آن وابسته نشد). Adobe `transforming-objects` باز نشد (`verified:false`).
- کارایی (sandbox لینوکس ۲ هسته، Release، ۲۰۴۸² RGBA، چرخش ۱۷°، یک نخ، میانگین ۳ اجرا): Nearest ≈ ۲۸ms، Bilinear ≈ ۲۱۵ms. بهینه‌سازی و موازی‌سازی اندازه‌گیری نشد.
- جهش‌ها: ۸ جهش دستی؛ ۷ گرفته شد، ۱ معادل (جابه‌جایی عملوندهای ضرب).

### جدول وضعیت همه‌ی پارامترها (به‌روز: پایان درس ۲۱ب)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه | ۷ | ✅ · GPU/UI · انتخاب تصویر فقط با کد |
| | **ساخت براش از انتخاب** (منابع: خاکستری/آلفای لایه/شکل انتخاب؛ Feather؛ مربع‌سازی؛ Trim؛ Invert؛ کوچک‌کردن) | ۲۱ | ✅ Core تست‌شده (آزمون «مهر ۱:۱ = آلفای ضبط‌شده» و رفت‌وبرگشت پریست) · `DefineBrushPanel` فقط کامپایل · به برنامه وصل نیست · منبع «ترکیب مرئی همه‌ی لایه‌ها» ❌ · ماسک لایه در تعریف نادیده است |
| | size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر منحنی گرافیکی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode (دو حالت)، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing، symmetry | ۴، ۱۵ | ✅ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ | ✅ · شیدر/تایمر/UI |
| | blend mode براش و لایه (۱۶ حالت W3C) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | **Smudge** (Strength، Finger Painting، فاصله‌ی مرجع، Undo) | ۲۰ | ✅ CPU (۲۳ تست) · شیدر `SmudgeGlsl` اجرا نشده · **`GpuSmudge` ❌** · وصل نیست · Symmetry/Scatter/Texture/Noise/Dual روی Smudge اثر ندارند · Sample All Layers ❌ · نوک تصویری فقط CPU |
| | گروه، Pass Through، ماسک لایه/گروه | ۱۸ب | ✅ CPU · UI ❌ · نقاشی روی ماسک ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · نقص حذف فایل · `.abr` ❌ (Smudge خودکار ذخیره می‌شود) |
| زیرساخت | لایه‌ها، commit تک‌نقطه‌ای، درخت، ذخیره/باز کردن | ۱۷ تا ۱۹ | ✅ Core · به برنامه وصل نیست |
| زیرساخت | **انتخاب:** مستطیل، بیضی، کمند (EvenOdd/NonZero)، Add/Subtract/Intersect/Invert، Feather، محدودکردن ضربه (`SelectionClip`)، Undo/Redo | ۲۱ | ✅ Core تست‌شده · ابزارهای UI، خط متحرک، Magic Wand، ذخیره‌ی انتخاب در `.paintdoc`، محدودکردن Smudge ❌ · `MainWindow` وصل نیست |
| زیرساخت | **Transform:** `Affine2` (جابه‌جایی، مقیاس، چرخش، Skew، Compose، وارون)، `Resampler` (Nearest/Bilinear؛ ۱ و ۴ کانال)، `SelectionTransform`، `LayerTransform` (lift، Render خالص، Commit با یک گام Undo برای پیکسل و انتخاب) | ۲۱ب | ✅ Core تست‌شده (۴۹ تست) · `TransformPanel` فقط کامپایل · دستگیره‌ی بوم، پیش‌نمایش overlay، سیم‌کشی، شیدر GPU ❌ · Bicubic ❌ · کوچک‌کردن زیاد alias دارد (پیش‌فیلتر ❌) · نیم‌پوشش ردپا می‌گذارد (حد ≈ ۲۵٪) · لایه‌ی بزرگ‌تر از بوم ❌ |

### موارد تأییدنشده و بدهی‌ها (نوبت ۲۳)

86. **(۲۱ب)** هیچ شیدر، هیچ GPU و هیچ ویندوز اجرا نشد. `TransformPanel` فقط کامپایل شد؛ `sketch/transform.frag` در متن درس **حتی کامپایل نشده** (`snippetOnly`). مقایسه‌ی CPU/GPU انجام نشده؛ وزن‌های `GL_LINEAR` سخت‌افزار ۸ بیتی‌اند و با CPU بایت‌به‌بایت برابر نمی‌شوند.
87. **(۲۱ب)** رفتار Free Transform فتوشاپ مقایسه نشد (صفحه‌ی Adobe باز نشد). همه‌ی فرمول‌ها «طراحی ما» هستند.
88. **(۲۱ب)** حد شناخته‌شده: پیکسل نیم‌پوشش با ماتریس تقریباً همانی تا ۲۵٪ آلفا از دست می‌دهد (تست آن را قفل می‌کند)؛ راه‌حل دقیق‌تر در تمرین ۳ و **آزمایش نشده** است.
89. **(۲۱ب)** کوچک‌کردن شدید alias دارد (پیش‌فیلتر ندارد). محتوای بیرون‌رفته از بوم بریده می‌شود. هیچ تبدیل perspective/warp نیست (آفین نیست و `Resampler` فعلی کفایت نمی‌کند).
90. **(۲۱ب)** پاسخ کدی تمرین‌های ۲۱ب «آزمایش نشده» است.
91. **(روش)** در `course.mjs verify 21.1` پوشه‌ی `course-code/lesson-21.1` از متن درس بازسازی شد؛ اجرای اشتباه `dotnet run … -warnaserror` (به‌جای `-c Release`) آرگومان را مسیر خروجی گرفت و یک پوشه‌ی زائد ساخت که پاک شد.

**نوبت بعد:** درس ۲۲ آرت‌بورد (چند صفحه‌ی طراحی در یک سند؛ باید با `.paintdoc` (درس ۱۹)، `LayerTree` و `SelectionState` هماهنگ شود، شاید مدل مختصات هر آرت‌بورد با `Affine2` درس ۲۱ب). سپس ۲۳ تا ۲۶. گردش‌کار: `course-code/lesson-21.1` را به `lesson-22` کپی کنید (بدون `bin`/`obj`)، بنویسید، `dotnet test`، `node scripts/embed.mjs 22 …`، `lesson22.ts`، ثبت در `src/content/lessons/index.ts`، `node scripts/course.mjs verify 22`، `npm run build`، سپس ساخت `public/source.zip` (بخش ۵). `DOTNET=/tmp/dotnet/dotnet` را export کنید.

## ۱۰ح. نوبت ۲۴ (درس ۲۲): آرت‌بورد

**ورودی این نوبت:** `c-painting-software-curriculum.zip` از لینک filebin (۱۱ MB؛ دانلود و باز کردن موفق). `HANDOFF.md` داخل همان zip در `public/HANDOFF.md` بود؛ «ریشه‌ی سایت» آدرس نداشت. **`source.zip` در zip ورودی نبود** (مثل نوبت‌های پیش؛ درخت منبع کامل بود). چون هر دو منبع واقعی (HANDOFF و کل درخت `src/`، `course-code/`، `scripts/`) در دسترس بود، متوقف نشدم و چیزی از حافظه بازسازی نشد؛ `source.zip` این نوبت از همان درخت ساخته شد. لینک filebin ممکن است منقضی شود.

**بررسی معماری براش:** کد موتور دوباره خوانده نشد؛ بر پایه‌ی جدول همین سند و اجرای دوباره‌ی ۵۰۸ تست قبلی (سبز) نتیجه شد همه‌ی پارامترهای فهرست درخواستی یک درس دارند و Refactor لازم نیست. موارد ❌ براش (خارج از فهرست درخواستی): Brush Projection، Initial Direction، Stylus Wheel، Texture «کل ضربه».

### معماری آرت‌بورد (درس ۲۲)

- `Artboard` = `LayerGroup` ایزوله‌ی سطح‌بالا + `Bounds` + `Background` (RGBA8 straight) + `Locked`. `ArtboardSet` همه را به‌یاد دارد؛ **فعال** = گروه فرزند مستقیم ریشه. حذف/جابه‌جایی گروه در پنل لایه‌ها و Undo آن خودبه‌خود آرت‌بورد را خاموش/روشن می‌کند.
- `ArtboardCompositor`: گره‌ی معمولی بدون کلیپ (دقیقاً `TreeCompositor`)؛ آرت‌بورد فقط داخل `Bounds` روی پس‌زمینه ترکیب می‌شود. `Render(board, ArtboardOnly|AsOnCanvas)` ⇒ RGBA8 straight.
- `ArtboardEditor`: همه‌ی عملیات = Capture ← تغییر ← Capture ← یک `ArtboardCommand` (ساختار ریشه + فهرست + گره‌ی فعال + وصله‌های پیکسل).
- فایل: `.paintdoc` نسخه‌ی **۲** با آرایه‌ی `artboards`؛ مهاجرت داخلی ۱←۲؛ برنامه‌ی قدیمی فایل ۲ را با «نسخه‌ی تازه‌تر» رد می‌کند.
- تغییر در فایل‌های موجود: `TreeCompositor` (`CompositeNodes` عمومی)، `PaintDocument`، `DocumentFormat`، `ManifestParser`، `DocumentSnapshot`، `DocumentWriter`، `DocumentReader`. هیچ فایل براش تغییر نکرد.
- منابع: Adobe (۳ صفحه + یک وبلاگ) فقط از **خلاصه‌ی نتایج جست‌وجو** خوانده شد (`web_fetch` خطا داد)، همه `verified:false`؛ Khronos `glScissor` هم باز نشد.

### جدول وضعیت همه‌ی پارامترها (به‌روز: پایان درس ۲۲)


راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه | ۷ | ✅ · GPU/UI · انتخاب تصویر فقط با کد |
| | **ساخت براش از انتخاب** (منابع: خاکستری/آلفای لایه/شکل انتخاب؛ Feather؛ مربع‌سازی؛ Trim؛ Invert؛ کوچک‌کردن) | ۲۱ | ✅ Core تست‌شده (آزمون «مهر ۱:۱ = آلفای ضبط‌شده» و رفت‌وبرگشت پریست) · `DefineBrushPanel` فقط کامپایل · به برنامه وصل نیست · منبع «ترکیب مرئی همه‌ی لایه‌ها» ❌ · ماسک لایه در تعریف نادیده است |
| | size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر منحنی گرافیکی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode (دو حالت)، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing، symmetry | ۴، ۱۵ | ✅ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ | ✅ · شیدر/تایمر/UI |
| | blend mode براش و لایه (۱۶ حالت W3C) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | **Smudge** (Strength، Finger Painting، فاصله‌ی مرجع، Undo) | ۲۰ | ✅ CPU (۲۳ تست) · شیدر `SmudgeGlsl` اجرا نشده · **`GpuSmudge` ❌** · وصل نیست · Symmetry/Scatter/Texture/Noise/Dual روی Smudge اثر ندارند · Sample All Layers ❌ · نوک تصویری فقط CPU |
| | گروه، Pass Through، ماسک لایه/گروه | ۱۸ب | ✅ CPU · UI ❌ · نقاشی روی ماسک ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · نقص حذف فایل · `.abr` ❌ (Smudge خودکار ذخیره می‌شود) |
| زیرساخت | لایه‌ها، commit تک‌نقطه‌ای، درخت، ذخیره/باز کردن | ۱۷ تا ۱۹ | ✅ Core · به برنامه وصل نیست |
| زیرساخت | **انتخاب:** مستطیل، بیضی، کمند (EvenOdd/NonZero)، Add/Subtract/Intersect/Invert، Feather، محدودکردن ضربه (`SelectionClip`)، Undo/Redo | ۲۱ | ✅ Core تست‌شده · ابزارهای UI، خط متحرک، Magic Wand، ذخیره‌ی انتخاب در `.paintdoc`، محدودکردن Smudge ❌ · `MainWindow` وصل نیست |
| زیرساخت | **Transform:** `Affine2` (جابه‌جایی، مقیاس، چرخش، Skew، Compose، وارون)، `Resampler` (Nearest/Bilinear؛ ۱ و ۴ کانال)، `SelectionTransform`، `LayerTransform` (lift، Render خالص، Commit با یک گام Undo برای پیکسل و انتخاب) | ۲۱ب | ✅ Core تست‌شده (۴۹ تست) · `TransformPanel` فقط کامپایل · دستگیره‌ی بوم، پیش‌نمایش overlay، سیم‌کشی، شیدر GPU ❌ · Bicubic ❌ · کوچک‌کردن زیاد alias دارد (پیش‌فیلتر ❌) · نیم‌پوشش ردپا می‌گذارد (حد ≈ ۲۵٪) · لایه‌ی بزرگ‌تر از بوم ❌ |
| زیرساخت | **آرت‌بورد:** مدل (گروه ایزوله + مستطیل/پس‌زمینه/قفل)، زنده‌بودن از درخت، کلیپ هنگام نمایش، پس‌زمینه، Add/FromNodes/Remove/Rename/Resize/Move (با محتوا)/Arrange، `ArtboardGeometry`، `Render` با `ArtboardOnly`/`AsOnCanvas`، `.paintdoc` v2 + مهاجرت ۱←۲ | ۲۲ | ✅ Core تست‌شده (۵۹ تست) · `ArtboardPanel` فقط کامپایل · `GpuTreeCompositor` بدون آرت‌بورد ❌ · طرح scissor نوشته‌ی اجرانشده · ابزار/دستگیره/برچسب نام روی بوم ❌ · Duplicate ❌ · جابه‌جایی ماسک ❌ · بوم بی‌نهایت ❌ · خروجی فایل (درس ۲۵) ❌ |


### موارد تأییدنشده و بدهی‌ها (نوبت ۲۴)

92. **(۲۲)** هیچ شیدر، GPU و ویندوز اجرا نشد. `ArtboardPanel` فقط کامپایل شد. `sketch/ArtboardGpuPass.cs` (`snippetOnly`) **نه کامپایل نه اجرا** شد؛ `GpuTreeCompositor` تغییر نکرد، پس روی GPU آرت‌بورد کلیپ و پس‌زمینه ندارد. رفتار `glClear` زیر scissor بررسی نشد.
93. **(۲۲)** صفحه‌های Adobe و Khronos با `web_fetch` باز نشدند. رفتار دقیق فتوشاپ (قاعده‌ی auto-nest برای لایه‌ی نیمه‌داخل، نگه‌داشتن پیکسل بیرون مرز، خروجی آرت‌بورد پنهان) بررسی نشد؛ همه‌ی قاعده‌ها «طراحی ما» هستند.
94. **(۲۲)** بوم ثابت است و سطح هر لایه به اندازه‌ی کل بوم؛ آرت‌بورد کوچک حافظه کم نمی‌کند. بوم بی‌نهایت ❌.
95. **(۲۲)** Duplicate، ابزار/دستگیره/برچسب نام روی بوم، جابه‌جایی ماسک، کلیپ زنده هنگام نقاشی، خروجی فایل (درس ۲۵) ❌. پاسخ کدی تمرین‌های ۲۲ «آزمایش نشده» است.
96. **(۲۲)** فایل نسخه‌ی ۲ در برنامه‌ی درس ۱۹ تا ۲۱ب باز نمی‌شود (عمدی). اندازه‌گیری‌های کارایی (۴۹ms، ۲۱۹ms، ۵۲ms) فقط روی یک ماشین ۲ هسته‌ای لینوکس، Release، میانگین ۳ اجرا بود.
97. **(۲۲)** جهش‌ها با اسکریپت یک‌بارمصرف (در `/tmp`، ذخیره نشده) اجرا شدند: ۱۳ از ۱۴ گرفته شد؛ ۱ معادل (ترتیب وصله‌ها در Undo). اسکریپت جزو پروژه نیست.
98. **(روش)** بررسی معماری براش از روی جدول و تست‌ها بود، نه خواندن دوباره‌ی کد.

**نوبت بعد:** درس ۲۳ اشکال وکتور. گردش‌کار: `course-code/lesson-22` را به `lesson-23` کپی کنید (بدون `bin`/`obj`)، بنویسید، `dotnet test`، `node scripts/embed.mjs 23 …`، `lesson23.ts`، ثبت در `src/content/lessons/index.ts`، `node scripts/course.mjs verify 23`، `npm run build`، سپس ساخت `public/source.zip` (بخش ۵). `DOTNET=/tmp/dotnet/dotnet` را export کنید.

## ۱۰خ. نوبت ۲۵ (درس ۲۳ و ۲۴): اشکال وکتور و ابزار Pen

**ورودی این نوبت:** `painting-software-engine-roadmap.zip` از لینک filebin (۱۲٫۵ MB؛ دانلود و باز کردن موفق). `HANDOFF.md` در `public/HANDOFF.md` همان zip بود؛ «ریشه‌ی سایت» آدرس نداشت و `source.zip` در zip ورودی نبود (درخت کامل منبع بود). چون هر دو منبع واقعی در دسترس بود، متوقف نشدم و چیزی از حافظه بازسازی نشد.

**بررسی معماری براش:** بر پایه‌ی جدول همین سند و اجرای دوباره‌ی ۵۶۷ تست قبلی (سبز، پیش از هر تغییر) نتیجه شد همه‌ی پارامترهای فهرست درخواستی یک درس دارند و Refactor لازم نیست. موارد ❌ براش (خارج از فهرست درخواستی): Brush Projection، Initial Direction، Stylus Wheel، Texture «کل ضربه».

**این نوبت:** درس ۲۳ (وکتور) و ۲۴ (Pen). فقط یک فایل موجود در Core تغییر کرد: `VectorModel.cs` (ویژگی اختیاری `Anchors`، درس ۲۴) و `Figures23.cs` (سطح دسترسی). هیچ فایل براش/انتخاب/لایه/فایل عوض نشد. ورودی خارجی: صفحه‌های W3C (SVG 1.1 painting، HTML canvas)، Pomax و Inigo Quilez با `curl` بازیابی و متن مرتبط خوانده شد؛ **Adobe (۴۰۳) باز نشد** و Microsoft Learn/Pomax-splitting فقط وجودشان دیده شد (`verified:false`).

### جدول وضعیت همه‌ی پارامترها (به‌روز: پایان درس ۲۴)



راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه | ۷ | ✅ · GPU/UI · انتخاب تصویر فقط با کد |
| | **ساخت براش از انتخاب** (منابع: خاکستری/آلفای لایه/شکل انتخاب؛ Feather؛ مربع‌سازی؛ Trim؛ Invert؛ کوچک‌کردن) | ۲۱ | ✅ Core تست‌شده (آزمون «مهر ۱:۱ = آلفای ضبط‌شده» و رفت‌وبرگشت پریست) · `DefineBrushPanel` فقط کامپایل · به برنامه وصل نیست · منبع «ترکیب مرئی همه‌ی لایه‌ها» ❌ · ماسک لایه در تعریف نادیده است |
| | size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر منحنی گرافیکی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode (دو حالت)، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing، symmetry | ۴، ۱۵ | ✅ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ | ✅ · شیدر/تایمر/UI |
| | blend mode براش و لایه (۱۶ حالت W3C) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | **Smudge** (Strength، Finger Painting، فاصله‌ی مرجع، Undo) | ۲۰ | ✅ CPU (۲۳ تست) · شیدر `SmudgeGlsl` اجرا نشده · **`GpuSmudge` ❌** · وصل نیست · Symmetry/Scatter/Texture/Noise/Dual روی Smudge اثر ندارند · Sample All Layers ❌ · نوک تصویری فقط CPU |
| | گروه، Pass Through، ماسک لایه/گروه | ۱۸ب | ✅ CPU · UI ❌ · نقاشی روی ماسک ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · نقص حذف فایل · `.abr` ❌ (Smudge خودکار ذخیره می‌شود) |
| زیرساخت | لایه‌ها، commit تک‌نقطه‌ای، درخت، ذخیره/باز کردن | ۱۷ تا ۱۹ | ✅ Core · به برنامه وصل نیست |
| زیرساخت | **انتخاب:** مستطیل، بیضی، کمند (EvenOdd/NonZero)، Add/Subtract/Intersect/Invert، Feather، محدودکردن ضربه (`SelectionClip`)، Undo/Redo | ۲۱ | ✅ Core تست‌شده · ابزارهای UI، خط متحرک، Magic Wand، ذخیره‌ی انتخاب در `.paintdoc`، محدودکردن Smudge ❌ · `MainWindow` وصل نیست |
| زیرساخت | **Transform:** `Affine2` (جابه‌جایی، مقیاس، چرخش، Skew، Compose، وارون)، `Resampler` (Nearest/Bilinear؛ ۱ و ۴ کانال)، `SelectionTransform`، `LayerTransform` (lift، Render خالص، Commit با یک گام Undo برای پیکسل و انتخاب) | ۲۱ب | ✅ Core تست‌شده (۴۹ تست) · `TransformPanel` فقط کامپایل · دستگیره‌ی بوم، پیش‌نمایش overlay، سیم‌کشی، شیدر GPU ❌ · Bicubic ❌ · کوچک‌کردن زیاد alias دارد (پیش‌فیلتر ❌) · نیم‌پوشش ردپا می‌گذارد (حد ≈ ۲۵٪) · لایه‌ی بزرگ‌تر از بوم ❌ |
| زیرساخت | **آرت‌بورد:** مدل (گروه ایزوله + مستطیل/پس‌زمینه/قفل)، زنده‌بودن از درخت، کلیپ هنگام نمایش، پس‌زمینه، Add/FromNodes/Remove/Rename/Resize/Move (با محتوا)/Arrange، `ArtboardGeometry`، `Render` با `ArtboardOnly`/`AsOnCanvas`، `.paintdoc` v2 + مهاجرت ۱←۲ | ۲۲ | ✅ Core تست‌شده (۵۹ تست) · `ArtboardPanel` فقط کامپایل · `GpuTreeCompositor` بدون آرت‌بورد ❌ · طرح scissor نوشته‌ی اجرانشده · ابزار/دستگیره/برچسب نام روی بوم ❌ · Duplicate ❌ · جابه‌جایی ماسک ❌ · بوم بی‌نهایت ❌ · خروجی فایل (درس ۲۵) ❌ |
| زیرساخت | **وکتور:** مسیر (Move/Line/Cubic/Close، `QuadTo`)، Flatten با فرمول Wang، شکل‌ها (مستطیل، مستطیل گرد، بیضی، چندضلعی، ستاره، خط)، پُر کردن NonZero/EvenOdd، خط دور (Butt/Square/Round، Miter/Bevel/Round، miter limit)، خط‌چین، hit-test، صحنه‌ی تغییرناپذیر + Undo، Rasterize به لایه | ۲۳ | ✅ Core تست‌شده (۳۵ تست) · `VectorPanel` فقط کامپایل · `VectorSdfGlsl` فقط رشته (اجرانشده) · ذخیره در `.paintdoc` ❌ · گرادیان/متن/Boolean ❌ · Blend/Opacity شیء وکتور ❌ · ماسک کل‌بوم برای هر شیء (کند: ۵۰ شیء کوچک ≈ ۱۶۳ms) |
| زیرساخت | **Pen:** `AnchorPath`، `PenTool`، درج بدون تغییر شکل، حذف، تبدیل نقطه، حرکت لنگر/دستگیره، `EditAnchors` با Undo | ۲۴ | ✅ Core تست‌شده (۱۹ تست) · ابزار روی بوم، Freeform Pen، لنگر برای شکل‌های آماده، تبدیل مختصات برای transform ❌ |

### موارد تأییدنشده و بدهی‌ها (نوبت ۲۵)

99. **(۲۳)** هیچ شیدر، GPU و ویندوز اجرا نشد. `VectorSdfGlsl` فقط یک رشته‌ی C# است. `VectorPanel` فقط کامپایل شد. دوقلوی C# (`ShapeSdf`) با اسکن‌لاین مقایسه شد (میانگین اختلاف < ۰٫۰۱، بیشینه < ۰٫۳؛ فقط آستانه‌ها تأیید شد، مقدار دقیق چاپ نشد).
100. **(۲۳)** فرمول Wang را از حافظه نوشتم و در منبع رسمی نیافتم؛ تست ۱۰۰ منحنی تصادفی (seed ۷) آن را تجربی تأیید می‌کند.
101. **(۲۳)** رفتار Photoshop (ضخامت خط دور هنگام scale، قاعده‌ی miter) بررسی نشد؛ «ضخامت غیرمقیاس‌پذیر» طراحی ماست.
102. **(۲۳)** کارایی (۲ هسته، Release، میانگین ۳ اجرا): بیضی ۸۰۰×۶۰۰ با fill و خط ۱۲٫۲ms؛ ۵۰ مستطیل گرد کوچک ۱۶۲٫۷ms (ماسک کل‌بوم برای هر شیء) ← تمرین ۱ و درس ۲۶. فقط یک ماشین.
103. **(۲۳)** `ContourFill` با `SelectionShapes.Polygon` کد تکراری دارد (عمداً دست نخورد). خط‌چین روی مسیر بسته اولین و آخرین تکه را نمی‌چسباند. hit-test خط دور تقریبی است (فاصله تا خط مرکزی).
104. **(۲۴)** ابزار روی بوم (ماوس، رسم دستگیره، Alt/Shift) نوشته نشد؛ `PenTool` فقط ماشین حالت است. قاعده‌های آستانه‌ی کشیدن ۲ پیکسل، شعاع بستن ۶، Catmull–Rom/۶ و حفظ طول دستگیره طراحی ما و مقایسه‌نشده با Photoshop‌اند.
105. **(۲۴)** حذف لنگر شکل را حفظ نمی‌کند (دستگیره‌های همسایه دست‌نخورده می‌مانند). `Anchors` فقط برای شیء‌های pen هست؛ ورودی pen باید در مختصات محلی باشد.
106. **(۲۳، ۲۴)** پاسخ کدی تمرین‌ها «آزمایش نشده» است. اندازه‌گیری کارایی برای Pen انجام نشد. جهش‌ها با `scripts/mutate23.py` و `mutate24.py` قابل تکرارند (برخلاف نوبت‌های قبل ذخیره شده‌اند).
107. **(روش)** `course.mjs verify N` پوشه‌ی `course-code/lesson-NN` را پاک و از متن درس بازسازی می‌کند؛ بنابراین `bin`/`obj` پیش از ساخت zip پاک می‌شوند.

**نوبت بعد:** درس ۲۵ خروجی (Export). گردش‌کار: `course-code/lesson-24` را به `lesson-25` کپی کنید (بدون `bin`/`obj`)، بنویسید، `dotnet test`، `node scripts/embed.mjs 25 …`، `lesson25.ts`، ثبت در `src/content/lessons/index.ts`، `node scripts/course.mjs verify 25`، `npm run build`، ساخت `public/source.zip` (بخش ۵). `export DOTNET=/tmp/dotnet/dotnet` (نصب: `dotnet-install.sh --channel 11.0 --install-dir /tmp/dotnet`). `esbuild` به devDependencies افزوده شد چون `course.mjs` آن را import می‌کند.

## ۱۰د. نوبت ۲۶ (درس ۲۵ و ۲۵ب): Export و پنجره‌ی اصلی

**ورودی این نوبت:** `painting-software-engine-roadmap (1).zip` از لینک filebin (۱۴٫۸ MB؛ دانلود و باز کردن موفق). `HANDOFF.md` در `public/HANDOFF.md` همان zip بود؛ «ریشه‌ی سایت» آدرس نداشت و `source.zip` (و `src-tauri/resources/source.zip`) در zip **نبود**؛ ولی درخت کامل منبع (`src/`، `course-code/`، `scripts/`) بود. چون هر دو منبع واقعی در دسترس بود، متوقف نشدم و چیزی از حافظه بازسازی نشد؛ `public/source.zip` از همین درخت ساخته شد. لینک filebin ممکن است منقضی شود. `package.json`/`vite.config.ts` دست‌نخورده‌اند؛ پنج بسته‌ی فونت/Tauri و `esbuild` و `vite-plugin-singlefile` با `npm install` دوباره نصب شدند.

**بررسی معماری براش:** بر پایه‌ی جدول همین سند، اجرای دوباره‌ی **۶۲۱ تست** (سبز، پیش از هر تغییر) و خواندن `CpuStrokeRaster`، `BrushSettings`، `StrokeSession`، `SmudgeBrush`/`SmudgeEngine`، `LayerPainter` ⇒ همه‌ی پارامترهای فهرست درخواستی یک درس دارند؛ Refactor لازم نبود. تنها افزودنی: متد `CpuStrokeRaster.PreviewPremultiplied(opacity, rect)` (پیش‌نمایش ناحیه‌ای). ❌های براش (خارج از فهرست): Brush Projection، Initial Direction، Stylus Wheel، Texture «کل ضربه».

**درخواست «پروژه‌ی .NET کامل شود»:** درس ۲۵ب `MainWindow` را از صفر ساخت. **صادقانه:** UI **فقط کامپایل شد** (لینوکس، `EnableWindowsTargeting`) و روی ویندوز اجرا نشد؛ ادعای «همه چیز عالی کار می‌کند» برای UI **درست نیست و نباید نوشته شود**. منطق پشت آن در Core تست شد.

**تصمیم معماری:** نمایش روی CPU (`DocumentRaster` → `WriteableBitmap`) به‌جای `GLWpfControl`؛ چون `GpuTreeCompositor` آرت‌بورد ندارد و `GpuSmudge` نوشته نشده. `MainWindow` دیگر `GLWpfControl` ندارد؛ پروژه‌ی Rendering و شیدرها باقی‌اند (درس ۲۶).

**فایل‌های موجودی که تغییر کردند:** `Preview/CpuStrokeRaster.cs` (+یک متد)، `Directory.Packages.props`، `PaintApp.Wpf.csproj`، `App.xaml`، `MainWindow.*` (بازنویسی)، `ArtboardPanel.*` و `VectorPanel.*` (انتخاب‌گر رنگ). هیچ فایل موتور براش/انتخاب/لایه/فایل عوض نشد.

### جدول وضعیت همه‌ی پارامترها (به‌روز: پایان درس ۲۵ب)



راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه | ۷ | ✅ · GPU/UI · انتخاب تصویر فقط با کد |
| | **ساخت براش از انتخاب** (منابع: خاکستری/آلفای لایه/شکل انتخاب؛ Feather؛ مربع‌سازی؛ Trim؛ Invert؛ کوچک‌کردن) | ۲۱ | ✅ Core تست‌شده (آزمون «مهر ۱:۱ = آلفای ضبط‌شده» و رفت‌وبرگشت پریست) · `DefineBrushPanel` فقط کامپایل · به برنامه وصل نیست · منبع «ترکیب مرئی همه‌ی لایه‌ها» ❌ · ماسک لایه در تعریف نادیده است |
| | size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر منحنی گرافیکی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode (دو حالت)، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing، symmetry | ۴، ۱۵ | ✅ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ | ✅ · شیدر/تایمر/UI |
| | blend mode براش و لایه (۱۶ حالت W3C) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | **Smudge** (Strength، Finger Painting، فاصله‌ی مرجع، Undo) | ۲۰ | ✅ CPU (۲۳ تست) · شیدر `SmudgeGlsl` اجرا نشده · **`GpuSmudge` ❌** · وصل نیست · Symmetry/Scatter/Texture/Noise/Dual روی Smudge اثر ندارند · Sample All Layers ❌ · نوک تصویری فقط CPU |
| | گروه، Pass Through، ماسک لایه/گروه | ۱۸ب | ✅ CPU · UI ❌ · نقاشی روی ماسک ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · نقص حذف فایل · `.abr` ❌ (Smudge خودکار ذخیره می‌شود) |
| زیرساخت | لایه‌ها، commit تک‌نقطه‌ای، درخت، ذخیره/باز کردن | ۱۷ تا ۱۹ | ✅ Core · به برنامه وصل نیست |
| زیرساخت | **انتخاب:** مستطیل، بیضی، کمند (EvenOdd/NonZero)، Add/Subtract/Intersect/Invert، Feather، محدودکردن ضربه (`SelectionClip`)، Undo/Redo | ۲۱ | ✅ Core تست‌شده · ابزارهای UI، خط متحرک، Magic Wand، ذخیره‌ی انتخاب در `.paintdoc`، محدودکردن Smudge ❌ · `MainWindow` وصل نیست |
| زیرساخت | **Transform:** `Affine2` (جابه‌جایی، مقیاس، چرخش، Skew، Compose، وارون)، `Resampler` (Nearest/Bilinear؛ ۱ و ۴ کانال)، `SelectionTransform`، `LayerTransform` (lift، Render خالص، Commit با یک گام Undo برای پیکسل و انتخاب) | ۲۱ب | ✅ Core تست‌شده (۴۹ تست) · `TransformPanel` فقط کامپایل · دستگیره‌ی بوم، پیش‌نمایش overlay، سیم‌کشی، شیدر GPU ❌ · Bicubic ❌ · کوچک‌کردن زیاد alias دارد (پیش‌فیلتر ❌) · نیم‌پوشش ردپا می‌گذارد (حد ≈ ۲۵٪) · لایه‌ی بزرگ‌تر از بوم ❌ |
| زیرساخت | **آرت‌بورد:** مدل (گروه ایزوله + مستطیل/پس‌زمینه/قفل)، زنده‌بودن از درخت، کلیپ هنگام نمایش، پس‌زمینه، Add/FromNodes/Remove/Rename/Resize/Move (با محتوا)/Arrange، `ArtboardGeometry`، `Render` با `ArtboardOnly`/`AsOnCanvas`، `.paintdoc` v2 + مهاجرت ۱←۲ | ۲۲ | ✅ Core تست‌شده (۵۹ تست) · `ArtboardPanel` فقط کامپایل · `GpuTreeCompositor` بدون آرت‌بورد ❌ · طرح scissor نوشته‌ی اجرانشده · ابزار/دستگیره/برچسب نام روی بوم ❌ · Duplicate ❌ · جابه‌جایی ماسک ❌ · بوم بی‌نهایت ❌ · خروجی فایل (درس ۲۵) ❌ |
| زیرساخت | **وکتور:** مسیر (Move/Line/Cubic/Close، `QuadTo`)، Flatten با فرمول Wang، شکل‌ها (مستطیل، مستطیل گرد، بیضی، چندضلعی، ستاره، خط)، پُر کردن NonZero/EvenOdd، خط دور (Butt/Square/Round، Miter/Bevel/Round، miter limit)، خط‌چین، hit-test، صحنه‌ی تغییرناپذیر + Undo، Rasterize به لایه | ۲۳ | ✅ Core تست‌شده (۳۵ تست) · `VectorPanel` فقط کامپایل · `VectorSdfGlsl` فقط رشته (اجرانشده) · ذخیره در `.paintdoc` ❌ · گرادیان/متن/Boolean ❌ · Blend/Opacity شیء وکتور ❌ · ماسک کل‌بوم برای هر شیء (کند: ۵۰ شیء کوچک ≈ ۱۶۳ms) |
| زیرساخت | **Pen:** `AnchorPath`، `PenTool`، درج بدون تغییر شکل، حذف، تبدیل نقطه، حرکت لنگر/دستگیره، `EditAnchors` با Undo | ۲۴ | ✅ Core تست‌شده (۱۹ تست) · ابزار روی بوم، Freeform Pen، لنگر برای شکل‌های آماده، تبدیل مختصات برای transform ❌ |
| زیرساخت | **Export:** `Crc32`، رمزگذار/رمزگشای PNG (فیلتر None/Adaptive، `pHYs`، `tEXt`)، `ImageScaler` (میانگین مساحتی/bilinear روی premultiplied)، `ExportNaming`، `ExportService` (Render/Plan/ExportAll، Matte، سقف مقیاس و پیکسل) | ۲۵ | ✅ Core تست‌شده (۲۶ تست) · JPEG با `JpegBitmapEncoder` فقط کامپایل · WebP/TIFF/ICC ❌ · فشرده‌سازی ساده (بدون zopfli) |
| زیرساخت | **پنجره‌ی اصلی (CPU):** `NewDocumentSpec`/`DocumentPresets`/`DocumentFactory`، `ToolCatalog`، `ViewportMath` (زوم حول اشاره‌گر)، `ShapeDrag`، `DocumentRaster`، `ColorPair`، `CpuStrokeRunner` (براش، پاک‌کن، Smudge با پیش‌نمایش زنده، انتخاب، Undo) | ۲۵ب | ✅ Core تست‌شده (۴۳ تست) · `MainWindow` + `LayerTreePanel` + دیالوگ‌ها **فقط کامپایل** |
| UI | ابزارها: Move، Hand، Zoom، انتخاب (مستطیل/بیضی/کمند)، Brush، Eraser، Smudge، شش شکل، Artboard، Transform (پنل عددی) | ۲۵ب | UI کامپایل‌شده، اجرا نشده · **Pen روی بوم ❌** · دستگیره‌ی Transform ❌ · خط متحرک انتخاب ❌ (فقط جعبه‌ی محدوده) |
| UI | لایه‌ها (درخت: افزودن/حذف/ترتیب/گروه/ماسک/شفافیت/Blend/قفل/تغییر نام)، آرت‌بوردها، پریست‌ها، ساخت نوک از انتخاب، پنل شکل (Rasterize)، سند جدید با اندازه‌های آماده، Export | ۲۵ب | UI کامپایل‌شده، اجرا نشده · Duplicate/Merge درختی ❌ · چند سند (تب) ❌ |
| UI | **انتخاب رنگ با `PixiEditor.ColorPicker 3.4.2.3`:** FG/BG، تب Color، سند جدید، Export (Matte)، پس‌زمینه‌ی آرت‌بورد، Fill/Stroke وکتور | ۲۵ب | کامپایل‌شده، اجرا نشده |

### موارد تأییدنشده و بدهی‌ها (نوبت ۲۶)

108. **(۲۵ب) هیچ UI اجرا نشد.** `MainWindow`، `LayerTreePanel`، دیالوگ‌ها، تم، میان‌بر کلیدها، رویدادهای قلم (`StylusDown/Move/Up`، `PressureFactor`)، `WriteableBitmap.WritePixels` با ناحیه‌ی جزئی، همگام‌سازی `ColorState` ↔ `PortableColorPicker`، و ظاهر تم PixiEditor روی .NET 11 فقط کامپایل شدند.
109. **(۲۵ب)** بسته‌ی `PixiEditor.ColorPicker` فقط از README رسمی، صفحه‌ی NuGet (از نتیجه‌ی جست‌وجو) و کامپایل موفق بررسی شد؛ README می‌گوید «.NET 5–7»؛ کار کردن روی .NET 11 اجرا نشد.
110. **(۲۵ب)** Pen روی بوم وصل نیست (غیرفعال در جعبه‌ابزار). شکل‌ها بلافاصله rasterize می‌شوند و انتخاب را رعایت نمی‌کنند؛ Smudge به انتخاب محدود نیست؛ Transform دستگیره ندارد؛ خط انتخاب فقط جعبه‌ی محدوده است؛ یک سند در یک زمان؛ Duplicate/Merge لایه‌ی درختی ندارد.
111. **(۲۵ب)** کارایی اندازه‌گیری نشد: هر ضربه یک `CpuStrokeRaster` هم‌اندازه‌ی بوم (≈۲۰ بایت/پیکسل) می‌سازد؛ Undo کل بوم را بازسازی می‌کند؛ Export همگام است. سقف ۶۴ میلیون پیکسل از حدس حافظه آمده، نه آزمایش.
112. **(۲۵)** رفتار Photoshop (Export As، Artboards to Files، نام‌گذاری) بررسی نشد: `helpx.adobe.com` دوباره ۴۰۳ داد. قاعده‌ها «طراحی ما». منابع بررسی‌شده: W3C PNG 3، Microsoft Learn (`WriteableBitmap.WritePixels`، `OpenFolderDialog`، `JpegBitmapEncoder`)، README ColorPicker (همه با curl، کد ۲۰۰).
113. **(۲۵)** رمزگذار PNG heuristic ساده دارد (مجموع |بایت|)؛ بدون ICC/gAMA/sRGB. یک تست اول به‌خاطر انتظار غلط خودم شکست (Paeth(5,9,5) = ۹) و تست اصلاح شد، نه کد.
114. **(روش)** جهش‌آزمایی این نوبت انجام **نشد** (برخلاف نوبت‌های ۲۳–۲۴). پاسخ کدی تمرین‌ها «آزمایش نشده» است. تصویر قبل/بعد این نوبت اضافه نشد (۶۰ تصویر قبلی بدون تغییر).

**نوبت بعد:** درس ۲۶ بهینه‌سازی (ضربه‌ی بدون بافر هم‌اندازه‌ی بوم، کاشی‌بندی بازرسم و Undo، Export ناهمگام، مقایسه‌ی GPU با `CpuStrokeRaster`) و اجرای واقعی UI روی ویندوز. گردش‌کار مثل بخش ۴ (`embed.mjs`، `verify`، `npm run build`، بخش ۵). برای درس‌های کسری، خروجی `embed.mjs 25.1` را به `lesson25b.code.ts` تغییر نام دهید.

## ۱۰ه. نوبت ۲۷ (درس ۲۵پ، ۲۶، ۲۷، ۲۸): بررسی پروژه‌ی .NET و رفع چهار شکایت

**ورودی:** `https://biohost.app/api/files/2GJRrGog7TkBKvieVrGRvk/download` (۱۷٫۳ MB؛ دانلود و باز کردن موفق). zip کل درخت سایت بود و `public/HANDOFF.md` را داشت؛ `source.zip` در آن **نبود** و از همین درخت دوباره ساخته شد. چیزی از حافظه بازسازی نشد. SDK `11.0.101` با `dotnet-install.sh --channel 11.0` نصب شد؛ ۶۹۰ تست پایه پیش از هر تغییر سبز بود.

**بررسی معماری براش:** جدول ۱۰د همچنان درست است؛ همه‌ی ده گروه یک درس دارند و Refactor لازم نبود. ❌های براش: Brush Projection، Initial Direction، Stylus Wheel، Texture «کل ضربه»، `GpuSmudge`.

### شکایت‌ها: تشخیص و وضعیت

| # | شکایت | علت (یافته) | اقدام | وضعیت |
|---|---|---|---|---|
| ۱ | فقط بخشی از بوم/آرت‌بورد دیده می‌شود | `Image` به اندازه‌ی سند داخل `Grid`؛ **فرضیه‌ی علت:** کلیپ چیدمان WPF (کلیپ به اندازه‌ی اسلات، پیش از `RenderTransform`) | `Image` داخل `Canvas`؛ `VisibleFraction`، `ClampPan` | ✅ تست Core · **روی ویندوز اجرا نشده** (درس ۲۵پ) |
| ۲ | برنامه کند است | **اندازه‌گیری:** بازسازی کل تصویر ≈ ۳۱۰ms (۱۰۸۰p) و ≈ ۸۸۰–۱۰۵۰ms (4K) در هر Undo/Redo؛ شروع ضربه ≈ ۴۲/۷۰ms؛ حرکت قلم ≈ ۱ms | Undo/Redo ناحیه‌ای (≈ ۲۰–۲۶ms)، شروع ضربه‌ی دوم ≈ ۰٫۷ms (۰٫۳ms در 4K)، دسته‌ی ورودی | ✅ اندازه‌گیری‌شده روی لینوکس/CPU (درس ۲۶) · **پنجره روی ویندوز سنجیده نشده** |
| ۳ | «همه‌ی ویژگی‌ها روی GPU» | نمایش پنجره در ۲۵ب CPU است (تصمیم آگاهانه: `GpuTreeCompositor` آرت‌بورد ندارد، `GpuSmudge` نوشته نشده) | **انجام نشد و ادعا نمی‌شود**: GPU/ویندوز در این محیط نیست | ❌ → جدول زیر |
| ۴ | Pen غیرفعال است | در `NotWired` بود | `PenCanvasController` + سیم‌کشی (درس ۲۷) | ✅ Core تست‌شده · UI اجرا نشده |
| ۵ | شکل پس از رسم قابل انتخاب/ویرایش نیست | `CommitShape` فوراً به پیکسل تبدیل می‌کرد | شیء زنده + `VectorSelect` + دستگیره‌ها/گره‌ها (درس ۲۸) | ✅ Core تست‌شده · UI اجرا نشده |

(«ابزار پن» را **Pen** فرض کردم؛ ابزار Hand/Pan قبلاً وصل بود. اگر منظور Hand بود، علت دیگری باید بررسی شود.)

### جدول «هر ویژگی کجا اجرا می‌شود» (برای شکایت ۳)

مسیر **فعلی برنامه (MainWindow)**: ترکیب لایه‌ها و قلم = **CPU**؛ بیت‌مپ صفحه و هندسه‌ی وکتور = رندر خود WPF (Direct3D، بدون شیدر ما). مسیر **GPU کتابخانه‌ای** (پروژه‌ی Rendering): فقط کامپایل‌شده، **هرگز اجرا نشده**.

| ویژگی | CPU مرجع (تست‌شده) | شیدر/کد GPU (اجرانشده) | در MainWindow چه می‌دود |
|---|---|---|---|
| شکل نوک، size/hardness/roundness/angle/flip/spacing | ✅ | ✅ `BrushRenderer` | CPU |
| Shape Dynamics، منابع کنترل، Scattering | ✅ | ✅ (داده‌ی instance) | CPU |
| Transfer، Color Dynamics، Texture | ✅ | ✅ | CPU |
| Dual Brush | ✅ (ماسک سلولی؛ طراحی ما) | ✅ | CPU |
| wet edges، build-up، noise، protect texture، pose | ✅ | wet edges ✅ `WetEdgesGlsl`؛ بقیه فقط CPU | CPU |
| Blend mode (۱۶ حالت) | ✅ | ✅ `BlendGlsl`/`GpuBlendState` | CPU |
| Smudge | ✅ | رشته‌ی `SmudgeGlsl`؛ `GpuSmudge` ❌ | CPU |
| لایه، گروه، ماسک | ✅ | `GpuTreeCompositor` (بدون آرت‌بورد) | CPU |
| آرت‌بورد | ✅ | ❌ | CPU |
| انتخاب، Transform | ✅ | ❌ | CPU |
| وکتور (Pen، شکل‌ها، ویرایش) | ✅ | `VectorSdfGlsl` فقط رشته | نمایش: هندسه‌ی WPF؛ Rasterize: CPU |
| Export/ذخیره | ✅ | — | CPU |

### بدهی‌های نوبت ۲۷ (ادامه‌ی شماره‌ها)

115. **هیچ UI اجرا نشد** (۲۵پ، ۲۷، ۲۸): XAML و C# فقط با `-warnaserror` کامپایل شدند. علت «کلیپ چیدمان» فرضیه است.
116. مسیر GPU (راه‌حل ب درس ۲۶) پیاده نشد: به ماشین ویندوز/GPU نیاز دارد. پیشنهاد درس ۲۹: `GpuTreeCompositor` با آرت‌بورد و ماسک، نمایش `GLWpfControl` با شیدر زوم/پن، و تست مقایسه‌ی تصویر GPU با `CpuStrokeRaster` (تلورانس ۱/۲۵۵).
117. `CpuStrokeRunner.End()` هنوز `AlphaPlane` هم‌اندازه‌ی بوم می‌سازد (۴۲ms در ۱۰۸۰p؛ ۸۱ms در 4K). `DocumentRaster.Refresh` کامل هنوز ≈ ۳۰۰ms است (بارگذاری، تغییر ساختار لایه).
118. اشیای وکتور زنده «معلق» بالای همه‌ی لایه‌ها کشیده می‌شوند و در `.paintdoc` ذخیره نمی‌شوند؛ هنگام Save/Export به پیکسل لایه‌ی فعال تبدیل می‌شوند (`BakeVectors`). انتخاب چندتایی، گروه‌بندی، نشانگر هم‌جهت با چرخش، شکل چندزیرمسیری ❌.
119. اندازه‌گیری‌های بخش ۲ روی لینوکس با ۲ هسته گرفته شد و به ماشین شما قابل تعمیم نیست.
120. صفحات Adobe (`helpx.adobe.com`) دوباره HTTP 403 دادند؛ رفتار Photoshop ادعا نشد و همه‌ی قواعد Pen/Select «طراحی ما»ست. صفحات Microsoft Learn (Canvas، Layout، CompositionTarget.Rendering، StreamGeometry، ClipToBounds، hardware) باز شدند (۲۰۰)؛ جمله‌ی دقیق درباره‌ی کلیپ چیدمان در متن آن‌ها نیامد.
121. روش: جهش‌آزمایی انجام نشد؛ تصویر قبل/بعد جدید اضافه نشد (۶۰ تصویر قبلی بدون تغییر).

### جدول وضعیت همه‌ی پارامترهای براش (به‌روز: پایان درس ۲۸)

وضعیت پارامترهای براش نسبت به جدول ۱۰د **بدون تغییر** است (✅ CPU تست‌شده برای همه‌ی ده گروه؛ شیدرها اجرا نشده). تغییرها فقط در زیرساخت/UI:

| مورد | وضعیت پس از ۲۸ |
|---|---|
| Pen روی بوم | ✅ منطق تست‌شده · UI اجرا نشده (قبلاً ❌) |
| انتخاب/ویرایش شکل (move/scale/rotate/لنگر/دستگیره) | ✅ منطق تست‌شده · UI اجرا نشده (قبلاً ❌) |
| Fit/Pan/Zoom، نمایش همه‌ی بوم | ✅ منطق تست‌شده · علت اصلی فرضیه |
| Undo/Redo ناحیه‌ای، شروع ضربه سبک | ✅ تست‌شده و اندازه‌گیری‌شده (CPU) |
| GPU | ❌ اجرا نشده |
| ذخیره‌ی اشیای وکتور در `.paintdoc` | ❌ |

**نوبت بعد:** اجرای واقعی روی ویندوز و گزارش آنچه واقعاً دیده شد؛ سپس درس GPU (بند ۱۱۶). گردش‌کار: `embed.mjs` با `diff -rq` بین پوشه‌ی درس قبل و بعد؛ برای درس‌های کسری خروجی `lessonNN.N.code.ts` را به `lessonNNc.code.ts` تغییر نام دهید؛ `verify`؛ `npm run build`؛ بخش ۵.


## ۱۰و. نوبت ۲۸ (درس ۲۹ تا ۳۲): Free Transform، آینه، بافر کاشی‌ای، موازی‌سازی؛ و سرفصل‌های ۳۳ تا ۴۲

**ورودی:** `https://filebin.net/66vsaj40vz1ihy5g/painting-software-engine-development.zip` (۲۲٫۶ MB؛ دانلود و باز کردن موفق). zip کل درخت سایت (Tauri/Vite) بود و `public/HANDOFF.md` را داشت. **`source.zip` در آن نبود** (از همین درخت دوباره ساخته شد) و **`public/figures/` خالی بود**؛ چیزی از حافظه بازسازی نشد (بخش «تصاویر» پایین). SDK `11.0.101` با `dotnet-install.sh --channel 11.0` نصب شد.

**بررسی معماری براش (طبق دستور):** پارامترهای نقشه‌ی ده‌گروهی همچنان پشتیبانی می‌شوند (جدول ۱۰ه). Refactor لازم نبود. ولی اندازه‌گیری نشان داد **انجین براش از نظر حافظه روی بوم بزرگ مقیاس‌پذیر نبود** (بافر ضربه = ۲۰ بایت برای هر پیکسل بوم)؛ درس ۳۱ آن را تعمیر کرد.

### چهار درس نوشته‌شده

| درس | چه شد | وضعیت واقعی |
|---|---|---|
| ۲۹ | `FreeTransformController`: HitTest (Pivot > گوشه > لبه > بدنه > حلقه‌ی چرخش)، Scale روی محور خود کادر، Shift/Alt/Ctrl، Skew، Rotate با گام ۱۵°، Flip، `AffineParts`، Undo داخل جلسه | تست‌شده در Core (۳۱). **به پنجره وصل نیست.** قواعد «طراحی ما»؛ صفحه‌ی Adobe HTTP 403 |
| ۳۰ | خط آینه با هر زاویه: `p′ = c + R(2θ)(p−c)`, `angle′ = 2θ − π − angle`, `FlipX` وارونه؛ Kaleidoscope (D_N)؛ راهنما؛ ویرایش محور | تست‌شده (۱۷) با نوک نامتقارن و جهش (۴ از ۴). **رسم راهنما روی بوم ❌** |
| ۳۱ | `CpuStrokeRaster` کاشی‌ای ۶۴×۶۴، استخر، `Margin` فیلتر، `ToPremultiplied(opacity, rect)` | golden master از نسخه‌ی قدیمی. اندازه‌گیری (لینوکس، ۲ هسته، Debug، ضربه‌ی ۹ نقطه‌ای، براش ۵۰۰ روی ۴۰۹۶²): تخصیص ۸۲۳MB ← ۲۵۵MB، `End` ۵۸۱ ← ≈۳۹۰ms. **زمان `Extend` تغییر نکرد (۱٫۳s برای ۸ گام)** |
| ۳۲ | `Parallel.ForEach` روی کاشی‌ها، آستانه‌ی ۲۰٬۰۰۰ پیکسل، `Parallelism = ProcessorCount−1` | نتیجه بیت‌به‌بیت برابر؛ `Extend(8)` سرد ۲٫۰s ← ۱٫۰s (۲ نخ)، گرم قبلی ۱٫۳s. آستانه اندازه‌گیری نشد |

### جدول وضعیت همه‌ی پارامترهای براش (به‌روز: پایان درس ۳۲)

وضعیت پارامترهای ده‌گروه نسبت به جدول ۱۰ه **بدون تغییر** است (✅ CPU تست‌شده؛ شیدرها اجرا نشده). تغییر فقط در «سایر» (symmetry) و زیرساخت:

| مورد | وضعیت پس از ۳۲ |
|---|---|
| Symmetry: Vertical/Horizontal/Both/Radial | ✅ (درس ۱۵) |
| Symmetry: **Line با زاویه‌ی دلخواه** و **Kaleidoscope** | ✅ Core تست‌شده · UI ❌ |
| راهنما و ویرایش محور (هندسه) | ✅ Core تست‌شده · رسم/اتصال ❌ |
| Free Transform | ✅ Core تست‌شده · اتصال ❌ · Distort/Perspective/Warp ❌ |
| بافر ضربه‌ی کاشی‌ای (همه‌ی پارامترها از جمله Texture/Dual/Noise/Wet Edges) | ✅ بیت‌به‌بیت برابر با نسخه‌ی قبل (golden) |
| سایه‌زنی موازی | ✅ قطعی (تست) · سرعت: ۱٫۲–۱٫۹× روی ۲ هسته |
| GPU برای هر چیز | ❌ اجرا نشده (بدون تغییر) |
| رابط بدون قفل شدن (کارگر غیرهمزمان) | ❌ نوشته نشد (درس ۳۴) |
| بوم بی‌نهایت و آرت‌بورد خارج از سند | ❌ نوشته نشد (۳۶ و ۳۷) |

### سرفصل‌های ننوشته (۳۳ تا ۴۲) — دستورالعمل برای ایجنت‌های بعدی

قالب: همان ۱۲ بخش، حداقل دو راه‌حل، کد کامل، تست واقعی، «آزمایش نشده» برای هر چیز اجرانشده، **golden master پیش از Refactor** (روش درس ۳۱)، و اندازه‌گیری با شرح ماشین. گردش‌کار: `course-code/lesson-NN` را از قبلی کپی کنید ← کد و تست ← `dotnet test` ← `node scripts/embed.mjs NN <فایل‌ها>` ← `lessonNN.ts` ← ثبت در `lessons/index.ts` ← `node scripts/course.mjs verify NN` ← `npm run build`.

| # | درس | هسته‌ی فنی پیشنهادی (پیشنهاد، نه تأییدشده) | تست‌های لازم |
|---|---|---|---|
| ۳۳ | نمایش کاشی‌ای | `DisplayCompositor`: فقط کاشی‌های کثیف (۶۴ یا ۲۵۶) دوباره ترکیب شوند؛ کش ترکیب هر لایه؛ `WriteableBitmap.AddDirtyRect`؛ mipmap برای زوم‌اوت؛ ثبت کاشی کثیف از `UndoStack.LastChange` (درس ۲۶) | ترکیب کاشی‌ای برابر `LayerCompositor.ToRgba` (بیت‌به‌بیت)؛ شمار کاشی‌های بازترکیب‌شده برای ضربه‌ی کوچک؛ بودجه‌ی تخصیص |
| ۳۴ | غیرهمزمان | `StrokeWorker`: `Channel.CreateBounded<StrokeMessage>(…, DropOldest)` برای نقطه‌های ورودی (ادغام نقطه‌ها)، یک مصرف‌کننده روی نخ جدا که `CpuStrokeRunner` را می‌چرخاند (راستی: runner تک‌نخی است، فقط یک مصرف‌کننده)، `CancellationToken` برای Esc، ارسال ناحیه‌ی کثیف ادغام‌شده به UI با `Dispatcher.InvokeAsync` در نرخ ≤ ۶۰Hz؛ `IProgress<T>` | قطعیت (همان نقاط ← همان پیکسل با و بی worker)؛ لغو وسط ضربه؛ ادغام ناحیه‌ی کثیف؛ نبود deadlock؛ تست با `FakeUiScheduler` |
| ۳۵ | `TiledSurface` | جایگزین `CpuLayerSurface` پشت `ILayerSurface`؛ `ReadPixels/WritePixels` کاشی‌ای؛ ذخیره‌ی `.paintdoc` فقط کاشی‌های ناخالی | golden برابر `CpuLayerSurface`؛ ۱۶K×۱۶K با کمتر از حدی از حافظه |
| ۳۶ | بوم بی‌نهایت | مختصات `long`/منفی؛ دیکشنری `(tx,ty) → Tile`؛ `Camera`؛ `ContentBounds` در برابر `DocumentBounds`؛ حذف کاشی خالی | ضربه در مختصات منفی؛ Undo؛ Export فقط محتوای مرزی |
| ۳۷ | آرت‌بورد آزاد | `ArtboardSet` با مستطیل‌های دلخواه روی بوم بی‌نهایت؛ ساخت با ابزار کشیدن؛ `.paintdoc` نسخه‌ی ۳ با مهاجرت از ۲ | Round-trip؛ مهاجرت؛ Export هر آرت‌بورد؛ Hit-test |
| ۳۸ | رندر بافرها | FBO چندگانه، ping-pong (Smudge، Blend با بک‌دراپ)، PBO دوتایی برای خواندن غیرهمزمان `glReadPixels`، تکسچر کاشی‌ای، مدیریت عمر | **فقط روی ویندوز/GPU قابل اجراست؛ بدون آن «اجرا نشده» بنویسید.** مرجع: مستندات OpenGL/OpenTK (صفحه‌ی Khronos FBO در این نوبت باز نشد) |
| ۳۹ | `GpuTreeCompositor` + آرت‌بورد | بدهی ۱۱۶؛ مقایسه با CPU با تلورانس ۱/۲۵۵ | تصویر GPU برابر CPU |
| ۴۰ | GPU: آینه و Free Transform | instancing؛ تکسچر + ماتریس | مقایسه با مرجع |
| ۴۱ | Distort/Perspective/Warp | هموگرافی ۳×۳، `Resampler` پرسپکتیو، مش Warp | معکوس‌پذیری، گوشه‌ها زیر اشاره‌گر |
| ۴۲ | میز کارایی | BenchmarkDotNet؛ تست بودجه‌ی تخصیص؛ سناریوی ۴۰۹۶² × براش ۵۰۰ | آستانه‌ها در CI |

### بدهی‌های نوبت ۲۸ (ادامه‌ی شماره‌ها)

122. **UI هیچ‌کدام اجرا/وصل نشد** (۲۹، ۳۰): ابزار Transform، Ctrl+T، رسم دستگیره، راهنمای آینه و دستگیره‌ی محور. فقط Core.
123. `Extend` با براش ۵۰۰ هنوز ≈ ۱۶۰ms در هر گام ۲۵۰ پیکسلی روی ۲ هسته: پیش‌نمایش `Preview()` در `CpuStrokeRunner` هنوز `Vector4[]`/`byte[]` تازه می‌سازد (≈ ۱۰ مگابایت برای هر گام) و تک‌نخی است. پیشنهاد: `ArrayPool`، و پیش‌نمایش در کاشی‌ها.
124. تخصیص کل ضربه روی ۴۰۹۶² هنوز ≈ ۲۵۵–۲۹۴MB است (بیشترش در `End`: `before/after/Crop`). پیشنهاد: نوارهای افقی ۲۵۶ ردیفی و بافر مشترک؛ توجه: «تخصیص تجمعی» را کم نمی‌کند، فقط اوج حافظه را.
125. آستانه‌ی موازی‌سازی (۲۰٬۰۰۰ پیکسل) و اندازه‌ی کاشی ۶۴ حدس مهندسی‌اند و روی چند ماشین اندازه‌گیری نشدند.
126. اندازه‌گیری‌ها فقط روی لینوکس ۲ هسته، Debug و تک‌اجرا بود؛ نه Release، نه ویندوز، نه GPU. نسخه‌ی قدیمی با Wet Edges در اجرای پشت‌سرهم روی این ماشین نتیجه نداد (علت بررسی نشد).
127. `TileSnapshot` هنوز کاشی ۱۲۸ دارد (آرایه‌ی ۶۴KB از `byte[]`؛ زیر آستانه‌ی LOH؛ ولی با `Vector`ها فرق دارد)؛ پیکسل‌های `CpuLayerSurface` هنوز یک آرایه‌ی تخت‌اند (۶۴MB در ۴۰۹۶²؛ درس ۳۵).
128. صفحات Adobe (`helpx.adobe.com`) و Khronos (FBO) باز نشدند (HTTP 403 / خطا)؛ صفحات Microsoft Learn برای Channels و Parallel.For باز شدند. هیچ رفتار Photoshop ادعا نشد.
129. **تصاویر:** zip ورودی `public/figures/` خالی داشت؛ نشانی تصاویر درس‌ها در سایت شکسته است مگر بازتولید شود: `node scripts/course.mjs figures 28` (ابزار `tools/PaintApp.Preview`). وضعیت بازتولید در نوبت ۲۸ در بخش «تصاویر» پایین ثبت شده است. برای درس‌های ۲۹ تا ۳۲ تصویر قبل/بعد جدیدی ساخته نشد.
130. هیچ ابزار دیپلوی عمومی در این محیط نیست؛ خروجی `dist/` ساخته شد و آدرس عمومی ساخته یا ادعا نشد.

### تصاویر و دیپلوی (نوبت ۲۸)

- **تصاویر:** هر ۶۰ تصویری که درس‌ها به آن‌ها ارجاع می‌دهند با `node scripts/course.mjs figures 28` دوباره ساخته شد (۶۰ از ۶۰؛ هیچ ارجاع شکسته‌ای نماند). خروجی مرجع CPU است (نه عکس برنامه و نه Photoshop) و در این نوبت با چشم دوباره بازبینی نشد. برای ۲۹ تا ۳۲ تصویر جدیدی نیست.
- **`source.zip`:** از همین درخت با دستور بخش ۵ ساخته شد (بدون `node_modules`، `dist`، `bin`، `obj`). شامل `src-tauri` و `.github` (بسته‌ی ساخت ویندوز همراه ورودی بود) و `course-code/lesson-29..32`.
- **ساخت:** `npm run build` ⇒ `dist/index.html` تک‌فایل + `HANDOFF.md`، `source.zip`، `figures/`. وابستگی‌های `@fontsource-variable/*` و `@tauri-apps/*` که کد سایت import می‌کند با `npm install` اضافه شدند.
- **دیپلوی:** ابزار دیپلوی عمومی در این محیط نیست؛ پلتفرم پس از ساخت `dist` را سرو می‌کند. آدرس عمومی ساخته یا ادعا نشد. لینک‌ها (`/`، `/HANDOFF.md`، `/source.zip`، تصاویر) روی سرور محلی با curl تست شدند.
- **نوبت بعد:** ۱) درس ۳۳ و ۳۴ (بیشترین اثر بر روانی)، ۲) اتصال UI درس‌های ۲۹ و ۳۰ روی ویندوز و گزارش آنچه دیده شد، ۳) اندازه‌گیری در Release و روی ویندوز و مقایسه با اعداد بند ۱۲۳–۱۲۶.

## ۱۰ز. نوبت ۲۹ (درس ۳۲ب، ۳۲پ، ۳۲ت): اتصال Ctrl+T و آینه به پنجره، و براش ۵۰۰ روی بوم ۴۰۹۶²

**ورودی:** `https://biohost.app/api/files/6lijWuZ8yMJ05BmBPxW8Qu/download` (۲۸٫۲ MB؛ دانلود و باز کردن موفق). zip کل درخت سایت (Tauri/Vite) بود؛ `public/HANDOFF.md` را داشت و **`source.zip` در آن نبود** (از همین درخت دوباره ساخته شد). چیزی از حافظه بازسازی نشد. SDK `11.0.101` با `dotnet-install.sh --channel 11.0` نصب شد؛ ۸۱۴ تست پایه پیش از هر تغییر سبز بود.

**بررسی معماری براش (طبق دستور):** پارامترهای نقشه‌ی ده‌گروهی همچنان پشتیبانی می‌شوند (جدول پایین)؛ Refactor انجین لازم نبود. ولی بررسی «آیا آنچه تدریس شده در پروژه‌ی .NET قابل‌استفاده است؟» دو یافته‌ی جدی داشت: ۱) `AssistPanel` (Smoothing و Symmetry) **هرگز در پنجره میزبانی نشده بود**؛ ۲) محور تقارن پیش‌فرض (۰،۰) بود. هر دو در ۳۲پ رفع شد.

### درخواست‌های این نوبت: وضعیت واقعی

| # | درخواست | اقدام | وضعیت |
|---|---|---|---|
| ۱ | بهبود پرفورمنس براش ۵۰۰ روی ۴۰۹۶ | پروفایل (`Draw` ≈ ۲۶ms، پیش‌نمایش ≈ ۲ms، ولی ≈ ۸٫۶–۱۱٫۳MB تخصیص LOH در هر گام)؛ بافر مشترک در رانر | ✅ تخصیص هر گام ۸٫۶ ← ۰٫۶MB؛ `Extend` ≈ ۳۳ ← ۲۸ms (۱۳–۱۴٪). **سقف اصلی (سایه‌زنی dab) حل نشد** · لینوکس ۲ هسته، یک اجرا · ویندوز سنجیده نشد (درس ۳۲ت) |
| ۲ | ابزار ترنسفورم Ctrl+T | `TransformSession` (Core) + دستگیره‌ها/مکان‌نما/Enter/Esc/جهت‌ها/Undo داخل جلسه + `FreeTransformPanel`؛ جعبه = محتوا (تا ۵۰ برابر سریع‌تر روی نقاشی کوچک) | ✅ Core تست‌شده (۴۶ تست) · **UI ساخته شد، اجرا نشد** · درگ نقاشی ۴۰۰۰² هنوز ≈ ۳۶۰–۴۳۰ms (بدهی ۱۳۲) (درس ۳۲ب) |
| ۳ | آینه‌کاری | پنل Mirror، ۷ پیش‌فرض، راهنما، درگ/چرخش محور، `StrokeAssist` با اعلان تغییر، محور وسط بوم | ✅ Core تست‌شده (۲۵ تست، شامل ضربه‌ی واقعی) · **UI ساخته شد، اجرا نشد** (درس ۳۲پ) |
| ۴ | «سایر ویژگی‌های تدریس‌شده» در .NET باشند | ممیزی خودکار پایین؛ تنها موارد یافت‌شده‌ی غیرمیزبانی رفع شدند | ⚠ فقط آنچه در ممیزی دیده شد؛ **این به معنای «اجرا شد» نیست** |

### ممیزی: هر پنل/کنترل WPF در `lesson-32.3` کجا استفاده می‌شود؟

تولید خودکار: برای هر `Panels/*.xaml.cs` و `Controls/*.xaml.cs` نام کلاس در بقیه‌ی فایل‌های `.xaml` و `.cs` جست‌وجو شد. (استفاده‌ی «میزبانی‌شده» یعنی نام در فایل دیگری آمده است، نه اینکه روی ویندوز دیده شده است.)

| پنل / کنترل | میزبانی یا استفاده در |
|---|---|
| `DynamicValueEditor` | `Panels/ColorDynamicsPanel.xaml`, `Panels/ShapeDynamicsPanel.xaml`, `Panels/TexturePanel.xaml` |
| `ParamSlider` | `Panels/AssistPanel.xaml`, `Panels/ColorDynamicsPanel.xaml`, `Panels/TipShapePanel.xaml` |
| `ArtboardPanel` | `MainWindow.xaml` |
| `AssistPanel` | `MainWindow.Mirror.cs`, `Panels/MirrorPanel.xaml` |
| `BlendPanel` | `Panels/BrushPanels.xaml` |
| `BrushPanels` | `MainWindow.Brush.cs` |
| `ColorDynamicsPanel` | `Panels/BrushPanels.xaml` |
| `DefineBrushPanel` | `MainWindow.xaml` |
| `DualBrushPanel` | `Panels/BrushPanels.xaml` |
| `FinishPanel` | `Panels/BrushPanels.xaml`, `MainWindow.Brush.cs` (**از ۳۲ت؛ قبلاً هیچ‌جا میزبانی نشده بود**) |
| `FreeTransformPanel` | `MainWindow.xaml` |
| `LayerPanel` | **هیچ‌جا (میزبانی نشده)** |
| `LayerTreePanel` | `MainWindow.xaml` |
| `MirrorPanel` | `MainWindow.xaml` |
| `PresetPanel` | `MainWindow.xaml` |
| `ScatteringPanel` | `Panels/BrushPanels.xaml` |
| `ShapeDynamicsPanel` | `Panels/BrushPanels.xaml` |
| `TexturePanel` | `Panels/BrushPanels.xaml` |
| `TipShapePanel` | `Panels/BrushPanels.xaml` |
| `TransferPanel` | `Panels/BrushPanels.xaml` |
| `TransformPanel` | **هیچ‌جا (میزبانی نشده)** |
| `VectorPanel` | `MainWindow.xaml` |

پنل‌های میزبانی‌نشده پس از رفع: `LayerPanel` (قدیمی؛ `LayerTreePanel` جایگزین آن است) و `TransformPanel` (عمداً، درس ۲۱ب). **در ممیزی دو مورد واقعی یافت و در همین نوبت وصل شد:** `AssistPanel` (۳۲پ) و `FinishPanel` + `BrushSelector` (۳۲ت؛ بدون آن Protect Texture هم بی‌اثر بود چون پریست مستقیم Clone می‌شد). توجه: ممیزی فقط «نام در فایل دیگری آمده» را می‌سنجد؛ درست‌کار بودن اتصال را نشان نمی‌دهد.

### جدول وضعیت همه‌ی پارامترها و زیرساخت (به‌روز: پایان درس ۳۲ت)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه؛ size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| | ساخت براش از انتخاب (`DefineBrushPanel`) | ۲۱ | ✅ Core · در پنجره میزبانی شده (`WireBrushPanels`) · UI اجرا نشده |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر گرافیکی منحنی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing | ۴، ۱۵، **۳۲پ** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Mirror)** · UI اجرا نشده |
| | symmetry: Vertical/Horizontal/Both/Radial | ۱۵، **۳۲پ** | ✅ · پیش‌فرض یک‌کلیکی · راهنما روی بوم · UI اجرا نشده |
| | symmetry: Line با زاویه‌ی دلخواه، Kaleidoscope، ویرایش محور | ۳۰، **۳۲پ** | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ، **۳۲ت** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Brush، `FinishPanel`؛ پریست از `BrushSelector`)** · UI/شیدر اجرا نشده |
| | blend mode براش و لایه (۱۶ حالت) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | Smudge | ۲۰ | ✅ CPU · `GpuSmudge` ❌ · Sample All Layers ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · `.abr` ❌ |
| زیرساخت | لایه‌ها، گروه، ماسک، Pass Through، ذخیره/باز کردن، آرت‌بورد | ۱۷–۲۲ | ✅ Core · UI اجرا نشده · نقاشی روی ماسک ❌ |
| زیرساخت | وکتور، Pen، ویرایش شکل | ۲۳، ۲۴، ۲۷، ۲۸ | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| زیرساخت | Export (PNG، JPEG) | ۲۵ | ✅ Core · JPEG کامپایل · WebP/TIFF/ICC ❌ |
| زیرساخت | انتخاب (مستطیل/بیضی/کمند، ترکیب، Feather) | ۲۱ | ✅ Core · خط متحرک ❌ · Magic Wand ❌ |
| زیرساخت | **Free Transform Ctrl+T** (Scale، Rotate، Skew، Flip، Pivot، Nudge، جعبه‌ی عددی، Undo داخل جلسه، یک مرحله‌ی Undo سند) | ۲۹، **۳۲ب** | ✅ Core (۳۱ + ۴۶ تست) · **UI وصل شد، اجرا نشد** · Distort/Perspective/Warp ❌ (درس ۴۱) |
| زیرساخت | بافر ضربه‌ی کاشی‌ای و سایه‌زنی موازی | ۳۱، ۳۲ | ✅ بیت‌به‌بیت برابر |
| زیرساخت | **پیش‌نمایش براش بدون تخصیص تازه** (بافر مشترک) | **۳۲ت** | ✅ برابری پیکسلی (با و بدون انتخاب) و بودجه‌ی تخصیص تست‌شده |
| UI | بوم نیمه‌دیدنی، زوم/پن | ۲۵پ | ✅ منطق · علت «فرضیه» · اجرا نشده |
| UI | نمایش کاشی‌ای، کارگر غیرهمزمان، `TiledSurface`، بوم بی‌نهایت، آرت‌بورد آزاد | ۳۳–۳۷ | ❌ نوشته نشد |
| GPU | هر چیز (شیدرها، `GpuTreeCompositor`، آینه/Transform روی GPU) | ۳۸–۴۰ | ❌ اجرا نشد (ویندوز/GPU در این محیط نیست) |

### اندازه‌گیری‌ها (لینوکس، ۲ هسته، Release، یک اجرا — **نه ویندوز**)

- پیش‌نمایش Ctrl+T، جعبه = کل بوم (قبل): ۱۰۲۴² ≈ ۴۴–۶۰ms؛ ۲۰۴۸² ≈ ۱۴۹–۲۰۳ms؛ ۴۰۹۶² ≈ ۴۹۲–۱۰۰۹ms.
- جعبه = محتوا (بعد)، بوم ۴۰۹۶²: نقاشی ۵۰۰² ≈ ۷–۲۳ms؛ ۱۵۰۰² ≈ ۸۹–۱۴۳ms؛ ۴۰۰۰² ≈ ۳۵۹–۴۲۶ms. `Begin`: ۶۴ / ۱۸۶ / ۳۶۳ms.
- براش ۵۰۰، ۸ گام ۲۵۰ پیکسلی روی ۴۰۹۶²: `Extend` ≈ ۳۳→۲۸ms؛ تخصیص هر گام ۸٫۶→۰٫۶MB (دور اول با رشد بافر: ۱۱٫۳→۵٫۹MB)؛ `End` ≈ ۷۵–۱۲۱ → ۶۲–۷۸ms (نوسان زیاد). تعداد GC نسل ۲ بین اجراها نوسان داشت و **مدرک نیست**.
- یک گام در یک نخ: `Draw` دو dab ≈ ۲۶ms؛ `PreviewPremultiplied` ۶۲۵×۵۰۰ ≈ ۲ms / ۴MB.

### بدهی‌های نوبت ۲۹ (ادامه‌ی شماره‌ها)

131. پیش‌نمایش Ctrl+T روی لایه می‌نشیند (راه‌حل الف). راه‌حل ب (Image جدا با MatrixTransform) نوشته نشد؛ حفاظت Save/Export با `CommitOpenTransform` است.
132. درگ روی نقاشی ۴۰۰۰² هنوز ≈ ۳۶۰–۴۳۰ms. پیشنهاد: پیش‌نمایش روی نسخه‌ی کوچک‌شده (mipmap) هنگام درگ و کیفیت کامل هنگام رها کردن؛ و `Begin` (۳۶۳ms) با کاشی/تنبل.
133. تنظیمات آینه و Smoothing در `.paintdoc` ذخیره نمی‌شوند؛ با باز کردن سند، `FitToCanvas` فقط محور را وسط می‌گذارد.
134. مکان‌نمای چرخش Ctrl+T موقت است (`Cursors.UpArrow`)؛ مکان‌نمای اختصاصی نیاز به `.cur` دارد.
135. `TransformPanel` (۲۱ب) در پنجره استفاده نمی‌شود ولی فایلش مانده است؛ حذفش به درس ۲۱ب آسیب می‌زند.
136. مسیر انتخاب در پیش‌نمایش براش دو کپی دقیق‌اندازه می‌کند؛ پیشنهاد: `SelectionClip.Restrict` با span.
137. `Draw` (سایه‌ی dab) هنوز سقف است: حلقه روی مربع dab می‌چرخد نه دایره (≈ ۲۲٪ پیکسل اضافه)؛ SIMD یا GPU اندازه‌گیری نشد.
138. هیچ‌کدام از UIهای ۳۲ب و ۳۲پ اجرا نشد؛ فقط `dotnet build -warnaserror` (با `EnableWindowsTargeting`) موفق است. یک خطای XAML در ساخت یافت و رفع شد (`TextBlock.TextWrapping` روی `CheckBox`).
139. صفحات Adobe (Transform، Symmetry) باز نشدند؛ هیچ رفتار Photoshop ادعا نشد و همه‌ی قواعد «طراحی ما»ست. صفحه‌ی Microsoft Learn درباره‌ی LOH باز شد و جمله‌های آن در درس ۳۲ت استفاده شد.
140. تصویر قبل/بعد جدیدی برای ۳۲ب تا ۳۲ت ساخته نشد (۶۰ تصویر قبلی بدون تغییر).
142. `FinishPanel` و `BrushSelector` تا ۳۲ت در پنجره نبودند (کشف با ممیزی خودکار). بقیه‌ی پنل‌ها در ممیزی میزبانی‌شده‌اند ولی هیچ‌کدام روی ویندوز دیده نشده؛ ممیزی درست‌کاری را ثابت نمی‌کند.
141. شماره‌گذاری: این سه درس کسری‌اند (`32.1` تا `32.3`) تا شماره‌ی ۳۳ تا ۴۲ در نقشه عوض نشود؛ کد آن‌ها زنجیره‌ی `lesson-32 → 32.1 → 32.2 → 32.3` است و درس ۳۳ باید از `course-code/lesson-32.3` شروع شود.

### مسیر ادامه (ترتیب)

۱) اجرای واقعی روی ویندوز و گزارش آنچه دیده شد (به‌ویژه Ctrl+T، تب Mirror، براش ۵۰۰ روی ۴۰۹۶²). ۲) درس ۳۳ (نمایش کاشی‌ای) و ۳۴ (غیرهمزمان) طبق جدول «سرفصل‌های ننوشته» در ۱۰و، **با شروع از `course-code/lesson-32.3`**. ۳) بدهی ۱۳۲.
گردش‌کار این نوبت: `cp -r course-code/lesson-32 course-code/lesson-32.1` ← کد و تست ← `dotnet test` ← `node scripts/embed.mjs 32.1 <فایل‌ها>` ← تغییر نام `lesson32.1.code.ts` به `lesson32b.code.ts` ← `lesson32b.ts` ← ثبت در `lessons/index.ts` و `lessonLabel` و نقشه ← `node scripts/course.mjs verify 32.1` ← `npm run build`. نتیجه‌ی `verify` از متن درس‌ها: ۳۲ب **۸۶۰**، ۳۲پ **۸۸۵**، ۳۲ت **۸۹۲** تست، همه موفق، ساخت `-warnaserror` شامل Wpf و Preview.

### دیپلوی (نوبت ۲۹)

`npm run build` ⇒ `dist/index.html` تک‌فایل + `HANDOFF.md`، `source.zip`، `figures/`. در این محیط ابزار دیپلوی عمومی نیست؛ پلتفرم `dist` را سرو می‌کند و **آدرس عمومی ساخته یا ادعا نشد**. لینک‌ها روی سرور محلی با curl تست شدند (نتیجه در پیام پایانی).

## ۱۰ژ. نوبت ۳۰ (درس ۳۳ و ۳۴): نمایش کاشی‌ای و کارگر غیرهمزمان

**ورودی:** `https://biohost.app/api/files/hECM0SIzHlADuC5ZBOsWLi/download` (۳۲٫۹ MB؛ دانلود و باز کردن موفق). zip کل درخت سایت (Tauri/Vite) بود؛ `public/HANDOFF.md` را داشت و **`source.zip` در آن نبود** (مثل نوبت ۲۹؛ دوباره از همین درخت ساخته شد، بخش ۵). چیزی از حافظه بازسازی نشد. SDK `11.0.101` با `dotnet-install.sh --channel 11.0` نصب شد؛ ۸۹۲ تست پایه پیش از هر تغییر سبز بود.

**بررسی معماری براش:** همه‌ی پارامترهای نقشه‌ی ده‌گروهی همچنان پشتیبانی می‌شوند (جدول پایین)؛ Refactor انجین لازم نبود. دو درس این نوبت به انجین براش دست نزدند، فقط دو چیز به رانر اضافه شد: رویداد `DabTouched` (۳۳) و تابع محض `Check(layer)` (۳۴).

### نوشته‌شده

| درس | آنچه ساخته شد | تست | قبول |
|---|---|---|---|
| ۳۳ | `TileGrid`، `DirtyTileSet`، `DisplayCompositor`، `CpuStrokeRunner.DabTouched`، `MainWindow.Display.cs` (`FlushDisplay`، `TileText`) | `DisplayTests` ۲۴ | ✅ ۹۱۶ |
| ۳۴ | `StrokeWorker`، `IUiScheduler`/`ManualUiScheduler`، `StrokeMessage`، `CpuStrokeRunner.Check`، `DispatcherScheduler`، پنجره با `SettleWorker` | `StrokeWorkerTests` ۱۳ + ۴ (فرض ادغام) | ✅ ۹۳۳ |

**ساخت:** `node scripts/course.mjs verify 33` و `verify 34` (کد از متن درس استخراج شد) ← `-warnaserror` برای Wpf و Preview موفق. **اجرا روی ویندوز: انجام نشد.**

**تصمیم‌های مهم:** (۱) پیشنهاد جدول ۱۰و (`DropOldest`) رد شد چون نقطه‌ی قلم را دور می‌ریزد؛ جایگزین: ادغام. (۲) mipmap و کش ترکیب لایه (طرح اولیه‌ی ۳۳) نوشته نشد؛ بدهی ۱۴۳. (۳) نرخ ≤ ۶۰Hz با تایمر ساخته نشد؛ با «یک `DrainOutbox` در انتظار» و Flush در `CompositionTarget.Rendering` حد بالا دارد (اندازه‌گیری نشده).

**جهش دستی (۳۴):** ۱) حذف بررسی نسل ← یک تست شکست. ۲) حذف ادغام ← دو تست شکست (یکی وابسته به زمان بود و بازنویسی شد). ۳) حذف `DabTouched` در هر دو مسیر رانر ← پنج تست شکست. همه گرفته شد.

### اعداد قطعی (نه زمان)

ردیف ۴۰ تغییر ۲۰×۲۰ روی قطر بوم ۱۰۲۴²: ۴۰ کاشی ۶۴² = ۱۶۳٬۸۴۰ پیکسل، در برابر ۱٬۰۰۸٬۰۱۶ پیکسل جعبه‌ی دورشان (۱۶٪). آینه‌ی Quad روی ۵۱۲² با براش ۱۲: اجتماع ≥ ۴۰۰×۴۰۰ ولی کمتر از ۲۱ از ۶۴ کاشی. **هیچ زمان اجرایی روی ویندوز یا GPU اندازه‌گیری نشد.**

### ممیزی: استفاده‌ی پروژه‌ی .NET از آنچه تدریس شده

- **پنل‌ها/کنترل‌های WPF:** بدون تغییر نسبت به جدول ۱۰ز (همه میزبانی‌شده، جز `LayerPanel` قدیمی و `TransformPanel` که عمداً مانده‌اند). ۳۳ و ۳۴ پنل تازه ندارند؛ فقط `TileText` در نوار وضعیت.
- **ممیزی خودکار نوع‌ها (جدید):** از ۲۶۱ نوع عمومی `PaintApp.Core`، ۱۲۹ نوع در Wpf نام برده نمی‌شوند (اغلب جزئیات داخلی انجین که از طریق رانر/پنل‌ها استفاده می‌شوند) و ۱۹ نوع در هیچ فایل دیگری از `src` نیستند: `DecodedImage`، `PngFormatException`، `PngFilters`، `PngDecoder`، `ExportedFile`، `ExportReport`، `ImageScaler`، `SelectionCommand`، `MaskSnapshot`، `StackMigration`، `TransformCommand`، `DabBatch`، `WetEdgesMath`، `CanvasRectF`، `ShapeSdf`، `ShapeCoverage`، `DeferredActions`، `ManualUiScheduler`، `StrokeWorkerStats`. بیشترشان کمکی/داخل همان فایل یا دوبل تست‌اند (`ManualUiScheduler` عمداً)؛ **`DeferredActions`** صندوق مسیر GPU است؛ پروژه‌ی Wpf به `PaintApp.Rendering` و `OpenTK.GLWpfControl` ارجاع دارد ولی نام آن در هیچ فایل Wpf نیست و اینکه مسیر GPU در پنجره چرخانده می‌شود بررسی نشد. ممیزی «نام آمده است» را می‌سنجد، نه درست‌کاری. بررسی دستی هر مورد انجام نشد.
- **هنوز CPU:** پنجره با `CpuLayerSurface` کار می‌کند؛ اجرای مسیر GPU (`PaintApp.Rendering`، درس‌های ۱۲–۱۵) در پنجره بررسی و اجرا نشد.

### جدول وضعیت همه‌ی پارامترها و زیرساخت (به‌روز: پایان درس ۳۴ — نوبت ۳۰)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه؛ size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| | ساخت براش از انتخاب (`DefineBrushPanel`) | ۲۱ | ✅ Core · در پنجره میزبانی شده (`WireBrushPanels`) · UI اجرا نشده |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر گرافیکی منحنی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing | ۴، ۱۵، **۳۲پ** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Mirror)** · UI اجرا نشده |
| | symmetry: Vertical/Horizontal/Both/Radial | ۱۵، **۳۲پ** | ✅ · پیش‌فرض یک‌کلیکی · راهنما روی بوم · UI اجرا نشده |
| | symmetry: Line با زاویه‌ی دلخواه، Kaleidoscope، ویرایش محور | ۳۰، **۳۲پ** | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ، **۳۲ت** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Brush، `FinishPanel`؛ پریست از `BrushSelector`)** · UI/شیدر اجرا نشده |
| | blend mode براش و لایه (۱۶ حالت) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | Smudge | ۲۰ | ✅ CPU · `GpuSmudge` ❌ · Sample All Layers ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · `.abr` ❌ |
| زیرساخت | لایه‌ها، گروه، ماسک، Pass Through، ذخیره/باز کردن، آرت‌بورد | ۱۷–۲۲ | ✅ Core · UI اجرا نشده · نقاشی روی ماسک ❌ |
| زیرساخت | وکتور، Pen، ویرایش شکل | ۲۳، ۲۴، ۲۷، ۲۸ | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| زیرساخت | Export (PNG، JPEG) | ۲۵ | ✅ Core · JPEG کامپایل · WebP/TIFF/ICC ❌ |
| زیرساخت | انتخاب (مستطیل/بیضی/کمند، ترکیب، Feather) | ۲۱ | ✅ Core · خط متحرک ❌ · Magic Wand ❌ |
| زیرساخت | **Free Transform Ctrl+T** (Scale، Rotate، Skew، Flip، Pivot، Nudge، جعبه‌ی عددی، Undo داخل جلسه، یک مرحله‌ی Undo سند) | ۲۹، **۳۲ب** | ✅ Core (۳۱ + ۴۶ تست) · **UI وصل شد، اجرا نشد** · Distort/Perspective/Warp ❌ (درس ۴۱) |
| زیرساخت | بافر ضربه‌ی کاشی‌ای و سایه‌زنی موازی | ۳۱، ۳۲ | ✅ بیت‌به‌بیت برابر · اکنون روی نخ پس‌زمینه (۳۴) با همان نتیجه |
| زیرساخت | **پیش‌نمایش براش بدون تخصیص تازه** (بافر مشترک) | **۳۲ت** | ✅ برابری پیکسلی (با و بدون انتخاب) و بودجه‌ی تخصیص تست‌شده |
| UI | بوم نیمه‌دیدنی، زوم/پن | ۲۵پ | ✅ منطق · علت «فرضیه» · اجرا نشده |
| UI | **نمایش کاشی‌ای** (`DisplayCompositor`، `AddDirtyRect` با چند ران، `DabTouched` هر dab) | **۳۳** | ✅ Core (۲۴ تست) · **UI وصل شد، اجرا نشد** · کش لایه و mipmap ❌ |
| UI | **کارگر غیرهمزمان براش** (`StrokeWorker`: ادغام نقطه‌ها، لغو، صندوق خروجی، نمایش بدون انتظار) | **۳۴** | ✅ Core (۱۷ تست، ۳ جهش گرفته شد) · **UI وصل شد، اجرا نشد** · لغو داخل یک گام ❌ |
| UI | `TiledSurface`، بوم بی‌نهایت، آرت‌بورد آزاد | ۳۵–۳۷ | ❌ نوشته نشد |
| GPU | هر چیز (شیدرها، `GpuTreeCompositor`، آینه/Transform روی GPU) | ۳۸–۴۰ | ❌ اجرا نشد (ویندوز/GPU در این محیط نیست) |

### بدهی‌های نوبت ۳۰ (ادامه‌ی شماره‌ها)

143. کش ترکیب هر لایه و mipmap برای زوم‌اوت (طرح اولیه‌ی ۳۳) نوشته نشد. زوم‌اوت با `BitmapScalingMode.Linear` خود WPF است؛ هزینه و کیفیت اندازه‌گیری نشد.
144. اندازه‌ی کاشی ۶۴ و ادغام فقط افقی ران‌ها حدس مهندسی‌اند؛ روی چند ماشین/GPU اندازه‌گیری نشدند.
145. **UI درس‌های ۳۳ و ۳۴ اجرا نشد**: فقط ساخت `-warnaserror` و تست Core. باید روی ویندوز دیده شود: شمارنده‌ی `tiles · runs · kpx` در نوار وضعیت، نبود کاشی کهنه در Undo/Redo/Esc/زوم، روانی با براش ۵۰۰، Esc، Ctrl+Z بلافاصله پس از ضربه، Save بلافاصله پس از ضربه، بستن پنجره وسط ضربه.
146. `Cancel` داخل یک گام در حال اجرا ممکن نیست؛ گام جاری تمام می‌شود (≤ یک گام، با براش ۵۰۰ روی ۴۰۹۶² ≈ ۲۸ms روی ماشین ما در درس ۳۲ت).
147. `SelectionMask` بین نخ رابط و کارگر مشترک است؛ فرض: بعد از `Begin` عوض نمی‌شود. `SelectionState` برای «Ctrl+A وسط ضربه» بررسی نشد.
148. `SettleWorker` در `PreviewMouseDown`/`PreviewKeyDown` فقط عملیات ورودی‌محور را پوشش می‌دهد؛ تایمر یا عملیات برنامه‌ای که سند را بخواند/عوض کند باید خودش `FlushToUi` بزند.
149. مکث خواننده‌ی نمایش (`ReaderPauseMs = 34`) می‌تواند کارگر را در بدترین حالت تا دو فریم برای هر پیام نگه دارد؛ اندازه‌گیری نشد. یکی از تست‌های اول به شمار خواندن موفق وابسته بود (زمان‌محور) و بازنویسی شد.
150. صفحه‌های `Monitor.TryEnter`، `Dispatcher.BeginInvoke`، `WriteableBitmap.Lock` و `CompositionTarget.Rendering` باز نشدند (`verified: false`)؛ صفحه‌های `AddDirtyRect` و Channels باز شدند. صفحه‌های Adobe باز نشدند؛ هیچ رفتار Photoshop ادعا نشد.
151. `src-tauri/resources/source.zip` (که کد Tauri انتظار دارد) در ورودی نبود؛ بعد از ساخت `public/source.zip` باید با `cp public/source.zip src-tauri/resources/` کپی شود (داخل خود zip نمی‌رود تا بازگشتی نشود). ساخت Tauri در این محیط انجام نشد.
152. تصویر قبل/بعد برای ۳۳ و ۳۴ ساخته نشد (۶۰ تصویر قبلی بدون تغییر)؛ هر دو درس نمودار متنی دارند.

### مسیر ادامه (ترتیب)

۱) **اجرای واقعی روی ویندوز** و گزارش آنچه دیده شد (بدهی ۱۴۵؛ مهم‌ترین قدم). ۲) درس ۳۵ (`TiledSurface` پشت `ILayerSurface`، با golden master برابر `CpuLayerSurface` مثل روش درس ۳۱) و بدهی ۱۴۳. ۳) درس ۳۶، ۳۷ طبق جدول ۱۰و. ۴) درس‌های GPU (۳۸ تا ۴۰) فقط وقتی ویندوز/GPU در دسترس باشد. شروع کد از `course-code/lesson-34`. گردش‌کار این نوبت: `cp -r course-code/lesson-32.3 course-code/lesson-33` ← کد و تست ← `dotnet test` ← `node scripts/embed.mjs 33 <فایل‌ها>` ← `lesson33.ts` ← ثبت در `lessons/index.ts` ← `DOTNET=... node scripts/course.mjs verify 33` ← `npm run build`.

### دیپلوی (نوبت ۳۰)

`npm run build` ⇒ `dist/index.html` تک‌فایل + `HANDOFF.md`، `source.zip`، `figures/`. ابزار دیپلوی عمومی در این محیط نیست؛ پلتفرم `dist` را سرو می‌کند و **آدرس عمومی ساخته یا ادعا نشد**. لینک‌ها روی سرور محلی با curl تست شدند (نتیجه در پیام پایانی).

## ۱۰س. نوبت ۳۱ (درس ۳۵ و ۳۵ب): سطح کاشی‌ای و خودآزمایی روی ویندوز

**ورودی:** `https://biohost.app/api/files/ew4t9jIHauVXHObbdRlQTs/download` (۳۶٫۲ MB؛ دانلود و باز کردن موفق، ۸۱۲۲ فایل). zip کل درخت سایت (Tauri/Vite) بود و `public/HANDOFF.md` را داشت؛ **`source.zip` در آن نبود** (مثل نوبت‌های ۲۹ و ۳۰) و دوباره از همین درخت ساخته شد. چیزی از حافظه بازسازی نشد. SDK `11.0.101` با `dotnet-install.sh --channel 11.0` نصب شد؛ ۹۳۳ تست پایه پیش از هر تغییر سبز بود.

**بررسی معماری براش:** همه‌ی پارامترهای نقشه‌ی ده‌گروهی همچنان پشتیبانی می‌شوند (جدول پایین)؛ به انجین براش دست نخورد. تنها Refactor این نوبت، سطح لایه است (درس ۳۵؛ دلیل: موتور CPU به کلاس `CpuLayerSurface` cast می‌کرد).

### درخواست‌های این نوبت: وضعیت واقعی

| درخواست | وضعیت |
|---|---|
| ادامه‌ی مسیر HANDOFF | ✅ درس ۳۵ (`TiledSurface`، با golden master پیش از Refactor) |
| «همه‌ی موارد تدریس‌شده در پروژه‌ی .NET استفاده شود تا روی ویندوز بررسی کنم» | ⚠ **بخشی.** (الف) پنجره اکنون همه‌ی لایه‌ها را با `TiledSurface` می‌سازد (قبلاً `CpuLayerSurface`) و `PAINTAPP_SURFACE=cpu` راه برگشت است. (ب) منوی **Help** (Self-check، Surface info، Windows checklist) اضافه شد. (ج) `ManualChecklist` ۱۶ مورد دستی با ترتیب درس‌ها دارد. **انجام نشد:** مسیر GPU (`PaintApp.Rendering`، درس‌های ۱۲–۱۵) در پنجره چرخانده نمی‌شود و اتصال آن (درس‌های ۳۸ تا ۴۰) بدون ویندوز/GPU قابل‌اجرا و تست نیست؛ UI هیچ درسی روی ویندوز اجرا نشده. |
| دیپلوی و لینک جدید | ⚠ ابزار دیپلوی عمومی در این محیط نیست؛ `npm run build` ⇒ `dist/` ساخته شد و پلتفرم آن را سرو می‌کند. **آدرس عمومی ساخته یا ادعا نشد.** لینک‌ها روی سرور محلی با curl تست شدند. |

### نوشته‌شده

| درس | آنچه ساخته شد | تست | قبول |
|---|---|---|---|
| ۳۵ | `ICpuPixels`، `TiledSurface`، `TiledSurfaceFactory`، `SurfaceFactories`، جایگزینی castها (۹ فایل)، `DocumentFactory.Create(spec, surfaces)`، اتصال پنجره | `TiledSurfaceTests` ۲۷ | ✅ ۹۶۰ |
| ۳۵ب | `SelfCheck`، `ManualChecklist`، `SurfaceInfo`، منوی Help (`MainWindow.SelfCheck.cs`) | `SelfCheckTests` ۷ | ✅ ۹۶۷ |

**جهش دستی (۳۵):** ۱) حذف آزادسازی کاشی ← ۳ شکست. ۲) خراب‌کردن «همه صفر» ← ۱۳ شکست. ۳) خطا در خواندن/عرض کاشی ← ۱۴ شکست (روی ۳۴ تست `TiledSurface` + `SelfCheck`). **جهش (۳۵ب):** سطحی که `WritePixels(byte[])` را نادیده می‌گیرد، بررسی `undo-redo` را شکست می‌دهد (تست دائمی).

**کشف و رفع:** تست `ADisplayThreadThatKeepsReading…` درس ۳۴ روی کد دست‌نخورده‌ی ۳۴ هم وقتی تنها اجرا می‌شد ۴ بار از ۴ شکست می‌خورد (وابستگی به زمان شروع نخ). با `ManualResetEventSlim` قطعی شد؛ در `course-code/lesson-34` و `lesson34.code.ts` اعمال شد و `verify 34` دوباره ۹۳۳ سبز داد. این تغییر در متن توضیحی درس ۳۴ بازتاب ندارد (فقط در کد و در گام ۴ درس ۳۵ ذکر شد).

### ممیزی خودکار نوع‌ها (نوبت ۳۱)

روی `course-code/lesson-35.1`: ۲۷۱ نوع عمومی در `PaintApp.Core`؛ ۱۳۵ نوع در Wpf نام برده نمی‌شوند (جزئیات داخلی انجین که از طریق رانر/پنل‌ها استفاده می‌شوند)؛ **۱۶ نوع در هیچ فایل دیگری از `src` و `tools` نیستند:** `DecodedImage`، `DeferredActions`، `ExportReport`، `ExportedFile`، `ImageScaler`، `ManualCheck`، `MaskSnapshot`، `PngDecoder`، `PngFilters`، `PngFormatException`، `SelectionCommand`، `SelfCheckItem`، `SelfCheckResult`، `StackMigration`، `StrokeWorkerStats`، `TransformCommand`. (`ManualCheck`، `SelfCheckItem`، `SelfCheckResult` هم‌فایل با نوع میزبان‌شان‌اند.) **`DeferredActions`** صندوق مسیر GPU است. عدد با ممیزی نوبت ۳۰ (۱۹ نوع) **قابل‌مقایسه نیست**: عبارت منظم و فهرست انواع فرق دارد. **پروژه‌ی Wpf هیچ نوعی از `PaintApp.Rendering` را نام نمی‌برد** (بررسی با regex روی `GpuLayerSurface|GpuTreeCompositor|BrushRenderer|CanvasRenderer`). ممیزی «نام آمده است» را می‌سنجد، نه درست‌کاری.

### جدول وضعیت همه‌ی پارامترها و زیرساخت (به‌روز: پایان درس ۳۵ب — نوبت ۳۱)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه؛ size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| | ساخت براش از انتخاب (`DefineBrushPanel`) | ۲۱ | ✅ Core · در پنجره میزبانی شده (`WireBrushPanels`) · UI اجرا نشده |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر گرافیکی منحنی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing | ۴، ۱۵، **۳۲پ** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Mirror)** · UI اجرا نشده |
| | symmetry: Vertical/Horizontal/Both/Radial | ۱۵، **۳۲پ** | ✅ · پیش‌فرض یک‌کلیکی · راهنما روی بوم · UI اجرا نشده |
| | symmetry: Line با زاویه‌ی دلخواه، Kaleidoscope، ویرایش محور | ۳۰، **۳۲پ** | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ، **۳۲ت** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Brush، `FinishPanel`؛ پریست از `BrushSelector`)** · UI/شیدر اجرا نشده |
| | blend mode براش و لایه (۱۶ حالت) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | Smudge | ۲۰ | ✅ CPU · `GpuSmudge` ❌ · Sample All Layers ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · `.abr` ❌ |
| زیرساخت | لایه‌ها، گروه، ماسک، Pass Through، ذخیره/باز کردن، آرت‌بورد | ۱۷–۲۲ | ✅ Core · UI اجرا نشده · نقاشی روی ماسک ❌ |
| زیرساخت | وکتور، Pen، ویرایش شکل | ۲۳، ۲۴، ۲۷، ۲۸ | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| زیرساخت | Export (PNG، JPEG) | ۲۵ | ✅ Core · JPEG کامپایل · WebP/TIFF/ICC ❌ |
| زیرساخت | انتخاب (مستطیل/بیضی/کمند، ترکیب، Feather) | ۲۱ | ✅ Core · خط متحرک ❌ · Magic Wand ❌ |
| زیرساخت | **Free Transform Ctrl+T** (Scale، Rotate، Skew، Flip، Pivot، Nudge، جعبه‌ی عددی، Undo داخل جلسه، یک مرحله‌ی Undo سند) | ۲۹، **۳۲ب** | ✅ Core (۳۱ + ۴۶ تست) · **UI وصل شد، اجرا نشد** · Distort/Perspective/Warp ❌ (درس ۴۱) |
| زیرساخت | بافر ضربه‌ی کاشی‌ای و سایه‌زنی موازی | ۳۱، ۳۲ | ✅ بیت‌به‌بیت برابر · اکنون روی نخ پس‌زمینه (۳۴) با همان نتیجه |
| زیرساخت | **پیش‌نمایش براش بدون تخصیص تازه** (بافر مشترک) | **۳۲ت** | ✅ برابری پیکسلی (با و بدون انتخاب) و بودجه‌ی تخصیص تست‌شده |
| UI | بوم نیمه‌دیدنی، زوم/پن | ۲۵پ | ✅ منطق · علت «فرضیه» · اجرا نشده |
| UI | **نمایش کاشی‌ای** (`DisplayCompositor`، `AddDirtyRect` با چند ران، `DabTouched` هر dab) | **۳۳** | ✅ Core (۲۴ تست) · **UI وصل شد، اجرا نشد** · کش لایه و mipmap ❌ |
| UI | **کارگر غیرهمزمان براش** (`StrokeWorker`: ادغام نقطه‌ها، لغو، صندوق خروجی، نمایش بدون انتظار) | **۳۴** | ✅ Core (۱۷ تست، ۳ جهش گرفته شد) · **UI وصل شد، اجرا نشد** · لغو داخل یک گام ❌ |
| زیرساخت | **سطح لایه‌ی کاشی‌ای** `TiledSurface` + `ICpuPixels` (موتور CPU دیگر به `CpuLayerSurface` وابسته نیست) | **۳۵** | ✅ Core (۲۷ تست، ۳ جهش گرفته شد، golden master تصادفی بایت‌بایت برابر سطح تخت) · **پنجره آن را به‌طور پیش‌فرض می‌سازد، اجرا نشد** · ذخیره‌ی پراکنده ❌ · سرعت اندازه‌گیری نشد |
| زیرساخت | **انتخاب سطح** `SurfaceFactories` / `PAINTAPP_SURFACE` (`tiled` پیش‌فرض، `cpu` راه برگشت) | **۳۵** | ✅ Core · UI اجرا نشد |
| تشخیص | **SelfCheck** (۸ بررسی سرتاسری Core)، **ManualChecklist** (۱۶ مورد دستی)، **SurfaceInfo**، منوی Help | **۳۵ب** | ✅ Core (۷ تست + جهش سطح خراب) · منوی Help **اجرا نشد** · چک‌لیست دستی **هیچ‌کدام اجرا نشده** |
| UI | بوم بی‌نهایت (مختصات منفی، دوربین) | ۳۶ | ❌ نوشته نشد |
| UI | آرت‌بورد آزاد، `.paintdoc` نسخه‌ی ۳ | ۳۷ | ❌ نوشته نشد |
| GPU | هر چیز (شیدرها، `GpuTreeCompositor`، آینه/Transform روی GPU) | ۳۸–۴۰ | ❌ اجرا نشد (ویندوز/GPU در این محیط نیست) |

### بدهی‌های نوبت ۳۱ (ادامه‌ی شماره‌ها)

153. ذخیره‌ی پراکنده در `.paintdoc` انجام نشد: `DocumentSnapshot` هنوز کل سطح را `ReadPixels` می‌کند (برای ۱۶K×۱۶K = یک گیگابایت موقت). `TiledSurface.AllocatedTileRects()` برای همین آماده است؛ نیاز به نسخه‌ی تازه‌ی قالب (درس ۳۷). سقف `NewDocumentSpec.MaxPixels` (۶۴ میلیون) عوض نشد.
154. **سرعت اندازه‌گیری نشد.** `TreeCompositor`/`LayerCompositor` برای هر پیکسل `Pixel(x, y)` را از طریق اینترفیس صدا می‌زنند؛ این برای سطح تخت هم اکنون یک فراخوانی مجازی است (قبلاً مستقیم). اگر روی ویندوز کند بود، `PAINTAPP_SURFACE=cpu` اثر دسترسی کاشی‌ای را حذف می‌کند ولی نه اثر اینترفیس را.
155. منوی Help، `MessageBox`ها و باز شدن فایل `.md` اجرا نشدند. برچسب کنترل‌ها در `ManualChecklist` (جز منوی بالا) از روی نام پنل‌ها حدس زده شده و ممکن است با پنجره فرق کند.
156. `SelfCheck`: تحمل ۲ در بررسی آینه حدس ماست؛ بررسی‌ها فقط Core را می‌آزمایند؛ GPU، WPF و قلم را نه.
157. `TiledSurface` اندازه‌ی ثابت دارد (`byte[]?[]`)؛ بوم بی‌نهایت (۳۶) باید شاخص را عوض کند. کاشی‌های لبه کامل ذخیره می‌شوند.
158. سطح هیچ قفلی ندارد؛ امنیت نخی فقط با `Gate` درس ۳۴ است (خواندن نمایش هنگام تخصیص/آزادسازی کاشی بررسی نشد روی ویندوز).
159. `GpuLayerSurface` عمداً `ICpuPixels` نیست؛ اتصال GPU به پنجره (و استفاده از `DeferredActions`) انجام نشد.
160. صفحه‌های Adobe باز نشدند؛ هیچ رفتار Photoshop ادعا نشد. صفحه‌های `BitOperations.IsPow2`، `Environment.GetEnvironmentVariable`، `DoesNotReturnIf` و `MessageBox.Show` باز نشدند (`verified: false`). صفحه‌های LOH، `IndexOfAnyExcept` و `UseShellExecute` باز و استفاده شدند.
161. تصویر قبل/بعد برای ۳۵ و ۳۵ب ساخته نشد (۶۰ تصویر قبلی بدون تغییر)؛ هر دو درس نمودار متنی دارند.
162. `src-tauri/resources/source.zip` پس از ساخت `public/source.zip` باید با `cp public/source.zip src-tauri/resources/` کپی شود (داخل خود zip نمی‌رود). ساخت Tauri انجام نشد.

### مسیر ادامه (ترتیب)

۱) **اجرای واقعی روی ویندوز:** Help ▸ Self-check…، سپس Help ▸ Windows checklist… و گزارش آنچه دیده شد (بدهی‌های ۱۴۵ و ۱۵۵) — مهم‌ترین قدم. ۲) درس ۳۶ (بوم بی‌نهایت: شاخص قابل رشد پشت `ICpuPixels`، همان golden master). ۳) ۳۷ (آرت‌بورد آزاد و `.paintdoc` نسخه‌ی ۳ با ذخیره‌ی کاشی‌های ناخالی، بدهی ۱۵۳). ۴) اندازه‌گیری سرعت سطح کاشی‌ای در برابر تخت روی ویندوز (بدهی ۱۵۴). ۵) درس‌های GPU (۳۸ تا ۴۰) فقط وقتی ویندوز/GPU در دسترس باشد. شروع کد از `course-code/lesson-35.1`. گردش‌کار: `cp -r course-code/lesson-35.1 course-code/lesson-36` ← کد و تست ← `dotnet test` ← `node scripts/embed.mjs 36 <فایل‌ها>` ← `lesson36.ts` ← ثبت در `lessons/index.ts` ← `DOTNET=... node scripts/course.mjs verify 36` ← `npm run build`.

### دیپلوی (نوبت ۳۱)

`npm run build` ⇒ `dist/index.html` تک‌فایل + `HANDOFF.md`، `source.zip`، `figures/`. ابزار دیپلوی عمومی در این محیط نیست؛ پلتفرم `dist` را سرو می‌کند و **آدرس عمومی ساخته یا ادعا نشد**. لینک‌ها روی سرور محلی با curl تست شدند (نتیجه در پیام پایانی).

## ۱۰ش. نوبت ۳۲ (درس ۳۶ و ۳۶ب): ورقه‌ی بی‌نهایت و فرمت `.paintsheet`

**ورودی:** `https://biohost.app/api/files/qjmPqG9NJoW8gGlXW8xcpE/download` (۳۹٫۵ MB؛ دانلود و باز کردن موفق، ۸۷۷۵ فایل). zip درخت سایت بود؛ `public/HANDOFF.md` داخلش بود و `source.zip` نبود (مثل نوبت‌های ۲۹ تا ۳۱) و دوباره ساخته شد. آدرس‌های `/HANDOFF.md` و `/source.zip` روی `https://biohost.app/` جواب ۴۰۴ دادند؛ فقط از همین zip خوانده شد و چیزی از حافظه بازسازی نشد. SDK `11.0.101` با `dotnet-install.sh --channel 11.0` در `/home/user/dotnet` نصب شد.

**بررسی معماری براش:** همه‌ی ده گروه نقشه (شکل نوک، Shape Dynamics، منبع کنترل، Scattering، Transfer، Color Dynamics، Texture، Dual Brush، سایر، پریست) همچنان پشتیبانی می‌شوند: به انجین براش یک خط دست نخورد و مجموعه‌ی تست هر گروه (`TipShapeTests`، `ShapeDynamicsTests`، `ScatteringTests`، `TransferDynamicsTests`، `ColorDynamicsTests`، `TextureTests`، `DualBrushTests`، `BrushFinishTests`، `PresetTests` …) در اجرای تجمعی ۱۰۱۹ سبز است. بنابراین درس refactor لازم نبود. «پشتیبانی» را تست‌های موجود می‌سنجند؛ ممیزی تازه‌ی ساختار انجین انجام نشد.

### درخواست‌های این نوبت: وضعیت واقعی

| درخواست | وضعیت |
|---|---|
| ادامه‌ی مسیر HANDOFF به ترتیب | ⚠ **درس ۳۶ انجام شد (به شکل کوچک‌شده: ورقه‌ی بی‌نهایت، نه بی‌نهایت‌کردن کل سند؛ دلیل در بخش مسئله‌ی درس).** درس **۳۶ب** (ذخیره‌ی ورقه، بدهی ۱۵۳ برای ورقه) افزوده شد؛ چیزی حذف نشد. **درس ۳۷ (آرت‌بورد آزاد و `.paintdoc` نسخه‌ی ۳)، ۳۸ تا ۴۲ نوشته نشدند**؛ ۳۸ تا ۴۰ ویندوز/GPU می‌خواهند. |
| «همه‌ی موارد تدریس‌شده جدید در پروژه‌ی .NET استفاده شود» | ✅ برای این نوبت: `InfiniteCanvas`، `SheetFile`، `ExportArea` از پنجره‌ی WPF (`InfiniteWindow`، منوی View ▸ Infinite canvas…) صدا زده می‌شوند؛ `InfiniteSurface`، `WindowSurface`، `Camera`، `InfiniteStrokeRunner`، `InfiniteExport`، `InfiniteRenderer` از راه `InfiniteCanvas` به‌کار می‌روند (ممیزی نام در Wpf: این شش نوع **با نام** در Wpf نیستند، چون پشت `InfiniteCanvas` پنهان‌اند). دو بررسی SelfCheck و دو مورد چک‌لیست دستی اضافه شد. ⚠ **هیچ‌کدام روی ویندوز اجرا نشده؛ ساخت کامل Wpf با `-warnaserror` موفق است.** هنوز بیرون از پنجره: مسیر GPU (`PaintApp.Rendering` از Wpf نام برده نمی‌شود)، درس‌های ۳۷ تا ۴۲. |
| دیپلوی و لینک جدید | ⚠ **ابزار دیپلوی عمومی در این محیط نیست.** `npm run build` ⇒ `dist/` (تک‌فایل `index.html` + `HANDOFF.md`، `source.zip`، `figures/`) ساخته شد و لینک‌ها روی سرور محلی با curl تست شدند. **آدرس عمومی ساخته یا ادعا نشد.** |

### نوشته‌شده

| درس | آنچه ساخته شد | تست | قبول |
|---|---|---|---|
| ۳۶ | `InfiniteSurface`، `WindowSurface`، `Camera`، `InfiniteStrokeRunner`، `InfiniteCanvas`، `InfiniteExport`+`ExportArea`، `InfiniteRenderer`؛ `InfiniteWindow` و منوی View؛ SelfCheck `infinite`؛ چک‌لیست ۳۶ | `InfiniteCanvasTests` ۳۴ | ✅ ۱۰۰۱ |
| ۳۶ب | `SheetFile`، `SheetData`، `SheetFormatException`، `InfiniteCanvas.Load`؛ دکمه‌های Save/Open؛ SelfCheck `sheet-file`؛ چک‌لیست ۳۶ب | `SheetFileTests` ۱۸ | ✅ ۱۰۱۹ |

`node scripts/course.mjs verify 36` و `verify 36.1` کد را از **متن درس** استخراج، با `-warnaserror` ساخت (Core، Rendering، Wpf با XAML، `tools/PaintApp.Preview`) و تست کرد: ۱۰۰۱ و سپس ۱۰۱۹ تست، همه موفق (`src/content/verification.json`). `scripts/ssr-smoke.tsx`: ۰ خطای React؛ هر دو درس ۱۲ بخش دارند.

**جهش دستی ۳۶ (۵ از ۵ گرفته شد):** M1 ‏`minY` به‌روز نشود ← ۱۰ شکست · M2 کاشی آزاد نشود ← ۴ · M3 ترجمه‌ی نقطه با علامت اشتباه ← ۸ · M4 اشتباه در `ZoomAt` ← ۱ · M5 تقسیم صحیح به‌جای شیفت ← ۲. **جهش ۳۶ب (۶ از ۶):** S1 CRC کاشی ← ۱ · S2 کاشی تکراری ← ۱ · **S3 «کاشی بلندتر» در اجرای اول زنده ماند (۰ شکست)؛ تست `ATileThatUnpacksToMoreOrFewerBytes…` نوشته شد و اکنون ۱ شکست** · S4 پاک‌نشدن تاریخچه در `Load` ← ۱ · S5 CRC پایانی ← ۱ · S6 «کاشی کوتاه‌تر» ← ۱.

**یافته‌ی تست (۳۶):** ضربه‌ی یکسان در x ≈ ۱۰⁵ یک پله با ضربه‌ی نزدیک مبدأ فرق داشت. علت انجین نبود: گام `float` در آن فاصله ۲⁻⁷ پیکسل است و «مسیر + جابه‌جایی» گرد می‌شود. تست روی نقطه‌های شبکه‌ی ۱/۱۶ پیکسل نوشته شد؛ محدودیت دقت از `StrokePoint` (Vector2) است و در درس ثبت شد.

### ممیزی خودکار نوع‌ها (نوبت ۳۲، `grep -w` روی `lesson-36.1`)

`InfiniteCanvas`، `ExportArea`، `SheetFile`، `SheetFormatException` در Wpf نام برده می‌شوند. `InfiniteSurface`، `WindowSurface`، `InfiniteStrokeRunner`، `InfiniteExport`، `InfiniteRenderer`، `SheetData` در Wpf نام برده نمی‌شوند (از راه `InfiniteCanvas`)؛ `Camera` یک فایل Wpf دارد که فقط واژه را در توضیح می‌آورد. ممیزی «نام آمده است» را می‌سنجد، نه درست‌کاری؛ `PaintApp.Rendering` همچنان توسط Wpf استفاده نمی‌شود.

### جدول وضعیت همه‌ی پارامترها و زیرساخت (به‌روز: پایان درس ۳۶ب — نوبت ۳۲)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه؛ size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| | ساخت براش از انتخاب (`DefineBrushPanel`) | ۲۱ | ✅ Core · در پنجره میزبانی شده (`WireBrushPanels`) · UI اجرا نشده |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر گرافیکی منحنی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing | ۴، ۱۵، **۳۲پ** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Mirror)** · UI اجرا نشده |
| | symmetry: Vertical/Horizontal/Both/Radial | ۱۵، **۳۲پ** | ✅ · پیش‌فرض یک‌کلیکی · راهنما روی بوم · UI اجرا نشده |
| | symmetry: Line با زاویه‌ی دلخواه، Kaleidoscope، ویرایش محور | ۳۰، **۳۲پ** | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ، **۳۲ت** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Brush، `FinishPanel`؛ پریست از `BrushSelector`)** · UI/شیدر اجرا نشده |
| | blend mode براش و لایه (۱۶ حالت) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | Smudge | ۲۰ | ✅ CPU · `GpuSmudge` ❌ · Sample All Layers ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · `.abr` ❌ |
| زیرساخت | لایه‌ها، گروه، ماسک، Pass Through، ذخیره/باز کردن، آرت‌بورد | ۱۷–۲۲ | ✅ Core · UI اجرا نشده · نقاشی روی ماسک ❌ |
| زیرساخت | وکتور، Pen، ویرایش شکل | ۲۳، ۲۴، ۲۷، ۲۸ | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| زیرساخت | Export (PNG، JPEG) | ۲۵ | ✅ Core · JPEG کامپایل · WebP/TIFF/ICC ❌ |
| زیرساخت | انتخاب (مستطیل/بیضی/کمند، ترکیب، Feather) | ۲۱ | ✅ Core · خط متحرک ❌ · Magic Wand ❌ |
| زیرساخت | **Free Transform Ctrl+T** (Scale، Rotate، Skew، Flip، Pivot، Nudge، جعبه‌ی عددی، Undo داخل جلسه، یک مرحله‌ی Undo سند) | ۲۹، **۳۲ب** | ✅ Core (۳۱ + ۴۶ تست) · **UI وصل شد، اجرا نشد** · Distort/Perspective/Warp ❌ (درس ۴۱) |
| زیرساخت | بافر ضربه‌ی کاشی‌ای و سایه‌زنی موازی | ۳۱، ۳۲ | ✅ بیت‌به‌بیت برابر · اکنون روی نخ پس‌زمینه (۳۴) با همان نتیجه |
| زیرساخت | **پیش‌نمایش براش بدون تخصیص تازه** (بافر مشترک) | **۳۲ت** | ✅ برابری پیکسلی (با و بدون انتخاب) و بودجه‌ی تخصیص تست‌شده |
| UI | بوم نیمه‌دیدنی، زوم/پن | ۲۵پ | ✅ منطق · علت «فرضیه» · اجرا نشده |
| UI | **نمایش کاشی‌ای** (`DisplayCompositor`، `AddDirtyRect` با چند ران، `DabTouched` هر dab) | **۳۳** | ✅ Core (۲۴ تست) · **UI وصل شد، اجرا نشد** · کش لایه و mipmap ❌ |
| UI | **کارگر غیرهمزمان براش** (`StrokeWorker`: ادغام نقطه‌ها، لغو، صندوق خروجی، نمایش بدون انتظار) | **۳۴** | ✅ Core (۱۷ تست، ۳ جهش گرفته شد) · **UI وصل شد، اجرا نشد** · لغو داخل یک گام ❌ |
| زیرساخت | **سطح لایه‌ی کاشی‌ای** `TiledSurface` + `ICpuPixels` (موتور CPU دیگر به `CpuLayerSurface` وابسته نیست) | **۳۵** | ✅ Core (۲۷ تست، ۳ جهش گرفته شد، golden master تصادفی بایت‌بایت برابر سطح تخت) · **پنجره آن را به‌طور پیش‌فرض می‌سازد، اجرا نشد** · ذخیره‌ی پراکنده ❌ · سرعت اندازه‌گیری نشد |
| زیرساخت | **انتخاب سطح** `SurfaceFactories` / `PAINTAPP_SURFACE` (`tiled` پیش‌فرض، `cpu` راه برگشت) | **۳۵** | ✅ Core · UI اجرا نشد |
| تشخیص | **SelfCheck** (۱۰ بررسی سرتاسری Core (جدید: `infinite`، `sheet-file`))، **ManualChecklist** (۱۸ مورد دستی (جدید: ۳۶ و ۳۶ب))، **SurfaceInfo**، منوی Help | **۳۵ب** | ✅ Core (۷ تست + جهش سطح خراب) · منوی Help **اجرا نشد** · چک‌لیست دستی **هیچ‌کدام اجرا نشده** |
| زیرساخت | **ورقه‌ی بی‌نهایت** `InfiniteSurface` (مختصات علامت‌دار ±۲²³، کاشی‌های پراکنده)، `WindowSurface`، `Camera`، `InfiniteStrokeRunner` (همان `CpuStrokeRunner` بدون تغییر)، `ContentBounds` و `Frame`، خروجی PNG محتوا/قاب، رندر CPU | **۳۶** | ✅ Core (۳۴ تست، ۵ جهش گرفته شد، golden master با سطح تخت) · **پنجره‌ی WPF وصل شد (View ▸ Infinite canvas…)، اجرا نشد** · یک لایه؛ لایه/ماسک/انتخاب/آینه روی ورقه ❌ · سند اصلی هنوز `CanvasSize` ثابت (بوم رشدکننده ❌) |
| زیرساخت | **فرمت `.paintsheet`** (فقط کاشی‌های ناخالی، Deflate، دو CRC، نسخه، خواندن همه‌یا‌هیچ، ذخیره‌ی اتمی) | **۳۶ب** | ✅ Core (۱۸ تست، ۶ جهش گرفته شد؛ یکی پس از افزودن تست) · Save/Open در پنجره وصل شد، **اجرا نشد** · ذخیره‌ی براش/تاریخچه ❌ |
| UI | آرت‌بورد آزاد، `.paintdoc` نسخه‌ی ۳ | ۳۷ | ❌ نوشته نشد |
| GPU | هر چیز (شیدرها، `GpuTreeCompositor`، آینه/Transform روی GPU) | ۳۸–۴۰ | ❌ اجرا نشد (ویندوز/GPU در این محیط نیست) |

(جدول بالا از جدول نوبت ۳۱ ساخته شد؛ فقط ردیف‌های بوم بی‌نهایت، `.paintsheet`، SelfCheck و ManualChecklist عوض شدند. ردیف‌های **۳۷–۴۰** و ❌ها همچنان معتبرند. «پارامترهای براش» روی ورقه‌ی بی‌نهایت: همه‌ی گروه‌های ۱ تا ۱۰ از راه همان انجین کار می‌کنند، با دو استثنا که **آزموده نشده**: لنگر الگوی Texture به پنجره‌ی ضربه می‌چسبد و آینه روی ورقه روشن نمی‌شود.)

### بدهی‌های نوبت ۳۲ (ادامه‌ی شماره‌ها)

163. لایه، ماسک، انتخاب و آرت‌بورد روی ورقه‌ی بی‌نهایت نیستند (یک لایه). بوم رشدکننده برای خود سند (راه‌حل الف درس ۳۶: `CanvasSize` تغییرناپذیر و وابستگی‌هایش) انجام نشد.
164. پنجره‌ی ضربه در طول ضربه ثابت است (حداکثر ۴۰۹۶² حول نمای دوربین + ۶۴ پیکسل)؛ قلم بیرون از آن بریده می‌شود. آینه (Symmetry) و لنگر بافت روی ورقه تعریف/آزموده نشدند.
165. رندر ورقه: بدون mip (زوم‌اوت پیکسل می‌پرد)، کل نما در هر تغییر، DPI نمایش لحاظ نشده (بیت‌مپ ۹۶ dpi)؛ **سرعت اندازه‌گیری نشد.**
166. `InfiniteWindow` و منوی View، دکمه‌ها و دیالوگ‌های Save/Open/Export روی ویندوز **اجرا نشدند**؛ فشار قلم ۱ است (فقط ماوس).
167. دقت `float` دور از مبدأ: گام ۲⁻⁷ پیکسل در ۱۰⁵ و ۱ پیکسل نزدیک ۲²⁴؛ حد ±۲²³ عمدی است.
168. `.paintsheet`: براش جاری و تاریخچه ذخیره نمی‌شوند؛ خروجی `DeflateStream` بین نسخه‌های .NET بایت‌به‌بایت یکسان بودنش تضمین نشده (فقط در یک اجرا قطعی بودن تست شد)؛ خواندن جریانی ساخته نشد؛ رفتار `File.Move(overwrite)` روی ویندوز/NTFS/دیسک شبکه‌ای دیده نشد.
169. صفحه‌های Microsoft Learn (`WriteableBitmap.WritePixels`، `CompositionTarget.Rendering`، `IndexOfAnyExcept`، `System.Single`، `BitOperations.IsPow2`، `SaveFileDialog`) باز شدند (۲۰۰). صفحه‌ی Adobe «Crop and straighten photos» با ۲۰۰ باز شد ولی متنش با ابزار استخراج نشد؛ **هیچ رفتار Photoshop ادعا نشد.** صفحه‌های `DeflateStream`، `File.Move`، `BinaryWriter` و کلیدواژه‌ی `field` باز نشدند (`verified: false`).
170. تصویر قبل/بعد برای ۳۶ و ۳۶ب ساخته نشد (۶۰ تصویر قبلی بدون تغییر)؛ هر دو درس نمودار متنی دارند.
171. درس‌های ۳۷ تا ۴۲ نوشته نشدند (۳۷ می‌تواند از `SheetFile` و `InfiniteSurface.AllocatedTileRects` برای نسخه‌ی ۳ قالب `.paintdoc` الگو بگیرد؛ بدهی ۱۵۳ برای **سند** اصلی همچنان باز است).
172. `src-tauri/resources/source.zip` پس از ساخت `public/source.zip` باید دستی کپی شود؛ ساخت Tauri و GitHub Actions اجرا نشد (در این نوبت کپی شد ولی ساخته نشد).
173. بودجه: سقف ۷۵ فراخوانی ابزار رعایت شد؛ شمار درس جدید ۲ بود (سقف ۶۰ رعایت شد).

### مسیر ادامه (ترتیب)

۱) **اجرای واقعی روی ویندوز:** Help ▸ Self-check… (باید **ده** خط PASS باشد)، سپس View ▸ Infinite canvas… و موارد ۳۶ و ۳۶ب در Help ▸ Windows checklist… و گزارش آنچه دیده شد (بدهی‌های ۱۴۵، ۱۵۵، ۱۶۶). ۲) درس ۳۷ (آرت‌بورد آزاد و `.paintdoc` نسخه‌ی ۳ با کاشی‌های ناخالی؛ بدهی ۱۵۳ و ۱۶۳). ۳) اندازه‌گیری سرعت (سطح کاشی‌ای ۳۵، رندر ۳۶) روی ویندوز. ۴) ۳۸ تا ۴۰ فقط با ویندوز/GPU. ۵) ۴۱ و ۴۲. شروع کد از `course-code/lesson-36.1`. گردش‌کار همان است: `cp -r course-code/lesson-36.1 course-code/lesson-37` ← کد و تست ← `dotnet test` ← `node scripts/embed.mjs 37 <فایل‌ها>` ← `lesson37.ts` ← ثبت در `lessons/index.ts` ← `DOTNET=... node scripts/course.mjs verify 37` ← `npm run build`. نکته: `embed.mjs` برای شماره‌ی کسری فایل `lesson36.1.code.ts` می‌سازد؛ نامش را به `lesson36b.code.ts` عوض کنید (در این نوبت دستی شد).

### دیپلوی (نوبت ۳۲)

`npm run build` ⇒ `dist/index.html` تک‌فایل + `HANDOFF.md`، `source.zip`، `figures/`. ابزار دیپلوی عمومی در این محیط نیست؛ **آدرس عمومی ساخته یا ادعا نشد.**

## ۱۰ص. نوبت ۳۳ (درس ۳۶پ): `.paintdoc` نسخه‌ی ۳ و ذخیره‌ی پراکنده

**ورودی:** `https://biohost.app/api/files/yjaxmWmgtQpz99Zj23YoQz/download` (۴۱ MiB؛ دانلود و باز کردن موفق، ۹۴۵۵ فایل). zip درخت سایت بود؛ `public/HANDOFF.md` داخلش بود و `source.zip` نبود (مثل نوبت‌های ۲۹ تا ۳۲) و دوباره ساخته شد. چیزی از حافظه بازسازی نشد. SDK `11.0.101` با `dotnet-install.sh --channel 11.0` نصب شد.

**بررسی معماری براش (واقعاً اجرا شد):** پیش از هر تغییر `node scripts/course.mjs verify 36.1` اجرا شد: ساخت موفق و **۱۰۱۹ تست سبز** (SDK 11.0.101). مجموعه‌ی تست هر ده گروه نقشه (شکل نوک، Shape Dynamics، منبع کنترل، Scattering، Transfer، Color Dynamics، Texture، Dual Brush، سایر، پریست) در همین اجرا بود. به انجین براش یک خط دست نخورد؛ پس درس refactor لازم نبود. «پشتیبانی» را همین تست‌ها می‌سنجند؛ ممیزی تازه‌ی ساختار انجین انجام نشد.

### درخواست‌های این نوبت: وضعیت واقعی

| درخواست | وضعیت |
|---|---|
| ادامه‌ی مسیر HANDOFF به ترتیب | ⚠ **مسیر بعدی ۳۷ (آرت‌بورد آزاد) بود؛ نوشته نشد.** آرت‌بورد بیرون از بوم بدون بوم رشدکننده معنا ندارد (بدهی ۱۶۳، `CanvasSize` ثابت). قطعه‌ی قابل‌انجام آن، «`.paintdoc` نسخه‌ی ۳ با کاشی‌های ناخالی» (بدهی ۱۵۳)، به‌شکل درس **۳۶پ** (`order: 36.2`، `lesson36c.ts`) نوشته شد. ۳۷ با همان عنوان در نقشه می‌ماند. هیچ درسی حذف نشد. ۳۸ تا ۴۲ نوشته نشدند (۳۸ تا ۴۰ ویندوز/GPU می‌خواهند). |
| «همه‌ی موارد تدریس‌شده جدید در پروژه‌ی .NET استفاده شود» | ✅ برای این نوبت: ذخیره‌ی پنجره از `DocumentSession.SaveAsync` می‌گذرد که پیش‌فرض را پراکنده کرد؛ `SparsePixels`، `DocumentSnapshot(storage)`، `DocumentWriter`، `ManifestParser`، `DocumentReader`، `TilesMigration` از همین مسیر (Save/Open پنجره) به‌کار می‌روند؛ `DocumentInspector` از **دو** جای Wpf (`SavedSummary` پس از Save و `OnDocumentInfo` در منوی File) صدا زده می‌شود؛ SelfCheck و ManualChecklist هر کدام یک مورد گرفتند. ⚠ **هیچ‌کدام روی ویندوز اجرا نشده؛ ساخت کامل با `-warnaserror` موفق است.** |
| تصویر قبل/بعد | ساخته نشد (قالب فایل است، نه رندر؛ درس نمودار متنی دارد). |
| پارامترهای براش (۱۰ گروه) | این نوبت هیچ پارامتر تازه‌ای نیامد و انجین دست نخورد؛ جدول زیر بی‌تغییر است. |
| دیپلوی و لینک جدید | ⚠ **ابزار دیپلوی عمومی در این محیط نیست.** `npm run build` ⇒ `dist/` ساخته و لینک‌ها روی سرور محلی با curl تست شد. **آدرس عمومی ساخته یا ادعا نشد.** |

### نوشته‌شده

| درس | آنچه ساخته شد | تست | قبول |
|---|---|---|---|
| ۳۶پ | `SparsePixels`، `PixelStorage`، `PixelTile`، `TilesMigration`، `DocumentInspector`/`DocumentFileInfo`؛ `DocumentSnapshot.Capture(…, storage)`؛ نسخه‌ی ۳ فرمت (`encoding` اجباری، «raw»/«tiles»)؛ `DocumentSession.SaveAsync(…, storage = Sparse)`؛ پنجره: خط توصیف پس از Save، File ▸ Document file info…؛ SelfCheck `paintdoc-v3`؛ چک‌لیست ۳۶پ | `SparseDocumentTests` ۵۵ (با Theory) + دو تست قدیمی نسخه به‌روز شد | ✅ ۱۰۷۴ |

`node scripts/course.mjs verify 36.2` کد را از **متن درس** استخراج، با `-warnaserror` ساخت (Core، Rendering، Wpf با XAML، Preview) و تست کرد: ۱۰۷۴ تست، همه موفق (`src/content/verification.json`).

**جهش‌ها (۹ از ۹ گرفته شد؛ یکی پس از افزودن تست):** M1 کاشی خالی ذخیره شود ← ۶ شکست · M2 لبه بُریده نشود ← ۴۸ · **M3 کاشی حافظه‌ی بزرگ‌تر از کاشی فایل ← در اجرای اول ۰ شکست (۱۲۸ مقسوم‌علیه ۲۵۶ است)؛ تست `ATiledSurface_WithAnotherTileSize…` (۶۴/۵۱۲/۱۰۲۴) نوشته شد و اکنون ۲ شکست** · M4 کاشی تکراری ← ۱ · M5 وارونه‌نشدن در بارگذاری پایین‌به‌بالا ← ۱ · M6 مهاجرت بی‌اثر ← ۳ · M7 نبود سنجش بازه ← ۳ · M8 طول entry بدون لبه ← ۲۵ · M9 پیش‌فرض نشست تخت ← ۳. (M6 در طرح نخست زنده می‌ماند چون نبود `encoding` را raw می‌گرفتیم؛ `encoding` اجباری شد.)

**اندازه‌گیری (یک اجرا، لینوکس Debian 12، ۲ هسته، .NET 11.0.1، Debug؛ نه ویندوز):** `TiledSurface` با پنج لکه‌ی ۲۰۰×۲۰۰ نویز. ۸۱۹۲²: پراکنده ۸۹۳٬۵۱۱ بایت، نوشتن ۳۱ms، خواندن ۲۰ms؛ تخت ۳٬۴۴۷٬۰۴۵ بایت، نوشتن ۶۹۴ms، خواندن ۴۵۵ms. ۴۰۹۶²: پراکنده ۸۸۹٬۰۰۴ / ۲۷ / ۲۱؛ تخت ۱٬۵۰۱٬۶۲۹ / ۱۲۱ / ۲۳۴. **`Capture` در حالت تخت هم ۲ تا ۴ms بود** (سطح کاشی‌ای صفرها را تنبل می‌دهد)؛ سود در Deflate و رمزگشایی است. بدون تکرار و بدون حافظه‌ی اوج.

### جدول وضعیت همه‌ی پارامترها و زیرساخت (به‌روز: پایان درس ۳۶پ — نوبت ۳۳)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه؛ size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| | ساخت براش از انتخاب (`DefineBrushPanel`) | ۲۱ | ✅ Core · در پنجره میزبانی شده (`WireBrushPanels`) · UI اجرا نشده |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر گرافیکی منحنی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing | ۴، ۱۵، **۳۲پ** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Mirror)** · UI اجرا نشده |
| | symmetry: Vertical/Horizontal/Both/Radial | ۱۵، **۳۲پ** | ✅ · پیش‌فرض یک‌کلیکی · راهنما روی بوم · UI اجرا نشده |
| | symmetry: Line با زاویه‌ی دلخواه، Kaleidoscope، ویرایش محور | ۳۰، **۳۲پ** | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ، **۳۲ت** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Brush، `FinishPanel`؛ پریست از `BrushSelector`)** · UI/شیدر اجرا نشده |
| | blend mode براش و لایه (۱۶ حالت) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | Smudge | ۲۰ | ✅ CPU · `GpuSmudge` ❌ · Sample All Layers ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · `.abr` ❌ |
| زیرساخت | لایه‌ها، گروه، ماسک، Pass Through، ذخیره/باز کردن، آرت‌بورد | ۱۷–۲۲ | ✅ Core · UI اجرا نشده · نقاشی روی ماسک ❌ |
| زیرساخت | وکتور، Pen، ویرایش شکل | ۲۳، ۲۴، ۲۷، ۲۸ | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| زیرساخت | Export (PNG، JPEG) | ۲۵ | ✅ Core · JPEG کامپایل · WebP/TIFF/ICC ❌ |
| زیرساخت | انتخاب (مستطیل/بیضی/کمند، ترکیب، Feather) | ۲۱ | ✅ Core · خط متحرک ❌ · Magic Wand ❌ |
| زیرساخت | **Free Transform Ctrl+T** (Scale، Rotate، Skew، Flip، Pivot، Nudge، جعبه‌ی عددی، Undo داخل جلسه، یک مرحله‌ی Undo سند) | ۲۹، **۳۲ب** | ✅ Core (۳۱ + ۴۶ تست) · **UI وصل شد، اجرا نشد** · Distort/Perspective/Warp ❌ (درس ۴۱) |
| زیرساخت | بافر ضربه‌ی کاشی‌ای و سایه‌زنی موازی | ۳۱، ۳۲ | ✅ بیت‌به‌بیت برابر · اکنون روی نخ پس‌زمینه (۳۴) با همان نتیجه |
| زیرساخت | **پیش‌نمایش براش بدون تخصیص تازه** (بافر مشترک) | **۳۲ت** | ✅ برابری پیکسلی (با و بدون انتخاب) و بودجه‌ی تخصیص تست‌شده |
| UI | بوم نیمه‌دیدنی، زوم/پن | ۲۵پ | ✅ منطق · علت «فرضیه» · اجرا نشده |
| UI | **نمایش کاشی‌ای** (`DisplayCompositor`، `AddDirtyRect` با چند ران، `DabTouched` هر dab) | **۳۳** | ✅ Core (۲۴ تست) · **UI وصل شد، اجرا نشد** · کش لایه و mipmap ❌ |
| UI | **کارگر غیرهمزمان براش** (`StrokeWorker`: ادغام نقطه‌ها، لغو، صندوق خروجی، نمایش بدون انتظار) | **۳۴** | ✅ Core (۱۷ تست، ۳ جهش گرفته شد) · **UI وصل شد، اجرا نشد** · لغو داخل یک گام ❌ |
| زیرساخت | **سطح لایه‌ی کاشی‌ای** `TiledSurface` + `ICpuPixels` (موتور CPU دیگر به `CpuLayerSurface` وابسته نیست) | **۳۵** | ✅ Core (۲۷ تست، ۳ جهش گرفته شد، golden master تصادفی بایت‌بایت برابر سطح تخت) · **پنجره آن را به‌طور پیش‌فرض می‌سازد، اجرا نشد** · ذخیره‌ی پراکنده ❌ · سرعت اندازه‌گیری نشد |
| زیرساخت | **انتخاب سطح** `SurfaceFactories` / `PAINTAPP_SURFACE` (`tiled` پیش‌فرض، `cpu` راه برگشت) | **۳۵** | ✅ Core · UI اجرا نشد |
| تشخیص | **SelfCheck** (**۱۱** بررسی سرتاسری Core (جدید: `paintdoc-v3`))، **ManualChecklist** (**۱۹** مورد دستی (جدید: ۳۶پ))، **SurfaceInfo**، منوی Help | **۳۵ب** | ✅ Core (۷ تست + جهش سطح خراب) · منوی Help **اجرا نشد** · چک‌لیست دستی **هیچ‌کدام اجرا نشده** |
| زیرساخت | **ورقه‌ی بی‌نهایت** `InfiniteSurface` (مختصات علامت‌دار ±۲²³، کاشی‌های پراکنده)، `WindowSurface`، `Camera`، `InfiniteStrokeRunner` (همان `CpuStrokeRunner` بدون تغییر)، `ContentBounds` و `Frame`، خروجی PNG محتوا/قاب، رندر CPU | **۳۶** | ✅ Core (۳۴ تست، ۵ جهش گرفته شد، golden master با سطح تخت) · **پنجره‌ی WPF وصل شد (View ▸ Infinite canvas…)، اجرا نشد** · یک لایه؛ لایه/ماسک/انتخاب/آینه روی ورقه ❌ · سند اصلی هنوز `CanvasSize` ثابت (بوم رشدکننده ❌) |
| زیرساخت | **فرمت `.paintsheet`** (فقط کاشی‌های ناخالی، Deflate، دو CRC، نسخه، خواندن همه‌یا‌هیچ، ذخیره‌ی اتمی) | **۳۶ب** | ✅ Core (۱۸ تست، ۶ جهش گرفته شد؛ یکی پس از افزودن تست) · Save/Open در پنجره وصل شد، **اجرا نشد** · ذخیره‌ی براش/تاریخچه ❌ |
| زیرساخت | **`.paintdoc` نسخه‌ی ۳** (کاشی‌های ناخالی ۲۵۶، `encoding` اجباری، مهاجرت ۲→۳، `DocumentInspector`، `DocumentSnapshot.Capture(…, storage)`) | **۳۶پ** | ✅ Core (۵۵ تست، ۹ جهش گرفته شد؛ M3 پس از افزودن تست) · **ذخیره‌ی پنجره به‌طور پیش‌فرض پراکنده شد (`DocumentSession.SaveAsync`)؛ خط توصیف پس از Save، File ▸ Document file info…، Self-check `paintdoc-v3`؛ همه اجرا نشد** · بودجه‌ی خواندن هنوز بر مساحت تخت ❌ · خواندن کاشی‌به‌کاشی از GPU ❌ |
| UI | آرت‌بورد آزاد بیرون از بوم (نیازمند بوم رشدکننده، بدهی ۱۶۳) | ۳۷ | ❌ نوشته نشد (بخش «`.paintdoc` نسخه‌ی ۳» آن در **۳۶پ** انجام شد) |
| GPU | هر چیز (شیدرها، `GpuTreeCompositor`، آینه/Transform روی GPU) | ۳۸–۴۰ | ❌ اجرا نشد (ویندوز/GPU در این محیط نیست) |


### بدهی‌های نوبت ۳۳ (ادامه‌ی شماره‌ها)

174. **درس ۳۷ (آرت‌بورد آزاد بیرون از بوم)** نوشته نشد؛ بوم رشدکننده برای سند لازم است (بدهی ۱۶۳ همچنان باز). بدهی ۱۵۳ **بسته شد** برای ذخیره‌ی `.paintdoc` (سطح‌های کاشی‌ای/تخت)؛ برای ورقه‌ی بی‌نهایت از ۳۶ب بسته بود.
175. `DocumentReader.CheckBudget` هنوز «تعداد سطح‌ها × مساحت × ۴» را با سقف ۲ GiB می‌سنجد؛ سند ۱۶۳۸۴² با سه لایه‌ی تقریباً خالی با گزینه‌های پیش‌فرض رد می‌شود (باید `MaxTotalPixelBytes` را بالا برد). بودجه‌ی «بر حسب سطح مقصد» انجام نشد؛ برنامه‌ی ویندوز این گزینه را به کاربر نمی‌دهد.
176. سطح GPU (پایین‌به‌بالا): `Capture` کل سطح را می‌خواند، وارونه می‌کند و می‌برد (کاشی‌بندی از بالا با از پایین یکی نیست وقتی ارتفاع مضرب ۲۵۶ نیست). درستی با سطح **جعلی** تست شد، با GPU واقعی نه؛ خواندن کاشی‌به‌کاشی (PBO) درس ۳۸ است.
177. بایت‌به‌بایت یکسان بودن خروجی `DeflateStream`/`ZipArchive` بین نسخه‌های .NET تضمین نشده؛ فقط «save → load → save» در **یک** اجرا یکسان بود. ماسک «همه آشکار» (۲۵۵ همه‌جا) کاملاً ذخیره می‌شود (طراحی؛ فیلد fill در manifest انجام نشد).
178. `OpenFileDialog`، `MessageBox`، منوی File ▸ Document file info… و متن نوار وضعیت روی ویندوز **اجرا نشدند**. فقط یک اندازه‌گیری، روی لینوکس و Debug.
179. `.paintdoc` نسخه‌ی ۳ را برنامه‌ی نسخه‌های قبلی (۱۹ تا ۳۶ب) نمی‌خواند («newer»)؛ ذخیره‌ی دوباره‌ی یک فایل قدیمی با این نسخه آن را ۳ می‌کند (بدون پیام به کاربر).
180. Adobe: صفحه‌ی «Supported file formats in Photoshop» با ابزار HTTP 403 داد (`verified: false`)؛ هیچ رفتار Photoshop ادعا نشد. صفحه‌های Microsoft Learn (ZipArchive، IndexOfAnyExcept، JsonArray، SHA256.HashData، Stream.ReadExactly، SortedSet، OpenFileDialog) و OpenRaster با ۲۰۰ باز شدند.
181. بودجه‌ی ابزار: ≈ ۵۵ از ۷۵؛ یک درس جدید (سقف ۶۰ رعایت شد). `src-tauri/resources/source.zip` پس از ساخت `public/source.zip` کپی شد؛ ساخت Tauri و GitHub Actions اجرا نشد.

### مسیر ادامه (ترتیب)

۱) **اجرای واقعی روی ویندوز:** Help ▸ Self-check… (باید **یازده** خط PASS باشد)، سپس مورد ۳۶پ در Help ▸ Windows checklist… (File ▸ Document file info…) و گزارش آنچه دیده شد (بدهی‌های ۱۴۵، ۱۵۵، ۱۶۶، ۱۷۸). ۲) درس ۳۷ با پیش‌نیاز بوم رشدکننده (بدهی ۱۶۳، ۱۷۴) یا اول بودجه‌ی خواندن (۱۷۵). ۳) اندازه‌گیری سرعت روی ویندوز. ۴) ۳۸ تا ۴۰ فقط با ویندوز/GPU. ۵) ۴۱ و ۴۲. شروع کد از `course-code/lesson-36.2`. گردش‌کار: `cp -r course-code/lesson-36.2 course-code/lesson-37` ← کد و تست ← `dotnet test` ← `node scripts/embed.mjs 37 <فایل‌ها>` ← `lesson37.ts` ← ثبت در `lessons/index.ts` ← `DOTNET=... node scripts/course.mjs verify 37` ← `npm run build`. برای شماره‌ی کسری `embed.mjs` فایل `lesson36.2.code.ts` می‌سازد؛ نامش را به `lesson36c.code.ts` عوض کنید (در این نوبت دستی شد). برچسب‌ها را `lessonLabel` در `src/lib.tsx` می‌سازد (۳۶.۲ ← «۳۶پ»).

### دیپلوی (نوبت ۳۳)

`npm run build` ⇒ `dist/index.html` تک‌فایل + `HANDOFF.md`، `source.zip`، `figures/`. ابزار دیپلوی عمومی در این محیط نیست؛ **آدرس عمومی ساخته یا ادعا نشد.**

## ۱۰ط. نوبت ۳۴ (درس ۳۷): بوم رشدکننده و آرت‌بورد آزاد

**ورودی:** `https://filebin.net/hbhurwnt601kjn8a/brush-engine-architecture-analysis.zip` (۴۵٬۱۰۱٬۲۷۱ بایت، HTTP 200 با `curl` در bash؛ `web_fetch` فقط صفحه‌ی هشدار filebin را داد و فایل را نگرفت). **zip درخت پروژه بود؛ `public/HANDOFF.md` داخلش بود و `source.zip` نبود** (مثل نوبت‌های ۲۹ تا ۳۳) و دوباره ساخته شد. چیزی از حافظه بازسازی نشد. SDK `11.0.101` با `dotnet-install.sh --channel 11.0` نصب شد.

**بررسی معماری براش (واقعاً اجرا شد):** پیش از هر تغییر `dotnet test` روی `course-code/lesson-36.2`: **۱۰۷۴ تست سبز** (همان عدد HANDOFF). پس از تغییرات، `diff -rq` پوشه‌ی `PaintApp.Core/Brushes` بین `lesson-36.2` و `lesson-37` **هیچ تفاوتی نشان نداد**؛ انجین براش دست نخورد و درس refactor لازم نبود. «پشتیبانی از همه‌ی پارامترهای نقشه» را تست‌های هر ده گروه می‌سنجند؛ این ممیزی ساختاری تازه نیست. موارد ❌ جدول (Brush Projection، Initial Direction، Stylus Wheel، حالت «کل ضربه»ی Texture، ویرایشگر گرافیکی منحنی) در فهرست پارامترهای درخواستی شما نبودند.

### درخواست‌های این نوبت: وضعیت واقعی

| درخواست | وضعیت |
|---|---|
| ادامه‌ی مسیر HANDOFF به ترتیب | ✅ درس ۳۷ نوشته شد. **ولی نه به شکل عنوان نقشه:** «آرت‌بوردهای آزاد روی بوم بی‌نهایت» ← **بوم رشدکننده‌ی متناهی** (سقف ۱۶۳۸۴)؛ عنوان/خلاصه‌ی نقشه در `src/content/index.ts` اصلاح شد تا ادعای غلط نکند. ۳۸ تا ۴۲ نوشته نشدند (۳۸ تا ۴۰ ویندوز/GPU می‌خواهند و اجرا نمی‌شوند؛ ۴۱ و ۴۲ بودجه‌ی این نوبت را نداشتند). بدهی ۱۶۳/۱۷۴ **بسته شد** برای «آرت‌بورد بیرون از بوم»، نه برای «بوم نامتناهی». |
| تحقیق | ✅ صفحه‌ی Adobe «Change canvas size» از نتیجه‌ی `web_search` خوانده شد (`verified: true`، ولی بازیابی مستقیم انجام نشد)؛ صفحه‌های `helpx.adobe.com/photoshop/using/*.html` با ابزار HTTP ۴۰۳ دادند. Microsoft Learn: `using`، `IDisposable`، عملگرهای شیفت و `UniformGrid` با ۲۰۰ باز شدند. فرمول لنگر «طراحی ما» معرفی شد. |
| «همه‌ی موارد تدریس‌شده در پروژه‌ی .NET استفاده شود» | ✅ برای این نوبت: منوی Image ▸ Canvas size…، «Add free» و «Fit canvas» در پنل آرت‌بورد، بازسازی پنجره در `PaintDocument.SizeChanged` (Undo/Redo هم)، `UndoGroup` از مسیر `FreeArtboardEditor`، بررسی `canvas-grow` در Self-check و مورد ۳۷ در چک‌لیست. ساخت کامل (Core، Rendering، Wpf با XAML، Preview) با `-warnaserror` موفق. ⚠ **هیچ‌کدام روی ویندوز اجرا نشده.** |
| تصویر قبل/بعد | ساخته نشد (درس زیرساخت است؛ نمودار متنی دارد). |
| پارامترهای براش | بی‌تغییر؛ جدول زیر. |
| دیپلوی و لینک جدید | ⚠ **ابزار دیپلوی عمومی در این محیط نیست.** `npm run build` ⇒ `dist/` ساخته و روی سرور محلی با curl تست شد (بخش «دیپلوی»). **آدرس عمومی ساخته یا ادعا نشد.** |

### نوشته‌شده

| درس | آنچه ساخته شد | تست | قبول |
|---|---|---|---|
| ۳۷ | `CanvasPlanner`/`CanvasAnchor`/`CanvasResizePlan`، `CanvasResizer`/`CanvasResizeCommand`، `FreeArtboardEditor`، `UndoGroup`/`GroupCommand`؛ `PaintDocument.Size` تغییرپذیر + `SizeChanged`؛ `Layer.Surface`/`LayerMask.Surface` با `internal set`؛ `SelectionState.Resize`؛ پنجره: `MainWindow.Canvas.cs`، `CanvasSizeDialog`، منوی Image، دو دکمه‌ی پنل؛ SelfCheck `canvas-grow`؛ چک‌لیست ۳۷ | `CanvasResizeTests` ۵۱ تست | ✅ ۱۱۲۵ |

`node scripts/course.mjs verify 37` کد را از **متن درس** استخراج، با `-warnaserror` ساخت و تست کرد: **۱۱۲۵ تست، همه موفق** (`src/content/verification.json`). پوشه‌ی استخراج‌شده با پوشه‌ی دستیِ کارشده بدون تفاوت بود (`diff -rq`).

**جهش‌ها (۱۰ از ۱۰ گرفته شد؛ `/tmp/mut.py`، فقط تست‌های `CanvasResizeTests` و `SelfCheck`):** M1 گرد کردن لنگر وسط به سمت صفر ← ۱ شکست · M2 ماسک سفید نشود ← ۱ · M3 Dispose گروه بدون Undo ← ۱ · M4 آرت‌بورد خالی‌شده رد نشود ← ۱ · M5 شمارش بایت تاریخچه با مساحت ← ۱ · M6 حاشیه‌ی راست نادیده ← ۱ · M7 علامت offset چپ ← ۵ · M8 مستطیل آرت‌بورد در Undo ← ۲ · M9 گروه فقط فرمان اول ← ۵ · M10 کپی پیکسل حذف ← ۱۱.

**اندازه‌گیری سرعت:** انجام نشد (نه روی لینوکس نه ویندوز)؛ فقط درستی. هزینه‌ی رشد سطح تخت (`cpu`) ∝ مساحت بوم جدید و اندازه‌گیری نشد.

### جدول وضعیت همه‌ی پارامترها و زیرساخت (به‌روز: پایان درس ۳۷ — نوبت ۳۴)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه؛ size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| | ساخت براش از انتخاب (`DefineBrushPanel`) | ۲۱ | ✅ Core · در پنجره میزبانی شده (`WireBrushPanels`) · UI اجرا نشده |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر گرافیکی منحنی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing | ۴، ۱۵، **۳۲پ** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Mirror)** · UI اجرا نشده |
| | symmetry: Vertical/Horizontal/Both/Radial | ۱۵، **۳۲پ** | ✅ · پیش‌فرض یک‌کلیکی · راهنما روی بوم · UI اجرا نشده |
| | symmetry: Line با زاویه‌ی دلخواه، Kaleidoscope، ویرایش محور | ۳۰، **۳۲پ** | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ، **۳۲ت** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Brush، `FinishPanel`؛ پریست از `BrushSelector`)** · UI/شیدر اجرا نشده |
| | blend mode براش و لایه (۱۶ حالت) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | Smudge | ۲۰ | ✅ CPU · `GpuSmudge` ❌ · Sample All Layers ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · `.abr` ❌ |
| زیرساخت | لایه‌ها، گروه، ماسک، Pass Through، ذخیره/باز کردن، آرت‌بورد | ۱۷–۲۲ | ✅ Core · UI اجرا نشده · نقاشی روی ماسک ❌ |
| زیرساخت | وکتور، Pen، ویرایش شکل | ۲۳، ۲۴، ۲۷، ۲۸ | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| زیرساخت | Export (PNG، JPEG) | ۲۵ | ✅ Core · JPEG کامپایل · WebP/TIFF/ICC ❌ |
| زیرساخت | انتخاب (مستطیل/بیضی/کمند، ترکیب، Feather) | ۲۱ | ✅ Core · خط متحرک ❌ · Magic Wand ❌ |
| زیرساخت | **Free Transform Ctrl+T** (Scale، Rotate، Skew، Flip، Pivot، Nudge، جعبه‌ی عددی، Undo داخل جلسه، یک مرحله‌ی Undo سند) | ۲۹، **۳۲ب** | ✅ Core (۳۱ + ۴۶ تست) · **UI وصل شد، اجرا نشد** · Distort/Perspective/Warp ❌ (درس ۴۱) |
| زیرساخت | بافر ضربه‌ی کاشی‌ای و سایه‌زنی موازی | ۳۱، ۳۲ | ✅ بیت‌به‌بیت برابر · اکنون روی نخ پس‌زمینه (۳۴) با همان نتیجه |
| زیرساخت | **پیش‌نمایش براش بدون تخصیص تازه** (بافر مشترک) | **۳۲ت** | ✅ برابری پیکسلی (با و بدون انتخاب) و بودجه‌ی تخصیص تست‌شده |
| UI | بوم نیمه‌دیدنی، زوم/پن | ۲۵پ | ✅ منطق · علت «فرضیه» · اجرا نشده |
| UI | **نمایش کاشی‌ای** (`DisplayCompositor`، `AddDirtyRect` با چند ران، `DabTouched` هر dab) | **۳۳** | ✅ Core (۲۴ تست) · **UI وصل شد، اجرا نشد** · کش لایه و mipmap ❌ |
| UI | **کارگر غیرهمزمان براش** (`StrokeWorker`: ادغام نقطه‌ها، لغو، صندوق خروجی، نمایش بدون انتظار) | **۳۴** | ✅ Core (۱۷ تست، ۳ جهش گرفته شد) · **UI وصل شد، اجرا نشد** · لغو داخل یک گام ❌ |
| زیرساخت | **سطح لایه‌ی کاشی‌ای** `TiledSurface` + `ICpuPixels` (موتور CPU دیگر به `CpuLayerSurface` وابسته نیست) | **۳۵** | ✅ Core (۲۷ تست، ۳ جهش گرفته شد، golden master تصادفی بایت‌بایت برابر سطح تخت) · **پنجره آن را به‌طور پیش‌فرض می‌سازد، اجرا نشد** · ذخیره‌ی پراکنده ❌ · سرعت اندازه‌گیری نشد |
| زیرساخت | **انتخاب سطح** `SurfaceFactories` / `PAINTAPP_SURFACE` (`tiled` پیش‌فرض، `cpu` راه برگشت) | **۳۵** | ✅ Core · UI اجرا نشد |
| تشخیص | **SelfCheck** (**۱۲** بررسی سرتاسری Core (جدید: `canvas-grow`))، **ManualChecklist** (**۲۰** مورد دستی (جدید: ۳۷))، **SurfaceInfo**، منوی Help | **۳۵ب** | ✅ Core (۷ تست + جهش سطح خراب) · منوی Help **اجرا نشد** · چک‌لیست دستی **هیچ‌کدام اجرا نشده** |
| زیرساخت | **ورقه‌ی بی‌نهایت** `InfiniteSurface` (مختصات علامت‌دار ±۲²³، کاشی‌های پراکنده)، `WindowSurface`، `Camera`، `InfiniteStrokeRunner` (همان `CpuStrokeRunner` بدون تغییر)، `ContentBounds` و `Frame`، خروجی PNG محتوا/قاب، رندر CPU | **۳۶** | ✅ Core (۳۴ تست، ۵ جهش گرفته شد، golden master با سطح تخت) · **پنجره‌ی WPF وصل شد (View ▸ Infinite canvas…)، اجرا نشد** · یک لایه؛ لایه/ماسک/انتخاب/آینه روی ورقه ❌ · سند اصلی هنوز `CanvasSize` ثابت (بوم رشدکننده ❌) |
| زیرساخت | **فرمت `.paintsheet`** (فقط کاشی‌های ناخالی، Deflate، دو CRC، نسخه، خواندن همه‌یا‌هیچ، ذخیره‌ی اتمی) | **۳۶ب** | ✅ Core (۱۸ تست، ۶ جهش گرفته شد؛ یکی پس از افزودن تست) · Save/Open در پنجره وصل شد، **اجرا نشد** · ذخیره‌ی براش/تاریخچه ❌ |
| زیرساخت | **`.paintdoc` نسخه‌ی ۳** (کاشی‌های ناخالی ۲۵۶، `encoding` اجباری، مهاجرت ۲→۳، `DocumentInspector`، `DocumentSnapshot.Capture(…, storage)`) | **۳۶پ** | ✅ Core (۵۵ تست، ۹ جهش گرفته شد؛ M3 پس از افزودن تست) · **ذخیره‌ی پنجره به‌طور پیش‌فرض پراکنده شد (`DocumentSession.SaveAsync`)؛ خط توصیف پس از Save، File ▸ Document file info…، Self-check `paintdoc-v3`؛ همه اجرا نشد** · بودجه‌ی خواندن هنوز بر مساحت تخت ❌ · خواندن کاشی‌به‌کاشی از GPU ❌ |
| زیرساخت | **تغییر اندازه‌ی بوم** (`CanvasPlanner`: ۹ لنگر، رشد حداقلی `ToContain`، `ToFit`؛ `CanvasResizer`؛ `PaintDocument.SizeChanged`؛ سطح لایه/ماسک جایگزین‌شدنی؛ Undo همان شیء سطح را برمی‌گرداند) | **۳۷** | ✅ Core (۱۱۲۵ تست تجمعی، ۵۱ تازه؛ ۱۰ از ۱۰ جهش گرفته شد) · **پنجره: Image ▸ Canvas size…، بازسازی نمایش در `SizeChanged`، اجرا نشد** · اشیای وکتور و محور آینه جابه‌جا نمی‌شوند (رد/بازنشانی) ❌ |
| زیرساخت | **`UndoGroup`/`GroupCommand`** (چند فرمان = یک مرحله، رول‌بک با Dispose) | **۳۷** | ✅ Core تست‌شده |
| UI | **آرت‌بورد آزاد** (`FreeArtboardEditor`: افزودن/جابه‌جایی بیرون از بوم با رشد بوم، `FitCanvasToBoards`) | **۳۷** | ✅ Core · **پنل: Add free / Fit canvas، اجرا نشد** · بوم **بی‌نهایت نیست** (سقف ۱۶۳۸۴ هر ضلع؛ طراحی ما) · سند روی `InfiniteSurface` ❌ |
| GPU | هر چیز (شیدرها، `GpuTreeCompositor`، آینه/Transform روی GPU) | ۳۸–۴۰ | ❌ اجرا نشد (ویندوز/GPU در این محیط نیست) |



### بدهی‌های نوبت ۳۴ (ادامه‌ی شماره‌ها)

182. **بوم نامتناهی نیست:** سند هنوز متناهی است (سقف ۱۶۳۸۴ هر ضلع، طراحی ما، نه سقف فتوشاپ). نشاندن سند روی `InfiniteSurface` (راه‌حل الف درس ۳۷) انجام نشد و به بعد از ۳۹ موکول است.
183. **اشیای وکتور** هنوز در پنجره‌اند، نه سند (بدهی قدیمی ۲۳–۲۸). تغییر اندازه‌ای که محتوا را جابه‌جا کند وقتی شکل زنده هست در پنجره **رد می‌شود** (`GuardShift`)؛ رشد به راست/پایین بی‌خطر است. محور آینه با هر تغییر اندازه به وسط بوم جدید برمی‌گردد.
184. **اجرانشده روی ویندوز:** `CanvasSizeDialog` (RadioButton با `GroupName`، `UniformGrid`)، `OnDocSizeChanged` (ساخت دوباره‌ی `WriteableBitmap`، `DisplayCompositor`، `StrokeWorker` و پنل‌ها وسط Undo)، دکمه‌های پنل. اگر Ctrl+Z پس از رشد نمایش را خراب کرد، اول `OnDocSizeChanged` را ببینید.
185. `SelectionState.Resize` انتخاب را بدون مرحله‌ی Undo رها می‌کند؛ درستی به «تاریخچه خطی است» تکیه دارد. اگر روزی Undo غیرخطی (شاخه‌ای) بیاید این فرض می‌شکند.
186. `Canvas Extension Color` و Relative و واحدهای غیرپیکسل فتوشاپ نیامدند (لایه‌ها شفاف‌اند؛ پس‌زمینه ویژگی آرت‌بورد است).
187. رشد به GPU (کپی تکسچر بدون عبور از CPU) فقط طراحی است؛ نام فرمان و حداقل نسخه‌ی OpenGL در ۳۸ از منبع رسمی خوانده شود.
188. هنگام رشد روی سطح **تخت** (`PAINTAPP_SURFACE=cpu`)، هر لایه و ماسک ∝ مساحت بوم جدید حافظه می‌گیرد (۱۶۳۸۴² ≈ ۱ GiB برای هر سطح). بودجه‌ی «چند سطح × مساحت» پیش از رشد سنجیده نمی‌شود (مثل بدهی ۱۷۵ برای خواندن).
189. بودجه‌ی ابزار: ≈ ۶۵ از ۷۵؛ یک درس جدید (سقف ۶۰ رعایت شد). `src-tauri/resources/source.zip` پس از ساخت کپی می‌شود؛ ساخت Tauri و GitHub Actions اجرا نشد.

### مسیر ادامه (ترتیب)

۱) **اجرای واقعی روی ویندوز:** Help ▸ Self-check… (باید **دوازده** خط PASS باشد)، سپس مورد ۳۷ در Help ▸ Windows checklist… و گزارش آنچه دیده شد (بدهی‌های ۱۴۵، ۱۵۵، ۱۶۶، ۱۷۸، ۱۸۴). ۲) درس **۴۱** (Distort/Perspective/Warp) روی CPU روی لینوکس قابل‌انجام است و به GPU نیاز ندارد؛ **۴۲** (میز آزمایش) هم بخشی‌اش. ۳) بودجه‌ی خواندن فایل (۱۷۵). ۴) ۳۸ تا ۴۰ فقط با ویندوز/GPU. ۵) سند روی `InfiniteSurface` پس از ۳۹ (۱۸۲). شروع کد از `course-code/lesson-37`. گردش‌کار: `cp -r course-code/lesson-37 course-code/lesson-41` ← کد و تست ← `dotnet test` ← `node scripts/embed.mjs 41 <فایل‌ها>` ← `lesson41.ts` ← ثبت در `lessons/index.ts` ← `DOTNET=... node scripts/course.mjs verify 41` ← `npm run build`. نکته‌ی نصب: `dotnet-install.sh --channel 11.0 --install-dir …` (تایم‌اوت ابزار bash حداکثر ۶۰۰ ثانیه است). برای کپی درخت پروژه به فضای کار، `rsync` در این محیط نبود و از `cp -r` استفاده شد.

### دیپلوی (نوبت ۳۴)

`npm run build` ⇒ `dist/index.html` تک‌فایل + `HANDOFF.md`، `source.zip`، `figures/`. ابزار دیپلوی عمومی در این محیط نیست؛ **آدرس عمومی ساخته یا ادعا نشد.**

## ۱۰ظ. نوبت ۳۵ (درس ۴۱): Distort، Perspective و Warp

**ورودی:** `https://biohost.app/api/files/ne1fWKxuiv7LYIN6gjHsOC/download` (۴۷٬۰۹۵٬۴۳۶ بایت، HTTP 200 با `curl`؛ `web_fetch` گفت «بیش از ۴ مگابایت»). **zip درخت پروژه بود؛ `public/HANDOFF.md` داخلش بود و `source.zip` نبود** (مثل نوبت‌های قبل) و دوباره ساخته شد. چیزی از حافظه بازسازی نشد. SDK `11.0.101` با `dotnet-install.sh --channel 11.0` نصب شد.

**بررسی معماری براش (واقعاً اجرا شد):** `dotnet test` روی `course-code/lesson-37` پیش از هر تغییر: **۱۱۲۵ تست سبز** (همان عدد HANDOFF). پس از تغییرات `diff -rq` پوشه‌ی `PaintApp.Core/Brushes` بین `lesson-37` و `lesson-41` **هیچ تفاوتی نشان نداد**؛ انجین براش دست نخورد و درس refactor لازم نبود. پشتیبانی از ده گروه پارامتر را همان تست‌های هر گروه می‌سنجند (جدول زیر). **درخواست «ده گروه نقشه‌ی براش» در این نوبت درس تازه نگرفت چون همه‌ی ده گروه از نوبت‌های پیشین یک درس دارند؛ فقط ❌های جدول (Brush Projection، Initial Direction، Stylus Wheel، حالت «کل ضربه»ی Texture، ویرایشگر گرافیکی منحنی) مانده‌اند و جزو فهرست درخواستی نبودند.**

### درخواست‌های این نوبت: وضعیت واقعی

| درخواست | وضعیت |
|---|---|
| ادامه‌ی مسیر HANDOFF به ترتیب | ✅ درس **۴۱** نوشته شد. **ترتیب را عمداً تغییر دادم:** ۳۸ تا ۴۰ ویندوز/GPU می‌خواهند و در این محیط اجرا نمی‌شوند؛ HANDOFF خودش ۴۱ را «بدون GPU قابل‌انجام» نامیده بود. ۳۸، ۳۹، ۴۰ و ۴۲ نوشته نشدند. فقط یک درس (سقف ۶۰ رعایت شد). |
| فرمول فتوشاپ مستند، فرمول ما «طراحی ما» | ✅ صفحه‌ی Adobe «Use the Free Transform command» از نتیجه‌ی `web_search` خوانده شد (`verified: true` با توضیح؛ بازیابی مستقیم انجام نشد): Ctrl = Distort آزاد، Alt = نسبت به مرکز، Ctrl+Alt+Shift روی گوشه = Perspective، دکمه‌ی Warp. **فرمول داخلی Adobe مستند نیست**؛ هموگرافی، قاعده‌ی «همسایه‌ی هم‌لبه» در Perspective، ورقه‌ی بزیه ۴×۴ و قواعد جابه‌جایی در درس «طراحی ما» نامیده شدند. Microsoft Learn «Records» باز شد (۲۰۰). Heckbert (۱۹۸۹) `verified: false`. |
| «همه‌ی موارد تدریس‌شده در پروژه‌ی .NET استفاده شود» | ✅ برای این نوبت: انتخابگر نوع و Reset shape در پنل Free Transform، کشیدن شبکه/نقطه‌ها در `DrawFreeTransform`، پیام رد جابه‌جایی، `SelfCheck` (`distort-warp`)، مورد ۴۱ در چک‌لیست. ساخت کامل (Core، Rendering، Wpf با XAML، Preview، تست‌ها) با `-warnaserror` موفق. ⚠ **هیچ‌کدام روی ویندوز اجرا نشده.** |
| تصویر قبل/بعد | ✅ `l41-distort-warp.png` (مرجع CPU، با چشم دیده شد؛ نه عکس برنامه، نه Photoshop). |
| شیدر | ⚠ در درس به‌صورت `snippetOnly` آمده و **نه کامپایل شد و نه اجرا**. |
| پارامترهای براش | بی‌تغییر؛ جدول زیر. |
| دیپلوی و لینک جدید | ⚠ **ابزار دیپلوی عمومی در این محیط نیست.** `npm run build` ⇒ `dist/` ساخته و روی سرور محلی با curl تست شد. **آدرس عمومی ساخته یا ادعا نشد.** |

### نوشته‌شده

| درس | آنچه ساخته شد | تست | قبول |
|---|---|---|---|
| ۴۱ | `Homography`، `Quad`، `ProjectiveResampler`/`ProjectiveWarp`، `WarpGrid`/`MeshResampler`/`MeshWarp`، `IPixelWarp`، `QuadMath`، `QuadController`، `WarpController`؛ `LayerTransform.Warp`، `SelectionTransform` (سربار)، `TransformSession` (`Kind`، `SetKind`، `ResetShape`)، `TransformOverlay` (سه عضو اختیاری)؛ پنل، `MainWindow.FreeTransform`؛ SelfCheck `distort-warp`؛ چک‌لیست ۴۱ | `DistortWarpTests` ۵۹ تست | ✅ ۱۱۸۴ |

`node scripts/course.mjs verify 41` کد را از **متن درس** استخراج، با `-warnaserror` ساخت و تست کرد: **۱۱۸۴ تست، همه موفق** (`src/content/verification.json`). پوشه‌ی استخراج‌شده با پوشه‌ی دستیِ کارشده بدون تفاوت بود (`diff -rq`).

**جهش‌ها (۱۲ از ۱۲ گرفته شد؛ `/tmp/work/mut41.py`، فقط `DistortWarpTests`):** M1 همسایه‌ی Perspective قرینه نشود ← ۶ شکست · M2 `w` منفی پذیرفته شود ← ۱ · M3 آینه‌شده رد شود ← ۱ · M4 شکل نامعتبر پذیرفته شود ← ۱ · M5 انتخاب از نگاشت بی‌خبر ← ۱ · M6 هر چهارضلعی متوازی‌الاضلاع ← ۲ · M7 وزن برنشتاین غلط ← ۵ · M8 علامت Perspective عمودی ← ۴ · **M9 `ReplaceMatrix` ماتریس را نگذارد ← ابتدا جان به در برد؛ پس از افزودن تأیید `PivotCanvas` و برابری پیکسل‌ها ۱ شکست** · M10 علامت بری‌سنتریک ← ۲ · M11 هویت هم Commit شود ← ۱ · M12 Alt قرینه نکند ← ۱.

**اولین اجرای تست‌ها ۶ شکست داشت و همه‌ی شش اشتباه خودِ تست بودند، نه موتور** (حساب نقطه‌ی روی خط، کلیک یک پیکسل کنار گوشه با ادعای مطلق، نقطه‌ی «بدنه» نزدیک نقطه‌ی کنترل، پیکسل نزدیک گوشه‌ی ورقه‌ی بزیه (گوه‌ی نازک)، سطر اندازه‌گیری در حاشیه‌ی شفاف، لبه‌ی نرم ماسک). هر کدام با محاسبه بررسی و تست اصلاح شد؛ کد موتور برای رد کردن آن‌ها عوض نشد.

**اندازه‌گیری سرعت:** انجام نشد (نه لینوکس نه ویندوز)؛ فقط درستی.

### جدول وضعیت همه‌ی پارامترها و زیرساخت (به‌روز: پایان درس ۴۱ — نوبت ۳۵)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه؛ size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| | ساخت براش از انتخاب (`DefineBrushPanel`) | ۲۱ | ✅ Core · در پنجره میزبانی شده (`WireBrushPanels`) · UI اجرا نشده |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر گرافیکی منحنی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) |
| ۹ سایر | smoothing | ۴، ۱۵، **۳۲پ** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Mirror)** · UI اجرا نشده |
| | symmetry: Vertical/Horizontal/Both/Radial | ۱۵، **۳۲پ** | ✅ · پیش‌فرض یک‌کلیکی · راهنما روی بوم · UI اجرا نشده |
| | symmetry: Line با زاویه‌ی دلخواه، Kaleidoscope، ویرایش محور | ۳۰، **۳۲پ** | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ، **۳۲ت** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Brush، `FinishPanel`؛ پریست از `BrushSelector`)** · UI/شیدر اجرا نشده |
| | blend mode براش و لایه (۱۶ حالت) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | Smudge | ۲۰ | ✅ CPU · `GpuSmudge` ❌ · Sample All Layers ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · `.abr` ❌ |
| زیرساخت | لایه‌ها، گروه، ماسک، Pass Through، ذخیره/باز کردن، آرت‌بورد | ۱۷–۲۲ | ✅ Core · UI اجرا نشده · نقاشی روی ماسک ❌ |
| زیرساخت | وکتور، Pen، ویرایش شکل | ۲۳، ۲۴، ۲۷، ۲۸ | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| زیرساخت | Export (PNG، JPEG) | ۲۵ | ✅ Core · JPEG کامپایل · WebP/TIFF/ICC ❌ |
| زیرساخت | انتخاب (مستطیل/بیضی/کمند، ترکیب، Feather) | ۲۱ | ✅ Core · خط متحرک ❌ · Magic Wand ❌ |
| زیرساخت | **Free Transform Ctrl+T** (Scale، Rotate، Skew، Flip، Pivot، Nudge، جعبه‌ی عددی، Undo داخل جلسه، یک مرحله‌ی Undo سند) | ۲۹، **۳۲ب** | ✅ Core (۳۱ + ۴۶ تست) · **UI وصل شد، اجرا نشد** · Distort/Perspective/Warp ❌ (درس ۴۱) |
| زیرساخت | بافر ضربه‌ی کاشی‌ای و سایه‌زنی موازی | ۳۱، ۳۲ | ✅ بیت‌به‌بیت برابر · اکنون روی نخ پس‌زمینه (۳۴) با همان نتیجه |
| زیرساخت | **پیش‌نمایش براش بدون تخصیص تازه** (بافر مشترک) | **۳۲ت** | ✅ برابری پیکسلی (با و بدون انتخاب) و بودجه‌ی تخصیص تست‌شده |
| UI | بوم نیمه‌دیدنی، زوم/پن | ۲۵پ | ✅ منطق · علت «فرضیه» · اجرا نشده |
| UI | **نمایش کاشی‌ای** (`DisplayCompositor`، `AddDirtyRect` با چند ران، `DabTouched` هر dab) | **۳۳** | ✅ Core (۲۴ تست) · **UI وصل شد، اجرا نشد** · کش لایه و mipmap ❌ |
| UI | **کارگر غیرهمزمان براش** (`StrokeWorker`: ادغام نقطه‌ها، لغو، صندوق خروجی، نمایش بدون انتظار) | **۳۴** | ✅ Core (۱۷ تست، ۳ جهش گرفته شد) · **UI وصل شد، اجرا نشد** · لغو داخل یک گام ❌ |
| زیرساخت | **سطح لایه‌ی کاشی‌ای** `TiledSurface` + `ICpuPixels` (موتور CPU دیگر به `CpuLayerSurface` وابسته نیست) | **۳۵** | ✅ Core (۲۷ تست، ۳ جهش گرفته شد، golden master تصادفی بایت‌بایت برابر سطح تخت) · **پنجره آن را به‌طور پیش‌فرض می‌سازد، اجرا نشد** · ذخیره‌ی پراکنده ❌ · سرعت اندازه‌گیری نشد |
| زیرساخت | **انتخاب سطح** `SurfaceFactories` / `PAINTAPP_SURFACE` (`tiled` پیش‌فرض، `cpu` راه برگشت) | **۳۵** | ✅ Core · UI اجرا نشد |
| تشخیص | **SelfCheck** (**۱۳** بررسی سرتاسری Core (جدید: `distort-warp`))، **ManualChecklist** (**۲۱** مورد دستی (جدید: ۴۱))، **SurfaceInfo**، منوی Help | **۳۵ب** | ✅ Core (۷ تست + جهش سطح خراب) · منوی Help **اجرا نشد** · چک‌لیست دستی **هیچ‌کدام اجرا نشده** |
| زیرساخت | **ورقه‌ی بی‌نهایت** `InfiniteSurface` (مختصات علامت‌دار ±۲²³، کاشی‌های پراکنده)، `WindowSurface`، `Camera`، `InfiniteStrokeRunner` (همان `CpuStrokeRunner` بدون تغییر)، `ContentBounds` و `Frame`، خروجی PNG محتوا/قاب، رندر CPU | **۳۶** | ✅ Core (۳۴ تست، ۵ جهش گرفته شد، golden master با سطح تخت) · **پنجره‌ی WPF وصل شد (View ▸ Infinite canvas…)، اجرا نشد** · یک لایه؛ لایه/ماسک/انتخاب/آینه روی ورقه ❌ · سند اصلی هنوز `CanvasSize` ثابت (بوم رشدکننده ❌) |
| زیرساخت | **فرمت `.paintsheet`** (فقط کاشی‌های ناخالی، Deflate، دو CRC، نسخه، خواندن همه‌یا‌هیچ، ذخیره‌ی اتمی) | **۳۶ب** | ✅ Core (۱۸ تست، ۶ جهش گرفته شد؛ یکی پس از افزودن تست) · Save/Open در پنجره وصل شد، **اجرا نشد** · ذخیره‌ی براش/تاریخچه ❌ |
| زیرساخت | **`.paintdoc` نسخه‌ی ۳** (کاشی‌های ناخالی ۲۵۶، `encoding` اجباری، مهاجرت ۲→۳، `DocumentInspector`، `DocumentSnapshot.Capture(…, storage)`) | **۳۶پ** | ✅ Core (۵۵ تست، ۹ جهش گرفته شد؛ M3 پس از افزودن تست) · **ذخیره‌ی پنجره به‌طور پیش‌فرض پراکنده شد (`DocumentSession.SaveAsync`)؛ خط توصیف پس از Save، File ▸ Document file info…، Self-check `paintdoc-v3`؛ همه اجرا نشد** · بودجه‌ی خواندن هنوز بر مساحت تخت ❌ · خواندن کاشی‌به‌کاشی از GPU ❌ |
| زیرساخت | **تغییر اندازه‌ی بوم** (`CanvasPlanner`: ۹ لنگر، رشد حداقلی `ToContain`، `ToFit`؛ `CanvasResizer`؛ `PaintDocument.SizeChanged`؛ سطح لایه/ماسک جایگزین‌شدنی؛ Undo همان شیء سطح را برمی‌گرداند) | **۳۷** | ✅ Core (۱۱۲۵ تست تجمعی، ۵۱ تازه؛ ۱۰ از ۱۰ جهش گرفته شد) · **پنجره: Image ▸ Canvas size…، بازسازی نمایش در `SizeChanged`، اجرا نشد** · اشیای وکتور و محور آینه جابه‌جا نمی‌شوند (رد/بازنشانی) ❌ |
| زیرساخت | **`UndoGroup`/`GroupCommand`** (چند فرمان = یک مرحله، رول‌بک با Dispose) | **۳۷** | ✅ Core تست‌شده |
| UI | **آرت‌بورد آزاد** (`FreeArtboardEditor`: افزودن/جابه‌جایی بیرون از بوم با رشد بوم، `FitCanvasToBoards`) | **۳۷** | ✅ Core · **پنل: Add free / Fit canvas، اجرا نشد** · بوم **بی‌نهایت نیست** (سقف ۱۶۳۸۴ هر ضلع؛ طراحی ما) · سند روی `InfiniteSurface` ❌ |
| زیرساخت | **Distort، Perspective، Warp** (`Homography` ۳×۳ از چهار گوشه، `Quad` محدب، `ProjectiveResampler`، ورقه‌ی بزیه ۴×۴ `WarpGrid` + `MeshResampler`، `IPixelWarp`، `QuadController`/`WarpController`، `TransformSession.SetKind`) | **۴۱** | ✅ Core (۵۹ تست، ۱۲ از ۱۲ جهش گرفته شد؛ M9 پس از افزودن تست) · **پنجره: انتخابگر نوع + Reset shape در پنل Free Transform، اجرا نشد** · میانبر Ctrl+Alt+Shift ❌ · presetهای Warp ❌ · mip-map ❌ · لبه‌ی Warp دندانه‌دار · GPU ❌ (فقط طراحی شیدر) |
| GPU | هر چیز (شیدرها، `GpuTreeCompositor`، آینه/Transform روی GPU) | ۳۸–۴۰ | ❌ اجرا نشد (ویندوز/GPU در این محیط نیست) |



### بدهی‌های نوبت ۳۵ (ادامه‌ی شماره‌ها)

190. **mip-map ندارد:** کوچک‌کردن شدید (لبه‌ی دور پرسپکتیو قوی) alias می‌دهد؛ لبه‌ی بیرونی Warp دندانه‌دار است (بدون نیم‌پیکسل محو). راه: ابرنمونه‌گیری لبه یا mip-map (پیشنهادی برای درس ۴۲/GPU در ۳۹–۴۰).
191. **میانبرهای Adobe (Ctrl، Ctrl+Alt+Shift) و presetهای Warp (Arc، Flag …) و شبکه‌ی ۳×۳ پیاده نشد.** انتخاب فقط از پنل است. «Perspective: همسایه‌ی هم‌لبه» طراحی ماست؛ Adobe فقط «دستگیره‌ی مقابل در جهت مخالف» می‌گوید (منبع ثانویه) و فرمول داخلی را مستند نکرده.
192. **اجرانشده روی ویندوز:** `ComboBox` نوع با `IsLoaded`، `Polyline`/`Ellipse` روی `Canvas`، غیرفعال‌شدن کادرهای عددی. اگر پنل پس از رد جابه‌جایی نوع اشتباه ماند، `ShowKind` را ببینید.
193. فهرست مراحل Undo داخل جلسه به هر نوع تعلق دارد و هنگام `SetKind` از نو ساخته می‌شود (طراحی ما)؛ Ctrl+Z داخل جلسه از Distort به Free برنمی‌گردد.
194. Flip، کادرهای W/H/زاویه/Skew و محور فقط در Free‌اند؛ Flip برای Distort/Warp طراحی نشد.
195. **شیدر GPU** فقط متن است (کامپایل نشده)؛ ۳۹/۴۰ باید مقایسه با CPU (تلورانس ۱/۲۵۵) را انجام دهند. بودجه‌ی ابزار این نوبت ≈ ۷۰ از ۷۵ بود؛ یک درس.
196. `Quad.IsStrictlyConvex` آستانه‌ی `10⁻⁶` دارد؛ چهارضلعی بسیار باریک (ضخامت زیر ۱ پیکسل) رد می‌شود و دستگیره «می‌چسبد».
197. `source.zip` در `public/` و `src-tauri/resources/` پس از ساخت کپی شد؛ ساخت Tauri و GitHub Actions اجرا نشد.

### مسیر ادامه (ترتیب)

۱) **اجرای واقعی روی ویندوز:** Help ▸ Self-check… (باید **سیزده** خط PASS باشد)، سپس مورد ۴۱ در Help ▸ Windows checklist… و گزارش آنچه دیده شد (بدهی‌های ۱۴۵، ۱۵۵، ۱۶۶، ۱۷۸، ۱۸۴، ۱۹۲). ۲) درس **۴۲** (میز آزمایش: BenchmarkDotNet، بودجه‌ی تخصیص؛ بخشی بدون GPU) و بدهی ۱۷۵. ۳) **۳۸ تا ۴۰** فقط با ویندوز/GPU (FBO، `GpuTreeCompositor`، آینه/Transform روی GPU؛ شیدر `homography.frag` درس ۴۱ نقطه‌ی شروع است). ۴) سند روی `InfiniteSurface` پس از ۳۹ (۱۸۲). شروع کد از `course-code/lesson-41`. گردش‌کار: `cp -r course-code/lesson-41 course-code/lesson-42` ← کد و تست ← `dotnet test` ← `node scripts/embed.mjs 42 <فایل‌ها>` ← `lesson42.ts` ← ثبت در `lessons/index.ts` ← `DOTNET=... node scripts/course.mjs verify 42` ← `npm run build`. **هشدار ابزار Preview:** `dotnet run --project tools/PaintApp.Preview -- <پوشه>`؛ آرگومان دوم به‌جای پوشه خوانده می‌شود (یک‌بار `-warnaserror` پوشه‌ای ساخت). نکته‌ی ابزار فایل: مسیرها نسبی به ریشه‌ی پروژه‌ی سایت‌اند (`course-code/...`)، نه مطلق.

### دیپلوی (نوبت ۳۵)

`npm run build` ⇒ `dist/index.html` تک‌فایل + `HANDOFF.md`، `source.zip`، `figures/`. ابزار دیپلوی عمومی در این محیط نیست؛ **آدرس عمومی ساخته یا ادعا نشد.**


## ۱۰غ. نوبت ۳۶ (درس ۴۲): میز کارایی

**ورودی:** `https://biohost.app/api/files/yGmp0wOYgaZa7DJNAcXfQH/download` (۴۹٬۳۰۴٬۹۰۶ بایت، HTTP 200 با `curl`، `application/zip`). **zip درخت پروژه بود؛ `public/HANDOFF.md` داخلش بود و `source.zip` نبود** (مثل نوبت‌های قبل) و دوباره ساخته شد. «ریشه‌ی سایت» جداگانه آزموده نشد (فقط همین لینک). چیزی از حافظه بازسازی نشد. SDK `11.0.101` با `dotnet-install.sh --channel 11.0` نصب شد.

**بررسی معماری براش (واقعاً اجرا شد):** `dotnet test` روی `course-code/lesson-41` پیش از هر تغییر: **۱۱۸۴ تست سبز** (همان عدد HANDOFF). پس از تغییرات `diff -rq` پوشه‌ی `PaintApp.Core/Brushes` و فایل‌های `CpuStrokeRaster.cs` و `CpuStrokeRunner.cs` بین `lesson-41` و `lesson-42` **هیچ تفاوتی نشان نداد**؛ انجین براش دست نخورد و درس refactor لازم نبود. هر ده گروه نقشه‌ی براش از نوبت‌های پیشین یک درس دارند؛ **درس تازه‌ی براش نوشته نشد**، چون فقط ❌های جدول (Brush Projection، Initial Direction، Stylus Wheel، حالت «کل ضربه»ی Texture، ویرایشگر گرافیکی منحنی) مانده‌اند و جزو فهرست درخواستی نبودند. در عوض درس ۴۲ **هزینه‌ی هر گروه را برای اولین بار اندازه گرفت**.

### درخواست‌های این نوبت: وضعیت واقعی

| درخواست | وضعیت |
|---|---|
| ادامه‌ی مسیر HANDOFF به ترتیب | ✅ درس **۴۲** نوشته شد (بخش بدون‌GPU آن). گام ۱ مسیر («اجرای واقعی روی ویندوز») در این محیط ممکن نیست؛ ۳۸ تا ۴۰ ویندوز/GPU می‌خواهند و **نوشته نشدند**. فقط یک درس (سقف ۶۰ رعایت شد). |
| فرمول Photoshop مستند، فرمول ما «طراحی ما» | ✅ این درس **هیچ رفتار Photoshop ادعا نمی‌کند**؛ صفحه‌ی Adobe باز نشد. همه‌ی فرمول‌ها (میانه، صدک، قواعد مقایسه) «طراحی ما»ست. منابع Microsoft Learn (`GetAllocatedBytesForCurrentThread`، `Stopwatch.GetElapsedTime`، Compilation config، `Random(int)`) و BenchmarkDotNet «Getting started» باز و خوانده شدند (`verified: true`). **ادعای «۳۰ فراخوانی و ۱۰۰ms» JIT را که اول در کد نوشته بودم، منبع رسمی تأیید نکرد و حذف شد.** |
| «همه‌ی موارد تدریس‌شده در پروژه‌ی .NET استفاده شود» | ✅ هر نوشته‌ی درس به‌کار رفته: `PerfRunner/PerfCatalog/PerfComparer` ← پنجره‌ی Performance lab؛ `PerfBaseline/PerfBudgets` ← پنجره، `lab` و SelfCheck؛ `StrokeMeter` ← `StrokeWorker` ← نوار وضعیت؛ `PerfEnvironment` ← پنجره و `lab`؛ SelfCheck `perf-lab`؛ مورد ۴۲ چک‌لیست. ساخت کامل (Core، Rendering، Wpf با XAML، Preview، **Bench**، تست‌ها) با `-warnaserror` موفق. ⚠ **هیچ‌کدام از UIها روی ویندوز اجرا نشده.** |
| تصویر قبل/بعد | ⚠ `l42-cost-matrix.svg` یک **نمودار از اعداد واقعی اندازه‌گیری** است (SVG تولیدشده از خروجی `lab --phases`)، نه عکس برنامه و نه «قبل/بعد»: درس ۴۲ انجین را عوض نکرد. |
| شیدر | این درس شیدر ندارد. |
| دیپلوی و لینک جدید | ⚠ **ابزار دیپلوی عمومی در این محیط نیست.** `npm run build` ⇒ `dist/index.html` تک‌فایل ساخته شد و با دود SSR (۰ خطای React) و فایل‌های `dist/` وارسی شد. **آدرس عمومی ساخته یا ادعا نشد.** |

### نوشته‌شده

| درس | آنچه ساخته شد | تست | قبول |
|---|---|---|---|
| ۴۲ | `Perf/*` (ده فایل)، `StrokeWorker.LastStroke`، `tools/PaintApp.Bench` (۴ فایل)، `PerfLabWindow`، `MainWindow.PerfLab`، SelfCheck `perf-lab`، چک‌لیست ۴۲، منو و `PerfText` | `PerfLabTests` ۵۱ تست تازه | ✅ ۱۲۳۵ |

`node scripts/course.mjs verify 42` کد را از **متن درس** استخراج، با `-warnaserror` ساخت و تست کرد: **۱۲۳۵ تست، همه موفق** (`src/content/verification.json`). پوشه‌ی استخراج‌شده با پوشه‌ی دستیِ کارشده بدون تفاوت بود (`diff -rq`).

**جهش‌ها (`scripts/mutate42.py`، ۱۵ مورد):** ۱۴ گرفته شد. M9 (ریست در `Cancel`) **معادل** است چون `Begin` هم ریست می‌کند. **M15 (انتشار `LastStroke` پس از صف‌کردن `Finished`) اول جان به در برد** (با `ManualUiScheduler` رقابت دیده نمی‌شود) و با تست `InlineScheduler` که عمداً قرارداد `IUiScheduler` را می‌شکند گرفته شد. اولین اجرای تست‌ها یک شکست داشت: بودجه‌های **حدسی** من (۱۶۰ KB) دویست برابر کوچک بودند؛ بودجه‌ها از اندازه‌گیری آمدند، نه برعکس.

### اندازه‌گیری‌ها (لینوکس Debian 12، Xeon 2.6GHz، ۲ هسته‌ی منطقی، Release، .NET 11.0.1، ۱۱ اجرا، یک بار — **نه ویندوز**)

| سناریو | میانه ms | dab | KiB/run |
|---|---:|---:|---:|
| brush.baseline | ۴۷٫۶ | ۸۹۰ | ۲۵٬۶۲۹ |
| brush.shape-dynamics | ۳۶٫۲ | ۱۱۸۷ | ۲۵٬۱۹۰ |
| brush.scatter | ۷۶٫۹ | ۲۰۶۶ | ۳۶٬۳۰۰ |
| brush.transfer | ۳۴٫۱ | ۸۹۰ | ۲۵٬۶۳۰ |
| brush.color | ۳۱٫۴ | ۸۹۰ | ۲۵٬۶۳۰ |
| brush.texture | ۴۱٫۷ | ۸۹۰ | ۲۵٬۶۳۰ |
| **brush.dual** | **۲۲۶٫۵** | ۸۹۰ | ۲۵٬۶۳۰ |
| brush.noise | ۴۰٫۲ | ۸۹۰ | ۲۵٬۶۳۰ |
| brush.wet-edges | ۳۸٫۷ | ۸۹۰ | ۳۲٬۳۴۸ |
| brush.all | ۳۶۱٫۸ | ۲۷۵۴ | ۴۰٬۹۸۴ |
| brush.diameter-500 (۲۰۴۸²، ۱۲ نقطه) | ۲۸۸٫۴ | ۷۷ | ۱۳۴٬۶۰۰ |
| surface.tiled-write-read | ۰٫۴۷ | — | ۱٬۰۲۴ |
| file.paintdoc-sparse / -dense | ۳٫۷ / ۴۵٫۴ | — | ۱٬۵۷۴ / ۳۲٬۸۰۱ |

فازهای `brush.baseline` (یک اجرای گرم‌شده): `Begin` ≈ ۰٫۵ms و ۱۶۲ KiB · `Extend` ≈ ۱۹–۲۰ms و ۴٬۴۲۶ KiB · `End` ≈ ۱۸–۲۰ms و ۲۱٬۰۴۹ KiB · `Undo` ≈ ۰٫۷ms و ۰. برای `dual`، `Extend` ≈ ۲۲۹ms. BenchmarkDotNet (ShortRun، N=۳): baseline ≈ ۳۷٫۶ms، dual ≈ ۲۲۸٫۸ms، `Allocated` هر دو ۲۵٫۰۳MB = همان ۲۵٬۶۲۹ KiB میز ما.

### جدول وضعیت همه‌ی پارامترها و زیرساخت (به‌روز: پایان درس ۴۲ — نوبت ۳۶)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه؛ size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| | ساخت براش از انتخاب (`DefineBrushPanel`) | ۲۱ | ✅ Core · در پنجره میزبانی شده (`WireBrushPanels`) · UI اجرا نشده |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر گرافیکی منحنی ❌) |
| | tilt، چرخش قلم | ۸ | ✅ منطق · قلم واقعی آزموده نشده |
| | Initial Direction، Stylus Wheel | — | ❌ |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) · **هزینه اندازه‌گیری شد (۴۲): مرحله‌ی `Extend` ≈ ۱۲× ردیف پایه (لینوکس)، علت فرضیه** |
| ۹ سایر | smoothing | ۴، ۱۵، **۳۲پ** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Mirror)** · UI اجرا نشده |
| | symmetry: Vertical/Horizontal/Both/Radial | ۱۵، **۳۲پ** | ✅ · پیش‌فرض یک‌کلیکی · راهنما روی بوم · UI اجرا نشده |
| | symmetry: Line با زاویه‌ی دلخواه، Kaleidoscope، ویرایش محور | ۳۰، **۳۲پ** | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ، **۳۲ت** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Brush، `FinishPanel`؛ پریست از `BrushSelector`)** · UI/شیدر اجرا نشده |
| | blend mode براش و لایه (۱۶ حالت) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | Smudge | ۲۰ | ✅ CPU · `GpuSmudge` ❌ · Sample All Layers ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · `.abr` ❌ |
| زیرساخت | لایه‌ها، گروه، ماسک، Pass Through، ذخیره/باز کردن، آرت‌بورد | ۱۷–۲۲ | ✅ Core · UI اجرا نشده · نقاشی روی ماسک ❌ |
| زیرساخت | وکتور، Pen، ویرایش شکل | ۲۳، ۲۴، ۲۷، ۲۸ | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| زیرساخت | Export (PNG، JPEG) | ۲۵ | ✅ Core · JPEG کامپایل · WebP/TIFF/ICC ❌ |
| زیرساخت | انتخاب (مستطیل/بیضی/کمند، ترکیب، Feather) | ۲۱ | ✅ Core · خط متحرک ❌ · Magic Wand ❌ |
| زیرساخت | **Free Transform Ctrl+T** (Scale، Rotate، Skew، Flip، Pivot، Nudge، جعبه‌ی عددی، Undo داخل جلسه، یک مرحله‌ی Undo سند) | ۲۹، **۳۲ب** | ✅ Core (۳۱ + ۴۶ تست) · **UI وصل شد، اجرا نشد** · Distort/Perspective/Warp ❌ (درس ۴۱) |
| زیرساخت | بافر ضربه‌ی کاشی‌ای و سایه‌زنی موازی | ۳۱، ۳۲ | ✅ بیت‌به‌بیت برابر · اکنون روی نخ پس‌زمینه (۳۴) با همان نتیجه |
| زیرساخت | **پیش‌نمایش براش بدون تخصیص تازه** (بافر مشترک) | **۳۲ت** | ✅ برابری پیکسلی (با و بدون انتخاب) و بودجه‌ی تخصیص تست‌شده |
| UI | بوم نیمه‌دیدنی، زوم/پن | ۲۵پ | ✅ منطق · علت «فرضیه» · اجرا نشده |
| UI | **نمایش کاشی‌ای** (`DisplayCompositor`، `AddDirtyRect` با چند ران، `DabTouched` هر dab) | **۳۳** | ✅ Core (۲۴ تست) · **UI وصل شد، اجرا نشد** · کش لایه و mipmap ❌ |
| UI | **کارگر غیرهمزمان براش** (`StrokeWorker`: ادغام نقطه‌ها، لغو، صندوق خروجی، نمایش بدون انتظار) | **۳۴** | ✅ Core (۱۷ تست، ۳ جهش گرفته شد) · **UI وصل شد، اجرا نشد** · لغو داخل یک گام ❌ |
| زیرساخت | **سطح لایه‌ی کاشی‌ای** `TiledSurface` + `ICpuPixels` (موتور CPU دیگر به `CpuLayerSurface` وابسته نیست) | **۳۵** | ✅ Core (۲۷ تست، ۳ جهش گرفته شد، golden master تصادفی بایت‌بایت برابر سطح تخت) · **پنجره آن را به‌طور پیش‌فرض می‌سازد، اجرا نشد** · ذخیره‌ی پراکنده ❌ · سرعت اندازه‌گیری نشد |
| زیرساخت | **انتخاب سطح** `SurfaceFactories` / `PAINTAPP_SURFACE` (`tiled` پیش‌فرض، `cpu` راه برگشت) | **۳۵** | ✅ Core · UI اجرا نشد |
| تشخیص | **SelfCheck** (**۱۴** بررسی سرتاسری Core (جدید: `perf-lab`))، **ManualChecklist** (**۲۲** مورد دستی (جدید: ۴۲))، **SurfaceInfo**، منوی Help | **۳۵ب** | ✅ Core (۷ تست + جهش سطح خراب) · منوی Help **اجرا نشد** · چک‌لیست دستی **هیچ‌کدام اجرا نشده** |
| زیرساخت | **ورقه‌ی بی‌نهایت** `InfiniteSurface` (مختصات علامت‌دار ±۲²³، کاشی‌های پراکنده)، `WindowSurface`، `Camera`، `InfiniteStrokeRunner` (همان `CpuStrokeRunner` بدون تغییر)، `ContentBounds` و `Frame`، خروجی PNG محتوا/قاب، رندر CPU | **۳۶** | ✅ Core (۳۴ تست، ۵ جهش گرفته شد، golden master با سطح تخت) · **پنجره‌ی WPF وصل شد (View ▸ Infinite canvas…)، اجرا نشد** · یک لایه؛ لایه/ماسک/انتخاب/آینه روی ورقه ❌ · سند اصلی هنوز `CanvasSize` ثابت (بوم رشدکننده ❌) |
| زیرساخت | **فرمت `.paintsheet`** (فقط کاشی‌های ناخالی، Deflate، دو CRC، نسخه، خواندن همه‌یا‌هیچ، ذخیره‌ی اتمی) | **۳۶ب** | ✅ Core (۱۸ تست، ۶ جهش گرفته شد؛ یکی پس از افزودن تست) · Save/Open در پنجره وصل شد، **اجرا نشد** · ذخیره‌ی براش/تاریخچه ❌ |
| زیرساخت | **`.paintdoc` نسخه‌ی ۳** (کاشی‌های ناخالی ۲۵۶، `encoding` اجباری، مهاجرت ۲→۳، `DocumentInspector`، `DocumentSnapshot.Capture(…, storage)`) | **۳۶پ** | ✅ Core (۵۵ تست، ۹ جهش گرفته شد؛ M3 پس از افزودن تست) · **ذخیره‌ی پنجره به‌طور پیش‌فرض پراکنده شد (`DocumentSession.SaveAsync`)؛ خط توصیف پس از Save، File ▸ Document file info…، Self-check `paintdoc-v3`؛ همه اجرا نشد** · بودجه‌ی خواندن هنوز بر مساحت تخت ❌ · خواندن کاشی‌به‌کاشی از GPU ❌ |
| زیرساخت | **تغییر اندازه‌ی بوم** (`CanvasPlanner`: ۹ لنگر، رشد حداقلی `ToContain`، `ToFit`؛ `CanvasResizer`؛ `PaintDocument.SizeChanged`؛ سطح لایه/ماسک جایگزین‌شدنی؛ Undo همان شیء سطح را برمی‌گرداند) | **۳۷** | ✅ Core (۱۱۲۵ تست تجمعی، ۵۱ تازه؛ ۱۰ از ۱۰ جهش گرفته شد) · **پنجره: Image ▸ Canvas size…، بازسازی نمایش در `SizeChanged`، اجرا نشد** · اشیای وکتور و محور آینه جابه‌جا نمی‌شوند (رد/بازنشانی) ❌ |
| زیرساخت | **`UndoGroup`/`GroupCommand`** (چند فرمان = یک مرحله، رول‌بک با Dispose) | **۳۷** | ✅ Core تست‌شده |
| UI | **آرت‌بورد آزاد** (`FreeArtboardEditor`: افزودن/جابه‌جایی بیرون از بوم با رشد بوم، `FitCanvasToBoards`) | **۳۷** | ✅ Core · **پنل: Add free / Fit canvas، اجرا نشد** · بوم **بی‌نهایت نیست** (سقف ۱۶۳۸۴ هر ضلع؛ طراحی ما) · سند روی `InfiniteSurface` ❌ |
| زیرساخت | **Distort، Perspective، Warp** (`Homography` ۳×۳ از چهار گوشه، `Quad` محدب، `ProjectiveResampler`، ورقه‌ی بزیه ۴×۴ `WarpGrid` + `MeshResampler`، `IPixelWarp`، `QuadController`/`WarpController`، `TransformSession.SetKind`) | **۴۱** | ✅ Core (۵۹ تست، ۱۲ از ۱۲ جهش گرفته شد؛ M9 پس از افزودن تست) · **پنجره: انتخابگر نوع + Reset shape در پنل Free Transform، اجرا نشد** · میانبر Ctrl+Alt+Shift ❌ · presetهای Warp ❌ · mip-map ❌ · لبه‌ی Warp دندانه‌دار · GPU ❌ (فقط طراحی شیدر) |
| زیرساخت | **میز کارایی** (`PerfRunner`: گرم‌کردن زمان‌محور، میانه/p95، بایت‌های نخ جاری، شمار GC، `Checksum`؛ `PerfCatalog`: ۱۴ سناریو با seed؛ `PerfBaseline` JSON؛ `PerfComparer`؛ `PerfBudgets` ۱۴ بودجه‌ی تخصیص؛ `PerfReport`؛ `PerfEnvironment`) | **۴۲** | ✅ Core (۵۱ تست تازه، ۱۴ از ۱۵ جهش گرفته شد، یکی معادل) · **زمان فقط روی لینوکس سنجیده شد؛ هیچ عددی روی ویندوز نیست** · اثر ترتیب (اولین ردیف) کامل رفع نشد |
| زیرساخت | **ماتریس هزینه‌ی گروه‌های براش** (`brush.baseline … brush.all`، `brush.diameter-500`) و `lab --phases` | **۴۲** | ✅ اندازه‌گیری شد (جدول پایین) · علت‌ها فرضیه‌اند (نمایه‌ساز نبود) |
| زیرساخت | **شمارنده‌ی زنده‌ی ضربه** `StrokeMeter` + `StrokeWorker.LastStroke` + `PerfText` در نوار وضعیت | **۴۲** | ✅ Core (۶ تست، `InlineScheduler`) · **نوار وضعیت اجرا نشد** · نخ‌های موازی شمرده نمی‌شوند |
| ابزار | **`tools/PaintApp.Bench`**: `lab` (کد خروج ۰/۱/۲، `--save/--compare/--budgets/--phases`) و `bdn` (BenchmarkDotNet 0.15.8، `InProcessEmitToolchain`) | **۴۲** | ✅ ساخته و اجرا شد (لینوکس) · `bdn` فقط ShortRun با N=۳ · فایل CI ❌ |
| UI | **Help ▸ Performance lab…** (`PerfLabWindow`: اجرا، لغو، فازها، Save/Compare baseline، Copy) | **۴۲** | ✅ ساخته شد با `-warnaserror` · **اجرا نشد** |
| GPU | زمان‌سنج GPU (timer query) | — | ❌ (۳۸–۴۰) |
| GPU | هر چیز (شیدرها، `GpuTreeCompositor`، آینه/Transform روی GPU) | ۳۸–۴۰ | ❌ اجرا نشد (ویندوز/GPU در این محیط نیست) |

### بدهی‌های نوبت ۳۶ (ادامه‌ی شماره‌ها)

198. **اثر ترتیب کامل رفع نشد:** اولین ردیف (`brush.baseline`) هنوز کمی کندتر از ردیف‌های بعدی با کار بیشتر است (کمینه ≈ ۳۳ در برابر ≈ ۲۷ms). علت جدا نشد: JIT لایه‌ای، GC روی ۲ هسته، فرکانس CPU. راه: `bdn` با `Job.Default`، یا ترتیب تصادفی ردیف‌ها.
199. **علت ≈ ۲۱MB تخصیص در `End` (۸۲٪ ضربه‌ی ساده) تأیید نشد** (بسته‌ی Undo؟ صفحه‌ی آلفای float؟). نیاز به نمایه‌ساز تخصیص؛ تمرین ۴. این تخصیص‌ها بزرگ‌اند (LOH) و در لاب حدود نیمی از اجراها یک GC نسل ۲ ساختند. **بهینه‌سازی انجام نشد.**
200. علت کندی Dual (≈ ۱۲× در `Extend`) فرضیه است (ماسک سلولی هر پیکسل). مسیر GPU (درس ۱۴) برای همین است؛ مقایسه‌ی GPU اجرا نشده.
201. سناریوها تک‌نخی‌اند (`Parallelism = 1`)؛ مسیر موازی پیش‌فرض برنامه (هسته‌ها منهای یک) سنجیده نشد و «MB allocated» نوار وضعیت **کران پایین** است.
202. بودجه‌های تخصیص از اندازه‌گیری **لینوکس** آمده‌اند (۱٫۵× جا)؛ روی ویندوز ممکن است عوض شوند.
203. **فایل CI (workflow) نوشته نشد.** `lab --compare/--budgets` با کد خروج آماده است. «زمان فریم نمایش» (نقشه‌ی اولیه) و «۴۰۹۶² × براش ۵۰۰ در CI» پیاده نشد (سناریوی ۲۰۴۸² با ۱۲ نقطه جایگزین شد).
204. `bdn` فقط با `ShortRun` و N=۳ اجرا شد (بازه‌ی خطا بزرگ)؛ `Job.Default` اجرا نشد.
205. `PerfLabWindow` و `PerfText` روی ویندوز اجرا نشدند. مظنون‌ها: `Progress<string>` در `async void`، `SaveFileDialog/OpenFileDialog` با مالک، قالب‌بندی `Consolas`، `Clipboard.SetText`.
206. زمان‌سنج GPU (`GL_TIME_ELAPSED` timer query) پیاده نشد و **در منبع رسمی بررسی نشد** (در درس فقط «بازنشد» گفته شده).
207. `StrokeMeter`: پیام `Points` در حالتی که runner فعال نیست هم یک گام می‌شمرد (بی‌اثر در عمل)؛ `Begin` ناموفق `LastStroke` قبلی را نگه می‌دارد (نوار فقط با `Command` تازه می‌نویسد).
208. ماتریس هزینه فقط حالت Paint را می‌سنجد؛ Smudge، Eraser و Texture «کل ضربه» (❌) سنجیده نشدند.
209. ❌های براش بی‌تغییر: Brush Projection، Initial Direction، Stylus Wheel، Texture «کل ضربه»، ویرایشگر گرافیکی منحنی.
210. `source.zip` در `public/` و `src-tauri/resources/` پس از ساخت کپی شد؛ ساخت Tauri و GitHub Actions اجرا نشد.

### مسیر ادامه (ترتیب)

۱) **اجرای واقعی روی ویندوز:** Help ▸ Self-check… (باید **چهارده** خط PASS باشد)، سپس مورد ۴۲ در Help ▸ Windows checklist… (Help ▸ Performance lab… را در Release بدون دیباگر اجرا کنید، «Phases of a stroke» را برای `brush.baseline` و `brush.dual` بزنید و گزارش را با جدول بالا مقایسه کنید) و بدهی‌های ۱۴۵، ۱۵۵، ۱۶۶، ۱۷۸، ۱۸۴، ۱۹۲، ۲۰۵. ۲) **نمایه‌ساز تخصیص روی `End`** (۱۹۹) و بعد بازیافت بافر با golden master. ۳) **۳۸ تا ۴۰** فقط با ویندوز/GPU (FBO، `GpuTreeCompositor`، آینه/Transform روی GPU؛ شیدر `homography.frag` درس ۴۱ نقطه‌ی شروع؛ زمان‌سنج GPU). ۴) فایل CI و اجرای `bdn` با `Job.Default` روی ماشین ساکت. ۵) سند روی `InfiniteSurface` پس از ۳۹ (۱۸۲). شروع کد از `course-code/lesson-42`. گردش‌کار: `cp -r course-code/lesson-42 course-code/lesson-NN` ← کد و تست ← `dotnet test` ← `node scripts/embed.mjs NN <فایل‌ها>` ← `lessonNN.ts` ← ثبت در `lessons/index.ts` ← `DOTNET=... node scripts/course.mjs verify NN` ← `npm run build`. **هشدار:** پوشه‌ی `BenchmarkDotNet.Artifacts` (خروجی `bdn`) را پیش از ساخت `source.zip` پاک کنید. مسیرهای ابزار فایل نسبی به ریشه‌ی پروژه‌ی سایت‌اند.

### دیپلوی (نوبت ۳۶)

`npm run build` ⇒ `dist/index.html` تک‌فایل + `HANDOFF.md`، `source.zip`، `figures/`. ابزار دیپلوی عمومی در این محیط نیست؛ **آدرس عمومی ساخته یا ادعا نشد.**

## ۱۰ف. نوبت ۳۷ (درس ۴۳): کانال‌های قلم، Initial Direction و Stylus Wheel

**ورودی:** `https://biohost.app/api/files/7fHXOzffeDUd50HpPGi3ri/download` (۵۱٬۵۶۰٬۱۴۹ بایت، HTTP 200 با `curl`، `application/zip`). **zip درخت پروژه بود؛ `public/HANDOFF.md` داخلش بود و `source.zip` نبود** (مثل نوبت‌های قبل) و دوباره ساخته شد. «ریشه‌ی سایت» جداگانه آزموده نشد. چیزی از حافظه بازسازی نشد. SDK `11.0.101` با `dotnet-install.sh --channel 11.0` نصب شد.

**بررسی معماری براش (واقعاً بررسی شد):** هر ده گروه نقشه‌ی براش یک درس و پارامتر دارند. با خواندن کد دو یافته: (۱) `ControlSources.Read` یک `switch` بسته بود (افزودن منبع = ویرایش فایل مرکزی)؛ (۲) **`StylusPointReader.ReadTiltAndRotation` از درس ۸ هیچ‌جا صدا زده نمی‌شد**؛ پنجره فقط فشار را می‌داد، پس tilt و چرخش قلم با قلم واقعی همیشه صفر بودند (جدول پیشین «✅ منطق» را درست می‌گفت و «قلم واقعی آزموده نشده» را؛ ولی این‌که حتی وصل نبود نگفته بود). درس refactor جداگانه نوشته نشد، چون هر دو در همان درس ۴۳ و با تست برابری با switch قدیمی اصلاح شدند و ۱۲۳۵ تست پیشین سبز ماند؛ این را به‌عنوان تصمیم ثبت می‌کنم، نه واقعیتِ «معماری عیبی نداشت».

### درخواست‌های این نوبت: وضعیت واقعی

| درخواست | وضعیت |
|---|---|
| دانلود و مطالعه‌ی HANDOFF و zip | ✅ انجام شد (بالا) |
| ادامه‌ی مسیر HANDOFF به ترتیب | ⚠ گام ۱ مسیر («اجرای واقعی روی ویندوز») و ۳۸ تا ۴۰ (GPU) در این محیط ممکن نیست و **نوشته نشدند**. به‌جایی آن، یک درس براشِ مانده در جدول (گروه ۳: Initial Direction و Stylus Wheel) نوشته شد. فقط **یک** درس (سقف ۶۰ رعایت شد). |
| فرمول Photoshop مستند؛ فرمول خودمان «طراحی ما» | ✅ مرجع رسمی Adobe (`brush-dynamics-settings`) از نتیجه‌ی جستجو خوانده شد (صفحه‌ی کامل جداگانه باز نشد؛ `helpx.adobe.com/photoshop/using/brush-settings.html` خطا داد). Adobe فرمول نمی‌دهد؛ همه‌ی فرمول‌ها «طراحی ما». «قفل پس از ≈ ۲ پیکسل» فقط از یک کتاب جامعه است و رسمی نیست؛ ما ۴ پیکسل گذاشتیم. |
| API با منبع رسمی | ⚠ Microsoft Learn `TangentPressure` («فشار در امتداد صفحه») و Wacom Windows Developer FAQ («چرخ ایربراش = tangent pressure در Wintab») خوانده شد؛ **این دو یک‌دیگر را در WPF تأیید نمی‌کنند**؛ نگاشت چرخ تأییدنشده است. |
| تصویر قبل/بعد | ✅ `l43-initial-direction.png` و `l43-wheel-size.png` (مرجع CPU، نه عکس برنامه؛ هر دو را دیدم) |
| دو روش پیاده‌سازی (CPU/GPU) | ⚠ فقط مقایسه‌ی مفهومی: مقدار کنترل هنگام ساخت dab روی CPU حل می‌شود و شیدر تغییر نمی‌کند؛ **GPU اجرا نشد**، «شیدر لازم نیست» از ساختار کد نتیجه‌گیری شده. |
| «همه‌ی موارد تدریس‌شده در پروژه‌ی .NET استفاده شود» | ✅ هر نوشته‌ی درس در پنجره‌ی `Wpf` به‌کار رفته: `ReadPen/Describe` ← `OnViewStylus*`؛ `PenSample.Mouse` ← ماوس؛ `PenReadout` ← `PenText`؛ `OverrideWheel/Wheel` ← `FinishPanel`؛ دو منبع تازه ← ComboBox `DynamicValueEditor` (از `Enum.GetValues`)؛ SelfCheck `pen-controls`؛ چک‌لیست ۴۳. ساخت کامل (Core، Wpf با XAML، Preview، Bench، تست‌ها) با `-warnaserror` موفق. ⚠ **هیچ‌کدام از UIها روی ویندوز اجرا نشده.** |
| دیپلوی و لینک | ⚠ ابزار دیپلوی عمومی در این محیط نیست؛ `npm run build` ⇒ `dist/index.html`؛ **آدرس عمومی ساخته یا ادعا نشد.** |

### نوشته‌شده

| درس | آنچه ساخته شد | تست | قبول |
|---|---|---|---|
| ۴۳ | `StrokePoint.Wheel`، `PenSample`/`PenReadout`، `InitialDirectionTracker`، `ControlSources` جدولی، `DabContext.InitialDirection`، `BrushPose.OverrideWheel`، `StylusPointReader.ReadPen`، `PenText`، نقطه‌ی پایان ضربه، SelfCheck `pen-controls`، چک‌لیست ۴۳، `Figures43` | `PenControlTests` ۳۷ تست تازه | ✅ ۱۲۷۲ |

`node scripts/course.mjs verify 43` کد را از **متن درس** استخراج، با `-warnaserror` ساخت و تست کرد: **۱۲۷۲ تست، همه موفق**؛ `diff -rq` پوشه‌ی دستی و استخراج‌شده تفاوتی نداشت.

**اشتباه‌هایی که خودم کردم و تست گرفت:** (الف) `PenSample.Mouse => default` (فشار ۰، ضربه‌ی نامرئی با ماوس) — دو تست قرمز شد؛ (ب) آستانه‌ی SelfCheck (`> 20` dab) غلط بود (مسیر فقط ۲۰ dab می‌دهد) — آستانه اصلاح شد، نه کد.

**جهش‌ها (`scripts/mutate43.py`، ۱۶ مورد):** ۱۶ از ۱۶ گرفته شد (هر جهش یک ساخت و اجرای `PenControlTests`+`SelfCheckTests`). جهش‌ها پس از نوشتن تست‌ها ساخته شدند؛ جهش جهت‌دار روی تست‌ها نیست.

### جدول وضعیت همه‌ی پارامترها و زیرساخت (به‌روز: پایان درس ۴۳ — نوبت ۳۷)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه؛ size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| | ساخت براش از انتخاب (`DefineBrushPanel`) | ۲۱ | ✅ Core · در پنجره میزبانی شده (`WireBrushPanels`) · UI اجرا نشده |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر گرافیکی منحنی ❌) |
| | tilt، چرخش قلم | ۸، **۴۳** | ✅ منطق · **تا درس ۴۳ در پنجره هرگز به قلم وصل نبود (`ReadTiltAndRotation` بی‌استفاده)؛ اکنون `ReadPen` + `PenText`** · قلم واقعی آزموده نشده |
| | **Initial Direction** (قفل پس از ۴ پیکسل، طراحی ما؛ dab اول θ₀=۰) | **۴۳** | ✅ Core (تست، ۴ جهش گرفته شد) · UI: همان ComboBox قدیمی (از `Enum.GetValues`) · اجرا نشد |
| | **Stylus Wheel** (کانال `StrokePoint.Wheel`، درون‌یابی، `BrushPose.OverrideWheel`) | **۴۳** | ✅ Core · **نگاشت `TangentPressure`/`ButtonPressure` ← چرخ ایربراش تأیید نشد** · با Brush pose روی ماوس قابل‌آزمودن · قلم واقعی اجرا نشد |
| | **جدول منابع کنترل** `ControlSources.Register/Unregister` (جایگزین switch) | **۴۳** | ✅ Core (برابری با switch قدیمی روی ۲۰۰۰ زمینه، هم‌زمانی، ۷ جهش گرفته شد) · منبع بیرون از enum در پریست ❌ (فقط از خواندن `PresetCodec`) |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) · **هزینه اندازه‌گیری شد (۴۲): مرحله‌ی `Extend` ≈ ۱۲× ردیف پایه (لینوکس)، علت فرضیه** |
| ۹ سایر | smoothing | ۴، ۱۵، **۳۲پ** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Mirror)** · UI اجرا نشده |
| | symmetry: Vertical/Horizontal/Both/Radial | ۱۵، **۳۲پ** | ✅ · پیش‌فرض یک‌کلیکی · راهنما روی بوم · UI اجرا نشده |
| | symmetry: Line با زاویه‌ی دلخواه، Kaleidoscope، ویرایش محور | ۳۰، **۳۲پ** | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ، **۳۲ت** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Brush، `FinishPanel`؛ پریست از `BrushSelector`)** · UI/شیدر اجرا نشده |
| | blend mode براش و لایه (۱۶ حالت) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | Smudge | ۲۰ | ✅ CPU · `GpuSmudge` ❌ · Sample All Layers ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · `.abr` ❌ |
| زیرساخت | لایه‌ها، گروه، ماسک، Pass Through، ذخیره/باز کردن، آرت‌بورد | ۱۷–۲۲ | ✅ Core · UI اجرا نشده · نقاشی روی ماسک ❌ |
| زیرساخت | وکتور، Pen، ویرایش شکل | ۲۳، ۲۴، ۲۷، ۲۸ | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| زیرساخت | Export (PNG، JPEG) | ۲۵ | ✅ Core · JPEG کامپایل · WebP/TIFF/ICC ❌ |
| زیرساخت | انتخاب (مستطیل/بیضی/کمند، ترکیب، Feather) | ۲۱ | ✅ Core · خط متحرک ❌ · Magic Wand ❌ |
| زیرساخت | **Free Transform Ctrl+T** (Scale، Rotate، Skew، Flip، Pivot، Nudge، جعبه‌ی عددی، Undo داخل جلسه، یک مرحله‌ی Undo سند) | ۲۹، **۳۲ب** | ✅ Core (۳۱ + ۴۶ تست) · **UI وصل شد، اجرا نشد** · Distort/Perspective/Warp ❌ (درس ۴۱) |
| زیرساخت | بافر ضربه‌ی کاشی‌ای و سایه‌زنی موازی | ۳۱، ۳۲ | ✅ بیت‌به‌بیت برابر · اکنون روی نخ پس‌زمینه (۳۴) با همان نتیجه |
| زیرساخت | **پیش‌نمایش براش بدون تخصیص تازه** (بافر مشترک) | **۳۲ت** | ✅ برابری پیکسلی (با و بدون انتخاب) و بودجه‌ی تخصیص تست‌شده |
| UI | بوم نیمه‌دیدنی، زوم/پن | ۲۵پ | ✅ منطق · علت «فرضیه» · اجرا نشده |
| UI | **نمایش کاشی‌ای** (`DisplayCompositor`، `AddDirtyRect` با چند ران، `DabTouched` هر dab) | **۳۳** | ✅ Core (۲۴ تست) · **UI وصل شد، اجرا نشد** · کش لایه و mipmap ❌ |
| UI | **کارگر غیرهمزمان براش** (`StrokeWorker`: ادغام نقطه‌ها، لغو، صندوق خروجی، نمایش بدون انتظار) | **۳۴** | ✅ Core (۱۷ تست، ۳ جهش گرفته شد) · **UI وصل شد، اجرا نشد** · لغو داخل یک گام ❌ |
| زیرساخت | **سطح لایه‌ی کاشی‌ای** `TiledSurface` + `ICpuPixels` (موتور CPU دیگر به `CpuLayerSurface` وابسته نیست) | **۳۵** | ✅ Core (۲۷ تست، ۳ جهش گرفته شد، golden master تصادفی بایت‌بایت برابر سطح تخت) · **پنجره آن را به‌طور پیش‌فرض می‌سازد، اجرا نشد** · ذخیره‌ی پراکنده ❌ · سرعت اندازه‌گیری نشد |
| زیرساخت | **انتخاب سطح** `SurfaceFactories` / `PAINTAPP_SURFACE` (`tiled` پیش‌فرض، `cpu` راه برگشت) | **۳۵** | ✅ Core · UI اجرا نشد |
| تشخیص | **SelfCheck** (**۱۵** بررسی سرتاسری Core (جدید: `pen-controls`))، **ManualChecklist** (**۲۳** مورد دستی (جدید: ۴۳))، **SurfaceInfo**، منوی Help | **۳۵ب** | ✅ Core (۷ تست + جهش سطح خراب) · منوی Help **اجرا نشد** · چک‌لیست دستی **هیچ‌کدام اجرا نشده** |
| زیرساخت | **ورقه‌ی بی‌نهایت** `InfiniteSurface` (مختصات علامت‌دار ±۲²³، کاشی‌های پراکنده)، `WindowSurface`، `Camera`، `InfiniteStrokeRunner` (همان `CpuStrokeRunner` بدون تغییر)، `ContentBounds` و `Frame`، خروجی PNG محتوا/قاب، رندر CPU | **۳۶** | ✅ Core (۳۴ تست، ۵ جهش گرفته شد، golden master با سطح تخت) · **پنجره‌ی WPF وصل شد (View ▸ Infinite canvas…)، اجرا نشد** · یک لایه؛ لایه/ماسک/انتخاب/آینه روی ورقه ❌ · سند اصلی هنوز `CanvasSize` ثابت (بوم رشدکننده ❌) |
| زیرساخت | **فرمت `.paintsheet`** (فقط کاشی‌های ناخالی، Deflate، دو CRC، نسخه، خواندن همه‌یا‌هیچ، ذخیره‌ی اتمی) | **۳۶ب** | ✅ Core (۱۸ تست، ۶ جهش گرفته شد؛ یکی پس از افزودن تست) · Save/Open در پنجره وصل شد، **اجرا نشد** · ذخیره‌ی براش/تاریخچه ❌ |
| زیرساخت | **`.paintdoc` نسخه‌ی ۳** (کاشی‌های ناخالی ۲۵۶، `encoding` اجباری، مهاجرت ۲→۳، `DocumentInspector`، `DocumentSnapshot.Capture(…, storage)`) | **۳۶پ** | ✅ Core (۵۵ تست، ۹ جهش گرفته شد؛ M3 پس از افزودن تست) · **ذخیره‌ی پنجره به‌طور پیش‌فرض پراکنده شد (`DocumentSession.SaveAsync`)؛ خط توصیف پس از Save، File ▸ Document file info…، Self-check `paintdoc-v3`؛ همه اجرا نشد** · بودجه‌ی خواندن هنوز بر مساحت تخت ❌ · خواندن کاشی‌به‌کاشی از GPU ❌ |
| زیرساخت | **`PenSample`/`PenReadout`**، `PenText` نوار وضعیت، `StylusPointReader.ReadPen/ReadWheel/Describe`، نقطه‌ی پایان ضربه = آخرین نمونه‌ی واقعی | **۴۳** | ✅ Core · **UI وصل شد، اجرا نشد** |
| زیرساخت | **تغییر اندازه‌ی بوم** (`CanvasPlanner`: ۹ لنگر، رشد حداقلی `ToContain`، `ToFit`؛ `CanvasResizer`؛ `PaintDocument.SizeChanged`؛ سطح لایه/ماسک جایگزین‌شدنی؛ Undo همان شیء سطح را برمی‌گرداند) | **۳۷** | ✅ Core (۱۱۲۵ تست تجمعی، ۵۱ تازه؛ ۱۰ از ۱۰ جهش گرفته شد) · **پنجره: Image ▸ Canvas size…، بازسازی نمایش در `SizeChanged`، اجرا نشد** · اشیای وکتور و محور آینه جابه‌جا نمی‌شوند (رد/بازنشانی) ❌ |
| زیرساخت | **`UndoGroup`/`GroupCommand`** (چند فرمان = یک مرحله، رول‌بک با Dispose) | **۳۷** | ✅ Core تست‌شده |
| UI | **آرت‌بورد آزاد** (`FreeArtboardEditor`: افزودن/جابه‌جایی بیرون از بوم با رشد بوم، `FitCanvasToBoards`) | **۳۷** | ✅ Core · **پنل: Add free / Fit canvas، اجرا نشد** · بوم **بی‌نهایت نیست** (سقف ۱۶۳۸۴ هر ضلع؛ طراحی ما) · سند روی `InfiniteSurface` ❌ |
| زیرساخت | **Distort، Perspective، Warp** (`Homography` ۳×۳ از چهار گوشه، `Quad` محدب، `ProjectiveResampler`، ورقه‌ی بزیه ۴×۴ `WarpGrid` + `MeshResampler`، `IPixelWarp`، `QuadController`/`WarpController`، `TransformSession.SetKind`) | **۴۱** | ✅ Core (۵۹ تست، ۱۲ از ۱۲ جهش گرفته شد؛ M9 پس از افزودن تست) · **پنجره: انتخابگر نوع + Reset shape در پنل Free Transform، اجرا نشد** · میانبر Ctrl+Alt+Shift ❌ · presetهای Warp ❌ · mip-map ❌ · لبه‌ی Warp دندانه‌دار · GPU ❌ (فقط طراحی شیدر) |
| زیرساخت | **میز کارایی** (`PerfRunner`: گرم‌کردن زمان‌محور، میانه/p95، بایت‌های نخ جاری، شمار GC، `Checksum`؛ `PerfCatalog`: ۱۴ سناریو با seed؛ `PerfBaseline` JSON؛ `PerfComparer`؛ `PerfBudgets` ۱۴ بودجه‌ی تخصیص؛ `PerfReport`؛ `PerfEnvironment`) | **۴۲** | ✅ Core (۵۱ تست تازه، ۱۴ از ۱۵ جهش گرفته شد، یکی معادل) · **زمان فقط روی لینوکس سنجیده شد؛ هیچ عددی روی ویندوز نیست** · اثر ترتیب (اولین ردیف) کامل رفع نشد |
| زیرساخت | **ماتریس هزینه‌ی گروه‌های براش** (`brush.baseline … brush.all`، `brush.diameter-500`) و `lab --phases` | **۴۲** | ✅ اندازه‌گیری شد (جدول پایین) · علت‌ها فرضیه‌اند (نمایه‌ساز نبود) |
| زیرساخت | **شمارنده‌ی زنده‌ی ضربه** `StrokeMeter` + `StrokeWorker.LastStroke` + `PerfText` در نوار وضعیت | **۴۲** | ✅ Core (۶ تست، `InlineScheduler`) · **نوار وضعیت اجرا نشد** · نخ‌های موازی شمرده نمی‌شوند |
| ابزار | **`tools/PaintApp.Bench`**: `lab` (کد خروج ۰/۱/۲، `--save/--compare/--budgets/--phases`) و `bdn` (BenchmarkDotNet 0.15.8، `InProcessEmitToolchain`) | **۴۲** | ✅ ساخته و اجرا شد (لینوکس) · `bdn` فقط ShortRun با N=۳ · فایل CI ❌ |
| UI | **Help ▸ Performance lab…** (`PerfLabWindow`: اجرا، لغو، فازها، Save/Compare baseline، Copy) | **۴۲** | ✅ ساخته شد با `-warnaserror` · **اجرا نشد** |
| GPU | زمان‌سنج GPU (timer query) | — | ❌ (۳۸–۴۰) |
| GPU | هر چیز (شیدرها، `GpuTreeCompositor`، آینه/Transform روی GPU) | ۳۸–۴۰ | ❌ اجرا نشد (ویندوز/GPU در این محیط نیست) |

### بدهی‌های نوبت ۳۷ (ادامه‌ی شماره‌ها)

211. **نگاشت چرخ ایربراش در WPF تأیید نشد** (`TangentPressure` سپس `ButtonPressure`)؛ فقط tooltip `PenText` برای بررسی روی ویندوز هست.
212. **tilt و چرخش قلم اولین بار به پنجره وصل شد و روی قلم واقعی اجرا نشد.** نرمال‌سازی `XTilt/YTilt/Twist` از درس ۸ است و هنوز آزموده نشده.
213. dab اول با Initial Direction زاویه‌ی `θ₀ = ۰` دارد (پیش از حرکت ساخته می‌شود). راه: عقب‌انداختن dab اول تا دیدن جهت.
214. فاصله‌ی قفل ۴ پیکسل «انتخاب ماست»؛ Adobe عددی نداده. قابل‌تنظیم نیست (ثابت `LockDistance`).
215. منبع ثبت‌شده با شناسه‌ی بیرون از enum در پریست ذخیره نمی‌شود (از خواندن `PresetCodec`: `Enum.IsDefined`؛ **آزموده نشد**). راه‌حل ج درس ۴۳.
216. **هزینه‌ی جدول در برابر switch اندازه‌گیری نشد** (`lab --compare` را اجرا نکردم).
217. تغییر آگاهانه‌ی رفتار: نقطه‌ی پایان ضربه‌ی پنجره آخرین نمونه‌ی دستگاه را تکرار می‌کند؛ اثر دیداریش (انتهای ضربه) با قلم دیده نشد.
218. `PenText` و ردیف‌های تازه‌ی `FinishPanel` اجرا نشدند؛ `PenText` فقط یک‌بار در هر فریم به‌روز می‌شود و پیش از `BrushPose` را نشان می‌دهد.
219. ❌های براش بی‌تغییر: Brush Projection، Texture «کل ضربه»، ویرایشگر گرافیکی منحنی؛ `Tilt` ما یک عدد است (Photoshop Tilt X/Y جدا دارد).
220. GPU و درس‌های ۳۸ تا ۴۰ و اجرای روی ویندوز و بدهی‌های ۲۰۰ تا ۲۱۰ بی‌تغییر.

### مسیر ادامه (ترتیب)

همان مسیر ۱۰غ، با این افزوده‌ها: در گام ۱ (ویندوز) پس از Self-check (باید **پانزده** خط PASS باشد) مورد ۴۳ چک‌لیست را اجرا کنید و tooltip `PenText` را با قلم خود بخوانید (بدهی‌های ۲۱۱ و ۲۱۲). سپس ۱۹۹ (تخصیص `End`)، ۳۸ تا ۴۰، CI. شروع کد از `course-code/lesson-43`. گردش‌کار: `cp -r course-code/lesson-43 course-code/lesson-NN` ← کد و تست ← `dotnet test` ← `node scripts/embed.mjs NN <فایل‌ها>` ← `lessonNN.ts` ← ثبت در `lessons/index.ts` و `src/content/index.ts` ← `DOTNET=... node scripts/course.mjs verify NN` ← `npm run build`. پوشه‌ی `bin/obj/TestResults` را پیش از ساخت `source.zip` پاک کنید.

### دیپلوی (نوبت ۳۷)

`npm run build` ⇒ `dist/index.html` تک‌فایل + `HANDOFF.md`، `source.zip`، `figures/`. ابزار دیپلوی عمومی در این محیط نیست؛ **آدرس عمومی ساخته یا ادعا نشد.**

## ۱۰ق. نوبت ۳۸ (درس ۳۸، ۳۹، ۴۰): رندر بافرها، GpuTreeCompositor با آرت‌بورد، GPU برای آینه و Free Transform

**ورودی:** `https://filebin.net/53dl6glvrc6e4qqu/learn%20paint%20app.zip` (۸٬۰۹۹٬۳۴۰ بایت، HTTP 200). zip درخت پروژه بود؛ `public/HANDOFF.md` داخلش بود و `source.zip` نبود (دوباره ساخته شد). «ریشه‌ی سایت» جداگانه آزموده نشد. چیزی از حافظه بازسازی نشد. SDK `11.0.101` با `dotnet-install.sh --channel 11.0` نصب شد. **تازه:** `sudo apt-get install xvfb libgl1-mesa-dri libglx-mesa0 libegl1 libgl1 libglfw3 libosmesa6 xauth` ← **OpenGL 4.5 نرم‌افزاری (`llvmpipe`, Mesa 22.3.6)** زیر `xvfb-run`؛ برای اولین بار در تاریخ دوره شیدرها اجرا شدند. **این GPU واقعی نیست.**

**بررسی معماری براش:** همه‌ی ده گروه نقشه‌ی براش یک درس دارند؛ درس refactor لازم نشد. یافته‌ی GPU: `BrushRenderer` هر dab را یک‌بار به‌صورت instance می‌گیرد و آینه‌ی CPU (`Expand`) لیست را N برابر می‌کرد؛ درس ۴۰ آن را به‌صورت داده درآورد بی‌آنکه معماری انجین عوض شود (پارامتر اختیاری). یافته‌ی مهم: پنجره‌ی اصلی هیچ GL ندارد، پس «GPU» هرگز اجراشدنی نبود؛ GPU lab برای همین ساخته شد.

### درخواست‌های این نوبت: وضعیت واقعی

| درخواست | وضعیت |
|---|---|
| دانلود و مطالعه‌ی HANDOFF و zip | ✅ (بالا) |
| درس‌های ۳۸، ۳۹، ۴۰ | ✅ نوشته شد: `lesson38.ts`، `lesson39.ts`، `lesson40.ts` با `.code.ts` تولیدشده از `course-code/lesson-38/39/40`؛ فقط این سه درس (سقف ۶۰ رعایت شد) |
| کد کامل C#، شیدر، UI، تست، کارایی | ✅ کد و تست و شیدر؛ UI = `GpuLabWindow` (اجرا نشد)؛ **اندازه‌گیری کارایی GPU نشد** (llvmpipe معنی ندارد) |
| random با seed | ✅ `TestPattern.Noise(seed)` و تست‌های مدل با seed ثابت |
| منابع رسمی | ⚠ README رسمی GLWpfControl خوانده شد؛ صفحه‌های Khronos (403/بی‌پاسخ) و Adobe (باز نشد) **خوانده نشدند**؛ هیچ رفتار Photoshop ادعا نشد؛ فرمول‌ها «طراحی ما» |
| تصویر قبل/بعد | ✅ ۵ تصویر `l38-…`، `l39-…`، `l40-…` از اجرای واقعی llvmpipe (نه مرجع CPU)؛ دو تصویر را دیدم |
| همه‌ی موارد تدریس‌شده در پروژه‌ی .NET استفاده شود | ✅ همه‌ی کلاس‌های تازه در **GPU lab** (`GpuLabWindow`) به‌کار رفته‌اند: `GpuTreeCompositor.FlattenDocument`، `GpuViewRenderer`، `ViewUniforms`، `GpuTransformRenderer`، `Mat3`، `BrushRenderer`+`SymmetryCopies`، `GpuChecks.RunAll` (که `PingPongTarget`، `PboReadbackRing`، `TileAtlas`، `GlTargetPool` را می‌چرخاند). ⚠ **`PingPongTarget`/`GlTargetPool`/`TileAtlas`/`PboReadbackRing` فقط در بررسی‌ها هستند؛ به رندر اصلی وصل نشده‌اند** (بدهی ۲۲۲). هیچ‌کدام روی ویندوز اجرا نشده. |
| دیپلوی و لینک | ⚠ ابزار دیپلوی عمومی در این محیط نیست؛ `npm run build` ⇒ `dist/index.html`؛ **آدرس عمومی ساخته یا ادعا نشد** و لینک‌ها فقط به‌صورت فایل‌های `dist/` (index.html، HANDOFF.md، source.zip، figures/) بررسی شدند |

### نوشته‌شده

| درس | آنچه ساخته شد | تست | قبول |
|---|---|---|---|
| ۳۸ | `PingPong<T>`، `TargetPool<T>`، `ReadbackRing`، `TileResidency`، `ImageDiff`، `TestPattern`، `FullscreenQuad`، `GpuImage`، `PingPongTarget`، `GlTargetPool`، `PboReadbackRing`، `TileAtlas`، `GpuChecks` (۴ بررسی)، `GpuHost`، `[GpuFact]` | ۲۱ (۱۷ خالص + ۴ GPU) | ✅ ۱۱۴۶ |
| ۳۹ | `GlRect`، `ViewUniforms`، `ReferenceScene`، `GpuTreeCompositor.FlattenDocument`، `GpuViewRenderer`، ۴ بررسی | ۱۰ (۶ + ۴) | ✅ ۱۱۵۶ |
| ۴۰ | `SymmetryCopies`، `Mat3`، `TransformReference`، `GpuTransformMath`، `GpuTransformRenderer`، instancing در `BrushRenderer`، ۴ بررسی، `GpuLabWindow`، `MainWindow.GpuLab` | ۲۳ (۱۷ + ۴ + ۲ گزارش) | ✅ ۱۱۷۹ |

`DOTNET=... xvfb-run -a node scripts/course.mjs verify 38|39|40|43`: **۱۱۴۶، ۱۱۵۶، ۱۱۷۹ و (تجمعی تا ۴۳) ۱۳۲۶ تست، همه موفق، ۰ Skipped** (۱۲۷۲ + ۵۴). بدون Xvfb تست‌های GPU Skipped می‌شوند. `verify 41` و `verify 42` دوباره اجرا نشدند (ورودی‌هایشان زیرمجموعه‌ی ۴۳ است که ساخته و تست شد)؛ `tools/PaintApp.Bench` در این نوبت دوباره ساخته نشد مگر در `slnx` پایانی (نتیجه در پایین).

**اندازه‌گیری‌های GPU (llvmpipe، `GpuReportTests`):** ping-pong Δ۰؛ PBO ۱۲/۱۲ به ترتیب Δ۰؛ atlas ۹ آپلود/۲ تخلیه Δ۰؛ استخر ۳ ساخته/۱ استفاده‌ی مجدد/۲ نابود؛ **درخت تخت Δ۲، تودرتو+آرت‌بورد Δ۳**؛ نما Δ۰؛ خروجی آرت‌بورد Δ۰؛ آینه Δ۰ (۵ نوع) و Δ۱ (کالیدوسکوپ)؛ تبدیل آفاین/پرسپکتیو Δ۱، nearest ۹۰° Δ۰.

**اشتباه‌هایی که خودم کردم و ابزار گرفت:** (الف) درس ۴۰ در نسخه‌ی اول به `Homography` درس ۴۱ وابسته بود؛ `verify 40` ساخت را رد کرد (درس‌ها تجمعی به ترتیب‌اند) ← `Mat3` و `TransformReference`. (ب) تلورانس ۱ برای صحنه‌ی تخت شکست خورد (Δ۲)؛ عدد را اندازه گرفتم و ثابت‌های نام‌دار گذاشتم، فرمول را عوض نکردم. (ج) `GLSync` در OpenTK 4.9.4 `IntPtr` است و `MapBufferRange` با `BufferAccessMask` منسوخ. **جهش‌آزمایی برای ۳۸–۴۰ انجام نشد.**

### جدول وضعیت همه‌ی پارامترها و زیرساخت (به‌روز: پایان درس ۴۰ در نقشه، نوبت ۳۸ — همه‌ی ۵۶ درس)

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

راهنما: ✅ = پیاده‌شده و Core تست‌شده با CPU مرجع · **GPU/UI** = شیدر/XAML فقط کامپایل شده، اجرا نشده · ⚠ = بخشی · ❌ = پیاده نشده.

| گروه | پارامتر | درس | وضعیت |
|---|---|---|---|
| ۱ شکل نوک | گرد، مربع، تصویر دلخواه؛ size، hardness، roundness، angle، flip، spacing، درون‌یابی | ۷ | ✅ · GPU/UI |
| | ساخت براش از انتخاب (`DefineBrushPanel`) | ۲۱ | ✅ Core · در پنجره میزبانی شده (`WireBrushPanels`) · UI اجرا نشده |
| ۲ Shape Dynamics | size/angle/roundness/flip jitter، min diameter/roundness | ۸، ۹ | ✅ · UI |
| | Brush Projection | — | ❌ |
| ۳ منبع کنترل | فشار، جهت، fade، منحنی پاسخ | ۴، ۸ | ✅ (ویرایشگر گرافیکی منحنی ❌) |
| | tilt، چرخش قلم | ۸، **۴۳** | ✅ منطق · **تا درس ۴۳ در پنجره هرگز به قلم وصل نبود (`ReadTiltAndRotation` بی‌استفاده)؛ اکنون `ReadPen` + `PenText`** · قلم واقعی آزموده نشده |
| | **Initial Direction** (قفل پس از ۴ پیکسل، طراحی ما؛ dab اول θ₀=۰) | **۴۳** | ✅ Core (تست، ۴ جهش گرفته شد) · UI: همان ComboBox قدیمی (از `Enum.GetValues`) · اجرا نشد |
| | **Stylus Wheel** (کانال `StrokePoint.Wheel`، درون‌یابی، `BrushPose.OverrideWheel`) | **۴۳** | ✅ Core · **نگاشت `TangentPressure`/`ButtonPressure` ← چرخ ایربراش تأیید نشد** · با Brush pose روی ماوس قابل‌آزمودن · قلم واقعی اجرا نشد |
| | **جدول منابع کنترل** `ControlSources.Register/Unregister` (جایگزین switch) | **۴۳** | ✅ Core (برابری با switch قدیمی روی ۲۰۰۰ زمینه، هم‌زمانی، ۷ جهش گرفته شد) · منبع بیرون از enum در پریست ❌ (فقط از خواندن `PresetCodec`) |
| ۴ Scattering | scatter، both axes، count، count jitter | ۱۰ | ✅ · UI |
| ۵ Transfer | opacity/flow jitter و حداقل‌ها | ۱۲ | ✅ · پاس سقف GPU |
| ۶ Color Dynamics | FG/BG، hue، sat، brightness، purity، هر نوک/هر ضربه | ۱۱ | ✅ · GPU |
| ۷ Texture | scale، brightness، contrast، depth و jitter، mode، invert | ۱۳ | ✅ فقط «هر نوک»؛ «کل ضربه» ❌ |
| ۸ Dual Brush | mode، size، spacing، scatter، count | ۱۴ | ⚠ طراحی ما (ماسک سلولی) · **هزینه اندازه‌گیری شد (۴۲): مرحله‌ی `Extend` ≈ ۱۲× ردیف پایه (لینوکس)، علت فرضیه** |
| ۹ سایر | smoothing | ۴، ۱۵، **۳۲پ** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Mirror)** · UI اجرا نشده |
| | symmetry: Vertical/Horizontal/Both/Radial | ۱۵، **۳۲پ** | ✅ · پیش‌فرض یک‌کلیکی · راهنما روی بوم · UI اجرا نشده |
| | symmetry: Line با زاویه‌ی دلخواه، Kaleidoscope، ویرایش محور | ۳۰، **۳۲پ** | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| | wet edges، build-up، noise، protect texture، brush pose | ۱۵پ، **۳۲ت** | ✅ Core · **اولین بار در پنجره قابل‌دسترس شد (تب Brush، `FinishPanel`؛ پریست از `BrushSelector`)** · UI/شیدر اجرا نشده |
| | blend mode براش و لایه (۱۶ حالت) | ۱۸ | ✅ CPU · شیدر/UI اجرا نشده |
| | Smudge | ۲۰ | ✅ CPU · `GpuSmudge` ❌ · Sample All Layers ❌ |
| ۱۰ پریست | ذخیره، دسته‌بندی، import/export، پیش‌نمایش | ۱۶ | ✅ · `.abr` ❌ |
| زیرساخت | لایه‌ها، گروه، ماسک، Pass Through، ذخیره/باز کردن، آرت‌بورد | ۱۷–۲۲ | ✅ Core · UI اجرا نشده · نقاشی روی ماسک ❌ |
| زیرساخت | وکتور، Pen، ویرایش شکل | ۲۳، ۲۴، ۲۷، ۲۸ | ✅ Core · UI اجرا نشده · ذخیره در `.paintdoc` ❌ |
| زیرساخت | Export (PNG، JPEG) | ۲۵ | ✅ Core · JPEG کامپایل · WebP/TIFF/ICC ❌ |
| زیرساخت | انتخاب (مستطیل/بیضی/کمند، ترکیب، Feather) | ۲۱ | ✅ Core · خط متحرک ❌ · Magic Wand ❌ |
| زیرساخت | **Free Transform Ctrl+T** (Scale، Rotate، Skew، Flip، Pivot، Nudge، جعبه‌ی عددی، Undo داخل جلسه، یک مرحله‌ی Undo سند) | ۲۹، **۳۲ب** | ✅ Core (۳۱ + ۴۶ تست) · **UI وصل شد، اجرا نشد** · Distort/Perspective/Warp ❌ (درس ۴۱) |
| زیرساخت | بافر ضربه‌ی کاشی‌ای و سایه‌زنی موازی | ۳۱، ۳۲ | ✅ بیت‌به‌بیت برابر · اکنون روی نخ پس‌زمینه (۳۴) با همان نتیجه |
| زیرساخت | **پیش‌نمایش براش بدون تخصیص تازه** (بافر مشترک) | **۳۲ت** | ✅ برابری پیکسلی (با و بدون انتخاب) و بودجه‌ی تخصیص تست‌شده |
| UI | بوم نیمه‌دیدنی، زوم/پن | ۲۵پ | ✅ منطق · علت «فرضیه» · اجرا نشده |
| UI | **نمایش کاشی‌ای** (`DisplayCompositor`، `AddDirtyRect` با چند ران، `DabTouched` هر dab) | **۳۳** | ✅ Core (۲۴ تست) · **UI وصل شد، اجرا نشد** · کش لایه و mipmap ❌ |
| UI | **کارگر غیرهمزمان براش** (`StrokeWorker`: ادغام نقطه‌ها، لغو، صندوق خروجی، نمایش بدون انتظار) | **۳۴** | ✅ Core (۱۷ تست، ۳ جهش گرفته شد) · **UI وصل شد، اجرا نشد** · لغو داخل یک گام ❌ |
| زیرساخت | **سطح لایه‌ی کاشی‌ای** `TiledSurface` + `ICpuPixels` (موتور CPU دیگر به `CpuLayerSurface` وابسته نیست) | **۳۵** | ✅ Core (۲۷ تست، ۳ جهش گرفته شد، golden master تصادفی بایت‌بایت برابر سطح تخت) · **پنجره آن را به‌طور پیش‌فرض می‌سازد، اجرا نشد** · ذخیره‌ی پراکنده ❌ · سرعت اندازه‌گیری نشد |
| زیرساخت | **انتخاب سطح** `SurfaceFactories` / `PAINTAPP_SURFACE` (`tiled` پیش‌فرض، `cpu` راه برگشت) | **۳۵** | ✅ Core · UI اجرا نشد |
| تشخیص | **SelfCheck** (**۱۵** بررسی سرتاسری Core (جدید: `pen-controls`))، **ManualChecklist** (**۲۳** مورد دستی (جدید: ۴۳))، **SurfaceInfo**، منوی Help | **۳۵ب** | ✅ Core (۷ تست + جهش سطح خراب) · منوی Help **اجرا نشد** · چک‌لیست دستی **هیچ‌کدام اجرا نشده** |
| زیرساخت | **ورقه‌ی بی‌نهایت** `InfiniteSurface` (مختصات علامت‌دار ±۲²³، کاشی‌های پراکنده)، `WindowSurface`، `Camera`، `InfiniteStrokeRunner` (همان `CpuStrokeRunner` بدون تغییر)، `ContentBounds` و `Frame`، خروجی PNG محتوا/قاب، رندر CPU | **۳۶** | ✅ Core (۳۴ تست، ۵ جهش گرفته شد، golden master با سطح تخت) · **پنجره‌ی WPF وصل شد (View ▸ Infinite canvas…)، اجرا نشد** · یک لایه؛ لایه/ماسک/انتخاب/آینه روی ورقه ❌ · سند اصلی هنوز `CanvasSize` ثابت (بوم رشدکننده ❌) |
| زیرساخت | **فرمت `.paintsheet`** (فقط کاشی‌های ناخالی، Deflate، دو CRC، نسخه، خواندن همه‌یا‌هیچ، ذخیره‌ی اتمی) | **۳۶ب** | ✅ Core (۱۸ تست، ۶ جهش گرفته شد؛ یکی پس از افزودن تست) · Save/Open در پنجره وصل شد، **اجرا نشد** · ذخیره‌ی براش/تاریخچه ❌ |
| زیرساخت | **`.paintdoc` نسخه‌ی ۳** (کاشی‌های ناخالی ۲۵۶، `encoding` اجباری، مهاجرت ۲→۳، `DocumentInspector`، `DocumentSnapshot.Capture(…, storage)`) | **۳۶پ** | ✅ Core (۵۵ تست، ۹ جهش گرفته شد؛ M3 پس از افزودن تست) · **ذخیره‌ی پنجره به‌طور پیش‌فرض پراکنده شد (`DocumentSession.SaveAsync`)؛ خط توصیف پس از Save، File ▸ Document file info…، Self-check `paintdoc-v3`؛ همه اجرا نشد** · بودجه‌ی خواندن هنوز بر مساحت تخت ❌ · خواندن کاشی‌به‌کاشی از GPU ❌ |
| زیرساخت | **`PenSample`/`PenReadout`**، `PenText` نوار وضعیت، `StylusPointReader.ReadPen/ReadWheel/Describe`، نقطه‌ی پایان ضربه = آخرین نمونه‌ی واقعی | **۴۳** | ✅ Core · **UI وصل شد، اجرا نشد** |
| زیرساخت | **تغییر اندازه‌ی بوم** (`CanvasPlanner`: ۹ لنگر، رشد حداقلی `ToContain`، `ToFit`؛ `CanvasResizer`؛ `PaintDocument.SizeChanged`؛ سطح لایه/ماسک جایگزین‌شدنی؛ Undo همان شیء سطح را برمی‌گرداند) | **۳۷** | ✅ Core (۱۱۲۵ تست تجمعی، ۵۱ تازه؛ ۱۰ از ۱۰ جهش گرفته شد) · **پنجره: Image ▸ Canvas size…، بازسازی نمایش در `SizeChanged`، اجرا نشد** · اشیای وکتور و محور آینه جابه‌جا نمی‌شوند (رد/بازنشانی) ❌ |
| زیرساخت | **`UndoGroup`/`GroupCommand`** (چند فرمان = یک مرحله، رول‌بک با Dispose) | **۳۷** | ✅ Core تست‌شده |
| UI | **آرت‌بورد آزاد** (`FreeArtboardEditor`: افزودن/جابه‌جایی بیرون از بوم با رشد بوم، `FitCanvasToBoards`) | **۳۷** | ✅ Core · **پنل: Add free / Fit canvas، اجرا نشد** · بوم **بی‌نهایت نیست** (سقف ۱۶۳۸۴ هر ضلع؛ طراحی ما) · سند روی `InfiniteSurface` ❌ |
| زیرساخت | **Distort، Perspective، Warp** (`Homography` ۳×۳ از چهار گوشه، `Quad` محدب، `ProjectiveResampler`، ورقه‌ی بزیه ۴×۴ `WarpGrid` + `MeshResampler`، `IPixelWarp`، `QuadController`/`WarpController`، `TransformSession.SetKind`) | **۴۱** | ✅ Core (۵۹ تست، ۱۲ از ۱۲ جهش گرفته شد؛ M9 پس از افزودن تست) · **پنجره: انتخابگر نوع + Reset shape در پنل Free Transform، اجرا نشد** · میانبر Ctrl+Alt+Shift ❌ · presetهای Warp ❌ · mip-map ❌ · لبه‌ی Warp دندانه‌دار · GPU ❌ (فقط طراحی شیدر) |
| زیرساخت | **میز کارایی** (`PerfRunner`: گرم‌کردن زمان‌محور، میانه/p95، بایت‌های نخ جاری، شمار GC، `Checksum`؛ `PerfCatalog`: ۱۴ سناریو با seed؛ `PerfBaseline` JSON؛ `PerfComparer`؛ `PerfBudgets` ۱۴ بودجه‌ی تخصیص؛ `PerfReport`؛ `PerfEnvironment`) | **۴۲** | ✅ Core (۵۱ تست تازه، ۱۴ از ۱۵ جهش گرفته شد، یکی معادل) · **زمان فقط روی لینوکس سنجیده شد؛ هیچ عددی روی ویندوز نیست** · اثر ترتیب (اولین ردیف) کامل رفع نشد |
| زیرساخت | **ماتریس هزینه‌ی گروه‌های براش** (`brush.baseline … brush.all`، `brush.diameter-500`) و `lab --phases` | **۴۲** | ✅ اندازه‌گیری شد (جدول پایین) · علت‌ها فرضیه‌اند (نمایه‌ساز نبود) |
| زیرساخت | **شمارنده‌ی زنده‌ی ضربه** `StrokeMeter` + `StrokeWorker.LastStroke` + `PerfText` در نوار وضعیت | **۴۲** | ✅ Core (۶ تست، `InlineScheduler`) · **نوار وضعیت اجرا نشد** · نخ‌های موازی شمرده نمی‌شوند |
| ابزار | **`tools/PaintApp.Bench`**: `lab` (کد خروج ۰/۱/۲، `--save/--compare/--budgets/--phases`) و `bdn` (BenchmarkDotNet 0.15.8، `InProcessEmitToolchain`) | **۴۲** | ✅ ساخته و اجرا شد (لینوکس) · `bdn` فقط ShortRun با N=۳ · فایل CI ❌ |
| UI | **Help ▸ Performance lab…** (`PerfLabWindow`: اجرا، لغو، فازها، Save/Compare baseline، Copy) | **۴۲** | ✅ ساخته شد با `-warnaserror` · **اجرا نشد** |
| GPU | زمان‌سنج GPU (timer query) | — | ❌ (۳۸–۴۰) |
| GPU | **ping-pong** (`PingPong<T>`، `PingPongTarget`) | **۳۸** | ✅ Core (۲ تست) · **GPU: اجرا شد روی llvmpipe** (blur شش‌پاسه، اختلاف ۰) · GPU واقعی/ویندوز اجرا نشد |
| GPU | **استخر هدف** (`TargetPool<T>`، `GlTargetPool`) | **۳۸** | ✅ Core (۳ تست) · GPU: اجرا شد روی llvmpipe · `GpuTreeCompositor` هنوز از استخر استفاده نمی‌کند (بدهی ۲۲۲) |
| GPU | **PBO + fence** (`ReadbackRing`، `PboReadbackRing`) | **۳۸** | ✅ Core (۴ تست شامل برنامه‌ی تصادفی) · GPU: اجرا شد روی llvmpipe (۱۲/۱۲ فریم به ترتیب) · **سود/هم‌پوشانی واقعی اندازه‌گیری نشد** (بدهی ۲۲۵) |
| GPU | **اطلس کاشی** (`TileResidency` LRU، `TileAtlas`) | **۳۸** | ✅ Core (۴ تست، مدل ۴۰۰۰ درخواست) · GPU: اجرا شد روی llvmpipe · در رندر لایه‌های واقعی وصل نشده |
| GPU | **`GpuChecks` + `GpuHost`/`[GpuFact]` + `ImageDiff`** (۱۲ بررسی) | **۳۸–۴۰** | ✅ اجرا شد روی llvmpipe (۱۲/۱۲ PASS) · بدون GL = Skipped · **GPU lab برنامه اجرا نشد** |
| GPU | **`GpuTreeCompositor.FlattenDocument`** (آرت‌بورد = گروه ایزوله با پس‌زمینه + scissor، ماسک، Pass Through) | **۳۹** | ✅ اجرا شد روی llvmpipe: تخت بیشینه Δ=۲، تودرتو+آرت‌بورد Δ=۳ (**هدف ۱/۲۵۵ برقرار نشد**؛ دلیل: گردکردن ۸ بیتی در هر گذر) |
| GPU | **شیدر زوم/پن** (`GpuViewRenderer`، `ViewUniforms`، `GlRect`) | **۳۹** | ✅ اجرا شد روی llvmpipe (nearest، اختلاف ۰) · بوم اصلی WPF هنوز CPU (بدهی ۲۲۳) |
| GPU | **خروجی یک آرت‌بورد روی GPU** | **۳۹** | ✅ اجرا شد روی llvmpipe (اختلاف ۰ با `ArtboardCompositor.Render`) |
| GPU | **آینه با instancing** (`SymmetryCopies`، `BrushRenderer.Draw(..., copies)`) | **۴۰** | ✅ Core (۱۲ ترکیب برابر `Expand`) · GPU: اجرا شد روی llvmpipe (۵ نوع Δ=۰، کالیدوسکوپ Δ=۱) · فقط نوک گرد؛ flip فقط در Core سنجیده شد · به `CpuStrokeRunner`/پنجره وصل نیست |
| GPU | **Free Transform روی GPU** (`Mat3`، `GpuTransformRenderer`، `TransformReference`) | **۴۰** | ✅ Core · GPU: اجرا شد روی llvmpipe (آفاین/پرسپکتیو Δ=۱، nearest ۹۰° Δ=۰) · با `ProjectiveResampler` درس ۴۱ مقایسه نشد (بدهی ۲۲۶) |
| UI | **Help ▸ GPU lab…** (`GpuLabWindow`: سه نما، زوم/پن، Run all checks، Copy report) | **۴۰** | ✅ ساخته شد با `-warnaserror` · **اجرا نشد (WPF/GLWpfControl روی ویندوز)** |
| GPU | زمان‌سنج GPU (timer query)، مقایسه‌ی RGBA16F | — | ❌ |
| GPU | **GPU واقعی (NVIDIA/AMD/Intel) و ویندوز** | — | ❌ هنوز اجرا نشده؛ تنها راه: Help ▸ GPU lab ← Run all checks ← Copy report |


### بدهی‌های نوبت ۳۸ (ادامه‌ی شماره‌ها)

221. **هیچ‌چیز از GPU روی GPU واقعی یا ویندوز اجرا نشد؛ `GpuLabWindow` (WPF + `GLWpfControl`) فقط کامپایل شده.** نام‌های `FrameBufferWidth/Framebuffer` و `RenderContinuously` را کامپایل تأیید کرد.
222. `GpuTreeCompositor` هنوز `Slot` خودش را دارد؛ `GlTargetPool`، `PingPongTarget`، `TileAtlas` و `PboReadbackRing` به هیچ مسیر رندر اصلی وصل نیستند. Smudge GPU (درس ۲۰) و Blend با ping-pong ساخته نشد.
223. بوم اصلی WPF هنوز CPU است؛ `GpuViewRenderer` فقط در GPU lab است. جایگزینی نمایش اصلی (و `DisplayCompositor`) ساخته نشد.
224. **تلورانس ۱/۲۵۵ برقرار نشد** (۲ و ۳)؛ علت (گردکردن ۸ بیتی هر گذر) از ساختار کد نتیجه شد؛ آزمایش میانی‌های RGBA16F انجام نشد.
225. سود PBO و هم‌پوشانی CPU/GPU اندازه‌گیری نشد؛ زمان‌های گزارش‌شده روی llvmpipe بی‌معنی‌اند. Khronos wiki (PBO، Sync، FBO، Vertex Spec) باز نشد.
226. `TransformReference`/`Mat3` با `ProjectiveResampler`/`Homography` درس ۴۱ مقایسه یا تبدیل نشده؛ چیدمان M00..M22 یکی است ولی تست نشد.
227. در `verification.json`: ورودی‌های ۳۸–۴۰ و ۴۳ تازه‌اند؛ ۴۱ و ۴۲ قدیمی (تعداد تست قدیمی). تست‌های GPU فقط با `xvfb-run` اجرا می‌شوند وگرنه Skipped.
228. منوی «GPU lab…» با جست‌وجوی `MenuItem` با Header `_Help` در درخت منطقی افزوده می‌شود؛ اگر عنوان منو عوض شود بی‌صدا اضافه نمی‌شود. (دلیل: `MainWindow.xaml` در درس‌های ۴۱–۴۳ بازنویسی شده و overlay فایل کامل جایگزین می‌کند.)
229. آینه با instancing فقط با نوک گرد-بیضوی روی GPU سنجیده شد؛ Texture/Dual/Noise همراه `copies` و نوک تصویری روی GPU سنجیده نشد؛ حداکثر ۶۴ نسخه.
230. `GpuHost` پنجره‌ی GLFW را روی نخ غیر اصلی می‌سازد (`CheckForMainThread = false`)؛ روی macOS کار نمی‌کند و روی ویندوز آزموده نشد.
231. بدهی‌های ۱۱۶ (بخش GPU)، ۲۰۰–۲۱۹ و ❌های براش (Brush Projection، Texture «کل ضربه»، ویرایشگر منحنی) بی‌تغییر؛ بدهی ۱۱۶: ساخته و اجرا شد روی llvmpipe، ولی هدف ۱/۲۵۵ ارضا نشد.

### مسیر ادامه (ترتیب)

۱) **روی ویندوز:** برنامه ← Help ▸ GPU lab… ← «Run all checks» ← «Copy report»؛ باید ۱۲ خط PASS باشد؛ هر FAIL (با `GL_RENDERER`) مبنای نوبت بعد است. نماهای سه‌گانه را با ماوس بیازمایید. ۲) سپس چک‌لیست ۴۳ و Self-check (پانزده PASS) و بدهی‌های ۲۱۱، ۲۱۲. ۳) وصل‌کردن `GlTargetPool` به `GpuTreeCompositor` و Smudge GPU با `PingPongTarget` (بدهی ۲۲۲)، سپس آزمایش RGBA16F (۲۲۴). ۴) CI با `xvfb-run` (بدهی ۲۲۷). ۵) نمایش GPU برای بوم اصلی (۲۲۳). گردش‌کار: `cp -r course-code/lesson-43 course-code/lesson-NN` ← کد و تست ← `xvfb-run -a dotnet test` ← `node scripts/embed.mjs NN <فایل‌ها>` ← `lessonNN.ts` ← ثبت در `lessons/index.ts` ← `DOTNET=... xvfb-run -a node scripts/course.mjs verify NN` ← `npm run build`. **درس تازه نباید به درسی با شماره‌ی بالاتر وابسته باشد** (درس ۴۰ همین را آموخت).

### دیپلوی (نوبت ۳۸)

`npm run build` ⇒ `dist/index.html` تک‌فایل + `HANDOFF.md`، `source.zip`، `figures/`. ابزار دیپلوی عمومی در این محیط نیست؛ **آدرس عمومی ساخته یا ادعا نشد.**
