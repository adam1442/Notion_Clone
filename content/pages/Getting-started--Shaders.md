---
id: Getting-started/Shaders
title: Shaders
titleFa: Shaderها
---

همان‌طور که در فصل [Hello Triangle](#/p/Getting-started/Hello-Triangle) اشاره شد، <bdi>shader</bdi>ها برنامه‌های کوچکی هستند که روی GPU قرار دارند. این برنامه‌ها برای هر بخش مشخصی از <bdi>graphics pipeline</bdi> اجرا می‌شوند. در یک نگاه ساده، <bdi>shader</bdi>ها چیزی جز برنامه‌هایی که ورودی‌ها را به خروجی‌ها تبدیل می‌کنند نیستند. <bdi>shader</bdi>ها همچنین برنامه‌هایی بسیار منزوی هستند؛ یعنی اجازه ندارند با یکدیگر ارتباط برقرار کنند و تنها راه ارتباطی‌شان از طریق ورودی‌ها و خروجی‌هایشان است.

در فصل قبل به‌اختصار سطح <bdi>shader</bdi>ها و نحوهٔ درست استفاده از آن‌ها را لمس کردیم. اکنون می‌خواهیم <bdi>shader</bdi>ها، و به‌طور مشخص زبان <bdi>OpenGL Shading Language</bdi> را، به شکلی کلی‌تر توضیح بدهیم.

## GLSL

<bdi>shader</bdi>ها به زبان C‌مانندی به نام <bdi>GLSL</bdi> نوشته می‌شوند. <bdi>GLSL</bdi> برای کار با گرافیک طراحی شده است و ویژگی‌های مفیدی دارد که به‌طور خاص برای کار با <bdi>vector</bdi> و <bdi>matrix</bdi> در نظر گرفته شده‌اند.

<bdi>shader</bdi>ها همیشه با یک اعلان نسخه (version) شروع می‌شوند و پس از آن فهرستی از متغیرهای ورودی و خروجی، <bdi>uniform</bdi>ها و تابع `main` می‌آید. نقطهٔ ورود هر <bdi>shader</bdi> تابع `main` آن است؛ جایی که هر متغیر ورودی را پردازش می‌کنیم و نتایج را در متغیرهای خروجی می‌نویسیم. اگر نمی‌دانید <bdi>uniform</bdi> چیست نگران نباشید؛ به‌زودی به آن می‌رسیم.

یک <bdi>shader</bdi> معمولاً ساختار زیر را دارد:

```glsl
#version version_number
in type in_variable_name;
in type in_variable_name;

out type out_variable_name;
  
uniform type uniform_name;
  
void main()
{
  // process input(s) and do some weird graphics stuff
  ...
  // output processed stuff to output variable
  out_variable_name = weird_stuff_we_processed;
}
```

وقتی به‌طور مشخص دربارهٔ <bdi>vertex shader</bdi> صحبت می‌کنیم، هر متغیر ورودی را یک <bdi>vertex attribute</bdi> هم می‌نامند. حداکثر تعدادی از <bdi>vertex attribute</bdi>ها که اجازه داریم تعریف کنیم، توسط سخت‌افزار محدود شده است. <bdi>OpenGL</bdi> تضمین می‌کند که همیشه دست‌کم ۱۶ <bdi>vertex attribute</bdi> چهار‌مؤلفه‌ای در دسترس باشد، اما بعضی سخت‌افزارها ممکن است تعداد بیشتری را اجازه بدهند که می‌توانید با پرس‌وجو از `GL_MAX_VERTEX_ATTRIBS` آن را بگیرید:

```csharp
GL.GetInteger(GetPName.MaxVertexAttribs, out int nrAttributes);
Debug.WriteLine($"Maximum nr of vertex attributes supported: {nrAttributes}");
```

:::translator-note
در C++‎ برای چاپ از `std::cout` استفاده می‌شود. یک برنامهٔ WPF پنجرهٔ کنسول ندارد، پس خروجی را با `Debug.WriteLine` (از `System.Diagnostics`) می‌نویسیم تا در پنجرهٔ Output ویژوال استودیو دیده شود. تابع `glGetIntegerv` در OpenTK به‌صورت `GL.GetInteger(GetPName.MaxVertexAttribs, out int ...)` در دسترس است.
:::

این کار معمولاً کمینهٔ `16` را برمی‌گرداند که برای بیشتر کاربردها باید کاملاً کافی باشد.

### نوع‌ها (Types)

<bdi>GLSL</bdi> هم مثل هر زبان برنامه‌نویسی دیگری نوع‌های داده‌ای دارد که مشخص می‌کنند با چه نوع متغیری می‌خواهیم کار کنیم. <bdi>GLSL</bdi> بیشتر نوع‌های پایهٔ پیش‌فرضی را که از زبان‌هایی مثل C می‌شناسیم دارد: `int`، `float`، `double`، `uint` و `bool`. <bdi>GLSL</bdi> همچنین دو نوع «ظرف» (container) دارد که زیاد از آن‌ها استفاده خواهیم کرد، یعنی `vectors` و `matrices`. دربارهٔ <bdi>matrix</bdi>ها در یک فصل بعدی صحبت می‌کنیم.

#### بردارها (Vectors)

یک <bdi>vector</bdi> در <bdi>GLSL</bdi> ظرفی با ۲، ۳ یا ۴ مؤلفه از هر یک از نوع‌های پایهٔ ذکرشده است. <bdi>vector</bdi>ها می‌توانند شکل‌های زیر را داشته باشند (`n` نمایندهٔ تعداد مؤلفه‌هاست):

- `vecn`: <bdi>vector</bdi> پیش‌فرض متشکل از `n` عدد `float`.
- `bvecn`: <bdi>vector</bdi>ی از `n` مقدار بولی (`bool`).
- `ivecn`: <bdi>vector</bdi>ی از `n` عدد صحیح (`int`).
- `uvecn`: <bdi>vector</bdi>ی از `n` عدد صحیح بدون علامت (`unsigned int`).
- `dvecn`: <bdi>vector</bdi>ی از `n` مؤلفهٔ `double`.

بیشتر اوقات از `vecn` پایه استفاده می‌کنیم، چون `float` برای بیشتر کارهای ما کافی است.

به مؤلفه‌های یک <bdi>vector</bdi> با `vec.x` دسترسی پیدا می‌کنیم که در آن `x` اولین مؤلفهٔ <bdi>vector</bdi> است. می‌توانید به‌ترتیب از `.x`، `.y`، `.z` و `.w` برای دسترسی به مؤلفهٔ اول، دوم، سوم و چهارم استفاده کنید. <bdi>GLSL</bdi> همچنین اجازه می‌دهد برای رنگ‌ها از `rgba` و برای مختصات <bdi>texture</bdi> از `stpq` استفاده کنید که به همان مؤلفه‌ها دسترسی می‌دهند.

نوع داده‌ای <bdi>vector</bdi> امکان انتخاب مؤلفه‌ها را به شکلی جالب و انعطاف‌پذیر فراهم می‌کند که به آن **swizzling** می‌گویند. <bdi>swizzling</bdi> به ما اجازه می‌دهد از نحوی مانند این استفاده کنیم:

```glsl
vec2 someVec;
vec4 differentVec = someVec.xyxx;
vec3 anotherVec = differentVec.zyw;
vec4 otherVec = someVec.xxxx + anotherVec.yxzy;
```

می‌توانید از هر ترکیبی از حداکثر ۴ حرف برای ساختن یک <bdi>vector</bdi> جدید (از همان نوع) استفاده کنید، به شرط آنکه <bdi>vector</bdi> اصلی آن مؤلفه‌ها را داشته باشد؛ برای مثال مجاز نیستید به مؤلفهٔ `.z` از یک `vec2` دسترسی پیدا کنید. همچنین می‌توانیم <bdi>vector</bdi>ها را به‌عنوان آرگومان به فراخوانی‌های constructor انواع <bdi>vector</bdi> بدهیم و بدین‌ترتیب تعداد آرگومان‌های لازم را کم کنیم:

```glsl
vec2 vect = vec2(0.5, 0.7);
vec4 result = vec4(vect, 0.0, 0.0);
vec4 otherResult = vec4(result.xyz, 1.0);
```

بنابراین <bdi>vector</bdi>ها نوع داده‌ای انعطاف‌پذیری هستند که می‌توانیم برای هر نوع ورودی و خروجی از آن‌ها استفاده کنیم. در طول کتاب نمونه‌های فراوانی خواهید دید که چگونه می‌توانیم با خلاقیت با <bdi>vector</bdi>ها کار کنیم.

### ورودی‌ها و خروجی‌ها (Ins and outs)

<bdi>shader</bdi>ها به‌تنهایی برنامه‌های کوچک خوبی هستند، اما بخشی از یک کل‌اند و به همین دلیل می‌خواهیم هر <bdi>shader</bdi> ورودی و خروجی داشته باشد تا بتوانیم داده را جابه‌جا کنیم. <bdi>GLSL</bdi> کلیدواژه‌های `in` و `out` را دقیقاً برای همین هدف تعریف کرده است. هر <bdi>shader</bdi> می‌تواند با این کلیدواژه‌ها ورودی و خروجی مشخص کند و هر جا یک متغیر خروجی با یک متغیر ورودی در مرحلهٔ <bdi>shader</bdi> بعدی تطابق داشته باشد، مقدار آن منتقل می‌شود. با این حال <bdi>vertex shader</bdi> و <bdi>fragment shader</bdi> کمی با هم تفاوت دارند.

<bdi>vertex shader</bdi> **باید** نوعی ورودی دریافت کند، وگرنه عملاً بی‌اثر خواهد بود. تفاوت <bdi>vertex shader</bdi> در ورودی‌اش این است که ورودی را مستقیماً از داده‌های <bdi>vertex</bdi> می‌گیرد. برای تعریف اینکه داده‌های <bdi>vertex</bdi> چگونه سازمان‌دهی شده‌اند، متغیرهای ورودی را همراه با فراداده‌ای به نام location مشخص می‌کنیم تا بتوانیم <bdi>vertex attribute</bdi>ها را روی CPU پیکربندی کنیم. این را در فصل قبل به شکل `layout (location = 0)` دیدیم. پس <bdi>vertex shader</bdi> برای ورودی‌هایش به یک مشخصهٔ layout اضافه نیاز دارد تا بتوانیم آن را به داده‌های <bdi>vertex</bdi> پیوند بدهیم.

:::note
می‌توان مشخصهٔ `layout (location = 0)` را حذف کرد و محل (location) attributeها را در کد OpenGL با `glGetAttribLocation` پرس‌وجو کرد، اما من ترجیح می‌دهم آن‌ها را در <bdi>vertex shader</bdi> تعیین کنم. این روش آسان‌تر فهمیده می‌شود و کار شما (و OpenGL) را کمتر می‌کند.
:::

استثنای دیگر این است که <bdi>fragment shader</bdi> به یک متغیر خروجی رنگ از نوع `vec4` نیاز دارد، چون <bdi>fragment shader</bdi> باید یک رنگ خروجی نهایی تولید کند. اگر در <bdi>fragment shader</bdi> خود رنگ خروجی را مشخص نکنید، خروجی <bdi>color buffer</bdi> برای آن <bdi>fragment</bdi>ها تعریف‌نشده (undefined) خواهد بود (که معمولاً یعنی OpenGL آن‌ها را سیاه یا سفید رندر می‌کند).

بنابراین اگر بخواهیم داده‌ای را از یک <bdi>shader</bdi> به <bdi>shader</bdi> دیگر بفرستیم، باید در <bdi>shader</bdi> فرستنده یک خروجی و در <bdi>shader</bdi> گیرنده یک ورودی مشابه تعریف کنیم. وقتی نوع و نام در هر دو طرف یکسان باشد، OpenGL آن متغیرها را به هم پیوند می‌دهد و آن‌وقت امکان ارسال داده بین <bdi>shader</bdi>ها فراهم می‌شود (این کار هنگام link کردن یک program object انجام می‌شود). برای اینکه نشان بدهیم این کار در عمل چگونه است، <bdi>shader</bdi>های فصل قبل را تغییر می‌دهیم تا <bdi>vertex shader</bdi> رنگ را برای <bdi>fragment shader</bdi> تعیین کند.

**Vertex shader**

```glsl
#version 330 core
layout (location = 0) in vec3 aPos; // the position variable has attribute position 0
  
out vec4 vertexColor; // specify a color output to the fragment shader

void main()
{
    gl_Position = vec4(aPos, 1.0); // see how we directly give a vec3 to vec4's constructor
    vertexColor = vec4(0.5, 0.0, 0.0, 1.0); // set the output variable to a dark-red color
}
```

**Fragment shader**

```glsl
#version 330 core
out vec4 FragColor;
  
in vec4 vertexColor; // the input variable from the vertex shader (same name and same type)  

void main()
{
    FragColor = vertexColor;
} 
```

می‌بینید که یک متغیر `vertexColor` را به‌عنوان خروجی از نوع `vec4` اعلان کردیم که آن را در <bdi>vertex shader</bdi> مقداردهی می‌کنیم، و یک ورودی مشابه با نام `vertexColor` در <bdi>fragment shader</bdi> اعلان کرده‌ایم. چون هر دو نوع و نام یکسان دارند، `vertexColor` در <bdi>fragment shader</bdi> به `vertexColor` در <bdi>vertex shader</bdi> پیوند می‌خورد. از آنجا که در <bdi>vertex shader</bdi> رنگ را قرمز تیره قرار دادیم، <bdi>fragment</bdi>های حاصل هم باید قرمز تیره باشند. تصویر زیر خروجی را نشان می‌دهد:

![خروجی: مثلثی به رنگ قرمز تیره](assets/getting-started/shaders.png "مثلث با رنگی که vertex shader تعیین کرده است")

بفرمایید! موفق شدیم مقداری را از <bdi>vertex shader</bdi> به <bdi>fragment shader</bdi> بفرستیم. بیایید کمی جذاب‌ترش کنیم و ببینیم می‌توانیم یک رنگ را از خود برنامه‌مان به <bdi>fragment shader</bdi> بفرستیم یا نه!

### Uniformها

<bdi>uniform</bdi>ها راه دیگری برای ارسال داده از برنامهٔ ما روی CPU به <bdi>shader</bdi>های روی GPU هستند. با این حال <bdi>uniform</bdi>ها کمی با <bdi>vertex attribute</bdi>ها تفاوت دارند. اول اینکه <bdi>uniform</bdi>ها سراسری (global) هستند. سراسری یعنی یک متغیر <bdi>uniform</bdi> به‌ازای هر program object منحصربه‌فرد است و از هر <bdi>shader</bdi> در هر مرحله از آن shader program قابل دسترسی است. دوم اینکه هر مقداری که برای <bdi>uniform</bdi> تعیین کنید، تا زمانی که بازنشانی یا به‌روزرسانی نشود، مقدارش را حفظ می‌کند.

برای اعلان یک <bdi>uniform</bdi> در <bdi>GLSL</bdi> فقط کافی است کلیدواژهٔ `uniform` را همراه با یک نوع و یک نام به <bdi>shader</bdi> اضافه کنیم. از آن لحظه به بعد می‌توانیم از <bdi>uniform</bdi> تازه اعلان‌شده در <bdi>shader</bdi> استفاده کنیم. ببینیم این بار می‌توانیم رنگ مثلث را از طریق یک <bdi>uniform</bdi> تعیین کنیم:

```glsl
#version 330 core
out vec4 FragColor;
  
uniform vec4 ourColor; // we set this variable in the OpenGL code.

void main()
{
    FragColor = ourColor;
}   
```

یک <bdi>uniform</bdi> از نوع `vec4` به نام `ourColor` را در <bdi>fragment shader</bdi> اعلان کردیم و رنگ خروجی <bdi>fragment</bdi> را برابر محتوای این <bdi>uniform</bdi> قرار دادیم. چون <bdi>uniform</bdi>ها متغیرهای سراسری‌اند، می‌توانیم آن‌ها را در هر مرحلهٔ <bdi>shader</bdi> که بخواهیم تعریف کنیم؛ پس لازم نیست برای رساندن چیزی به <bdi>fragment shader</bdi> دوباره از <bdi>vertex shader</bdi> عبور کنیم. ما از این <bdi>uniform</bdi> در <bdi>vertex shader</bdi> استفاده نمی‌کنیم، بنابراین لازم نیست آنجا تعریفش کنیم.

:::warning
اگر <bdi>uniform</bdi>ای را اعلان کنید که در هیچ جای کد <bdi>GLSL</bdi> شما استفاده نشده، کامپایلر بی‌سروصدا آن متغیر را از نسخهٔ کامپایل‌شده حذف می‌کند؛ این موضوع علت چندین خطای آزاردهنده است. این نکته را به خاطر داشته باشید!
:::

<bdi>uniform</bdi> فعلاً خالی است؛ هنوز هیچ داده‌ای به آن اضافه نکرده‌ایم، پس بیایید این کار را انجام بدهیم. ابتدا باید اندیس/محل (index/location) این <bdi>uniform</bdi> را در <bdi>shader</bdi> خود پیدا کنیم. وقتی اندیس/محل <bdi>uniform</bdi> را داشتیم، می‌توانیم مقدارش را به‌روزرسانی کنیم. به‌جای اینکه یک رنگ ثابت به <bdi>fragment shader</bdi> بدهیم، کار را جالب‌تر می‌کنیم و رنگ را به‌تدریج در طول زمان تغییر می‌دهیم:

```csharp
float timeValue = (float)_clock.Elapsed.TotalSeconds;
float greenValue = (MathF.Sin(timeValue) / 2.0f) + 0.5f;
int vertexColorLocation = GL.GetUniformLocation(_shaderProgram, "ourColor");
GL.UseProgram(_shaderProgram);
GL.Uniform4(vertexColorLocation, 0.0f, greenValue, 0.0f, 1.0f);
```

ابتدا زمان سپری‌شده را به ثانیه با `glfwGetTime()` به‌دست می‌آوریم. سپس با استفاده از تابع `sin` رنگ را در بازهٔ `0.0` تا `1.0` تغییر می‌دهیم و نتیجه را در `greenValue` ذخیره می‌کنیم.

:::translator-note
GLFW در WPF وجود ندارد، پس `glfwGetTime()` را با یک `Stopwatch` جایگزین می‌کنیم که هم‌زمان با ساخته‌شدن پنجره شروع به کار می‌کند (`private readonly Stopwatch _clock = Stopwatch.StartNew();`). عدد `_clock.Elapsed.TotalSeconds` از نوع `double` است؛ برای `MathF.Sin` و `float` آن را به `float` تبدیل می‌کنیم. زمان از WPF/‎.NET می‌آید، نه از OpenGL.
:::

سپس با `glGetUniformLocation` محل <bdi>uniform</bdi> با نام `ourColor` را پرس‌وجو می‌کنیم. shader program و نام <bdi>uniform</bdi> (که می‌خواهیم محلش را بگیریم) را به تابع پرس‌وجو می‌دهیم. اگر `glGetUniformLocation` مقدار `-1` برگرداند، یعنی نتوانسته است محل را پیدا کند. در نهایت می‌توانیم مقدار <bdi>uniform</bdi> را با تابع `glUniform4f` تنظیم کنیم. توجه کنید که پیدا کردن محل <bdi>uniform</bdi> لازم نمی‌کند ابتدا از shader program استفاده کرده باشید، اما به‌روزرسانی یک <bdi>uniform</bdi> **لازم** دارد که ابتدا program را فعال کنید (با فراخوانی `glUseProgram`)، چون مقدار را روی shader program فعال فعلی تنظیم می‌کند.

:::note
از آنجا که OpenGL در هستهٔ خود یک کتابخانهٔ C است، پشتیبانی بومی از overload کردن تابع ندارد؛ بنابراین هر جا یک تابع بتواند با نوع‌های مختلف فراخوانی شود، OpenGL برای هر نوع موردنیاز تابع جدیدی تعریف می‌کند؛ `glUniform` مثال بسیار خوبی از این است. این تابع برای نوع <bdi>uniform</bdi>ای که می‌خواهید تنظیم کنید یک پسوند (postfix) مخصوص لازم دارد. چند مورد از پسوندهای ممکن عبارت‌اند از:

- `f`: تابع انتظار دارد مقدارش یک `float` باشد.
- `i`: تابع انتظار دارد مقدارش یک `int` باشد.
- `ui`: تابع انتظار دارد مقدارش یک `unsigned int` باشد.
- `3f`: تابع انتظار دارد مقدارش ۳ عدد `float` باشد.
- `fv`: تابع انتظار دارد مقدارش یک <bdi>vector</bdi>/آرایهٔ `float` باشد.

هر زمان خواستید گزینه‌ای از OpenGL را پیکربندی کنید، فقط تابع overload‌شده‌ای را انتخاب کنید که با نوع شما می‌خواند. در مورد ما می‌خواهیم ۴ عدد `float` از <bdi>uniform</bdi> را جداگانه تنظیم کنیم، پس داده را از طریق `glUniform4f` می‌فرستیم (توجه کنید که می‌توانستیم از نسخهٔ `fv` هم استفاده کنیم).
:::

:::translator-note
برخلاف C، زبان C# overload دارد و OpenTK از آن استفاده می‌کند؛ بنابراین بیشتر پسوندهای نوع حذف می‌شوند و فقط تعداد مؤلفه‌ها در نام می‌ماند: `GL.Uniform1(location, 1.0f)` برای `float`، `GL.Uniform1(location, 1)` برای `int`، `GL.Uniform4(location, 0.0f, g, 0.0f, 1.0f)` برای چهار `float`، و overloadهایی که `Vector3`/`Vector4` می‌گیرند به‌جای نسخه‌های `fv`. پس `glUniform4f(...)` در OpenTK می‌شود `GL.Uniform4(...)` و پسوند `f` لازم نیست.
:::

اکنون که می‌دانیم مقدار متغیرهای <bdi>uniform</bdi> را چگونه تنظیم کنیم، می‌توانیم از آن‌ها برای رندر استفاده کنیم. اگر بخواهیم رنگ به‌تدریج تغییر کند، باید این <bdi>uniform</bdi> را در هر فریم به‌روز کنیم؛ وگرنه اگر فقط یک بار آن را تنظیم کنیم، مثلث یک رنگ ثابت یکدست را حفظ می‌کند. پس `greenValue` را محاسبه می‌کنیم و <bdi>uniform</bdi> را در هر تکرار رندر به‌روز می‌کنیم:

```csharp
private void GlControl_OnRender(TimeSpan delta)
{
    // input: handled by WPF events (see Window_KeyDown), not polled here

    // render
    // clear the colorbuffer
    GL.ClearColor(0.2f, 0.3f, 0.3f, 1.0f);
    GL.Clear(ClearBufferMask.ColorBufferBit);

    // be sure to activate the shader
    GL.UseProgram(_shaderProgram);
  
    // update the uniform color
    float timeValue = (float)_clock.Elapsed.TotalSeconds;
    float greenValue = MathF.Sin(timeValue) / 2.0f + 0.5f;
    int vertexColorLocation = GL.GetUniformLocation(_shaderProgram, "ourColor");
    GL.Uniform4(vertexColorLocation, 0.0f, greenValue, 0.0f, 1.0f);

    // now render the triangle
    GL.BindVertexArray(_vao);
    GL.DrawArrays(PrimitiveType.Triangles, 0, 3);

    // no SwapBuffers / PollEvents here: GLWpfControl and the WPF Dispatcher take care of that
}
```

:::translator-note
حلقهٔ `while(!glfwWindowShouldClose(window))` در WPF وجود ندارد؛ `GLWpfControl` رویداد `Render` را برای هر فریم صدا می‌زند و بدنهٔ حلقه همان بدنهٔ این handler است. `glfwSwapBuffers` و `glfwPollEvents` هم لازم نیستند: نمایش فریم را خود کنترل و رویدادها را `Dispatcher` مدیریت می‌کند. فرض می‌کنیم `GlControl` با تنظیمات پیش‌فرض `RenderContinuously = true` شروع شده است، که برای این نمونه‌ها همین است.
:::

کد، سازگاری نسبتاً سرراستی از کد قبلی است. این بار پیش از رسم مثلث در هر فریم مقدار یک <bdi>uniform</bdi> را به‌روز می‌کنیم. اگر <bdi>uniform</bdi> را درست به‌روز کنید باید ببینید رنگ مثلث به‌تدریج از سبز به سیاه و دوباره به سبز تغییر می‌کند.

:::video assets/getting-started/shaders.mp4
![تغییر تدریجی رنگ مثلث از سبز به سیاه و برعکس](assets/getting-started/shaders2.png "مثلثی که رنگش با یک uniform در هر فریم عوض می‌شود")
:::

اگر به مشکل خوردید، کد منبع را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/3.1.shaders_uniform/shaders_uniform.cpp) ببینید.

:::translator-note
پیوند بالا به کد C++‎ اصلی اشاره می‌کند. معادل C# این بخش پروژهٔ `05-shaders-uniform` در پوشهٔ `samples/` است و کد کامل آن در انتهای همین صفحه آمده است.
:::

همان‌طور که می‌بینید، <bdi>uniform</bdi>ها ابزار مفیدی برای تنظیم attributeهایی هستند که ممکن است در هر فریم تغییر کنند، یا برای تبادل داده بین برنامه و <bdi>shader</bdi>هایتان؛ اما اگر بخواهیم برای هر <bdi>vertex</bdi> یک رنگ تعیین کنیم چه؟ در این صورت باید به تعداد <bdi>vertex</bdi>ها <bdi>uniform</bdi> اعلان کنیم. راه‌حل بهتر این است که داده‌های بیشتری را در <bdi>vertex attribute</bdi>ها بگنجانیم، که کاری است که اکنون انجامش می‌دهیم.

### attributeهای بیشتر!

در فصل قبل دیدیم چگونه می‌توانیم یک <bdi>VBO</bdi> را پر کنیم، اشاره‌گرهای <bdi>vertex attribute</bdi> را پیکربندی کنیم و همه را در یک <bdi>VAO</bdi> ذخیره کنیم. این بار می‌خواهیم داده‌های رنگ را هم به داده‌های <bdi>vertex</bdi> اضافه کنیم. داده‌های رنگ را به‌صورت ۳ `float` به آرایهٔ vertices اضافه می‌کنیم. به هر یک از گوشه‌های مثلث به‌ترتیب یک رنگ قرمز، سبز و آبی اختصاص می‌دهیم:

```csharp
private readonly float[] _vertices =
[
    // positions         // colors
     0.5f, -0.5f, 0.0f,  1.0f, 0.0f, 0.0f,   // bottom right
    -0.5f, -0.5f, 0.0f,  0.0f, 1.0f, 0.0f,   // bottom left
     0.0f,  0.5f, 0.0f,  0.0f, 0.0f, 1.0f,   // top
];
```

چون اکنون داده‌های بیشتری برای فرستادن به <bdi>vertex shader</bdi> داریم، لازم است آن را طوری تنظیم کنیم که مقدار رنگ ما را هم به‌صورت ورودی <bdi>vertex attribute</bdi> دریافت کند. توجه کنید که location مربوط به attribute با نام `aColor` را با مشخصهٔ layout روی ۱ قرار داده‌ایم:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;   // the position variable has attribute position 0
layout (location = 1) in vec3 aColor; // the color variable has attribute position 1
  
out vec3 ourColor; // output a color to the fragment shader

void main()
{
    gl_Position = vec4(aPos, 1.0);
    ourColor = aColor; // set ourColor to the input color we got from the vertex data
}       
```

چون دیگر برای رنگ <bdi>fragment</bdi> از <bdi>uniform</bdi> استفاده نمی‌کنیم و اکنون از متغیر خروجی `ourColor` استفاده می‌کنیم، باید <bdi>fragment shader</bdi> را هم تغییر بدهیم:

```glsl
#version 330 core
out vec4 FragColor;  
in vec3 ourColor;
  
void main()
{
    FragColor = vec4(ourColor, 1.0);
}
```

چون یک <bdi>vertex attribute</bdi> دیگر اضافه کردیم و حافظهٔ <bdi>VBO</bdi> را به‌روز کردیم، باید اشاره‌گرهای <bdi>vertex attribute</bdi> را دوباره پیکربندی کنیم. داده‌های به‌روزشده در حافظهٔ <bdi>VBO</bdi> اکنون تقریباً به این شکل است:

![داده‌های interleaved موقعیت و رنگ در VBO](assets/getting-started/vertex_attribute_pointer_interleaved.png "داده‌های موقعیت و رنگ به‌صورت متناوب (interleaved) در VBO که باید با glVertexAttribPointer پیکربندی شود")

با دانستن چینش فعلی می‌توانیم فرمت <bdi>vertex</bdi> را با `glVertexAttribPointer` به‌روز کنیم:

```csharp
// position attribute
GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 6 * sizeof(float), 0);
GL.EnableVertexAttribArray(0);
// color attribute
GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, 6 * sizeof(float), 3 * sizeof(float));
GL.EnableVertexAttribArray(1);
```

:::translator-note
آخرین آرگومان `glVertexAttribPointer` در C++‎ از نوع `const void*` است و باید با `(void*)(3 * sizeof(float))` ارسال شود. در OpenTK این آرگومان یک `int` (offset بر حسب بایت) است، پس بدون cast نوشته می‌شود.
:::

چند آرگومان اول `glVertexAttribPointer` نسبتاً سرراست‌اند. این بار attribute را روی location شمارهٔ `1` پیکربندی می‌کنیم. مقادیر رنگ اندازه‌ای برابر `3` عدد `float` دارند و مقادیر را normalize نمی‌کنیم.

چون اکنون دو <bdi>vertex attribute</bdi> داریم، باید مقدار *stride* را دوباره محاسبه کنیم. برای رسیدن به مقدار بعدیِ attribute (مثلاً مؤلفهٔ `x` بعدی از <bdi>vector</bdi> موقعیت) در آرایهٔ داده، باید `6` عدد `float` به سمت راست حرکت کنیم؛ سه تا برای مقادیر موقعیت و سه تا برای مقادیر رنگ. این به ما مقدار stride برابر ۶ برابر اندازهٔ یک `float` بر حسب بایت (= `24` بایت) می‌دهد.  
همچنین این بار باید یک offset مشخص کنیم. برای هر <bdi>vertex</bdi>، <bdi>vertex attribute</bdi> موقعیت اول می‌آید و بنابراین offset را `0` اعلان می‌کنیم. attribute رنگ بعد از داده‌های موقعیت شروع می‌شود، پس offset برابر `3 * sizeof(float)` بر حسب بایت (= `12` بایت) است.

اجرای برنامه باید تصویر زیر را نتیجه بدهد:

![مثلثی با رنگ‌های درونیابی‌شده بین قرمز، سبز و آبی](assets/getting-started/shaders3.png "مثلث رنگارنگ ناشی از fragment interpolation")

اگر به مشکل خوردید، کد منبع را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/3.2.shaders_interpolation/shaders_interpolation.cpp) ببینید.

:::translator-note
معادل C# این بخش پروژهٔ `06-shaders-interpolation` است.
:::

ممکن است تصویر دقیقاً چیزی که انتظار دارید نباشد، چون ما فقط ۳ رنگ فراهم کرده‌ایم و نه پالت رنگی عظیمی که اکنون می‌بینیم. همهٔ این‌ها نتیجهٔ چیزی است به نام <bdi>fragment interpolation</bdi> در <bdi>fragment shader</bdi>. هنگام رندر یک مثلث، مرحلهٔ <bdi>rasterization</bdi> معمولاً <bdi>fragment</bdi>های خیلی بیشتری از تعداد <bdi>vertex</bdi>هایی که در ابتدا مشخص شده تولید می‌کند. سپس rasterizer موقعیت هر یک از آن <bdi>fragment</bdi>ها را بر اساس جایی که روی شکل مثلث قرار دارند تعیین می‌کند.  
بر اساس این موقعیت‌ها، همهٔ متغیرهای ورودی <bdi>fragment shader</bdi> را درون‌یابی (interpolate) می‌کند. مثلاً فرض کنید خطی داریم که نقطهٔ بالایی‌اش سبز و نقطهٔ پایینی‌اش آبی است. اگر <bdi>fragment shader</bdi> روی <bdi>fragment</bdi>ای اجرا شود که در حدود موقعیت `70%` طول خط قرار دارد، attribute رنگ ورودی‌اش ترکیبی خطی از سبز و آبی خواهد بود؛ دقیق‌تر بگوییم: `30%` آبی و `70%` سبز.

این دقیقاً همان چیزی است که برای مثلث رخ داد. ما ۳ <bdi>vertex</bdi> و در نتیجه ۳ رنگ داریم، و با قضاوت از پیکسل‌های مثلث، احتمالاً حدود ۵۰۰۰۰ <bdi>fragment</bdi> دارد که <bdi>fragment shader</bdi> رنگ‌ها را میان آن پیکسل‌ها درون‌یابی کرده است. اگر خوب به رنگ‌ها نگاه کنید می‌بینید همه‌چیز معنا دارد: قرمز به آبی ابتدا به بنفش و بعد به آبی می‌رسد. <bdi>fragment interpolation</bdi> روی همهٔ attributeهای ورودی <bdi>fragment shader</bdi> اعمال می‌شود.

## کلاس shader مخصوص خودمان

نوشتن، کامپایل و مدیریت <bdi>shader</bdi>ها می‌تواند نسبتاً دست‌وپاگیر باشد. به‌عنوان آخرین لمس برای موضوع <bdi>shader</bdi>، زندگی‌مان را کمی آسان‌تر می‌کنیم و کلاسی برای <bdi>shader</bdi> می‌سازیم که <bdi>shader</bdi>ها را از دیسک می‌خواند، کامپایل و link می‌کند، خطاها را بررسی می‌کند و استفاده از آن آسان است. این کار همچنین کمی نشان می‌دهد چگونه می‌توانیم بخشی از دانسته‌های اکنون‌مان را در اشیای انتزاعی مفید کپسوله کنیم.

ما کلاس shader را عمدتاً برای اهداف آموزشی و قابلیت حمل، به‌طور کامل در یک فایل header می‌سازیم. با اضافه کردن include‌های لازم و تعریف ساختار کلاس شروع می‌کنیم:

```csharp
using OpenTK.Graphics.OpenGL4;

namespace LearnOpenGL.Shared;

public sealed class Shader : IDisposable
{
    // the program ID
    public int Id { get; }

    // constructor reads and builds the shader
    public Shader(string vertexPath, string fragmentPath) { /* ... */ }
    // use/activate the shader
    public void Use() { /* ... */ }
    // utility uniform functions
    public void SetBool(string name, bool value) { /* ... */ }
    public void SetInt(string name, int value) { /* ... */ }
    public void SetFloat(string name, float value) { /* ... */ }
}
```

:::translator-note
در C# فایل header، include و `#ifndef` وجود ندارد: هر کلاس در یک فایل `.cs` است و کامپایلر همهٔ فایل‌های پروژه را با هم می‌بیند. به همین دلیل کلاس را در پروژهٔ مشترک `LearnOpenGL.Shared` گذاشته‌ایم تا همهٔ نمونه‌های بعدی از آن استفاده کنند. فهرست `using` جای include‌ها را می‌گیرد، و `IDisposable` را اضافه کرده‌ایم تا بتوان program را آزاد کرد.
:::

:::note
ما در بالای فایل header از چند **preprocessor directive** استفاده کردیم. این خط‌های کوچک کد به کامپایلر می‌گویند این فایل header را فقط در صورتی include و کامپایل کند که قبلاً include نشده باشد، حتی اگر چندین فایل header مربوط به shader را include کنند. این کار از تداخل‌های هنگام linking جلوگیری می‌کند.
:::

کلاس shader شناسهٔ (ID) shader program را نگه می‌دارد. constructor آن مسیر فایل‌های کد منبع <bdi>vertex shader</bdi> و <bdi>fragment shader</bdi> را به‌ترتیب نیاز دارد، که می‌توانیم آن‌ها را به‌صورت فایل‌های متنی ساده روی دیسک ذخیره کنیم. برای اینکه کمی بیشتر کار کرده باشیم، چند تابع کمکی هم اضافه می‌کنیم تا زندگی‌مان کمی راحت‌تر شود: `use` برنامهٔ shader را فعال می‌کند و همهٔ توابع `set...` محل یک <bdi>uniform</bdi> را پرس‌وجو می‌کنند و مقدارش را تنظیم می‌کنند.

### خواندن از فایل

برای خواندن محتوای فایل در چند شیء `string`، از filestreamهای C++‎ استفاده می‌کنیم:

```csharp
public Shader(string vertexPath, string fragmentPath)
{
    // 1. retrieve the vertex/fragment source code from filePath
    string vertexCode;
    string fragmentCode;
    try
    {
        // read the files (File.ReadAllText opens, reads and closes them for us)
        vertexCode = File.ReadAllText(vertexPath);
        fragmentCode = File.ReadAllText(fragmentPath);
    }
    catch (IOException e)
    {
        throw new InvalidOperationException("ERROR::SHADER::FILE_NOT_SUCCESFULLY_READ", e);
    }
    // [...]
}
```

:::translator-note
در C# نیازی به `ifstream` و `stringstream` نیست؛ `File.ReadAllText` فایل را باز می‌کند، همهٔ آن را می‌خواند و می‌بندد. همچنین `vertexCode.c_str()` لازم نیست چون `GL.ShaderSource` مستقیماً `string` می‌گیرد. در C++‎ اصلی خطا فقط چاپ می‌شود و برنامه ادامه می‌دهد، اما در اینجا استثنا (exception) پرتاب می‌کنیم تا خطا در یک برنامهٔ GUI ساکت نماند. فایل‌های `shader.vs/.fs` باید کنار فایل اجرایی کپی شوند؛ نمونهٔ `07-shaders-class` این کار را در `.csproj` با `CopyToOutputDirectory` انجام می‌دهد و مسیر را از `AppContext.BaseDirectory` می‌سازد.
:::

سپس باید shaderها را کامپایل و link کنیم. توجه کنید که در اینجا بررسی هم می‌کنیم که آیا کامپایل/linking شکست خورده است یا نه و اگر شکست خورده بود، خطاهای زمان کامپایل را گزارش می‌کنیم. این هنگام اشکال‌زدایی فوق‌العاده مفید است (سرانجام به آن لاگ‌های خطا نیاز پیدا خواهید کرد):

```csharp
// 2. compile shaders
int success;

// vertex Shader
int vertex = GL.CreateShader(ShaderType.VertexShader);
GL.ShaderSource(vertex, vertexCode);
GL.CompileShader(vertex);
// report compile errors if any
GL.GetShader(vertex, ShaderParameter.CompileStatus, out success);
if (success == 0)
{
    throw new InvalidOperationException(
        $"ERROR::SHADER::VERTEX::COMPILATION_FAILED\n{GL.GetShaderInfoLog(vertex)}");
}
  
// similar for Fragment Shader
// [...]
  
// shader Program
Id = GL.CreateProgram();
GL.AttachShader(Id, vertex);
GL.AttachShader(Id, fragment);
GL.LinkProgram(Id);
// report linking errors if any
GL.GetProgram(Id, GetProgramParameterName.LinkStatus, out success);
if (success == 0)
{
    throw new InvalidOperationException(
        $"ERROR::SHADER::PROGRAM::LINKING_FAILED\n{GL.GetProgramInfoLog(Id)}");
}
  
// delete the shaders as they're linked into our program now and no longer necessary
GL.DeleteShader(vertex);
GL.DeleteShader(fragment);
```

تابع `use` سرراست است:

```csharp
public void Use()
{
    GL.UseProgram(Id);
}
```

برای هر یک از توابع تنظیم‌کنندهٔ <bdi>uniform</bdi> هم به همین ترتیب:

```csharp
public void SetBool(string name, bool value)
{
    GL.Uniform1(GL.GetUniformLocation(Id, name), value ? 1 : 0);
}
public void SetInt(string name, int value)
{
    GL.Uniform1(GL.GetUniformLocation(Id, name), value);
}
public void SetFloat(string name, float value)
{
    GL.Uniform1(GL.GetUniformLocation(Id, name), value);
}
```

و بدین‌ترتیب یک [کلاس shader](https://learnopengl.com/code_viewer_gh.php?code=includes/learnopengl/shader_s.h) کامل داریم. استفاده از کلاس shader نسبتاً آسان است؛ یک بار شیء shader را می‌سازیم و از آن به بعد کافی است از آن استفاده کنیم:

```csharp
Shader ourShader = new("path/to/shaders/shader.vs", "path/to/shaders/shader.fs");
// [...]
// inside the Render handler (called by GLWpfControl every frame):
ourShader.Use();
ourShader.SetFloat("someUniform", 1.0f);
DrawStuff();
```

در اینجا کد منبع <bdi>vertex shader</bdi> و <bdi>fragment shader</bdi> را در دو فایل به نام‌های `shader.vs` و `shader.fs` ذخیره کردیم. شما آزادید فایل‌های shader را هر طور که دوست دارید نام‌گذاری کنید؛ من شخصاً پسوندهای `.vs` و `.fs` را کاملاً شهودی می‌دانم.

می‌توانید کد منبع را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/3.3.shaders_class/shaders_class.cpp) و با استفاده از [کلاس shader](https://learnopengl.com/code_viewer_gh.php?code=includes/learnopengl/shader_s.h) تازه‌ساخته‌مان ببینید. توجه کنید که می‌توانید روی مسیر فایل‌های shader کلیک کنید تا کد منبع shaderها را ببینید.

:::translator-note
نسخهٔ C# کلاس `Shader` در `samples/LearnOpenGL.Shared/Shader.cs` و نمونهٔ کامل در `samples/07-shaders-class` است؛ کدشان در انتهای این صفحه آمده است. در درس‌های بعد همین کلاس با تابع‌های تنظیم‌کنندهٔ بیشتری (مثلاً برای <bdi>matrix</bdi>) گسترش پیدا می‌کند و چون کد صفحه‌ها مستقیماً از فایل نمونه خوانده می‌شود، ممکن است نسخهٔ نمایش‌داده‌شده در این صفحه در آینده شامل تابع‌های بیشتری باشد.
:::

## تمرین‌ها

1. <bdi>vertex shader</bdi> را طوری تنظیم کنید که مثلث وارونه (سروته) رسم شود: [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/3.4.shaders_exercise1/shaders_exercise1.cpp).
2. با استفاده از یک <bdi>uniform</bdi> یک offset افقی مشخص کنید و با استفاده از این مقدار، مثلث را در <bdi>vertex shader</bdi> به سمت راست صفحه جابه‌جا کنید: [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/3.5.shaders_exercise2/shaders_exercise2.cpp).
3. موقعیت <bdi>vertex</bdi> را با کلیدواژهٔ `out` به <bdi>fragment shader</bdi> بفرستید و رنگ <bdi>fragment</bdi> را برابر همین موقعیت قرار دهید (ببینید چگونه حتی مقادیر موقعیت <bdi>vertex</bdi> هم در سطح مثلث درون‌یابی می‌شوند). وقتی موفق شدید، سعی کنید به این پرسش پاسخ بدهید: چرا سمت پایین‌چپ مثلث ما سیاه است؟: [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/3.6.shaders_exercise3/shaders_exercise3.cpp).

:::translator-note
تمرین‌ها را خودتان روی پروژه‌های `05` تا `07` انجام دهید. پیوندهای «راه‌حل» به کد C++‎ اصلی می‌روند؛ برای تمرین دوم و سوم در C# به‌جای `glUniform1f` از `GL.Uniform1(location, value)` یا `shader.SetFloat(...)` استفاده کنید. نکتهٔ تمرین سوم: مختصات منفی پس از درون‌یابی به‌عنوان رنگ، به `0` کلمپ (clamp) می‌شوند.
:::

:::translator-note
**کد کامل نمونه‌ها (C#)** — برای هر درس یک پروژهٔ مستقل در پوشهٔ `samples/` وجود دارد. `Program.cs` و `MainWindow.xaml` در همهٔ آن‌ها مانند نمونهٔ مثلث است و فقط نام namespace فرق می‌کند.
:::

:::tabs
```csharp include=samples/05-shaders-uniform/MainWindow.xaml.cs title="05-shaders-uniform / MainWindow.xaml.cs"
```

```csharp include=samples/06-shaders-interpolation/MainWindow.xaml.cs title="06-shaders-interpolation / MainWindow.xaml.cs"
```

```csharp include=samples/07-shaders-class/MainWindow.xaml.cs title="07-shaders-class / MainWindow.xaml.cs"
```

```csharp include=samples/LearnOpenGL.Shared/Shader.cs title="LearnOpenGL.Shared / Shader.cs"
```

```glsl include=samples/07-shaders-class/shaders/shader.vs title="shaders/shader.vs"
```

```glsl include=samples/07-shaders-class/shaders/shader.fs title="shaders/shader.fs"
```

```xml include=samples/07-shaders-class/07-shaders-class.csproj title="07-shaders-class.csproj"
```
:::
