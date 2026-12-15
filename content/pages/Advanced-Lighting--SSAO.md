---
id: Advanced-Lighting/SSAO
title: SSAO
titleFa: SSAO (انسداد محیطی در فضای صفحه)
---

در فصل نورپردازی پایه به‌اختصار به موضوع ambient lighting اشاره کردیم. Ambient lighting یک ثابت نور ثابت است که برای شبیه‌سازی **پراکندگی** (scattering) نور به نورپردازی کلی صحنه اضافه می‌کنیم. در واقعیت، نور در همهٔ جهت‌ها و با شدت‌های متفاوت پراکنده می‌شود، پس بخش‌هایی از صحنه که به‌طور غیرمستقیم نورپردازی می‌شوند هم باید شدت‌های متفاوتی داشته باشند. یکی از انواع تقریب نورپردازی غیرمستقیم **<bdi>ambient occlusion</bdi>** نام دارد که سعی می‌کند با تیره کردن شکاف‌ها، سوراخ‌ها و سطوحی که به هم نزدیک‌اند، نورپردازی غیرمستقیم را تقریب بزند. این نواحی عمدتاً توسط هندسهٔ اطراف مسدود می‌شوند و در نتیجه پرتوهای نور جای کمتری برای فرار دارند، به همین دلیل این نواحی تیره‌تر دیده می‌شوند. به گوشه‌ها و شکاف‌های اتاق خود نگاه کنید تا ببینید نور آنجا کمی تیره‌تر به‌نظر می‌رسد.

در زیر تصویر نمونه‌ای از یک صحنه با ambient occlusion و بدون آن را می‌بینید. دقت کنید که به‌ویژه میان شکاف‌ها، نور (ambient) بیشتر مسدود شده است:

![تصویر نمونه‌ای از SSAO با و بدون افکت](assets/advanced-lighting/ssao_example.png)

با اینکه افکت چندان بدیهی نیست، تصویری که ambient occlusion در آن فعال است به‌خاطر این جزئیات کوچک شبیه انسداد، بسیار واقع‌گرایانه‌تر به‌نظر می‌رسد و به کل صحنه حس عمق بیشتری می‌دهد.

تکنیک‌های ambient occlusion پرهزینه‌اند، چون باید هندسهٔ اطراف را در نظر بگیرند. می‌توان برای هر نقطه در فضا تعداد زیادی پرتو شلیک کرد تا میزان انسداد آن مشخص شود، اما این کار خیلی زود برای راه‌حل‌های بی‌درنگ از نظر محاسباتی غیرممکن می‌شود. در سال ۲۰۰۷، Crytek تکنیکی به نام **<bdi>screen-space ambient occlusion</bdi>** (SSAO) را برای بازی *Crysis* منتشر کرد. این تکنیک به‌جای داده‌های هندسی واقعی، از depth buffer صحنه در screen-space برای تعیین میزان انسداد استفاده می‌کند. این رویکرد در مقایسه با ambient occlusion واقعی فوق‌العاده سریع است و نتایج قابل‌قبولی می‌دهد، و همین باعث شده استاندارد عملی برای تقریب ambient occlusion بی‌درنگ باشد.

اصول پایهٔ screen-space ambient occlusion ساده است: برای هر fragment روی یک quad پرکنندهٔ صفحه، یک **<bdi>occlusion factor</bdi>** بر اساس مقادیر عمق اطراف fragment محاسبه می‌کنیم. سپس از occlusion factor برای کاهش یا حذف مؤلفهٔ ambient lighting آن fragment استفاده می‌شود. occlusion factor با گرفتن چند نمونهٔ عمق در یک sample kernel کروی اطراف موقعیت fragment و مقایسهٔ هر نمونه با مقدار عمق fragment فعلی به دست می‌آید. تعداد نمونه‌هایی که مقدار عمقشان از عمق fragment بیشتر است، نمایندهٔ occlusion factor است.

![تصویر تکنیک SSAO مبتنی بر دایره که در Crysis انجام شده بود](assets/advanced-lighting/ssao_crysis_circle.png)

هر یک از نمونه‌های عمق خاکستری که درون هندسه قرار دارند در occlusion factor کل سهیم هستند؛ هرچه نمونه‌های بیشتری درون هندسه پیدا کنیم، ambient lighting کمتری باید در نهایت به fragment برسد.

واضح است که کیفیت و دقت افکت مستقیماً به تعداد نمونه‌های اطرافی که می‌گیریم بستگی دارد. اگر تعداد نمونه‌ها خیلی کم باشد، دقت به‌شدت کاهش می‌یابد و یک artifact به نام **<bdi>banding</bdi>** می‌گیریم؛ اگر خیلی زیاد باشد، کارایی را از دست می‌دهیم. می‌توانیم با وارد کردن مقداری تصادفی بودن به sample kernel تعداد نمونه‌هایی را که باید آزمایش کنیم کاهش دهیم. با چرخاندن تصادفی sample kernel برای هر fragment می‌توان با تعداد نمونهٔ بسیار کمتری نتایج باکیفیت به دست آورد. این کار بی‌هزینه نیست، چون تصادفی بودن یک **<bdi>noise pattern</bdi>** قابل‌توجه ایجاد می‌کند که باید با blur کردن نتایج آن را برطرف کنیم. در زیر تصویری (با تشکر از [John Chapman](http://john-chapman-graphics.blogspot.com/)) را می‌بینید که اثر banding و تأثیر تصادفی بودن را بر نتایج نشان می‌دهد:

![کیفیت تصویر SSAO با چند نمونه و با blur اضافه‌شده](assets/advanced-lighting/ssao_banding_noise.jpg)

همان‌طور که می‌بینید، با اینکه به‌خاطر تعداد کم نمونه روی نتایج SSAO banding قابل‌توجهی داریم، با وارد کردن مقداری تصادفی بودن اثرات banding کاملاً از بین می‌روند.

روش SSAO که Crytek توسعه داد سبک بصری مشخصی داشت. چون sample kernel مورد استفاده یک کره بود، باعث می‌شد دیوارهای تخت خاکستری به‌نظر برسند، زیرا نیمی از نمونه‌های kernel درون هندسهٔ اطراف قرار می‌گرفتند. در زیر تصویری از screen-space ambient occlusion مربوط به Crysis را می‌بینید که این حس خاکستری را به‌روشنی نشان می‌دهد:

![ambient occlusion در فضای صفحه در بازی Crysis از Crytek که به‌خاطر استفاده از kernel کروی به‌جای kernel نیم‌کره‌ای هم‌جهت با normal در OpenGL حس خاکستری دارد](assets/advanced-lighting/ssao_crysis.jpg)

به همین دلیل از sample kernel کروی استفاده نمی‌کنیم، بلکه از یک sample kernel نیم‌کره‌ای استفاده می‌کنیم که در جهت بردار normal یک سطح قرار گرفته است.

![تصویر sample kernel نیم‌کره‌ای هم‌جهت با normal برای SSAO در OpenGL](assets/advanced-lighting/ssao_hemisphere.png)

با نمونه‌برداری در اطراف این **<bdi>normal-oriented hemisphere</bdi>**، هندسهٔ زیرین fragment را در occlusion factor سهیم به حساب نمی‌آوریم. این حس خاکستری ambient occlusion را از بین می‌برد و عموماً نتایج واقع‌گرایانه‌تری تولید می‌کند. تکنیک این فصل بر پایهٔ همین روش normal-oriented hemisphere و نسخه‌ای کمی تغییریافته از [آموزش SSAO](http://john-chapman-graphics.blogspot.nl/2013/01/ssao-tutorial.html) درخشان John Chapman است.

## Sample buffers (بافرهای نمونه)

SSAO به اطلاعات هندسی نیاز دارد، چون به راهی برای تعیین occlusion factor یک fragment محتاجیم. برای هر fragment به داده‌های زیر نیاز داریم:

- یک بردار **موقعیت** برای هر fragment.
- یک بردار **normal** برای هر fragment.
- یک رنگ **albedo** برای هر fragment.
- یک **sample kernel**.
- یک بردار **چرخش تصادفی** برای هر fragment که برای چرخاندن sample kernel استفاده می‌شود.

با استفاده از موقعیت view-space هر fragment می‌توانیم یک sample kernel نیم‌کره‌ای را دور normal سطح view-space آن fragment جهت‌دهی کنیم و از این kernel برای نمونه‌برداری از texture بافر موقعیت در offsetهای مختلف استفاده کنیم. برای هر نمونهٔ kernel در هر fragment، عمق آن را با عمقش در بافر موقعیت مقایسه می‌کنیم تا میزان انسداد را تعیین کنیم. سپس occlusion factor حاصل برای محدود کردن مؤلفهٔ نهایی ambient lighting به کار می‌رود. با اضافه کردن یک بردار چرخش برای هر fragment می‌توانیم، همان‌طور که به‌زودی می‌بینیم، تعداد نمونه‌هایی را که باید بگیریم به‌طور قابل‌توجهی کاهش دهیم.

![نمای کلی تکنیک SSAO در screen-space در OpenGL](assets/advanced-lighting/ssao_overview.png)

چون SSAO یک تکنیک screen-space است، افکت آن را روی هر fragment از یک quad دوبعدی پرکنندهٔ صفحه محاسبه می‌کنیم. این یعنی هیچ اطلاعات هندسی‌ای از صحنه نداریم. کاری که می‌توانیم بکنیم این است که داده‌های هندسی هر fragment را در textureهای screen-space رندر کنیم و سپس آن‌ها را به shader مربوط به SSAO بفرستیم تا به داده‌های هندسی هر fragment دسترسی داشته باشیم. اگر فصل قبل را دنبال کرده باشید متوجه می‌شوید که این بسیار شبیه ساختار G-buffer در یک deferred renderer است. به همین دلیل SSAO به‌طور کامل با deferred rendering سازگار است، چون بردارهای موقعیت و normal را از قبل در G-buffer داریم.

:::note
در این فصل SSAO را روی نسخه‌ای کمی ساده‌شده از deferred renderer فصل [deferred shading](https://learnopengl.com/Advanced-Lighting/Deferred-Shading) پیاده‌سازی می‌کنیم. اگر مطمئن نیستید deferred shading چیست، حتماً ابتدا آن فصل را بخوانید.
:::

چون باید داده‌های موقعیت و normal هر fragment از اشیای صحنه در دسترس باشد، fragment shader مربوط به مرحلهٔ geometry نسبتاً ساده است:

```glsl
#version 330 core
layout (location = 0) out vec4 gPosition;
layout (location = 1) out vec3 gNormal;
layout (location = 2) out vec4 gAlbedoSpec;

in vec2 TexCoords;
in vec3 FragPos;
in vec3 Normal;

void main()
{    
    // store the fragment position vector in the first gbuffer texture
    gPosition = FragPos;
    // also store the per-fragment normals into the gbuffer
    gNormal = normalize(Normal);
    // and the diffuse per-fragment color, ignore specular
    gAlbedoSpec.rgb = vec3(0.95);
}
```

چون SSAO یک تکنیک screen-space است که انسداد را از نمای قابل‌مشاهده محاسبه می‌کند، منطقی است که الگوریتم را در view-space پیاده‌سازی کنیم. بنابراین `FragPos` و `Normal` که vertex shader مرحلهٔ geometry تأمین می‌کند به view space تبدیل می‌شوند (در ماتریس view هم ضرب می‌شوند).

:::note
می‌توان بردارهای موقعیت را تنها از مقادیر عمق بازسازی کرد، با ترفندهای هوشمندانه‌ای که Matt Pettineo در [وبلاگ](https://mynameismjp.wordpress.com/2010/09/05/position-from-depth-3/) خود توصیف کرده است. این کار چند محاسبهٔ اضافه در shaderها لازم دارد، اما ما را از ذخیرهٔ داده‌های موقعیت در G-buffer (که حافظهٔ زیادی مصرف می‌کند) بی‌نیاز می‌کند. برای ساده‌تر بودن مثال، این بهینه‌سازی‌ها را از این فصل کنار می‌گذاریم.
:::

texture مربوط به color buffer با نام `gPosition` به این شکل پیکربندی می‌شود:

```csharp
gPosition = GL.GenTexture();
GL.BindTexture(TextureTarget.Texture2D, gPosition);
GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba16f, ScreenWidth, ScreenHeight, 0, PixelFormat.Rgba, PixelType.Float, IntPtr.Zero);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
```

این یک texture موقعیت به ما می‌دهد که می‌توانیم برای به دست آوردن مقادیر عمق هر یک از نمونه‌های kernel از آن استفاده کنیم. توجه کنید که موقعیت‌ها را در یک فرمت داده‌ای ممیز شناور ذخیره می‌کنیم؛ به این ترتیب مقادیر موقعیت به [`0.0`,`1.0`] clamp نمی‌شوند و دقت بالاتری که لازم داریم را هم به دست می‌آوریم. همچنین به روش texture wrapping یعنی `GL_CLAMP_TO_EDGE` توجه کنید. این اطمینان می‌دهد که به‌طور تصادفی مقادیر موقعیت/عمق در screen-space بیرون از ناحیهٔ مختصات پیش‌فرض texture را بیش‌ازحد نمونه‌برداری نمی‌کنیم.

سپس به sample kernel نیم‌کره‌ای واقعی و راهی برای چرخاندن تصادفی آن نیاز داریم.

## Normal-oriented hemisphere (نیم‌کرهٔ هم‌جهت با normal)

باید تعدادی نمونه تولید کنیم که در جهت normal یک سطح قرار گرفته باشند. همان‌طور که در ابتدای این فصل به‌اختصار بحث کردیم، می‌خواهیم نمونه‌هایی تولید کنیم که یک نیم‌کره بسازند. چون تولید یک sample kernel برای هر جهت normal سطح دشوار یا غیرعملی است، قرار است یک sample kernel را در [tangent space](https://learnopengl.com/Advanced-Lighting/Normal-Mapping) تولید کنیم، با بردار normal که در جهت مثبت z اشاره می‌کند.

![تصویر sample kernel نیم‌کره‌ای هم‌جهت با normal برای استفاده در SSAO در OpenGL](assets/advanced-lighting/ssao_hemisphere.png)

با فرض اینکه یک نیم‌کرهٔ واحد داریم، می‌توانیم یک sample kernel با حداکثر `64` مقدار نمونه را به این شکل به دست بیاوریم:

```csharp
var random = new Random(); // random floats between [0.0, 1.0] via random.NextSingle()
List<Vector3> ssaoKernel = [];
for (int i = 0; i < 64; ++i)
{
    var sample = new Vector3(
        random.NextSingle() * 2.0f - 1.0f, 
        random.NextSingle() * 2.0f - 1.0f, 
        random.NextSingle()
    );
    sample  = Vector3.Normalize(sample);
    sample *= random.NextSingle();
    ssaoKernel.Add(sample);  
}
```

جهت `x` و `y` را در tangent space بین `-1.0` و `1.0` تغییر می‌دهیم و جهت z نمونه‌ها را بین `0.0` و `1.0` (اگر جهت z را هم بین `-1.0` و `1.0` تغییر می‌دادیم، یک sample kernel کروی می‌داشتیم). چون sample kernel در جهت normal سطح جهت‌دهی می‌شود، بردارهای نمونهٔ حاصل همگی درون نیم‌کره قرار می‌گیرند.

در حال حاضر همهٔ نمونه‌ها به‌صورت تصادفی در sample kernel توزیع شده‌اند، اما ترجیح می‌دهیم وزن بیشتری به انسدادهای نزدیک به fragment واقعی بدهیم. می‌خواهیم نمونه‌های kernel بیشتری را نزدیک‌تر به مبدأ توزیع کنیم. می‌توانیم این کار را با یک تابع درون‌یابی شتاب‌دار انجام دهیم:

```csharp
   float scale = (float)i / 64.0f; 
   scale   = Lerp(0.1f, 1.0f, scale * scale);
   sample *= scale;
   ssaoKernel.Add(sample);  
}
```

که در آن `Lerp` به این شکل تعریف می‌شود:

```csharp
static float Lerp(float a, float b, float f)
{
    return a + f * (b - a);
}
```

این یک توزیع kernel به ما می‌دهد که بیشتر نمونه‌ها را نزدیک‌تر به مبدأ آن قرار می‌دهد.

![sample kernelهای SSAO (نیم‌کرهٔ هم‌جهت با normal) که نمونه‌ها در آن بیشتر به موقعیت مرکز fragment نزدیک‌ترند، در OpenGL](assets/advanced-lighting/ssao_kernel_weight.png)

از هر یک از نمونه‌های kernel برای جابه‌جا کردن (offset) موقعیت view-space مربوط به fragment و نمونه‌برداری از هندسهٔ اطراف استفاده می‌شود. برای رسیدن به نتایج واقع‌گرایانه به نمونه‌های بسیار زیادی در view-space نیاز داریم که ممکن است از نظر کارایی بسیار سنگین باشد. با این حال، اگر بتوانیم برای هر fragment مقداری چرخش/نویز نیمه‌تصادفی وارد کنیم، می‌توانیم تعداد نمونه‌های لازم را به‌طور چشمگیری کاهش دهیم.

## Random kernel rotations (چرخش‌های تصادفی kernel)

با وارد کردن مقداری تصادفی بودن به sample kernelها، تعداد نمونه‌های لازم برای نتایج خوب را تا حد زیادی کاهش می‌دهیم. می‌توانستیم برای هر fragment صحنه یک بردار چرخش تصادفی بسازیم، اما این خیلی زود حافظه را مصرف می‌کند. منطقی‌تر است یک texture کوچک از بردارهای چرخش تصادفی بسازیم که روی صفحه تکرار (tile) می‌شود.

یک آرایهٔ ۴×۴ از بردارهای چرخش تصادفی می‌سازیم که حول normal سطح در tangent-space جهت‌دهی شده‌اند:

```csharp
List<Vector3> ssaoNoise = [];
for (int i = 0; i < 16; i++)
{
    var noise = new Vector3(
        random.NextSingle() * 2.0f - 1.0f, 
        random.NextSingle() * 2.0f - 1.0f, 
        0.0f); 
    ssaoNoise.Add(noise);
}
```

چون sample kernel در tangent space در جهت مثبت z جهت‌دهی شده است، مؤلفهٔ `z` را روی `0.0` می‌گذاریم تا حول محور `z` بچرخیم.

سپس یک texture ۴×۴ می‌سازیم که بردارهای چرخش تصادفی را نگه می‌دارد؛ حتماً روش wrapping آن را `GL_REPEAT` بگذارید تا به‌درستی روی صفحه tile شود.

```csharp
int noiseTexture = GL.GenTexture();
GL.BindTexture(TextureTarget.Texture2D, noiseTexture);
GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba16f, 4, 4, 0, PixelFormat.Rgb, PixelType.Float, ssaoNoise.ToArray());
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.Repeat);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.Repeat);
```

اکنون همهٔ داده‌های ورودی مرتبطی را که برای پیاده‌سازی SSAO لازم داریم در اختیار داریم.

## The SSAO shader (shader مربوط به SSAO)

shader مربوط به SSAO روی یک quad دوبعدی پرکنندهٔ صفحه اجرا می‌شود که مقدار انسداد را برای هر یک از fragmentهایش محاسبه می‌کند. چون باید نتیجهٔ مرحلهٔ SSAO را (برای استفاده در shader نورپردازی نهایی) ذخیره کنیم، یک framebuffer object دیگر می‌سازیم:

```csharp
int ssaoFbo = GL.GenFramebuffer();  
GL.BindFramebuffer(FramebufferTarget.Framebuffer, ssaoFbo);
  
int ssaoColorBuffer = GL.GenTexture();
GL.BindTexture(TextureTarget.Texture2D, ssaoColorBuffer);
GL.TexImage2D(TextureTarget.Texture2D, 0, (PixelInternalFormat)PixelFormat.Red, ScreenWidth, ScreenHeight, 0, PixelFormat.Red, PixelType.Float, IntPtr.Zero);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
  
GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, TextureTarget.Texture2D, ssaoColorBuffer, 0);
```

چون نتیجهٔ ambient occlusion یک مقدار خاکستری واحد است، فقط به مؤلفهٔ قرمز texture نیاز داریم، پس فرمت داخلی color buffer را `GL_RED` می‌گذاریم.

:::translator-note
**`GL_RED` در OpenTK:** enum `PixelInternalFormat` در OpenTK 4.9.4 عضوی برای `GL_RED` بدون اندازه ندارد، اما مقدار عددی آن با `PixelFormat.Red` یکی است؛ برای همین `(PixelInternalFormat)PixelFormat.Red` نوشته شده است (در کامپایل نمونه تأیید شد). می‌توانید به‌جای آن از فرمت‌های اندازه‌دار مثل `PixelInternalFormat.R32f` یا `R8` هم استفاده کنید.
:::

فرایند کامل رندر SSAO چیزی شبیه این می‌شود:

```csharp
// geometry pass: render stuff into G-buffer
GL.BindFramebuffer(FramebufferTarget.Framebuffer, gBuffer);
    [...]
GlControl.BindScreenFramebuffer(); // در GLFW: glBindFramebuffer(GL_FRAMEBUFFER, 0)
  
// use G-buffer to render SSAO texture
GL.BindFramebuffer(FramebufferTarget.Framebuffer, ssaoFbo);
    GL.Clear(ClearBufferMask.ColorBufferBit);    
    GL.ActiveTexture(TextureUnit.Texture0);
    GL.BindTexture(TextureTarget.Texture2D, gPosition);
    GL.ActiveTexture(TextureUnit.Texture1);
    GL.BindTexture(TextureTarget.Texture2D, gNormal);
    GL.ActiveTexture(TextureUnit.Texture2);
    GL.BindTexture(TextureTarget.Texture2D, noiseTexture);
    shaderSsao.Use();
    SendKernelSamplesToShader();
    shaderSsao.SetMatrix4("projection", projection);
    RenderQuad();
GlControl.BindScreenFramebuffer();
  
// lighting pass: render scene lighting
GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
shaderLightingPass.Use();
[...]
GL.ActiveTexture(TextureUnit.Texture3);
GL.BindTexture(TextureTarget.Texture2D, ssaoColorBuffer);
[...]
RenderQuad();
```

shader با نام `shaderSSAO` به‌عنوان ورودی textureهای مرتبط G-buffer، texture نویز و نمونه‌های kernel نیم‌کره‌ای هم‌جهت با normal را می‌گیرد:

```glsl
#version 330 core
out float FragColor;
  
in vec2 TexCoords;

uniform sampler2D gPosition;
uniform sampler2D gNormal;
uniform sampler2D texNoise;

uniform vec3 samples[64];
uniform mat4 projection;

// tile noise texture over screen, based on screen dimensions divided by noise size
const vec2 noiseScale = vec2(800.0/4.0, 600.0/4.0); // screen = 800x600

void main()
{
    [...]
}
```

نکتهٔ جالب اینجا متغیر `noiseScale` است. می‌خواهیم texture نویز را روی کل صفحه tile کنیم، اما چون `TexCoords` بین `0.0` و `1.0` تغییر می‌کند، texture با نام `texNoise` اصلاً tile نخواهد شد. بنابراین مقدار لازم برای مقیاس کردن `TexCoords` را با تقسیم ابعاد صفحه بر اندازهٔ texture نویز محاسبه می‌کنیم.

```glsl
vec3 fragPos   = texture(gPosition, TexCoords).xyz;
vec3 normal    = texture(gNormal, TexCoords).rgb;
vec3 randomVec = texture(texNoise, TexCoords * noiseScale).xyz;
```

چون پارامترهای tiling مربوط به `texNoise` را روی `GL_REPEAT` گذاشته‌ایم، مقادیر تصادفی روی کل صفحه تکرار می‌شوند. همراه با بردارهای `fragPos` و `normal`، داده‌ی کافی برای ساخت یک ماتریس TBN داریم که هر بردار را از tangent-space به view-space تبدیل می‌کند:

```glsl
vec3 tangent   = normalize(randomVec - normal * dot(randomVec, normal));
vec3 bitangent = cross(normal, tangent);
mat3 TBN       = mat3(tangent, bitangent, normal);
```

با استفاده از فرایندی به نام **<bdi>Gram-Schmidt process</bdi>** یک پایهٔ متعامد می‌سازیم که هر بار بر اساس مقدار `randomVec` کمی کج می‌شود. توجه کنید که چون برای ساخت بردار tangent از یک بردار تصادفی استفاده می‌کنیم، نیازی نیست ماتریس TBN دقیقاً با سطح هندسه هم‌راستا باشد، و در نتیجه به بردارهای tangent (و bitangent) برای هر vertex نیازی نیست.

در ادامه روی هر یک از نمونه‌های kernel پیمایش می‌کنیم، نمونه‌ها را از tangent به view-space تبدیل می‌کنیم، آن‌ها را به موقعیت fragment فعلی اضافه می‌کنیم و عمق موقعیت fragment را با عمق نمونه‌ای که در بافر موقعیت view-space ذخیره شده مقایسه می‌کنیم. بیایید این را گام‌به‌گام بررسی کنیم:

```glsl
float occlusion = 0.0;
for(int i = 0; i < kernelSize; ++i)
{
    // get sample position
    vec3 samplePos = TBN * samples[i]; // from tangent to view-space
    samplePos = fragPos + samplePos * radius; 
    
    [...]
}
```

اینجا `kernelSize` و `radius` متغیرهایی هستند که می‌توانیم برای تنظیم افکت از آن‌ها استفاده کنیم؛ در این مورد به‌ترتیب مقادیر `64` و `0.5`. در هر تکرار ابتدا نمونهٔ مربوطه را به view-space تبدیل می‌کنیم. سپس نمونهٔ offset مربوط به kernel در view-space را به موقعیت fragment در view-space اضافه می‌کنیم. بعد offset نمونه را در `radius` ضرب می‌کنیم تا شعاع مؤثر نمونه‌برداری SSAO را افزایش (یا کاهش) دهیم.

سپس می‌خواهیم `sample` را به screen-space تبدیل کنیم تا بتوانیم مقدار موقعیت/عمق `sample` را طوری نمونه‌برداری کنیم که انگار موقعیت آن را مستقیماً روی صفحه رندر می‌کردیم. چون بردار اکنون در view-space است، ابتدا آن را با uniform ماتریس `projection` به clip-space تبدیل می‌کنیم:

```glsl
vec4 offset = vec4(samplePos, 1.0);
offset      = projection * offset;    // from view to clip-space
offset.xyz /= offset.w;               // perspective divide
offset.xyz  = offset.xyz * 0.5 + 0.5; // transform to range 0.0 - 1.0
```

پس از اینکه متغیر به clip-space تبدیل شد، مرحلهٔ perspective divide را با تقسیم مؤلفه‌های `xyz` آن بر مؤلفهٔ `w` انجام می‌دهیم. مختصات دستگاه نرمال‌شدهٔ (NDC) حاصل را سپس به بازهٔ [`0.0`, `1.0`] تبدیل می‌کنیم تا بتوانیم برای نمونه‌برداری از texture موقعیت از آن‌ها استفاده کنیم:

```glsl
float sampleDepth = texture(gPosition, offset.xy).z;
```

از مؤلفه‌های `x` و `y` بردار `offset` برای نمونه‌برداری از texture موقعیت استفاده می‌کنیم تا عمق (یا مقدار `z`) موقعیت نمونه را آن‌طور که از دید بیننده دیده می‌شود (اولین fragment قابل‌مشاهدهٔ مسدودنشده) به دست آوریم. سپس بررسی می‌کنیم که آیا مقدار عمق فعلی نمونه بزرگ‌تر از مقدار عمق ذخیره‌شده است یا نه، و اگر بود به عامل سهم نهایی اضافه می‌کنیم:

```glsl
occlusion += (sampleDepth >= samplePos.z + bias ? 1.0 : 0.0);
```

توجه کنید که اینجا یک `bias` کوچک به مقدار عمق fragment اصلی اضافه می‌کنیم (در این مثال روی `0.025` تنظیم شده است). bias همیشه لازم نیست، اما به تنظیم بصری افکت SSAO کمک می‌کند و بر اساس پیچیدگی صحنه artifactهای acne را حل می‌کند.

هنوز کار تمام نشده است، چون یک مشکل کوچک باقی مانده که باید در نظر بگیریم. هر وقت fragmentی که نزدیک لبهٔ یک سطح قرار دارد برای ambient occlusion آزمایش شود، مقادیر عمق سطوحی را هم که بسیار پشت سطح آزمایشی هستند در نظر می‌گیرد؛ این مقادیر (به‌اشتباه) در occlusion factor سهیم می‌شوند. می‌توانیم این را با وارد کردن یک range check حل کنیم، همان‌طور که تصویر زیر (با تشکر از [John Chapman](http://john-chapman-graphics.blogspot.com/)) نشان می‌دهد:

![تصویر سطح SSAO با range check و بدون آن در OpenGL](assets/advanced-lighting/ssao_range_check.png)

یک range check وارد می‌کنیم که اطمینان می‌دهد یک fragment فقط در صورتی در occlusion factor سهیم می‌شود که مقدار عمقش درون شعاع نمونه باشد. آخرین خط را به این شکل تغییر می‌دهیم:

```glsl
float rangeCheck = smoothstep(0.0, 1.0, radius / abs(fragPos.z - sampleDepth));
occlusion       += (sampleDepth >= samplePos.z + bias ? 1.0 : 0.0) * rangeCheck;
```

اینجا از تابع `smoothstep` در GLSL استفاده کرده‌ایم که پارامتر سومش را به‌نرمی بین بازهٔ پارامتر اول و دوم درون‌یابی می‌کند؛ اگر کمتر یا مساوی پارامتر اول باشد `0.0` و اگر مساوی یا بیشتر از پارامتر دوم باشد `1.0` برمی‌گرداند. اگر اختلاف عمق درون `radius` قرار بگیرد، مقدارش با منحنی زیر به‌نرمی بین `0.0` و `1.0` درون‌یابی می‌شود:

![تصویر تابع smoothstep که برای range check در SSAO در OpenGL استفاده می‌شود](assets/advanced-lighting/ssao_smoothstep.png)

اگر از یک range check با قطع ناگهانی استفاده می‌کردیم که سهم انسداد را وقتی مقادیر عمق بیرون از `radius` باشند ناگهان حذف می‌کند، در جایی که range check اعمال می‌شود مرزهای آشکار (و نازیبا) می‌دیدیم.

به‌عنوان گام نهایی سهم انسداد را بر اندازهٔ kernel نرمال می‌کنیم و نتیجه را خروجی می‌دهیم. توجه کنید که occlusion factor را از `1.0` کم می‌کنیم تا بتوانیم از آن مستقیماً برای مقیاس کردن مؤلفهٔ ambient lighting استفاده کنیم.

```glsl
}
occlusion = 1.0 - (occlusion / kernelSize);
FragColor = occlusion;
```

اگر صحنه‌ای را تصور کنیم که در آن مدل backpack محبوبمان چرتی می‌زند، shader مربوط به ambient occlusion texture زیر را تولید می‌کند:

![تصویر نتیجهٔ shader مربوط به SSAO در OpenGL](assets/advanced-lighting/ssao_without_blur.png)

همان‌طور که می‌بینیم، ambient occlusion حس عمق عالی‌ای می‌دهد. تنها با texture مربوط به ambient occlusion هم می‌توانیم به‌وضوح ببینیم که مدل واقعاً روی زمین قرار دارد و کمی بالاتر از آن معلق نیست.

هنوز کامل به‌نظر نمی‌رسد، چون الگوی تکرارشوندهٔ texture نویز به‌وضوح دیده می‌شود. برای ساختن یک نتیجهٔ نرم ambient occlusion باید texture مربوط به ambient occlusion را blur کنیم.

## Ambient occlusion blur (blur کردن ambient occlusion)

بین pass مربوط به SSAO و lighting pass می‌خواهیم ابتدا texture مربوط به SSAO را blur کنیم. پس یک framebuffer object دیگر برای ذخیرهٔ نتیجهٔ blur می‌سازیم:

```csharp
int ssaoBlurFbo = GL.GenFramebuffer();
GL.BindFramebuffer(FramebufferTarget.Framebuffer, ssaoBlurFbo);
int ssaoColorBufferBlur = GL.GenTexture();
GL.BindTexture(TextureTarget.Texture2D, ssaoColorBufferBlur);
GL.TexImage2D(TextureTarget.Texture2D, 0, (PixelInternalFormat)PixelFormat.Red, ScreenWidth, ScreenHeight, 0, PixelFormat.Red, PixelType.Float, IntPtr.Zero);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, TextureTarget.Texture2D, ssaoColorBufferBlur, 0);
```

چون texture بردارهای تصادفی tile‌شده یک تصادفی بودن یکنواخت به ما می‌دهد، می‌توانیم از این ویژگی به نفع خودمان برای ساختن یک shader ساده برای blur استفاده کنیم:

```glsl
#version 330 core
out float FragColor;
  
in vec2 TexCoords;
  
uniform sampler2D ssaoInput;

void main() {
    vec2 texelSize = 1.0 / vec2(textureSize(ssaoInput, 0));
    float result = 0.0;
    for (int x = -2; x < 2; ++x) 
    {
        for (int y = -2; y < 2; ++y) 
        {
            vec2 offset = vec2(float(x), float(y)) * texelSize;
            result += texture(ssaoInput, TexCoords + offset).r;
        }
    }
    FragColor = result / (4.0 * 4.0);
}
```

اینجا texelهای SSAO اطراف را بین `-2.0` و `2.0` پیمایش می‌کنیم و از texture مربوط به SSAO به تعدادی برابر با ابعاد texture نویز نمونه‌برداری می‌کنیم. هر مختصات texture را با اندازهٔ دقیق یک texel، با استفاده از `textureSize` که یک `vec2` از ابعاد texture داده‌شده برمی‌گرداند، جابه‌جا می‌کنیم. نتایج به دست آمده را میانگین می‌گیریم تا یک blur ساده اما مؤثر به دست آید:

![تصویر texture مربوط به SSAO با blur اعمال‌شده در OpenGL](assets/advanced-lighting/ssao.png)

و بالاخره یک texture با داده‌های ambient occlusion برای هر fragment داریم؛ آماده برای استفاده در lighting pass.

## Applying ambient occlusion (اعمال ambient occlusion)

اعمال occlusion factorها در معادلهٔ نورپردازی فوق‌العاده آسان است: تنها کاری که باید بکنیم این است که ambient occlusion factor هر fragment را در مؤلفهٔ ambient نورپردازی ضرب کنیم و کار تمام است. اگر shader مربوط به deferred lighting از نوع Blinn-Phong فصل قبل را بگیریم و کمی تنظیمش کنیم، به fragment shader زیر می‌رسیم:

```glsl
#version 330 core
out vec4 FragColor;
  
in vec2 TexCoords;

uniform sampler2D gPosition;
uniform sampler2D gNormal;
uniform sampler2D gAlbedo;
uniform sampler2D ssao;

struct Light {
    vec3 Position;
    vec3 Color;
    
    float Linear;
    float Quadratic;
    float Radius;
};
uniform Light light;

void main()
{             
    // retrieve data from gbuffer
    vec3 FragPos = texture(gPosition, TexCoords).rgb;
    vec3 Normal = texture(gNormal, TexCoords).rgb;
    vec3 Diffuse = texture(gAlbedo, TexCoords).rgb;
    float AmbientOcclusion = texture(ssao, TexCoords).r;
    
    // blinn-phong (in view-space)
    vec3 ambient = vec3(0.3 * Diffuse * AmbientOcclusion); // here we add occlusion factor
    vec3 lighting  = ambient; 
    vec3 viewDir  = normalize(-FragPos); // viewpos is (0.0.0) in view-space
    // diffuse
    vec3 lightDir = normalize(light.Position - FragPos);
    vec3 diffuse = max(dot(Normal, lightDir), 0.0) * Diffuse * light.Color;
    // specular
    vec3 halfwayDir = normalize(lightDir + viewDir);  
    float spec = pow(max(dot(Normal, halfwayDir), 0.0), 8.0);
    vec3 specular = light.Color * spec;
    // attenuation
    float dist = length(light.Position - FragPos);
    float attenuation = 1.0 / (1.0 + light.Linear * dist + light.Quadratic * dist * dist);
    diffuse  *= attenuation;
    specular *= attenuation;
    lighting += diffuse + specular;

    FragColor = vec4(lighting, 1.0);
}
```

تنها چیزی که (جدا از تغییر به view-space) واقعاً عوض کرده‌ایم ضرب کردن مؤلفهٔ ambient صحنه در `AmbientOcclusion` است. با یک نور نقطه‌ای مایل به آبی در صحنه، نتیجهٔ زیر را می‌گیریم:

![تصویر SSAO اعمال‌شده در OpenGL](assets/advanced-lighting/ssao_final.png)

سورس‌کد کامل صحنهٔ دمو را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/9.ssao/ssao.cpp) پیدا کنید.

screen-space ambient occlusion یک افکت بسیار قابل‌سفارشی‌سازی است که به‌شدت به تنظیم پارامترهایش بر اساس نوع صحنه وابسته است. ترکیب کامل و بی‌نقصی از پارامترها برای هر نوع صحنه وجود ندارد. برخی صحنه‌ها فقط با شعاع کوچک کار می‌کنند، در حالی که صحنه‌های دیگر برای واقع‌گرایانه به‌نظر رسیدن به شعاع بزرگ‌تر و تعداد نمونهٔ بیشتر نیاز دارند. دموی فعلی از `64` نمونه استفاده می‌کند که کمی زیاد است؛ با یک اندازهٔ kernel کوچک‌تر آزمایش کنید و سعی کنید نتایج خوبی بگیرید.

برخی پارامترهایی که می‌توانید (مثلاً با استفاده از uniformها) تنظیم کنید: اندازهٔ kernel، شعاع، bias، و/یا اندازهٔ kernel نویز. همچنین می‌توانید مقدار نهایی occlusion را به توانی تعریف‌شده توسط کاربر برسانید تا قدرتش را افزایش دهید:

```glsl
occlusion = 1.0 - (occlusion / kernelSize);       
FragColor = pow(occlusion, power);
```

با صحنه‌ها و پارامترهای مختلف آزمایش کنید تا قابلیت سفارشی‌سازی SSAO را درک کنید.

با اینکه SSAO یک افکت ظریف است و چندان آشکارا دیده نمی‌شود، به صحنه‌های درست نورپردازی‌شده مقدار زیادی واقع‌گرایی اضافه می‌کند و قطعاً تکنیکی است که می‌خواهید در جعبه‌ابزارتان داشته باشید.

## Additional resources (منابع بیشتر)

- [SSAO Tutorial](http://john-chapman-graphics.blogspot.nl/2013/01/ssao-tutorial.html): آموزش عالی SSAO از John Chapman؛ بخش بزرگی از کد و تکنیک‌های این فصل بر پایهٔ مقالهٔ او است.
- [Know your SSAO artifacts](https://mtnphil.wordpress.com/2013/06/26/know-your-ssao-artifacts/): مقالهٔ عالی دربارهٔ بهبود artifactهای مخصوص SSAO.
- [SSAO With Depth Reconstruction](http://ogldev.atspace.co.uk/www/tutorial46/tutorial46.html): آموزش تکمیلی روی SSAO از OGLDev دربارهٔ بازسازی بردارهای موقعیت تنها از روی عمق، که ما را از ذخیرهٔ بردارهای موقعیت پرهزینه در G-buffer بی‌نیاز می‌کند.

:::translator-note
**نمونهٔ C# این فصل:** `samples/41-ssao` (نسخهٔ `9.ssao` از مخزن رسمی؛ shaderها و داده‌های مکعب از مخزن گرفته شده‌اند و داده‌های مکعب عددی با نمونهٔ 38 مقایسه شد). صحنه: یک اتاق (مکعب با normalهای وارونه) و مدل backpack روی زمین، یک نور نقطه‌ای مایل به آبی؛ `WASD` و ماوس (با کلیک) برای دوربین. مدل backpack همراه پروژه نیست (مثل نمونهٔ 19): `backpack.zip` را از `learnopengl.com/data/models/backpack.zip` در `samples/resources/models/backpack/` باز کنید؛ بدون آن برنامه یک پیام می‌دهد و فقط اتاق رندر می‌شود. کلاس‌های `Model`/`Mesh` همان نسخهٔ Silk.NET.Assimp نمونه‌های 19 و 28 هستند.

- **تغییر در shader (تنها تغییر نسبت به مخزن):** shader مربوط به SSAO در مخزن و در این صفحه `noiseScale` را به‌صورت ثابت `vec2(800.0/4.0, 600.0/4.0)` می‌نویسد (پنجرهٔ ۸۰۰×۶۰۰ در GLFW). control در WPF اندازهٔ ثابت ندارد، پس در `ssao.fs` نمونه این خط به `uniform vec2 noiseScale;` تبدیل شده و C# هر فریم مقدار `اندازهٔ پیکسلی control / 4` را می‌فرستد. در غیر این صورت texture نویز ۴×۴ با اندازهٔ blur ۴×۴ هم‌خوان نمی‌ماند و الگوی نویز دیده می‌شود.
- **فریم‌بافر ۰ نیست:** سه framebuffer داریم (`gBuffer`، `ssaoFbo`، `ssaoBlurFbo`)؛ lighting pass در `GlControl.Framebuffer` رندر می‌شود و اندازهٔ همهٔ attachmentها با اندازهٔ پیکسلی control هماهنگ می‌ماند.
- **kernel و نویز:** مخزن با `std::default_random_engine` (بدون seed) kernel و نویز را می‌سازد؛ نتیجهٔ آن وابسته به پیاده‌سازی است. نمونه از `new Random(0)` با همان فرمول‌ها استفاده می‌کند. texture نویز در مخزن `RGBA32F` است (صفحه `RGBA16F` می‌نویسد)؛ نمونه از مخزن پیروی می‌کند.
- **ناهماهنگی کد اول با مخزن:** در متن صفحه، fragment shader مرحلهٔ geometry خروجی‌های `vec4 gPosition` و `vec4 gAlbedoSpec` را تعریف می‌کند و `gPosition = FragPos;` (یک `vec3`) به آن می‌دهد؛ این به همین شکل کامپایل نمی‌شود. shader مخزن (`ssao_geometry.fs`، در تب‌های پایین) هر سه خروجی را `vec3` می‌گیرد. کد صفحه عیناً مثل منبع نگه داشته شده است.
- **ترتیب ضرب ماتریس‌ها و بردار نور:** در OpenTK (بردار سطری) `translate` سپس `rotate` در GLM یعنی `rotation * translation`، و موقعیت نور در view-space با `new Vector4(lightPos, 1.0f) * view` به دست می‌آید.
- **اجرای واقعی:** کد نمونه فقط با یک کپی با `net10.0-windows` و SDK نسخهٔ 10 کامپایل شد؛ هرگز اجرا نشده است (نه رندر، نه بارگذاری مدل).
:::

:::tabs
```csharp include=samples/41-ssao/MainWindow.xaml.cs title="41-ssao / MainWindow.xaml.cs"
```

```glsl include=samples/41-ssao/shaders/ssao_geometry.vs title="shaders/ssao_geometry.vs"
```

```glsl include=samples/41-ssao/shaders/ssao_geometry.fs title="shaders/ssao_geometry.fs"
```

```glsl include=samples/41-ssao/shaders/ssao.vs title="shaders/ssao.vs"
```

```glsl include=samples/41-ssao/shaders/ssao.fs title="shaders/ssao.fs"
```

```glsl include=samples/41-ssao/shaders/ssao_blur.fs title="shaders/ssao_blur.fs"
```

```glsl include=samples/41-ssao/shaders/ssao_lighting.fs title="shaders/ssao_lighting.fs"
```
:::
