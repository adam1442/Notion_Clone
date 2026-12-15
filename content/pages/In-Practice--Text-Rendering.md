---
id: In-Practice/Text-Rendering
title: Text Rendering
titleFa: Text Rendering (رندر متن)
---

در مرحله‌ای از ماجراجویی‌های گرافیکی‌تان می‌خواهید در <bdi>OpenGL</bdi> متن رسم کنید. برخلاف انتظار شما، رندر کردن یک رشتهٔ ساده روی صفحه با یک <bdi>API</bdi> سطح پایین مثل OpenGL به هیچ وجه آسان نیست. اگر برایتان مهم نباشد که بیش از ۱۲۸ کاراکتر مختلف هم‌اندازه رندر کنید، احتمالاً کار چندان سخت نیست. اما به محض اینکه هر کاراکتر عرض، ارتفاع و حاشیهٔ متفاوتی داشته باشد، کار سخت می‌شود. بسته به جایی که زندگی می‌کنید، ممکن است به بیش از ۱۲۸ کاراکتر هم نیاز داشته باشید، و اگر بخواهید نمادهای خاصی مثل عبارت‌های ریاضی یا نمادهای نت موسیقی را نمایش دهید چه؟ و رندر کردن متن از بالا به پایین چه؟ وقتی به همهٔ این مسائل پیچیدهٔ متن فکر کنید، تعجب نمی‌کنید که احتمالاً جایگاهش در یک API سطح پایین مثل OpenGL نیست.

از آنجا که OpenGL هیچ پشتیبانی داخلی از قابلیت‌های متن ندارد، به عهدهٔ خودمان است که سیستمی برای رندر متن روی صفحه تعریف کنیم. هیچ <bdi>primitive</bdi> گرافیکی برای کاراکترهای متن وجود ندارد، پس باید خلاق باشیم. چند تکنیک نمونه عبارت‌اند از: رسم شکل حروف با `GL_LINES`، ساخت <bdi>mesh</bdi>های سه‌بعدی از حروف، یا رندر کردن <bdi>texture</bdi>های کاراکتر روی quadهای دوبعدی در یک محیط سه‌بعدی.

بیشتر توسعه‌دهندگان رندر کردن textureهای کاراکتر روی quadها را انتخاب می‌کنند. رندر کردن quadهای دارای texture به‌تنهایی نباید چندان سخت باشد، اما قرار دادن کاراکتر(های) مربوطه روی یک texture می‌تواند چالش‌برانگیز باشد. در این فصل چند روش را بررسی می‌کنیم و یک تکنیک پیشرفته‌تر اما انعطاف‌پذیر را برای رندر متن با کتابخانهٔ <bdi>FreeType</bdi> پیاده‌سازی می‌کنیم.

## رندر کلاسیک متن: bitmap fontها (Classical text rendering: bitmap fonts)

در روزهای اول، رندر متن شامل انتخاب یک font (یا ساختن یک font توسط خودتان) برای برنامه و استخراج همهٔ کاراکترهای مورد نیاز از آن font و قرار دادنشان در یک texture بزرگ واحد بود. چنین textureای را که **<bdi>bitmap font</bdi>** می‌نامیم، همهٔ نمادهای کاراکتری را که می‌خواهیم به کار ببریم در ناحیه‌های از پیش تعریف‌شدهٔ texture در خود دارد. این نمادهای کاراکتری font به نام **<bdi>glyph</bdi>** شناخته می‌شوند. هر glyph ناحیهٔ مشخصی از <bdi>texture coordinate</bdi>ها را به خود اختصاص داده است. هر وقت بخواهید یک کاراکتر را رندر کنید، glyph متناظر را با رندر کردن این بخش از bitmap font روی یک quad دوبعدی انتخاب می‌کنید.

![Sprite sheet از کاراکترها](assets/in-practice/bitmapfont.png)

اینجا می‌بینید چگونه می‌توانیم متن 'OpenGL' را با گرفتن یک bitmap font و نمونه‌برداری از glyphهای متناظر از texture (با انتخاب دقیق texture coordinateها) و رندر کردن آن‌ها روی چند quad رندر کنیم. با فعال کردن [blending](https://learnopengl.com/Advanced-OpenGL/Blending) و شفاف نگه داشتن پس‌زمینه، در نهایت فقط یک رشته از کاراکترها روی صفحه رندر می‌شود. این bitmap font مشخص با ابزار Bitmap [Font Generator](https://codehead.co.uk/cbfg/) از Codehead تولید شده است.

این رویکرد مزایا و معایب متعددی دارد. پیاده‌سازی آن نسبتاً آسان است و چون bitmap fontها از قبل rasterize شده‌اند، کارآمدند. با این حال، به‌خصوص انعطاف‌پذیر نیست. وقتی بخواهید از font دیگری استفاده کنید، باید یک bitmap font کاملاً جدید بسازید و سیستم به یک وضوح (resolution) محدود است؛ زوم کردن به‌سرعت لبه‌های پیکسلی را نشان می‌دهد. علاوه بر این، به مجموعهٔ کوچکی از کاراکترها محدود است، بنابراین کاراکترهای Extended یا Unicode اغلب منتفی‌اند.

این رویکرد در گذشته (و هنوز هم) بسیار محبوب بود، چون سریع است و روی هر پلتفرمی کار می‌کند، اما امروزه رویکردهای انعطاف‌پذیرتری وجود دارد. یکی از این رویکردها بارگذاری fontهای TrueType با کتابخانهٔ FreeType است.

## رندر مدرن متن: FreeType (Modern text rendering: FreeType)

FreeType یک کتابخانهٔ توسعهٔ نرم‌افزار است که می‌تواند fontها را بارگذاری کند، آن‌ها را به bitmap رندر کند و از چند عملیات مرتبط با font پشتیبانی کند. این کتابخانه محبوب است و مثلاً Mac OS X، Java، PlayStation، Linux و Android از آن استفاده می‌کنند. چیزی که FreeType را به‌خصوص جذاب می‌کند این است که می‌تواند fontهای TrueType را بارگذاری کند.

یک font از نوع TrueType مجموعه‌ای از glyphهای کاراکتر است که با پیکسل یا هر راه‌حل غیرمقیاس‌پذیر دیگری تعریف نشده‌اند، بلکه با معادلات ریاضی (ترکیب‌هایی از splineها) تعریف شده‌اند. مشابه تصاویر برداری (<bdi>vector</bdi>)، تصاویر rasterize‌شدهٔ font را می‌توان به‌صورت procedural و بر اساس ارتفاع font دلخواهی که می‌خواهید تولید کرد. با استفاده از fontهای TrueType می‌توانید به‌آسانی glyphهای کاراکتر را در اندازه‌های گوناگون و بدون هیچ افت کیفیتی رندر کنید.

FreeType را می‌توان از [وب‌سایت](http://www.freetype.org/) آن دانلود کرد. می‌توانید کتابخانه را خودتان کامپایل کنید یا اگر پلتفرم هدف شما در فهرستشان هست از یکی از کتابخانه‌های از پیش کامپایل‌شده‌شان استفاده کنید. حتماً با `freetype.lib` لینک کنید و مطمئن شوید کامپایلر شما می‌داند فایل‌های header را کجا پیدا کند.

سپس header‌های مناسب را include کنید:

```csharp
// C++:  #include <ft2build.h>
//       #include FT_FREETYPE_H
// C# (FreeTypeSharp NuGet package, which includes the native freetype binaries):
using FreeTypeSharp;
using static FreeTypeSharp.FT;
```

:::warning
به‌دلیل نحوهٔ توسعهٔ FreeType (دست‌کم در زمان نوشتن این متن)، نمی‌توانید فایل‌های header آن را در یک پوشهٔ جدید بگذارید؛ آن‌ها باید در ریشهٔ پوشه‌های include شما باشند. include کردن FreeType به شکل `#include <FreeType/ft2build.h>` احتمالاً چند تعارض در header‌ها ایجاد می‌کند.
:::

FreeType این fontهای TrueType را بارگذاری می‌کند و برای هر glyph یک تصویر bitmap تولید می‌کند و چند metric محاسبه می‌کند. می‌توانیم این تصاویر bitmap را برای تولید textureها استخراج کنیم و هر glyph کاراکتر را با metricهای بارگذاری‌شده به‌درستی موقعیت‌دهی کنیم.

برای بارگذاری یک font، تنها کاری که باید بکنیم راه‌اندازی کتابخانهٔ FreeType و بارگذاری font به‌صورت یک **<bdi>face</bdi>** است، همان‌طور که FreeType دوست دارد آن را بنامد. اینجا فایل font از نوع TrueType با نام `arial.ttf` را بارگذاری می‌کنیم که از پوشهٔ `Windows/Fonts` کپی شده است:

```csharp
FT_LibraryRec_* ft;
if (FT_Init_FreeType(&ft) != FT_Error.FT_Err_Ok)
{
    Debug.WriteLine("ERROR::FREETYPE: Could not init FreeType Library");
    return;
}

FT_FaceRec_* face;
byte[] fontPath = Encoding.UTF8.GetBytes("fonts/arial.ttf\0"); // zero-terminated C string
fixed (byte* fontPathPtr = fontPath)
{
    if (FT_New_Face(ft, fontPathPtr, 0, &face) != FT_Error.FT_Err_Ok)
    {
        Debug.WriteLine("ERROR::FREETYPE: Failed to load font");
        return;
    }
}
```

هر کدام از این توابع FreeType وقتی خطایی رخ دهد یک عدد صحیح غیرصفر برمی‌گرداند.

وقتی face را بارگذاری کردیم، باید اندازهٔ font بر حسب پیکسل را که می‌خواهیم از این face استخراج کنیم تعریف کنیم:

```csharp
FT_Set_Pixel_Sizes(face, 0, 48);
```

این تابع پارامترهای عرض و ارتفاع font را تنظیم می‌کند. مقدار `0` برای عرض به face اجازه می‌دهد عرض را به‌صورت پویا بر اساس ارتفاع داده‌شده محاسبه کند.

یک face در FreeType میزبان مجموعه‌ای از glyphهاست. می‌توانیم با صدا زدن `FT_Load_Char` یکی از آن glyphها را glyph فعال کنیم. اینجا glyph کاراکتر 'X' را بارگذاری می‌کنیم:

```csharp
if (FT_Load_Char(face, 'X', FT_LOAD.FT_LOAD_RENDER) != FT_Error.FT_Err_Ok)
{
    Debug.WriteLine("ERROR::FREETYTPE: Failed to load Glyph");
    return;
}
```

با تنظیم `FT_LOAD_RENDER` به‌عنوان یکی از پرچم‌های بارگذاری، به FreeType می‌گوییم یک تصویر bitmap خاکستری ۸ بیتی برایمان بسازد که از طریق `face->glyph->bitmap` به آن دسترسی داریم.

با این حال، هر کدام از glyphهایی که با FreeType بارگذاری می‌کنیم اندازهٔ یکسانی ندارند (برخلاف bitmap fontها). تصویر bitmap تولیدشده توسط FreeType فقط آن‌قدر بزرگ است که بخش قابل‌مشاهدهٔ یک کاراکتر را در خود جا دهد. برای مثال ابعاد تصویر bitmap کاراکتر نقطه '.' بسیار کوچک‌تر از تصویر bitmap کاراکتر 'X' است. به همین دلیل FreeType چند metric هم بارگذاری می‌کند که مشخص می‌کنند هر کاراکتر چقدر باید بزرگ باشد و چگونه باید درست موقعیت‌دهی شود. در ادامه تصویری از FreeType می‌بینید که همهٔ metricهایی را که برای هر glyph کاراکتر محاسبه می‌کند نشان می‌دهد:

![تصویر metricهای یک glyph که توسط FreeType بارگذاری شده است](assets/in-practice/glyph.png)

هر کدام از glyphها روی یک **<bdi>baseline</bdi>** افقی قرار دارند (که با فلش افقی نشان داده شده است)، به‌طوری که بعضی glyphها دقیقاً روی این baseline می‌نشینند (مثل 'X') و بعضی کمی زیر baseline هستند (مثل 'g' یا 'p'). این metricها دقیقاً مشخص می‌کنند هر glyph با چه <bdi>offset</bdi>هایی روی baseline قرار بگیرد، هر glyph چقدر بزرگ باشد، و برای رندر glyph بعدی باید چند پیکسل جلو برویم. در ادامه فهرست کوتاهی از ویژگی‌هایی است که به آن‌ها نیاز خواهیم داشت:

- **width**: عرض (بر حسب پیکسل) bitmap که از طریق `face->glyph->bitmap.width` در دسترس است.
- **height**: ارتفاع (بر حسب پیکسل) bitmap که از طریق `face->glyph->bitmap.rows` در دسترس است.
- **bearingX**: bearing افقی، یعنی موقعیت افقی (بر حسب پیکسل) bitmap نسبت به مبدأ، که از طریق `face->glyph->bitmap_left` در دسترس است.
- **bearingY**: bearing عمودی، یعنی موقعیت عمودی (بر حسب پیکسل) bitmap نسبت به baseline، که از طریق `face->glyph->bitmap_top` در دسترس است.
- **advance**: advance افقی، یعنی فاصلهٔ افقی (بر حسب 1/64 پیکسل) از مبدأ تا مبدأ glyph بعدی. از طریق `face->glyph->advance.x` در دسترس است.

می‌توانستیم هر بار که می‌خواهیم یک کاراکتر را روی صفحه رندر کنیم، یک glyph کاراکتر را بارگذاری کنیم، metricهایش را بگیریم و یک texture تولید کنیم، اما انجام این کار در هر فریم ناکارآمد است. ترجیح می‌دهیم داده‌های تولیدشده را جایی در برنامه ذخیره کنیم و هر وقت خواستیم یک کاراکتر را رندر کنیم آن را کوئری کنیم. یک `struct` مناسب تعریف می‌کنیم که آن را در یک `map` ذخیره می‌کنیم:

```csharp
private readonly record struct Character(
    int TextureId,    // ID handle of the glyph texture
    Vector2i Size,    // Size of glyph
    Vector2i Bearing, // Offset from baseline to left/top of glyph
    int Advance);     // Offset to advance to next glyph

private readonly Dictionary<char, Character> _characters = [];
```

برای این فصل کار را با محدود کردن خودمان به ۱۲۸ کاراکتر اول مجموعهٔ کاراکترهای ASCII ساده نگه می‌داریم. برای هر کاراکتر یک texture تولید می‌کنیم و داده‌های مربوطه‌اش را در یک struct از نوع `Character` که به map با نام `Characters` اضافه می‌کنیم ذخیره می‌کنیم. به این ترتیب، همهٔ داده‌های لازم برای رندر هر کاراکتر برای استفادهٔ بعدی ذخیره می‌شود.

```csharp
GL.PixelStore(PixelStoreParameter.UnpackAlignment, 1); // disable byte-alignment restriction

for (int c = 0; c < 128; c++)
{
    // load character glyph 
    if (FT_Load_Char(face, (nuint)c, FT_LOAD.FT_LOAD_RENDER) != FT_Error.FT_Err_Ok)
    {
        Debug.WriteLine("ERROR::FREETYTPE: Failed to load Glyph");
        continue;
    }
    FT_GlyphSlotRec_* glyph = face->glyph;
    // generate texture
    int texture = GL.GenTexture();
    GL.BindTexture(TextureTarget.Texture2D, texture);
    GL.TexImage2D(
        TextureTarget.Texture2D,
        0,
        (PixelInternalFormat)PixelFormat.Red, // GL_RED
        (int)glyph->bitmap.width,
        (int)glyph->bitmap.rows,
        0,
        PixelFormat.Red,
        PixelType.UnsignedByte,
        (IntPtr)glyph->bitmap.buffer
    );
    // set texture options
    GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
    GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
    GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
    GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
    // now store character for later use
    _characters[(char)c] = new Character(
        texture,
        new Vector2i((int)glyph->bitmap.width, (int)glyph->bitmap.rows),
        new Vector2i(glyph->bitmap_left, glyph->bitmap_top),
        (int)glyph->advance.x);
}
```

درون حلقهٔ `for` روی هر ۱۲۸ کاراکتر مجموعهٔ ASCII پیمایش می‌کنیم و glyph کاراکتر متناظرشان را می‌گیریم. برای هر کاراکتر: یک texture تولید می‌کنیم، گزینه‌هایش را تنظیم می‌کنیم و metricهایش را ذخیره می‌کنیم. نکتهٔ جالب اینجاست که از `GL_RED` به‌عنوان آرگومان‌های `internalFormat` و `format` texture استفاده می‌کنیم. bitmapی که از glyph تولید می‌شود یک تصویر خاکستری ۸ بیتی است که در آن هر رنگ با یک بایت نمایش داده می‌شود. به همین دلیل می‌خواهیم هر بایت از بافر bitmap را به‌عنوان تنها مقدار رنگ texture ذخیره کنیم. این کار را با ساختن textureای انجام می‌دهیم که هر بایتش با مؤلفهٔ قرمز رنگ texture (اولین بایت بردار رنگ آن) متناظر است. اگر برای نمایش رنگ‌های یک texture از یک بایت استفاده کنیم، باید مراقب یکی از محدودیت‌های OpenGL باشیم:

```csharp
GL.PixelStore(PixelStoreParameter.UnpackAlignment, 1);
```

OpenGL می‌خواهد همهٔ textureها تراز ۴ بایتی (4-byte alignment) داشته باشند، یعنی اندازه‌شان همیشه مضربی از ۴ بایت باشد. معمولاً این مشکلی ایجاد نمی‌کند، چون بیشتر textureها عرضی دارند که مضرب ۴ است و/یا برای هر پیکسل ۴ بایت به کار می‌برند، اما چون اینجا برای هر پیکسل فقط یک بایت داریم، texture می‌تواند هر عرضی داشته باشد. با تنظیم unpack alignment روی `1` مطمئن می‌شویم هیچ مشکل alignmentی نداریم (که می‌تواند باعث segmentation fault شود).

حتماً وقتی پردازش glyphها تمام شد منابع FreeType را آزاد کنید:

```csharp
FT_Done_Face(face);
FT_Done_FreeType(ft);
```

### Shaderها (Shaders)

برای رندر glyphها از <bdi>vertex <bdi>shader</bdi></bdi> زیر استفاده می‌کنیم:

```glsl
#version 330 core
layout (location = 0) in vec4 vertex; // <vec2 pos, vec2 tex>
out vec2 TexCoords;

uniform mat4 projection;

void main()
{
    gl_Position = projection * vec4(vertex.xy, 0.0, 1.0);
    TexCoords = vertex.zw;
}
```

هم داده‌های موقعیت و هم داده‌های texture coordinate را در یک `vec4` ترکیب می‌کنیم. <bdi>vertex</bdi> shader مختصات را در یک ماتریس projection ضرب می‌کند و texture coordinateها را به <bdi>fragment shader</bdi> می‌فرستد:

```glsl
#version 330 core
in vec2 TexCoords;
out vec4 color;

uniform sampler2D text;
uniform vec3 textColor;

void main()
{    
    vec4 sampled = vec4(1.0, 1.0, 1.0, texture(text, TexCoords).r);
    color = vec4(textColor, 1.0) * sampled;
}
```

<bdi>fragment</bdi> shader دو <bdi>uniform</bdi> می‌گیرد: یکی تصویر bitmap تک‌رنگ glyph و دیگری یک uniform رنگ برای تنظیم رنگ نهایی متن. اول مقدار رنگ bitmap texture را نمونه‌برداری می‌کنیم. چون داده‌های texture فقط در مؤلفهٔ قرمز آن ذخیره شده‌اند، مؤلفهٔ `r` texture را به‌عنوان مقدار <bdi>alpha</bdi> نمونه‌برداری‌شده برمی‌داریم. با تغییر دادن مقدار alpha رنگ خروجی، پیکسل حاصل برای همهٔ رنگ‌های پس‌زمینهٔ glyph شفاف و برای پیکسل‌های واقعی کاراکتر غیرشفاف خواهد بود. همچنین رنگ‌های <bdi>RGB</bdi> را در uniform با نام `textColor` ضرب می‌کنیم تا رنگ متن تغییر کند.

البته برای اینکه این کار درست کار کند باید [blending](https://learnopengl.com/Advanced-OpenGL/Blending) را فعال کنیم:

```csharp
GL.Enable(EnableCap.Blend);
GL.BlendFunc(BlendingFactor.SrcAlpha, BlendingFactor.OneMinusSrcAlpha);
```

برای ماتریس projection از یک ماتریس projection ارتوگرافیک (orthographic) استفاده می‌کنیم. برای رندر متن (معمولاً) به پرسپکتیو نیاز نداریم، و استفاده از یک ماتریس projection ارتوگرافیک همچنین به ما اجازه می‌دهد اگر آن را به شکل زیر تنظیم کنیم همهٔ مختصات رأس‌ها را در مختصات صفحه (screen coordinates) تعیین کنیم:

```csharp
Matrix4 projection = Matrix4.CreateOrthographicOffCenter(0.0f, 800.0f, 0.0f, 600.0f, -1.0f, 1.0f);
```

پارامتر پایین (bottom) ماتریس projection را `0.0f` و پارامتر بالا (top) آن را برابر ارتفاع پنجره می‌گذاریم. نتیجه این است که مختصات را با مقادیر `y` از قسمت پایین صفحه (`0.0f`) تا قسمت بالای صفحه (`600.0f`) مشخص می‌کنیم. این یعنی نقطهٔ (`0.0`, `0.0`) حالا با گوشهٔ پایین-چپ متناظر است.

آخرین کار ساختن یک <bdi>VBO</bdi> و <bdi>VAO</bdi> برای رندر quadهاست. فعلاً هنگام راه‌اندازی VBO حافظهٔ کافی رزرو می‌کنیم تا بعداً هنگام رندر کاراکترها بتوانیم حافظهٔ VBO را به‌روزرسانی کنیم:

```csharp
_vao = GL.GenVertexArray();
_vbo = GL.GenBuffer();
GL.BindVertexArray(_vao);
GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
GL.BufferData(BufferTarget.ArrayBuffer, sizeof(float) * 6 * 4, IntPtr.Zero, BufferUsageHint.DynamicDraw);
GL.EnableVertexAttribArray(0);
GL.VertexAttribPointer(0, 4, VertexAttribPointerType.Float, false, 4 * sizeof(float), 0);
GL.BindBuffer(BufferTarget.ArrayBuffer, 0);
GL.BindVertexArray(0);
```

quad دوبعدی به `6` رأس نیاز دارد که هرکدام `4` عدد float دارند، بنابراین حافظه‌ای به اندازهٔ `6 * 4` عدد float رزرو می‌کنیم. چون محتوای حافظهٔ VBO را بسیار زیاد به‌روزرسانی می‌کنیم، حافظه را با `GL_DYNAMIC_DRAW` تخصیص می‌دهیم.

### رندر یک خط متن (Render line of text)

برای رندر یک کاراکتر، struct متناظر `Character` را از map با نام `Characters` استخراج می‌کنیم و ابعاد quad را با metricهای کاراکتر محاسبه می‌کنیم. با ابعاد محاسبه‌شدهٔ quad به‌صورت پویا مجموعه‌ای از ۶ رأس تولید می‌کنیم که از آن‌ها برای به‌روزرسانی محتوای حافظهٔ تحت مدیریت VBO با `glBufferSubData` استفاده می‌کنیم.

تابعی به نام `RenderText` می‌سازیم که یک رشته از کاراکترها را رندر می‌کند:

```csharp
private void RenderText(Shader s, string text, float x, float y, float scale, Vector3 color)
{
    // activate corresponding render state	
    s.Use();
    s.SetVector3("textColor", color);
    GL.ActiveTexture(TextureUnit.Texture0);
    GL.BindVertexArray(_vao);

    // iterate through all characters
    foreach (char c in text)
    {
        Character ch = _characters[c];

        float xpos = x + ch.Bearing.X * scale;
        float ypos = y - (ch.Size.Y - ch.Bearing.Y) * scale;

        float w = ch.Size.X * scale;
        float h = ch.Size.Y * scale;
        // update VBO for each character
        float[] vertices =
        [
            xpos,     ypos + h,   0.0f, 0.0f,
            xpos,     ypos,       0.0f, 1.0f,
            xpos + w, ypos,       1.0f, 1.0f,

            xpos,     ypos + h,   0.0f, 0.0f,
            xpos + w, ypos,       1.0f, 1.0f,
            xpos + w, ypos + h,   1.0f, 0.0f,
        ];
        // render glyph texture over quad
        GL.BindTexture(TextureTarget.Texture2D, ch.TextureId);
        // update content of VBO memory
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferSubData(BufferTarget.ArrayBuffer, IntPtr.Zero, sizeof(float) * vertices.Length, vertices);
        GL.BindBuffer(BufferTarget.ArrayBuffer, 0);
        // render quad
        GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
        // now advance cursors for next glyph (note that advance is number of 1/64 pixels)
        x += (ch.Advance >> 6) * scale; // bitshift by 6 to get value in pixels (2^6 = 64)
    }
    GL.BindVertexArray(0);
    GL.BindTexture(TextureTarget.Texture2D, 0);
}
```

بیشتر محتوای این تابع باید نسبتاً گویای خودش باشد: اول موقعیت مبدأ quad (به‌صورت `xpos` و `ypos`) و اندازهٔ quad (به‌صورت `w` و `h`) را محاسبه می‌کنیم و مجموعه‌ای از ۶ رأس برای ساختن quad دوبعدی تولید می‌کنیم؛ توجه کنید که هر metric را در `scale` ضرب می‌کنیم. سپس محتوای VBO را به‌روزرسانی می‌کنیم و quad را رندر می‌کنیم.

اما خط کد زیر به توجه بیشتری نیاز دارد:

```csharp
float ypos = y - (ch.Size.Y - ch.Bearing.Y);
```

بعضی کاراکترها (مثل 'p' یا 'g') کمی زیر baseline رندر می‌شوند، بنابراین quad هم باید کمی زیر مقدار `y` تابع `RenderText` قرار بگیرد. مقدار دقیقی را که باید `ypos` را زیر baseline جابه‌جا کنیم می‌توان از metricهای glyph به دست آورد:

![offset زیر baseline برای glyph جهت موقعیت‌دهی quad دوبعدی](assets/in-practice/glyph_offset.png)

برای محاسبهٔ این فاصله یا offset باید فاصله‌ای را که یک glyph زیر baseline امتداد پیدا می‌کند به دست آوریم؛ این فاصله با فلش قرمز نشان داده شده است. همان‌طور که از metricهای glyph می‌بینید، می‌توانیم طول این بردار را با کم کردن `bearingY` از ارتفاع (bitmap) glyph محاسبه کنیم. این مقدار برای کاراکترهایی که روی baseline می‌نشینند (مثل 'X') برابر `0.0` و برای کاراکترهایی که کمی زیر baseline قرار دارند (مثل 'g' یا 'j') مثبت است.

اگر همه‌چیز را درست انجام داده باشید، حالا باید بتوانید با دستورهای زیر رشته‌های متن را با موفقیت رندر کنید:

```csharp
RenderText(shader, "This is sample text", 25.0f, 25.0f, 1.0f, new Vector3(0.5f, 0.8f, 0.2f));
RenderText(shader, "(C) LearnOpenGL.com", 540.0f, 570.0f, 0.5f, new Vector3(0.3f, 0.7f, 0.9f));
```

نتیجه باید چیزی شبیه تصویر زیر باشد:

![تصویر رندر متن با OpenGL با استفاده از FreeType](assets/in-practice/text_rendering.png)

کد این مثال را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/2.text_rendering/text_rendering.cpp) پیدا کنید.

برای اینکه حس کنید رأس‌های quad چگونه محاسبه شدند، می‌توانیم <bdi>blending</bdi> را غیرفعال کنیم تا ببینیم quadهای رندرشدهٔ واقعی چه شکلی دارند:

![تصویر quadها بدون شفافیت برای رندر متن در OpenGL](assets/in-practice/text_rendering_quads.png)

اینجا به‌وضوح می‌بینید که بیشتر quadها روی baseline (فرضی) قرار گرفته‌اند، در حالی که quadهای متناظر با glyphهایی مثل 'p' یا '(' به سمت پایین جابه‌جا شده‌اند.

## ادامه دادن (Going further)

این فصل یک تکنیک رندر متن با fontهای TrueType را با کتابخانهٔ FreeType نشان داد. این رویکرد انعطاف‌پذیر و مقیاس‌پذیر است و با بسیاری از کدگذاری‌های کاراکتر کار می‌کند. با این حال، احتمالاً برای برنامهٔ شما بیش از حد لازم است، چون برای هر glyph یک texture تولید و رندر می‌کنیم. از نظر کارایی، bitmap fontها ارجحند چون فقط به یک texture برای همهٔ glyphها نیاز داریم. بهترین رویکرد ترکیب این دو رویکرد است، به این شکل که به‌صورت پویا یک bitmap font texture شامل همهٔ glyphهای کاراکتر که با FreeType بارگذاری شده‌اند تولید کنیم. این کار رندرر را از تعداد قابل‌توجهی تعویض texture نجات می‌دهد و بسته به اینکه glyphها چقدر فشرده چیده شوند، می‌تواند کارایی زیادی صرفه‌جویی کند.

مشکل دیگر bitmapهای font در FreeType این است که textureهای glyph با اندازهٔ font ثابتی ذخیره می‌شوند، بنابراین مقیاس‌دهی زیاد ممکن است لبه‌های دندانه‌دار ایجاد کند. علاوه بر این، چرخاندن glyphها باعث می‌شود تار به نظر برسند. می‌توان این مشکل را با این روش کاهش داد که به‌جای ذخیرهٔ رنگ‌های واقعی پیکسل‌های rasterize‌شده، برای هر پیکسل فاصله تا نزدیک‌ترین خط محیطی (outline) glyph را ذخیره کنیم. این تکنیک **<bdi>signed distance field</bdi> fonts** نام دارد و Valve چند سال پیش یک [مقاله](https://steamcdn-a.akamaihd.net/apps/valve/2007/SIGGRAPH2007_AlphaTestedMagnification.pdf) دربارهٔ پیاده‌سازی خود از این تکنیک منتشر کرد که به‌طرز شگفت‌آوری برای برنامه‌های رندر سه‌بعدی خوب کار می‌کند.

:::translator-note
**نمونهٔ C# این فصل:** `samples/46-text-rendering` (برگرفته از `src/7.in_practice/2.text_rendering` در مخزن رسمی LearnOpenGL؛ shaderها از همان مخزن کپی شده‌اند). نکته‌ها:

- **FreeType در .NET:** از بستهٔ NuGet به نام `FreeTypeSharp` نسخهٔ `3.1.0` استفاده شده است (پس از `dotnet add package` در همین جلسه restore شد؛ README آن می‌گوید پیوندهای (binding) مدیریت‌شده «تقریباً مشابه API زبان C» هستند و باینری‌های native برای Windows/Linux/macOS را همراه دارد؛ نسخهٔ FreeType بسته‌بندی‌شده 2.13.2 است). به‌همین دلیل کد با اشاره‌گر (pointer) نوشته می‌شود و پروژه `AllowUnsafeBlocks` دارد. نام‌هایی که در متن به کار رفته (`FT_Init_FreeType`, `FT_New_Face`, `FT_Set_Pixel_Sizes`, `FT_Load_Char`, `FT_LOAD.FT_LOAD_RENDER`, `FT_Done_Face`, `FT_Done_FreeType`, `face->glyph->bitmap/bitmap_left/bitmap_top/advance`) در همین نمونه کامپایل شده‌اند. بسته‌های دیگری مثل SharpFont هم وجود دارند؛ این‌جا فقط یک بسته بررسی شد.
- **فایل font:** متن `arial.ttf` را از `Windows/Fonts` کپی می‌کند؛ نمونه مثل مخزن رسمی از `Antonio-Bold.ttf` (در `samples/resources/fonts/`، از مخزن رسمی دانلود شد) استفاده می‌کند تا به فایل‌های سیستم وابسته نباشد. می‌توانید هر فایل `.ttf` را در همان پوشه بگذارید و نام را در `MainWindow.xaml.cs` عوض کنید (برای Arial می‌توانید مسیر `Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Fonts), "arial.ttf")` را بدهید).
- **اندازهٔ projection:** نمونهٔ اصلی با پنجرهٔ ثابت 800×600 کار می‌کند و `glm::ortho(0, 800, 0, 600)` را یک بار می‌سازد. چون اندازهٔ <bdi>GLWpfControl</bdi> تغییر می‌کند، نمونه ماتریس `Matrix4.CreateOrthographicOffCenter(0, عرض, 0, ارتفاع, -1, 1)` را از اندازهٔ پیکسلی کنترل در هر فریم می‌سازد و متن دوم نسبت به گوشهٔ بالا-راست جایگذاری می‌شود (به‌جای `540, 570` ثابت). ماتریس بدون transpose آپلود می‌شود.
- **تفاوت‌های جزئی:** `GL_RED` به‌عنوان `internalFormat` در <bdi>OpenTK</bdi> مقدار شمارندهٔ جداگانه‌ای ندارد و با `(PixelInternalFormat)PixelFormat.Red` نوشته شده (همان مقدار عددی 0x1903). `BlendingFactor.OneMinusSrcAlpha` جایگزین `GL_ONE_MINUS_SRC_ALPHA` است. `std::map<char, Character>` به `Dictionary<char, Character>` تبدیل شده است؛ در `RenderText` نمونه کاراکتر نامعتبر نادیده گرفته می‌شود، در حالی که قطعه‌کد متن مستقیماً ایندکس می‌کند.
- **وضعیت اجرا:** این نمونه فقط روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ کامپایل شده است (۰ خطا) و هرگز اجرا نشده است. اجرا نشده: بارگذاری native `freetype` از بستهٔ NuGet در برنامهٔ `net11.0-windows`، `FT_Load_Char` با `nuint` برای کاراکتر، و ساخت texture با `GL_RED` در <bdi>context</bdi> ساخته‌شده توسط GLWpfControl.
- **تمرین:** متن اصلی تمرین ندارد.
:::

:::tabs
```csharp include=samples/46-text-rendering/MainWindow.xaml.cs title="46-text-rendering / MainWindow.xaml.cs"
```

```xml include=samples/46-text-rendering/46-text-rendering.csproj title="46-text-rendering.csproj"
```

```glsl include=samples/46-text-rendering/shaders/text.vs title="shaders/text.vs"
```

```glsl include=samples/46-text-rendering/shaders/text.fs title="shaders/text.fs"
```
:::

## مطالعهٔ بیشتر (Further reading)

- [70+ Best Free Fonts for Designers](https://www.websiteplanet.com/blog/best-free-fonts/): فهرست خلاصه‌شده‌ای از گروه بزرگی از fontها برای استفاده در پروژه‌تان، چه شخصی و چه تجاری.
- [Devlog #61 - PxEngine](https://blog.fantasyonline2.com/blog/devlog-61-pxengine): توسعه‌دهندگان Fantasy Online 2 دربارهٔ رویکرد WebGL خود برای رندر fontهای TTF از طریق signed distance rendering صحبت می‌کنند.
