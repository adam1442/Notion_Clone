# ساخت نسخه‌ی پرتابل (ویندوز ۱۰ x64) با Tauri v2

خروجی: یک فایل EXE واحد (`LearnOpenGL-CSharp-FA-Portable-win10-x64.exe`) که تمام سایت (متن، تصاویر، ویدیوها) داخل آن قرار دارد. نیازی به نصب ندارد؛ فقط WebView2 باید روی سیستم باشد (در ویندوز ۱۰/۱۱ معمولاً از قبل نصب است).

## روش ساخت
1. پروژه را در یک مخزن GitHub آپلود (push) کنید.
2. به تب **Actions** بروید و workflow با نام **Build portable Windows EXE** را انتخاب کنید.
3. روی **Run workflow** بزنید و منتظر پایان کار بمانید (بار اول چند دقیقه طول می‌کشد؛ دفعات بعد به‌خاطر کش سریع‌تر است).
4. پس از اتمام، در انتهای صفحه‌ی اجرا، بخش **Artifacts** فایل `LearnOpenGL-CSharp-FA-Portable-win10-x64` را دانلود کنید (zip است؛ داخلش EXE قرار دارد). آرتیفکت ۱۴ روز نگهداری می‌شود.

برای انتشار دائمی: یک تگ بسازید و push کنید، مثلاً `git tag v1.0.0 && git push origin v1.0.0`. فایل EXE به‌صورت خودکار در بخش **Releases** مخزن قرار می‌گیرد.

## پوشه‌ی `data`
هنگام اجرا، پوشه‌ای به نام `data` کنار فایل EXE ساخته می‌شود (پروفایل و کش WebView2، شامل ذخیره‌ی پیشرفت مطالعه و تم). حذف این پوشه (وقتی برنامه بسته است) همه‌ی اثر برنامه را پاک می‌کند و برنامه دوباره از حالت اولیه شروع می‌شود. EXE را در پوشه‌ای قرار دهید که اجازه‌ی نوشتن دارد (نه `Program Files`).

## تغییر نام، آیکون و نسخه
- **نام نمایشی برنامه و عنوان پنجره:** عنوان پنجره در `src-tauri/src/lib.rs` (تابع `.title(...)`) و `productName` در `src-tauri/tauri.conf.json`.
- **نام فایل EXE:** از `name` در `src-tauri/Cargo.toml` می‌آید. اگر تغییرش دادید، مسیر `learnopengl-csharp-fa.exe` را در `.github/workflows/build-portable.yml` هم عوض کنید. نام فایل خروجی نهایی هم همان‌جا (مرحله‌ی Collect) تعیین می‌شود.
- **نسخه:** `version` را هم در `src-tauri/Cargo.toml` و هم در `src-tauri/tauri.conf.json` تغییر دهید.
- **آیکون:** فایل `icon-source/icon.svg` را ویرایش کنید و به PNG با اندازه‌ی ۱۰۲۴×۱۰۲۴ تبدیل کنید (`icon-source/icon.png`)، سپس اجرا کنید: `npx tauri icon icon-source/icon.png` و پوشه‌ی `src-tauri/icons` را commit کنید.
