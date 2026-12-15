---
id: In-Practice/Debugging
title: Debugging
titleFa: Debugging (اشکال‌زدایی)
---

برنامه‌نویسی گرافیک می‌تواند بسیار سرگرم‌کننده باشد، اما هر زمان که چیزی درست رندر نشود، یا حتی اصلاً رندر نشود، می‌تواند منبع بزرگی از دلسردی هم باشد! از آنجا که بیشتر کارهای ما دست‌کاری پیکسل‌هاست، پیدا کردن علت خطا وقتی چیزی آن‌طور که باید کار نمی‌کند می‌تواند دشوار باشد. اشکال‌زدایی این نوع خطاهای *بصری* با اشکال‌زدایی خطاها روی CPU که به آن عادت دارید فرق دارد. ما کنسولی برای چاپ متن نداریم، نمی‌توانیم روی کد <bdi>GLSL</bdi> breakpoint بگذاریم و راه آسانی برای بررسی وضعیت اجرا روی GPU نداریم.

در این فصل به چند تکنیک و ترفند برای اشکال‌زدایی برنامهٔ <bdi>OpenGL</bdi> شما نگاه می‌کنیم. اشکال‌زدایی در OpenGL چندان سخت نیست و تسلط بر تکنیک‌هایش در بلندمدت قطعاً جبران می‌کند.

## glGetError()

هر وقت از OpenGL نادرست استفاده کنید (مثلاً یک <bdi>buffer</bdi> را بدون اینکه اول چیزی bind کرده باشید پیکربندی کنید)، OpenGL متوجه می‌شود و پشت صحنه یک یا چند پرچم خطای کاربر (user error flag) تولید می‌کند. می‌توانیم این پرچم‌های خطا را با تابعی به نام `glGetError` بپرسیم که پرچم(های) خطای تنظیم‌شده را بررسی می‌کند و اگر OpenGL به‌درستی استفاده نشده باشد یک مقدار خطا برمی‌گرداند:

```csharp
ErrorCode errorCode = GL.GetError(); // C++: GLenum glGetError();
```

لحظه‌ای که `glGetError` صدا زده می‌شود، یا یک پرچم خطا برمی‌گرداند یا اصلاً خطایی نمی‌دهد. کدهای خطایی که `glGetError` می‌تواند برگرداند در زیر فهرست شده‌اند:

| پرچم (Flag) | کد (Code) | توضیح (Description) |
|---|---|---|
| `GL_NO_ERROR` | 0 | از آخرین فراخوانی `glGetError` هیچ خطای کاربری گزارش نشده است. |
| `GL_INVALID_ENUM` | 1280 | وقتی تنظیم می‌شود که یک پارامتر از نوع enumeration معتبر نباشد. |
| `GL_INVALID_VALUE` | 1281 | وقتی تنظیم می‌شود که یک پارامتر مقداری معتبر نباشد. |
| `GL_INVALID_OPERATION` | 1282 | وقتی تنظیم می‌شود که وضعیت (state) برای یک دستور با پارامترهای داده‌شده‌اش معتبر نباشد. |
| `GL_STACK_OVERFLOW` | 1283 | وقتی تنظیم می‌شود که یک عملیات push کردن روی stack باعث stack overflow شود. |
| `GL_STACK_UNDERFLOW` | 1284 | وقتی تنظیم می‌شود که یک عملیات pop کردن از stack در حالی رخ دهد که stack در پایین‌ترین نقطه‌اش است. |
| `GL_OUT_OF_MEMORY` | 1285 | وقتی تنظیم می‌شود که یک عملیات تخصیص حافظه نتواند (به‌اندازهٔ کافی) حافظه تخصیص دهد. |
| `GL_INVALID_FRAMEBUFFER_OPERATION` | 1286 | وقتی تنظیم می‌شود که روی یک framebuffer ناقص (incomplete) خواندن یا نوشتن انجام شود. |

در مستندات توابع OpenGL همیشه می‌توانید کدهای خطایی را که یک تابع در لحظهٔ استفادهٔ نادرست تولید می‌کند پیدا کنید. برای مثال، اگر مستندات تابع [`glBindTexture`](http://docs.gl/gl3/glBindTextur%65) را ببینید، همهٔ کدهای خطای کاربری را که ممکن است تولید کند در بخش *Errors* پیدا می‌کنید.

لحظه‌ای که یک پرچم خطا تنظیم شود، هیچ پرچم خطای دیگری گزارش نخواهد شد. علاوه بر این، لحظه‌ای که `glGetError` صدا زده شود همهٔ پرچم‌های خطا را پاک می‌کند (یا اگر روی یک سیستم توزیع‌شده باشید فقط یکی از آن‌ها را، یادداشت زیر را ببینید). این یعنی اگر `glGetError` را یک بار در پایان هر فریم صدا بزنید و خطایی برگرداند، نمی‌توانید نتیجه بگیرید که این تنها خطا بوده است و منشأ خطا می‌توانسته هرجای آن فریم باشد.

:::note
توجه کنید وقتی OpenGL به‌صورت توزیع‌شده اجرا می‌شود، مثل آنچه اغلب روی سیستم‌های X11 دیده می‌شود، تا وقتی کدهای خطای دیگر با هم فرق داشته باشند باز هم می‌توانند کدهای خطای کاربری دیگری تولید شوند. در این حالت صدا زدن `glGetError` فقط یکی از پرچم‌های کد خطا را بازنشانی می‌کند، نه همهٔ آن‌ها را. به همین دلیل توصیه می‌شود `glGetError` را درون یک حلقه صدا بزنید.
:::

```csharp
GL.BindTexture(TextureTarget.Texture2D, tex);
Debug.WriteLine((int)GL.GetError()); // returns 0 (no error)

GL.TexImage2D(TextureTarget.Texture3D, 0, PixelInternalFormat.Rgb, 512, 512, 0, PixelFormat.Rgb, PixelType.UnsignedByte, data);
Debug.WriteLine((int)GL.GetError()); // returns 1280 (invalid enum)

GL.GenTextures(-5, textures);
Debug.WriteLine((int)GL.GetError()); // returns 1281 (invalid value)

Debug.WriteLine((int)GL.GetError()); // returns 0 (no error)
```

نکتهٔ عالی دربارهٔ `glGetError` این است که پیدا کردن محل هر خطای احتمالی و اعتبارسنجی استفادهٔ درست از OpenGL را نسبتاً آسان می‌کند. فرض کنید صفحهٔ سیاه گرفته‌اید و نمی‌دانید علتش چیست: <bdi>framebuffer</bdi> درست تنظیم نشده؟ فراموش کرده‌ام <bdi>texture</bdi> را bind کنم؟ با صدا زدن `glGetError` در سرتاسر کدتان می‌توانید به‌سرعت اولین جایی را که یک خطای OpenGL ظاهر می‌شود پیدا کنید.

`glGetError` به‌طور پیش‌فرض فقط شمارهٔ خطا را چاپ می‌کند و تا وقتی کدهای خطا را حفظ نکرده‌اید، فهمیدنش آسان نیست. اغلب منطقی است یک تابع کمکی کوچک بنویسید که رشته‌های خطا را همراه با محلی که تابع بررسی خطا از آنجا صدا زده شده است چاپ کند:

```csharp
public static ErrorCode CheckError([CallerFilePath] string file = "", [CallerLineNumber] int line = 0)
{
    ErrorCode errorCode;
    while ((errorCode = GL.GetError()) != ErrorCode.NoError)
    {
        string error = errorCode switch
        {
            ErrorCode.InvalidEnum => "INVALID_ENUM",
            ErrorCode.InvalidValue => "INVALID_VALUE",
            ErrorCode.InvalidOperation => "INVALID_OPERATION",
            (ErrorCode)1283 => "STACK_OVERFLOW",   // GL_STACK_OVERFLOW
            (ErrorCode)1284 => "STACK_UNDERFLOW",  // GL_STACK_UNDERFLOW
            ErrorCode.OutOfMemory => "OUT_OF_MEMORY",
            ErrorCode.InvalidFramebufferOperation => "INVALID_FRAMEBUFFER_OPERATION",
            _ => errorCode.ToString(),
        };
        Debug.WriteLine($"{error} | {file} ({line})");
    }
    return errorCode;
}
```

اگر نمی‌دانید دستورهای پیش‌پردازندهٔ `__FILE__` و `__LINE__` چه هستند: این متغیرها هنگام کامپایل با فایل و خطی که در آن کامپایل شده‌اند جایگزین می‌شوند. اگر تصمیم بگیریم تعداد زیادی از این فراخوانی‌های `glCheckError` را در کدمان بگذاریم، دانستن دقیق‌تر اینکه کدام فراخوانی `glCheckError` خطا را برگردانده مفید است.

```csharp
GL.BindBuffer((BufferTarget)0x8074 /* GL_VERTEX_ARRAY: not a valid buffer target */, vbo);
GlDebug.CheckError();
```

این کار خروجی زیر را به ما می‌دهد:

![خروجی glGetError در اشکال‌زدایی OpenGL.](assets/in-practice/debugging_glgeterror.png)

`glGetError` خیلی کمکتان نمی‌کند، چون اطلاعاتی که برمی‌گرداند نسبتاً ساده است، اما اغلب به شما کمک می‌کند غلط‌های تایپی را بگیرید یا سریع محلی از کدتان را که چیزها در آن خراب شده‌اند مشخص کنید؛ ابزاری ساده اما مؤثر در جعبه‌ابزار اشکال‌زدایی شما.

## Debug output

ابزاری که کمتر رایج است اما از `glCheckError` مفیدتر، یک <bdi>extension</bdi> در OpenGL به نام **<bdi>debug output</bdi>** است که از نسخهٔ ۴٫۳ بخشی از OpenGL هستهٔ (core) شد. با extension مربوط به debug output، خود OpenGL مستقیماً یک پیام خطا یا هشدار با جزئیات بسیار بیشتر نسبت به `glCheckError` برای کاربر می‌فرستد. این امکان نه‌تنها اطلاعات بیشتری می‌دهد، بلکه با استفادهٔ هوشمندانه از یک debugger می‌تواند به شما کمک کند خطاها را دقیقاً همان جایی که رخ می‌دهند بگیرید.

:::note
Debug output از نسخهٔ ۴٫۳ OpenGL بخشی از core است، یعنی این قابلیت را روی هر ماشینی که OpenGL 4.3 یا بالاتر اجرا کند خواهید یافت. اگر در دسترس نباشد، می‌توان قابلیت آن را از extension‌های `ARB_debug_output` یا `AMD_debug_output` پرسید. توجه کنید که به نظر می‌رسد OS X از قابلیت debug output پشتیبانی نمی‌کند (طبق اطلاعاتی که از اینترنت جمع شده).
:::

برای شروع استفاده از debug output باید در فرایند راه‌اندازی از OpenGL یک debug output <bdi>context</bdi> درخواست کنیم. این فرایند بسته به سیستم پنجره‌ای که استفاده می‌کنید فرق دارد؛ اینجا راه‌اندازی آن را در <bdi>GLFW</bdi> بحث می‌کنیم، اما اطلاعات سیستم‌های دیگر را می‌توانید در منابع تکمیلی پایان فصل پیدا کنید.

### Debug output در GLFW (Debug output in GLFW)

درخواست یک debug context در GLFW به‌طرز شگفت‌آوری آسان است، چون فقط باید یک hint به GLFW بدهیم که می‌خواهیم یک debug output context داشته باشیم. این کار را باید پیش از صدا زدن `glfwCreateWindow` انجام دهیم:

```csharp
// GLFW: glfwWindowHint(GLFW_OPENGL_DEBUG_CONTEXT, true);
// GLWpfControl: the same request is a setting of the control (before GlControl.Start)
GlControl.Start(new GLWpfControlSettings
{
    MajorVersion = 4,
    MinorVersion = 3,
    Profile = ContextProfile.Core,
    ContextFlags = ContextFlags.Debug,
});
```

وقتی GLFW را راه‌اندازی کردیم، اگر از OpenGL نسخهٔ ۴٫۳ یا بالاتر استفاده کنیم باید یک debug context داشته باشیم. اگر نه، باید شانس خود را امتحان کنیم و امیدوار باشیم سیستم هنوز بتواند یک debug context درخواست کند. در غیر این صورت باید debug output را با extension(های) OpenGL آن درخواست کنیم.

:::note
استفاده از OpenGL در debug context می‌تواند به‌طور قابل‌توجهی کندتر از یک context غیر debug باشد، بنابراین وقتی روی بهینه‌سازی کار می‌کنید یا برنامه‌تان را منتشر می‌کنید باید hint مربوط به debug در GLFW را حذف کنید.
:::

برای بررسی اینکه آیا با موفقیت یک debug context راه‌اندازی کرده‌ایم می‌توانیم از OpenGL بپرسیم:

```csharp
GL.GetInteger(GetPName.ContextFlags, out int flags);
if ((flags & (int)ContextFlagMask.ContextFlagDebugBit) != 0)
{
    // initialize debug output 
}
```

نحوهٔ کار debug output این است که یک تابع callback برای ثبت خطا (مشابه callbackهای ورودی GLFW) به OpenGL می‌دهیم و در تابع callback آزادیم داده‌های خطای OpenGL را هر طور مناسب می‌دانیم پردازش کنیم؛ در مورد ما، داده‌های مفید خطا را در کنسول نمایش می‌دهیم. در زیر نمونهٔ (prototype) تابع callback را که OpenGL برای debug output انتظار دارد می‌بینید:

```csharp
// C++: void APIENTRY glDebugOutput(GLenum source, GLenum type, unsigned int id, GLenum severity,
//                                  GLsizei length, const char *message, const void *userParam);
private static void DebugOutput(DebugSource source, DebugType type, int id, DebugSeverity severity,
                                int length, IntPtr message, IntPtr userParam)
```

با توجه به مجموعهٔ بزرگ داده‌هایی که در اختیار داریم، می‌توانیم یک ابزار مفید چاپ خطا مثل زیر بسازیم:

```csharp
private static void DebugOutput(DebugSource source,
                                DebugType type,
                                int id,
                                DebugSeverity severity,
                                int length,
                                IntPtr message,
                                IntPtr userParam)
{
    // ignore non-significant error/warning codes
    if (id is 131169 or 131185 or 131218 or 131204) return;

    string text = Marshal.PtrToStringAnsi(message, length) ?? string.Empty;
    Debug.WriteLine("---------------");
    Debug.WriteLine($"Debug message ({id}): {text}");

    switch (source)
    {
        case DebugSource.DebugSourceApi:            Debug.WriteLine("Source: API"); break;
        case DebugSource.DebugSourceWindowSystem:   Debug.WriteLine("Source: Window System"); break;
        case DebugSource.DebugSourceShaderCompiler: Debug.WriteLine("Source: Shader Compiler"); break;
        case DebugSource.DebugSourceThirdParty:     Debug.WriteLine("Source: Third Party"); break;
        case DebugSource.DebugSourceApplication:    Debug.WriteLine("Source: Application"); break;
        case DebugSource.DebugSourceOther:          Debug.WriteLine("Source: Other"); break;
    }

    switch (type)
    {
        case DebugType.DebugTypeError:              Debug.WriteLine("Type: Error"); break;
        case DebugType.DebugTypeDeprecatedBehavior: Debug.WriteLine("Type: Deprecated Behaviour"); break;
        case DebugType.DebugTypeUndefinedBehavior:  Debug.WriteLine("Type: Undefined Behaviour"); break;
        case DebugType.DebugTypePortability:        Debug.WriteLine("Type: Portability"); break;
        case DebugType.DebugTypePerformance:        Debug.WriteLine("Type: Performance"); break;
        case DebugType.DebugTypeMarker:             Debug.WriteLine("Type: Marker"); break;
        case DebugType.DebugTypePushGroup:          Debug.WriteLine("Type: Push Group"); break;
        case DebugType.DebugTypePopGroup:           Debug.WriteLine("Type: Pop Group"); break;
        case DebugType.DebugTypeOther:              Debug.WriteLine("Type: Other"); break;
    }

    switch (severity)
    {
        case DebugSeverity.DebugSeverityHigh:         Debug.WriteLine("Severity: high"); break;
        case DebugSeverity.DebugSeverityMedium:       Debug.WriteLine("Severity: medium"); break;
        case DebugSeverity.DebugSeverityLow:          Debug.WriteLine("Severity: low"); break;
        case DebugSeverity.DebugSeverityNotification: Debug.WriteLine("Severity: notification"); break;
    }
    Debug.WriteLine(string.Empty);
}
```

هر وقت debug output یک خطای OpenGL را تشخیص دهد، این تابع callback را صدا می‌زند و ما می‌توانیم حجم زیادی اطلاعات دربارهٔ خطای OpenGL چاپ کنیم. توجه کنید که چند کد خطا را که معمولاً واقعاً چیز مفیدی نشان نمی‌دهند نادیده می‌گیریم (مثل `131185` در درایورهای NVidia که به ما می‌گوید یک buffer با موفقیت ساخته شد).

حالا که تابع callback را داریم، وقت راه‌اندازی debug output است:

```csharp
if ((flags & (int)ContextFlagMask.ContextFlagDebugBit) != 0)
{
    GL.Enable(EnableCap.DebugOutput);
    GL.Enable(EnableCap.DebugOutputSynchronous);
    GL.DebugMessageCallback(Callback, IntPtr.Zero); // Callback is a static DebugProc field that refers to DebugOutput
    GL.DebugMessageControl(DebugSourceControl.DontCare, DebugTypeControl.DontCare, DebugSeverityControl.DontCare, 0, (int[]?)null, true);
}
```

اینجا به OpenGL می‌گوییم debug output را فعال کند. فراخوانی `glEnable(GL_DEBUG_SYNCRHONOUS)` به OpenGL می‌گوید همان لحظه‌ای که خطایی رخ داد مستقیماً تابع callback را صدا بزند.

### فیلتر کردن debug output (Filter debug output)

با `glDebugMessageControl` می‌توانید در صورت تمایل نوع(های) خطاهایی را که می‌خواهید از آن‌ها پیام بگیرید فیلتر کنید. در مورد ما تصمیم گرفتیم روی هیچ‌کدام از sourceها، typeها یا سطح‌های severity فیلتر نکنیم. اگر بخواهیم فقط پیام‌های مربوط به <bdi>API</bdi> مربوط به OpenGL را نشان دهیم که خطا هستند و severity بالایی دارند، آن را به این صورت پیکربندی می‌کردیم:

```csharp
GL.DebugMessageControl(DebugSourceControl.DebugSourceApi,
                       DebugTypeControl.DebugTypeError,
                       DebugSeverityControl.DebugSeverityHigh,
                       0, (int[]?)null, true);
```

با توجه به پیکربندی ما، و با فرض اینکه contextی دارید که از debug output پشتیبانی می‌کند، هر دستور نادرست OpenGL حالا یک بستهٔ بزرگ از داده‌های مفید را چاپ می‌کند:

![خروجی debug output در OpenGL روی یک کنسول متنی.](assets/in-practice/debugging_debug_output.png)

### ردیابی منبع خطای debug (Backtracking the debug error source)

ترفند عالی دیگر دربارهٔ debug output این است که می‌توانید نسبتاً آسان خط یا فراخوانی دقیقی را که خطا در آن رخ داده پیدا کنید. با گذاشتن یک breakpoint در `DebugOutput` روی یک نوع خطای مشخص (یا بالای تابع اگر برایتان فرقی نمی‌کند)، debugger خطای پرتاب‌شده را می‌گیرد و می‌توانید در call stack بالا بروید تا به تابعی برسید که باعث ارسال پیام شده است:

![گذاشتن breakpoint و استفاده از callstack در OpenGL برای پیدا کردن خط یک خطا با debug output.](assets/in-practice/debugging_debug_output_breakpoint.png)

کمی دخالت دستی لازم دارد، اما اگر تقریباً بدانید دنبال چه هستید، برای تشخیص سریع اینکه کدام فراخوانی خطا را ایجاد می‌کند فوق‌العاده مفید است.

### خروجی خطای سفارشی (Custom error output)

علاوه بر خواندن پیام‌ها، می‌توانیم با `glDebugMessageInsert` هم خودمان پیام‌هایی به سیستم debug output بفرستیم:

```csharp
GL.DebugMessageInsert(DebugSourceExternal.DebugSourceApplication, DebugType.DebugTypeError, 0,
                      DebugSeverity.DebugSeverityMedium, -1, "error message here");
```

این کار به‌خصوص وقتی مفید است که به برنامه یا کد OpenGL دیگری متصل می‌شوید که از یک debug output context استفاده می‌کند. توسعه‌دهندگان دیگر می‌توانند هر باگ *گزارش‌شده‌ای* را که در کد OpenGL سفارشی شما رخ می‌دهد به‌سرعت پیدا کنند.

به‌طور خلاصه، debug output (اگر بتوانید از آن استفاده کنید) برای گرفتن سریع خطاها فوق‌العاده مفید است و ارزش زحمت راه‌اندازی‌اش را دارد، چون زمان توسعهٔ قابل‌توجهی صرفه‌جویی می‌کند. یک نمونه کد منبع را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/1.debugging/debugging.cpp) می‌توانید پیدا کنید که هم `glGetError` و هم debug output context در آن پیکربندی شده‌اند؛ ببینید می‌توانید همهٔ خطاها را برطرف کنید یا نه.

## اشکال‌زدایی خروجی shader (Debugging shader output)

در GLSL، متأسفانه نه به تابعی مثل `glGetError` دسترسی داریم و نه امکان قدم‌به‌قدم اجرا کردن کد <bdi>shader</bdi> را. وقتی صفحهٔ سیاه یا تصویری کاملاً غلط می‌گیرید، اغلب سخت است بفهمید مشکل از کد shader است یا نه. بله، گزارش‌های خطای کامپایل داریم که خطاهای نحوی را گزارش می‌کنند، اما گرفتن خطاهای معنایی (semantic) داستان دیگری است.

یک ترفند پرکاربرد برای فهمیدن اینکه در یک shader چه چیزی غلط است، ارزیابی همهٔ متغیرهای مرتبط در برنامهٔ shader با فرستادن مستقیم آن‌ها به کانال خروجی <bdi>fragment shader</bdi> است. با خروجی دادن مستقیم متغیرهای shader به کانال‌های رنگ خروجی، می‌توانیم با بررسی نتیجهٔ بصری اطلاعات جالبی منتقل کنیم. برای مثال، فرض کنید می‌خواهیم بررسی کنیم یک مدل <bdi>normal <bdi>vector</bdi></bdi>های درستی دارد یا نه. می‌توانیم آن‌ها را (تبدیل‌شده یا تبدیل‌نشده) از <bdi>vertex shader</bdi> به <bdi>fragment</bdi> shader بفرستیم و آنجا normalها را به این صورت خروجی بدهیم:

```glsl
#version 330 core
out vec4 FragColor;
in vec3 Normal;
[...]
  
void main()
{
    [...]
    FragColor.rgb = Normal;
    FragColor.a = 1.0f;
}
```

با خروجی دادن یک متغیر (غیررنگ) به کانال رنگ خروجی به این شکل، می‌توانیم سریع بررسی کنیم که متغیر، تا آنجا که می‌توانید تشخیص دهید، مقادیر درستی نمایش می‌دهد یا نه. برای مثال، اگر نتیجهٔ بصری کاملاً سیاه باشد روشن است که normal vectorها درست به shaderها منتقل نشده‌اند؛ و وقتی نمایش داده شوند، بررسی اینکه (تقریباً) درست هستند یا نه نسبتاً آسان است:

![تصویر یک مدل سه‌بعدی که normal vectorهایش به‌عنوان خروجی fragment shader در OpenGL برای اشکال‌زدایی نمایش داده شده‌اند.](assets/in-practice/debugging_glsl_output.png)

از نتیجهٔ بصری می‌بینیم که normal vectorهای فضای جهان (world-space) درست به نظر می‌رسند، چون سمت راست مدل کوله‌پشتی بیشتر قرمز رنگ شده است (که یعنی normalها تقریباً (درست) به سمت محور مثبت x هستند). به‌طور مشابه، سمت جلوی کوله‌پشتی بیشتر به سمت محور مثبت z (آبی) رنگ شده است.

این رویکرد را می‌توان به‌آسانی به هر نوع متغیری که بخواهید آزمایش کنید گسترش داد. هر وقت گیر کردید و مشکوک شدید چیزی در shaderهایتان غلط است، سعی کنید چند متغیر و/یا نتایج میانی را نمایش دهید تا ببینید در کدام بخش الگوریتم چیزی گم شده یا ظاهراً نادرست است.

## کامپایلر مرجع GLSL در OpenGL (OpenGL GLSL reference compiler)

هر درایور ویژگی‌ها و نکته‌های خاص خودش را دارد؛ برای مثال، درایورهای NVIDIA انعطاف‌پذیرترند و تمایل دارند بعضی محدودیت‌های مشخصات (specification) را نادیده بگیرند، در حالی که درایورهای ATI/AMD تمایل دارند مشخصات OpenGL را بهتر اعمال کنند (که به نظر من رویکرد بهتری است). نتیجه این است که shaderها روی یک ماشین ممکن است به‌دلیل تفاوت درایورها روی ماشین دیگر کار نکنند.

با سال‌ها تجربه سرانجام تفاوت‌های جزئی بین سازنده‌های GPU را یاد می‌گیرید، اما اگر می‌خواهید مطمئن شوید کد shader شما روی همهٔ انواع ماشین‌ها اجرا می‌شود، می‌توانید کد shader خود را مستقیماً با مشخصات رسمی توسط [کامپایلر مرجع](https://www.khronos.org/opengles/sdk/tools/Reference-Compiler/) GLSL در OpenGL بررسی کنید. می‌توانید باینری‌های به‌اصطلاح **GLSL lang validator** را از [اینجا](https://www.khronos.org/opengles/sdk/tools/Reference-Compiler/) دانلود کنید یا کد منبع کامل آن را از [اینجا](https://github.com/KhronosGroup/glslang).

با داشتن باینری GLSL lang validator می‌توانید کد shader خود را به‌آسانی با دادن آن به‌عنوان اولین آرگومان باینری بررسی کنید. به خاطر داشته باشید که GLSL lang validator نوع shader را از روی فهرستی از پسوندهای ثابت تعیین می‌کند:

- `.vert`: <bdi>vertex</bdi> shader.
- `.frag`: fragment shader.
- `.geom`: <bdi>geometry shader</bdi>.
- `.tesc`: tessellation control shader.
- `.tese`: tessellation evaluation shader.
- `.comp`: compute shader.

اجرای کامپایلر مرجع GLSL به همین سادگی است:

```bash
glsllangvalidator shaderFile.vert
```

توجه کنید که اگر هیچ خطایی تشخیص ندهد، هیچ خروجی‌ای برنمی‌گرداند. آزمودن کامپایلر مرجع GLSL روی یک vertex shader خراب خروجی زیر را می‌دهد:

![خروجی کامپایلر مرجع GLSL (GLSL lang validator) در OpenGL](assets/in-practice/debugging_glsl_reference_compiler.png)

این ابزار تفاوت‌های ظریف بین کامپایلرهای GLSL مربوط به AMD، NVidia یا Intel را به شما نشان نمی‌دهد، و کمکی هم نمی‌کند shaderهایتان را کاملاً ضدباگ کنید، اما دست‌کم کمک می‌کند shaderهایتان را با مشخصات مستقیم GLSL بسنجید.

## خروجی framebuffer (Framebuffer output)

ترفند مفید دیگر برای جعبه‌ابزار اشکال‌زدایی شما نمایش محتوای یک framebuffer در ناحیه‌ای از پیش تعریف‌شده از صفحه است. احتمالاً از [framebuffer](https://learnopengl.com/Advanced-OpenGL/Framebuffers)ها خیلی زیاد استفاده خواهید کرد و چون بیشتر جادوی آن‌ها پشت صحنه رخ می‌دهد، گاهی فهمیدن اینکه چه خبر است دشوار است. نمایش محتوای یک framebuffer روی صفحه ترفند مفیدی است تا سریع ببینید چیزها درست به نظر می‌رسند یا نه.

:::note
توجه کنید که نمایش محتوای (<bdi>attachment</bdi>های) یک framebuffer به شکلی که اینجا توضیح داده شد فقط روی attachmentهای از نوع texture کار می‌کند، نه روی render buffer objectها.
:::

با یک shader ساده که فقط یک texture را نمایش می‌دهد، می‌توانیم به‌آسانی یک تابع کمکی کوچک بنویسیم تا هر texture را سریع در گوشهٔ بالا-راست صفحه نمایش دهد:

```glsl
// vertex shader
#version 330 core
layout (location = 0) in vec2 position;
layout (location = 1) in vec2 texCoords;

out vec2 TexCoords;

void main()
{
    gl_Position = vec4(position, 0.0f, 1.0f);
    TexCoords = texCoords;
}
  
// fragment shader
#version 330 core
out vec4 FragColor;
in  vec2 TexCoords;
  
uniform sampler2D fboAttachment;
  
void main()
{
    FragColor = texture(fboAttachment, TexCoords);
}
```

```csharp
void DisplayFramebufferTexture(int textureId)
{
    if (!notInitialized)
    {
        // initialize shader and vao w/ NDC vertex coordinates at top-right of the screen
        [...]
    }
  
    GL.ActiveTexture(TextureUnit.Texture0);
    GL.UseProgram(shaderDisplayFBOOutput);
        GL.BindTexture(TextureTarget.Texture2D, textureId);
        GL.BindVertexArray(vaoDebugTexturedRect);
            GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
        GL.BindVertexArray(0);
    GL.UseProgram(0);
}
  
// in C# there is no main loop of our own: this is the Render handler of GLWpfControl
void GlControl_OnRender(TimeSpan delta)
{
    [...]
    DisplayFramebufferTexture(fboAttachment0);
    // no SwapBuffers call: GLWpfControl presents the frame itself
}
```

این کار یک پنجرهٔ کوچک و زیبا در گوشهٔ صفحه برای اشکال‌زدایی خروجی framebuffer به شما می‌دهد. برای مثال برای تشخیص اینکه normal vectorهای <bdi>geometry pass</bdi> در یک deferred renderer درست به نظر می‌رسند یا نه مفید است:

![خروجی attachment یک framebuffer روی یک texture برای مقاصد اشکال‌زدایی در OpenGL](assets/in-practice/debugging_fbo_output.png)

البته می‌توانید چنین تابع کمکی‌ای را گسترش دهید تا رندر بیش از یک texture را پشتیبانی کند. این راهی سریع و کثیف برای گرفتن بازخورد پیوسته از هر چیزی است که در framebuffer(های) شما قرار دارد.

## نرم‌افزارهای اشکال‌زدایی خارجی (External debugging software)

وقتی همهٔ راه‌های دیگر شکست می‌خورند، هنوز می‌توانیم از یک ابزار شخص ثالث برای کمک به تلاش‌های اشکال‌زدایی استفاده کنیم. برنامه‌های شخص ثالث اغلب خود را در درایورهای OpenGL تزریق می‌کنند و می‌توانند انواع فراخوانی‌های OpenGL را رهگیری کنند تا مجموعهٔ بزرگی از داده‌های جالب به شما بدهند. این ابزارها از راه‌های گوناگون می‌توانند کمک کنند، مثل: پروفایل کردن استفاده از توابع OpenGL، پیدا کردن گلوگاه‌ها (bottleneck)، بررسی حافظهٔ buffer و نمایش textureها و attachmentهای framebuffer. وقتی روی کد (بزرگ) تولیدی کار می‌کنید، چنین ابزارهایی می‌توانند در فرایند توسعهٔ شما ارزشمند شوند.

من در اینجا چند ابزار اشکال‌زدایی محبوب‌تر را فهرست کرده‌ام؛ چند تا از آن‌ها را امتحان کنید تا ببینید کدام بیشتر به کارتان می‌آید.

### RenderDoc

RenderDoc یک ابزار اشکال‌زدایی مستقل (standalone) عالی و کاملاً [متن‌باز](https://github.com/baldurk/renderdoc) است. برای شروع یک capture، فایل اجرایی‌ای را که می‌خواهید capture کنید و یک working directory مشخص می‌کنید. برنامه سپس مثل همیشه اجرا می‌شود، و هر وقت خواستید یک فریم مشخص را بررسی کنید، می‌گذارید RenderDoc یک یا چند فریم را در وضعیت فعلی فایل اجرایی capture کند. در فریم(های) capture‌شده می‌توانید وضعیت <bdi>pipeline</bdi>، همهٔ دستورهای OpenGL، حافظهٔ buffer و textureهای در حال استفاده را ببینید.

![تصویر RenderDoc در حال اجرا روی یک برنامهٔ OpenGL.](assets/in-practice/debugging_external_renderdoc.png)

### CodeXL

[CodeXL](https://gpuopen.com/compute-product/codexl/) یک ابزار اشکال‌زدایی GPU است که هم به‌صورت ابزار مستقل و هم به‌صورت افزونهٔ Visual Studio منتشر شده است. CodeXL مجموعهٔ خوبی از اطلاعات می‌دهد و برای پروفایل کردن برنامه‌های گرافیکی عالی است. CodeXL روی کارت‌های NVidia یا Intel هم کار می‌کند، اما بدون پشتیبانی از اشکال‌زدایی OpenCL.

![تصویر CodeXL در حال اجرا روی یک برنامهٔ OpenGL.](assets/in-practice/debugging_external_codexl.png)

من شخصاً تجربهٔ زیادی با CodeXL ندارم، چون RenderDoc را آسان‌تر یافتم، اما به هر حال آن را آورده‌ام چون ابزاری کاملاً قابل‌اتکا به نظر می‌رسد و یکی از سازندگان بزرگ‌تر GPU آن را توسعه داده است.

### NVIDIA Nsight

ابزار اشکال‌زدایی GPU محبوب NVIDIA یعنی [Nsight](https://developer.nvidia.com/nvidia-nsight-visual-studio-edition) یک ابزار مستقل نیست، بلکه افزونه‌ای برای محیط توسعهٔ Visual Studio یا Eclipse است (NVIDIA حالا یک [نسخهٔ مستقل](https://developer.nvidia.com/nsight-graphics) هم دارد). افزونهٔ Nsight برای توسعه‌دهندگان گرافیک ابزاری فوق‌العاده مفید است، چون مجموعهٔ بزرگی از آمار زمان اجرا دربارهٔ استفاده از GPU و وضعیت GPU به‌ازای هر فریم می‌دهد.

لحظه‌ای که برنامهٔ خود را از داخل Visual Studio (یا Eclipse) و با دستورهای اشکال‌زدایی یا پروفایل Nsight راه‌اندازی کنید، Nsight درون خود برنامه اجرا می‌شود. نکتهٔ عالی Nsight این است که از داخل برنامهٔ شما یک سیستم GUI روکشی (overlay) رندر می‌کند که می‌توانید برای جمع‌آوری انواع اطلاعات جالب دربارهٔ برنامه‌تان، هم در زمان اجرا و هم هنگام تحلیل فریم‌به‌فریم، از آن استفاده کنید.

![تصویر RenderDoc در حال اجرا روی یک برنامهٔ OpenGL.](assets/in-practice/debugging_external_nsight.png)

Nsight ابزاری فوق‌العاده مفید است، اما یک عیب بزرگ دارد: فقط روی کارت‌های NVIDIA کار می‌کند. اگر روی کارت‌های NVIDIA کار می‌کنید (و از Visual Studio استفاده می‌کنید)، قطعاً ارزش امتحان کردن دارد.

مطمئنم ابزارهای اشکال‌زدایی زیاد دیگری هم هست که از قلم انداخته‌ام (چند مورد که به ذهنم می‌رسد [VOGL](https://github.com/ValveSoftware/vogl) از Valve و [APItrace](https://apitrace.github.io/) هستند)، اما فکر می‌کنم همین فهرست باید ابزارهای کافی برای آزمایش کردن در اختیارتان بگذارد.

:::translator-note
**نمونهٔ C# این فصل:** `samples/45-debugging` (برگرفته از `src/7.in_practice/1.debugging` در مخزن رسمی LearnOpenGL؛ shaderها از همان مخزن کپی شده‌اند). نکته‌ها:

- **خطاهای عمدی حفظ شده‌اند.** نمونهٔ اصلی عمداً چند خطای OpenGL دارد (متن می‌گوید «ببینید می‌توانید همهٔ خطاها را برطرف کنید»)، و نمونهٔ C# هم همان‌ها را بدون تغییر نگه می‌دارد تا تمرین از بین نرود؛ بنابراین مکعب ممکن است درست رندر نشود. برای اینکه تمرین لو نرود، خطاها در اینجا فهرست نشده‌اند. پیام‌های خطا هم در `TextBox` پایین پنجره و هم در پنجرهٔ Output ویژوال استودیو (`Debug.WriteLine`) ظاهر می‌شوند، چون برنامهٔ <bdi>WPF</bdi> کنسول ندارد.
- **Debug context در WPF:** `GLWpfControlSettings` دارای `ContextFlags` است (`ContextFlags.Debug`؛ نام این مقدار در `GLWpfControl.dll` نسخهٔ 4.3.6 بررسی شد) و چون debug output از OpenGL 4.3 هسته‌ای است، نمونه نسخهٔ 4.3 را درخواست می‌کند (نمونهٔ اصلی 3.3 + hint). اگر context debug نباشد، `GlDebug.Enable()` فقط یک پیام می‌نویسد.
- **`__FILE__` / `__LINE__`** در C# با ویژگی‌های `[CallerFilePath]` و `[CallerLineNumber]` جایگزین شده‌اند (فایل `GlDebug.cs`).
- **callback:** `GL.DebugMessageCallback` یک delegate از نوع `DebugProc` می‌گیرد؛ آن را در یک فیلد `static readonly` نگه داشته‌ایم تا garbage collector آن را جمع نکند. متن پیام با `Marshal.PtrToStringAnsi(message, length)` خوانده می‌شود.
- **ثابت‌های ناموجود:** enum `ErrorCode` در <bdi>OpenTK</bdi> 4.9.4 مقدارهای `StackOverflow`/`StackUnderflow` را ندارد؛ با `(ErrorCode)1283` و `(ErrorCode)1284` جایگزین شد. به همین ترتیب `GL_FRAMEBUFFER` و `GL_VERTEX_ARRAY` که در قطعه‌کدهای خطادار به کار رفته‌اند با cast عددی نوشته شده‌اند.
- **ترتیب ضرب ماتریس‌ها:** `glm::translate` سپس `glm::rotate` در C++ یعنی چرخش اول اعمال می‌شود؛ در OpenTK (بردار سطری) همان ترتیب `rotation * translation` نوشته می‌شود. ماتریس‌ها بدون transpose آپلود می‌شوند.
- **وضعیت اجرا:** نمونه فقط روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ کامپایل شده است (۰ خطا، ۰ هشدار) و اجرا نشده است. اجرا نشده: ساخت context 4.3 با `ContextFlags.Debug` در <bdi>GLWpfControl</bdi>، رسیدن پیام‌های callback و نمایش آن‌ها در `TextBox`.
- بخش «خروجی framebuffer» تابع `DisplayFramebufferTexture` را فقط به‌صورت قطعه‌کد دارد (مثل متن اصلی)؛ در نمونه استفاده نشده است. در GLWpfControl نیازی به `SwapBuffers` نیست.
:::

:::tabs
```csharp include=samples/45-debugging/MainWindow.xaml.cs title="45-debugging / MainWindow.xaml.cs"
```

```csharp include=samples/45-debugging/GlDebug.cs title="GlDebug.cs"
```

```glsl include=samples/45-debugging/shaders/debugging.vs title="shaders/debugging.vs"
```

```glsl include=samples/45-debugging/shaders/debugging.fs title="shaders/debugging.fs"
```
:::

## منابع تکمیلی (Additional resources)

- [Why is your code producing a black window](http://retokoradi.com/2014/04/21/opengl-why-is-your-code-producing-a-black-window/): فهرست علت‌های عمومی از Reto Koradi که چرا ممکن است صفحهٔ شما هیچ خروجی‌ای تولید نکند.
- [Debug Output in OpenGL](https://vallentin.dev/2015/02/23/debugging-opengl): نوشتهٔ جامع Vallentin دربارهٔ debug output با اطلاعات دقیق دربارهٔ راه‌اندازی یک debug context روی چند سیستم پنجره‌ای.
