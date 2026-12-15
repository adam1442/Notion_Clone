---
id: Getting-started/OpenGL
title: OpenGL
titleFa: OpenGL
---

![نمایی از لوگوی و مفهوم OpenGL](assets/getting-started/opengl.jpg "تصویر آغازین مقاله")

<bdi>OpenGL</bdi> قبل از هر چیز یک **مشخصات فنی** (specification) است، نه یک کتابخانهٔ آماده. سازندگان کارت‌های گرافیک این مشخصات را در درایور خود پیاده می‌کنند؛ برای همین رفتار یک تابع ممکن است روی GPUهای مختلف جزئیات متفاوتی داشته باشد، اما نتیجهٔ نهایی باید یکسان باشد.

## Core-profile در برابر Immediate mode

نسخه‌های قدیمی <bdi>OpenGL</bdi> با <bdi>immediate mode</bdi> کار می‌کردند: ساده، اما کم‌انعطاف و ناکارآمد. از نسخهٔ 3.3 به بعد، <bdi>core-profile</bdi> این روش را حذف کرده و برنامه‌نویس را وادار می‌کند با <bdi>shader</bdi>ها و <bdi>buffer</bdi>ها کار کند. این دوره عمداً فقط <bdi>core-profile</bdi> را آموزش می‌دهد.

:::translator-note
در <bdi>OpenTK</bdi> نسخهٔ <bdi>core-profile</bdi> را هنگام شروع کنترل درخواست می‌کنیم:

```csharp
GlControl.Start(new GLWpfControlSettings
{
    MajorVersion = 3,
    MinorVersion = 3,
    Profile = ContextProfile.Core,
});
```
:::

## Extensionها

سازنده‌ها گاهی قابلیت‌های تازه را ابتدا به‌صورت <bdi>extension</bdi> عرضه می‌کنند. الگوی کلی استفاده این است: اگر <bdi>extension</bdi> موجود بود از مسیر جدید استفاده کن، وگرنه به روش قدیمی‌تر برگرد.

## State machine

<bdi>OpenGL</bdi> یک <bdi>state machine</bdi> است: مجموعه‌ای از متغیرهای حالت که مجموعاً <bdi>context</bdi> نامیده می‌شوند. هر تابع یا حالت را تغییر می‌دهد (*state-setting*) یا از حالت فعلی برای انجام کاری استفاده می‌کند (*state-using*).

:::translator-note
مثال آشنا از همین دوره: `GL.ClearColor(...)` حالت را تنظیم می‌کند و `GL.Clear(...)` از آن حالت استفاده می‌کند.
:::

## Objectها

در <bdi>OpenGL</bdi> منابع به‌صورت «شیء» (object) مدیریت می‌شوند و با یک شناسهٔ عددی به آن‌ها اشاره می‌شود. الگوی تقریباً همهٔ آن‌ها یکی است: ساخت ← <bdi>bind</bdi> به یک هدف (target) ← تنظیم گزینه‌ها ← <bdi>unbind</bdi>.

:::translator-note
نگاشت این الگو به C# در <bdi>OpenTK</bdi> (نمونه با <bdi>buffer</bdi>):

| مرحله | C++‎ | C# با OpenTK |
|---|---|---|
| ساخت | `glGenBuffers(1, &id)` | `int id = GL.GenBuffer();` |
| bind | `glBindBuffer(GL_ARRAY_BUFFER, id)` | `GL.BindBuffer(BufferTarget.ArrayBuffer, id);` |
| unbind | `glBindBuffer(GL_ARRAY_BUFFER, 0)` | `GL.BindBuffer(BufferTarget.ArrayBuffer, 0);` |
| حذف | `glDeleteBuffers(1, &id)` | `GL.DeleteBuffer(id);` |

به‌جای ثابت‌های `GL_...` در C++‎، <bdi>OpenTK</bdi> از enumها استفاده می‌کند؛ پس <bdi>IntelliSense</bdi> مقدارهای مجاز هر پارامتر را به شما نشان می‌دهد.
:::

## بزن بریم

از درس بعد، اولین پنجره را با <bdi>WPF</bdi> می‌سازیم.

## منابع بیشتر

فهرست منابع پیشنهادی نویسنده در [مقالهٔ اصلی](https://learnopengl.com/Getting-started/OpenGL) آمده است.
