---
id: Advanced-OpenGL/Anti-Aliasing
title: Anti Aliasing
titleFa: Anti-Aliasing (هموارسازی لبه‌ها)
---

احتمالاً جایی در سفر ماجراجویانهٔ رندر خود به الگوهای دندانه‌دندانهٔ اره‌مانند در لبهٔ مدل‌هایتان برخورد کرده‌اید. دلیل ظاهر شدن این **لبه‌های دندانه‌دار** (jagged edges) نحوهٔ تبدیل داده‌های vertex به fragmentهای واقعی توسط rasterizer در پشت صحنه است. نمونه‌ای از شکل این لبه‌های دندانه‌دار را همین حالا هنگام رسم یک مکعب ساده می‌توان دید:

![ظرف چوبی (container) با aliasing قابل‌مشاهده](assets/advanced-opengl/anti_aliasing_aliasing.png)

اگرچه فوراً دیده نمی‌شود، اگر لبه‌های مکعب را دقیق‌تر ببینید، الگوی دندانه‌دار را می‌بینید. اگر بزرگ‌نمایی کنیم، چیزی شبیه این می‌بینیم:

![بزرگ‌نمایی روی ظرف چوبی با aliasing قابل‌مشاهده](assets/advanced-opengl/anti_aliasing_zoomed.png)

این به‌وضوح چیزی نیست که در نسخهٔ نهایی یک برنامه بخواهیم. این اثر، یعنی دیدن واضح آرایش پیکسل‌هایی که یک لبه از آن‌ها ساخته شده، **aliasing** نام دارد. تکنیک‌های زیادی به نام تکنیک‌های **anti-aliasing** وجود دارند که با تولید لبه‌های *هموارتر* با این رفتار aliasing مبارزه می‌کنند.

در ابتدا تکنیکی داشتیم به نام **super sample anti-aliasing** (SSAA) که موقتاً از یک render buffer با رزولوشن بسیار بالاتر برای رندر صحنه استفاده می‌کند (super sampling). سپس وقتی کل صحنه رندر شد، رزولوشن دوباره به رزولوشن عادی کاهش داده (downsample) می‌شود. از این رزولوشن *اضافی* برای جلوگیری از این لبه‌های دندانه‌دار استفاده می‌شد. اگرچه راه‌حلی برای مشکل aliasing به ما می‌داد، اما یک عیب بزرگ کارایی داشت، چون باید **خیلی** بیشتر از حالت معمول fragment رسم کنیم. بنابراین این تکنیک فقط لحظهٔ کوتاهی اوج داشت.

این تکنیک باعث به‌وجود آمدن تکنیکی مدرن‌تر شد به نام **multisample anti-aliasing** یا MSAA که از مفاهیم پشت SSAA وام می‌گیرد، اما رویکردی بسیار کارآمدتر را پیاده می‌کند. در این فصل دربارهٔ همین تکنیک MSAA که در <bdi>OpenGL</bdi> به‌صورت داخلی (built-in) وجود دارد به‌تفصیل بحث می‌کنیم.

### Multisampling

برای فهمیدن اینکه multisampling چیست و چگونه برای حل مشکل aliasing کار می‌کند، ابتدا باید کمی بیشتر به کارکرد درونی rasterizer در <bdi>OpenGL</bdi> بپردازیم.

rasterizer ترکیبی از همهٔ الگوریتم‌ها و فرایندهایی است که بین vertexهای پردازش‌شدهٔ نهایی شما و fragment shader قرار دارند. rasterizer همهٔ vertexهای متعلق به یک primitive واحد را می‌گیرد و آن را به مجموعه‌ای از fragmentها تبدیل می‌کند. مختصات vertex از نظر تئوری می‌تواند هر مقداری باشد، اما fragmentها نمی‌توانند، چون به رزولوشن صفحهٔ نمایش شما محدودند. تقریباً هیچ‌وقت نگاشت یک‌به‌یک بین مختصات vertex و fragmentها وجود ندارد، پس rasterizer باید به نحوی تعیین کند هر vertex مشخص در نهایت به کدام fragment/مختصات صفحه می‌رسد.

![تصویر یک مثلث که در OpenGL rasterize می‌شود](assets/advanced-opengl/anti_aliasing_rasterization.png)

اینجا شبکه‌ای از پیکسل‌های صفحه را می‌بینیم که مرکز هر پیکسل یک **sample point** دارد که برای تعیین اینکه آیا پیکسل توسط مثلث پوشانده شده است یا نه استفاده می‌شود. sample pointهای قرمز توسط مثلث پوشش داده شده‌اند و برای آن پیکسل پوشش‌داده‌شده یک fragment تولید می‌شود. اگرچه بخش‌هایی از لبه‌های مثلث هنوز وارد برخی پیکسل‌های صفحه می‌شوند، sample point آن پیکسل توسط داخل مثلث پوشانده نشده است، پس این پیکسل تحت‌تأثیر هیچ fragment shaderی قرار نمی‌گیرد.

احتمالاً همین حالا می‌توانید منشأ aliasing را حدس بزنید. نسخهٔ کاملاً رندرشدهٔ مثلث روی صفحهٔ شما به این شکل خواهد بود:

![مثلث پر شده در نتیجهٔ rasterization در OpenGL](assets/advanced-opengl/anti_aliasing_rasterization_filled.png)

به‌خاطر تعداد محدود پیکسل‌های صفحه، بعضی پیکسل‌ها در امتداد یک لبه رندر می‌شوند و بعضی نه. نتیجه این است که primitiveها را با لبه‌های غیرهموار رندر می‌کنیم و همین لبه‌های دندانه‌داری را که پیش‌تر دیدیم به وجود می‌آورد.

کاری که multisampling انجام می‌دهد این است که برای تعیین پوشش مثلث از یک نقطهٔ نمونه‌برداری واحد استفاده نمی‌کند، بلکه از چند sample point استفاده می‌کند (حدس بزنید نامش از کجا آمده). به‌جای یک sample point در مرکز هر پیکسل، `4` **subsample** را در یک الگوی کلی قرار می‌دهیم و از آن‌ها برای تعیین پوشش پیکسل استفاده می‌کنیم.

![Multisampling در OpenGL](assets/advanced-opengl/anti_aliasing_sample_points.png)

سمت چپ تصویر نشان می‌دهد چگونه معمولاً پوشش یک مثلث را تعیین می‌کنیم. این پیکسل خاص هیچ fragment shaderی اجرا نمی‌کند (و در نتیجه خالی می‌ماند) چون sample point آن توسط مثلث پوشانده نشده بود. سمت راست تصویر نسخهٔ multisampled را نشان می‌دهد که در آن هر پیکسل `4` sample point دارد. اینجا می‌بینیم که فقط `2` تا از sample pointها مثلث را می‌پوشانند.

:::note
تعداد sample pointها می‌تواند هر عددی باشد که بخواهیم؛ با sampleهای بیشتر دقت پوشش بهتر می‌شود.
:::

اینجاست که multisampling جالب می‌شود. تعیین کردیم که `2` subsample توسط مثلث پوشانده شده‌اند، پس گام بعدی تعیین رنگ برای این پیکسل خاص است. حدس اولیهٔ ما این است که fragment shader را برای هر subsample پوشش‌داده‌شده اجرا کنیم و بعد رنگ‌های هر subsample را برای هر پیکسل میانگین بگیریم. در این حالت fragment shader را دو بار روی داده‌های vertex که به هر subsample interpolate شده‌اند اجرا می‌کردیم و رنگ حاصل را در آن sample pointها ذخیره می‌کردیم. (خوشبختانه) کار **این‌طور** نیست، چون این یعنی باید خیلی بیشتر از حالت بدون multisampling fragment shader اجرا کنیم و کارایی به‌شدت افت می‌کرد.

نحوهٔ واقعی کار MSAA این است که fragment shader فقط **یک بار** برای هر پیکسل (به‌ازای هر primitive) اجرا می‌شود، فارغ از اینکه مثلث چند subsample را بپوشاند؛ fragment shader با داده‌های vertex که به **مرکز** پیکسل interpolate شده‌اند اجرا می‌شود. سپس MSAA از یک depth/stencil buffer بزرگ‌تر برای تعیین پوشش subsampleها استفاده می‌کند. تعداد subsampleهای پوشش‌داده‌شده تعیین می‌کند رنگ پیکسل چقدر در framebuffer مشارکت کند. چون در تصویر قبلی فقط ۲ تا از ۴ sample پوشانده شده بودند، نصف رنگ مثلث با رنگ framebuffer (در اینجا clear color) مخلوط می‌شود و رنگی آبی‌روشن‌مانند می‌دهد.

نتیجه یک buffer با رزولوشن بالاتر (با depth/stencil با رزولوشن بالاتر) است که در آن همهٔ لبه‌های primitiveها حالا الگویی هموارتر تولید می‌کنند. بیایید ببینیم multisampling وقتی پوشش مثلث قبلی را تعیین می‌کنیم چه شکلی دارد:

![Rasterization مثلث با multisampling در OpenGL](assets/advanced-opengl/anti_aliasing_rasterization_samples.png)

اینجا هر پیکسل ۴ subsample دارد (sampleهای نامربوط پنهان شده‌اند)، که subsampleهای آبی توسط مثلث پوشانده شده‌اند و sample pointهای خاکستری نه. در ناحیهٔ درونی مثلث همهٔ پیکسل‌ها fragment shader را یک بار اجرا می‌کنند و خروجی رنگ آن مستقیماً در framebuffer ذخیره می‌شود (با فرض نبودن blending). اما در لبه‌های درونی مثلث همهٔ subsampleها پوشانده نشده‌اند، پس نتیجهٔ fragment shader به‌طور کامل در framebuffer مشارکت نمی‌کند. بسته به تعداد sampleهای پوشش‌داده‌شده، مقدار کم یا زیادی از رنگ fragment مثلث در آن پیکسل می‌نشیند.

برای هر پیکسل، هرچه subsampleهای کمتری بخشی از مثلث باشند، رنگ مثلث را کمتر می‌گیرد. اگر رنگ‌های واقعی پیکسل‌ها را پر کنیم، تصویر زیر را می‌گیریم:

![مثلث rasterize‌شده با multisampling در OpenGL](assets/advanced-opengl/anti_aliasing_rasterization_samples_filled.png)

لبه‌های تیز مثلث حالا با رنگ‌هایی کمی روشن‌تر از رنگ واقعی لبه احاطه شده‌اند، که باعث می‌شود لبه وقتی از دور نگاه می‌شود هموار به نظر برسد.

مقادیر depth و stencil به‌ازای هر subsample ذخیره می‌شوند و، با اینکه fragment shader را فقط یک بار اجرا می‌کنیم، مقادیر رنگ هم برای حالتی که چند مثلث روی یک پیکسل همپوشانی دارند به‌ازای هر subsample ذخیره می‌شوند. برای depth testing، مقدار depth مربوط به vertex پیش از اجرای depth test به هر subsample interpolate می‌شود و برای stencil testing مقادیر stencil را به‌ازای هر subsample ذخیره می‌کنیم. این یعنی اندازهٔ bufferها حالا به اندازهٔ تعداد subsampleهای هر پیکسل افزایش یافته است.

آنچه تا اینجا بحث کردیم نمای کلی ابتدایی از چگونگی کار multisampled anti-aliasing در پشت صحنه است. منطق واقعی پشت rasterizer کمی پیچیده‌تر است، اما این توضیح مختصر باید برای فهمیدن مفهوم و منطق پشت multisampled anti-aliasing کافی باشد؛ آن‌قدر که بتوانیم وارد جنبه‌های عملی شویم.

### MSAA در OpenGL

اگر بخواهیم در <bdi>OpenGL</bdi> از MSAA استفاده کنیم، باید از یک buffer استفاده کنیم که بتواند بیش از یک مقدار sample برای هر پیکسل ذخیره کند. به نوع جدیدی از buffer نیاز داریم که بتواند تعداد مشخصی multisample ذخیره کند و این **multisample buffer** نام دارد.

بیشتر سیستم‌های پنجره‌بندی (windowing system) می‌توانند به‌جای default buffer یک multisample buffer در اختیارمان بگذارند. GLFW هم این قابلیت را به ما می‌دهد و تنها کاری که باید بکنیم این است که با صدا زدن `glfwWindowHint` پیش از ساخت پنجره به GLFW *اشاره* (hint) کنیم که می‌خواهیم به‌جای buffer معمولی از یک multisample buffer با N sample استفاده کنیم:

```csharp
// GLFW: glfwWindowHint(GLFW_SAMPLES, 4);
// با GLWpfControl همین hint یک تنظیم هنگام Start است:
GlControl.Start(new GLWpfControlSettings
{
    MajorVersion = 3,
    MinorVersion = 3,
    Profile = ContextProfile.Core,
    Samples = 4,
});
```

حالا وقتی `glfwCreateWindow` را صدا می‌زنیم یک پنجرهٔ رندر می‌سازیم، اما این بار با bufferای که برای هر مختصات صفحه ۴ subsample دارد. این یعنی اندازهٔ buffer ۴ برابر شده است.

حالا که از GLFW buffer چندنمونه‌ای خواستیم، باید با صدا زدن `glEnable` با `GL_MULTISAMPLE` multisampling را فعال کنیم. روی بیشتر درایورهای <bdi>OpenGL</bdi>، multisampling به‌طور پیش‌فرض فعال است، پس این فراخوانی کمی اضافی است، اما معمولاً ایدهٔ خوبی است که به هر حال فعالش کنیم. به این ترتیب همهٔ پیاده‌سازی‌های <bdi>OpenGL</bdi> multisampling فعال دارند.

```csharp
GL.Enable(EnableCap.Multisample);
```

چون الگوریتم‌های واقعی multisampling در rasterizer درایورهای <bdi>OpenGL</bdi> شما پیاده‌سازی شده‌اند، کار زیادی دیگر لازم نیست انجام دهیم. اگر حالا مکعب سبز ابتدای این فصل را رندر کنیم باید لبه‌های هموارتری ببینیم:

![تصویر یک مکعب multisampled در OpenGL](assets/advanced-opengl/anti_aliasing_multisampled.png)

مکعب واقعاً بسیار هموارتر به نظر می‌رسد و همین مورد برای هر شیء دیگری که در صحنه رسم می‌کنید هم صادق است. کد منبع این مثال ساده را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/11.1.anti_aliasing_msaa/anti_aliasing_msaa.cpp) می‌توانید پیدا کنید.

### MSAA خارج از صفحه (Off-screen)

چون GLFW ساخت multisampled bufferها را به عهده می‌گیرد، فعال کردن MSAA بسیار آسان است. اما اگر بخواهیم از framebufferهای خودمان استفاده کنیم، باید multisampled bufferها را خودمان بسازیم؛ حالا **باید** خودمان ساخت multisampled bufferها را به عهده بگیریم.

دو راه برای ساخت multisampled bufferها وجود دارد تا به‌عنوان attachment برای framebufferها عمل کنند: texture attachment و renderbuffer attachment. کاملاً شبیه attachmentهای معمولی که در فصل [framebuffers](https://learnopengl.com/Advanced-OpenGL/Framebuffers) بحث کردیم.

#### Multisampled texture attachments

برای ساخت textureای که از ذخیرهٔ چند sample point پشتیبانی کند، به‌جای `glTexImage2D` از `glTexImage2DMultisample` استفاده می‌کنیم که `GL_TEXTURE_2D_MULTISAPLE` را به‌عنوان texture target می‌پذیرد:

```csharp
GL.BindTexture(TextureTarget.Texture2DMultisample, tex);
GL.TexImage2DMultisample(TextureTargetMultisample.Texture2DMultisample, samples, PixelInternalFormat.Rgb, width, height, true);
GL.BindTexture(TextureTarget.Texture2DMultisample, 0);
```

آرگومان دوم تعداد sampleهایی را که می‌خواهیم texture داشته باشد تعیین می‌کند. اگر آخرین آرگومان `GL_TRUE` باشد، تصویر برای هر texel از مکان‌های sample یکسان و تعداد subsample یکسان استفاده می‌کند.

برای وصل کردن یک multisampled texture به یک framebuffer از `glFramebufferTexture2D` استفاده می‌کنیم، اما این بار با `GL_TEXTURE_2D_MULTISAMPLE` به‌عنوان نوع texture:

```csharp
GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, TextureTarget.Texture2DMultisample, tex, 0);
```

framebuffer bind‌شدهٔ فعلی حالا یک multisampled color buffer به شکل یک تصویر texture دارد.

#### Multisampled renderbuffer objects

مثل texture‌ها، ساخت یک multisampled renderbuffer object هم سخت نیست. حتی بسیار آسان است، چون تنها چیزی که باید تغییر دهیم این است که هنگام پیکربندی حافظهٔ renderbuffer (که همین حالا bind شده) `glRenderbufferStorage` را به `glRenderbufferStorageMultisample` عوض کنیم:

```csharp
GL.RenderbufferStorageMultisample(RenderbufferTarget.Renderbuffer, 4, RenderbufferStorage.Depth24Stencil8, width, height);
```

تنها چیزی که اینجا تغییر کرده پارامتر دوم اضافه است که تعداد sampleهایی را که می‌خواهیم استفاده کنیم تعیین می‌کند؛ در این مورد خاص ۴.

#### رندر روی multisampled framebuffer

رندر روی یک multisampled framebuffer سرراست است. هر وقت framebuffer object bind شده چیزی رسم کنیم، rasterizer همهٔ عملیات multisample را انجام می‌دهد. اما چون multisampled buffer کمی خاص است، نمی‌توانیم مستقیماً از این buffer برای عملیات دیگری مثل sample کردن آن در یک shader استفاده کنیم.

یک تصویر multisampled اطلاعات بسیار بیشتری از یک تصویر معمولی دارد، پس باید تصویر را کوچک‌سازی یا **resolve** کنیم. resolve کردن یک multisampled framebuffer عموماً با `glBlitFramebuffer` انجام می‌شود که یک ناحیه را از یک framebuffer به دیگری کپی می‌کند و در همان حال هر multisampled bufferای را هم resolve می‌کند.

`glBlitFramebuffer` یک ناحیهٔ **مبدأ** (source) مشخص‌شده با ۴ مختصات screen-space را به یک ناحیهٔ **مقصد** (target) مشخص که آن هم با ۴ مختصات screen-space تعریف شده منتقل می‌کند. شاید از فصل [framebuffers](https://learnopengl.com/Advanced-OpenGL/Framebuffers) یادتان باشد که اگر به `GL_FRAMEBUFFER` bind کنیم، هم به target خواندن (read) و هم به target رسم (draw) framebuffer bind می‌کنیم. همچنین می‌توانیم با bind کردن framebufferها به‌ترتیب به `GL_READ_FRAMEBUFFER` و `GL_DRAW_FRAMEBUFFER` این targetها را جداگانه bind کنیم. تابع `glBlitFramebuffer` از همین دو target می‌خواند تا بفهمد کدام framebuffer مبدأ و کدام مقصد است. سپس می‌توانیم با **blit** کردن تصویر به default framebuffer، خروجی multisampled framebuffer را به صفحهٔ واقعی منتقل کنیم، به این شکل:

```csharp
GL.BindFramebuffer(FramebufferTarget.ReadFramebuffer, multisampledFbo);
GL.BindFramebuffer(FramebufferTarget.DrawFramebuffer, GlControl.Framebuffer); // در GLFW این 0 است؛ در GLWpfControl فریم‌بافر خود کنترل
GL.BlitFramebuffer(0, 0, width, height, 0, 0, width, height, ClearBufferMask.ColorBufferBit, BlitFramebufferFilter.Nearest);
```

اگر حالا همین برنامه را رندر کنیم باید همان خروجی را بگیریم: یک مکعب سبز لیمویی که با MSAA نمایش داده می‌شود و باز هم لبه‌های دندانه‌دار به‌طور قابل‌توجهی کمتری دارد:

![تصویر یک مکعب multisampled در OpenGL](assets/advanced-opengl/anti_aliasing_multisampled.png)

کد منبع را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/11.2.anti_aliasing_offscreen/anti_aliasing_offscreen.cpp) می‌توانید پیدا کنید.

اما اگر بخواهیم از texture حاصل از یک multisampled framebuffer برای کارهایی مثل post-processing استفاده کنیم چه؟ نمی‌توانیم مستقیماً از multisampled textureها در fragment shader استفاده کنیم. اما کاری که می‌توانیم بکنیم این است که multisampled buffer(ها) را به یک FBO دیگر با texture attachment غیر multisampled blit کنیم. سپس از این texture معمولی color attachment برای post-processing استفاده می‌کنیم و عملاً روی تصویری که با multisampling رندر شده post-processing انجام می‌دهیم. این یعنی باید یک FBO جدید بسازیم که صرفاً به‌عنوان یک framebuffer object میانی برای resolve کردن multisampled buffer در آن عمل می‌کند؛ یک texture دوبعدی معمولی که می‌توانیم در fragment shader استفاده کنیم. این فرایند در شبه‌کد چیزی شبیه این است:

```csharp
int msFbo = CreateFBOWithMultiSampledAttachments();
// then create another FBO with a normal texture color attachment
// [...]
GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, TextureTarget.Texture2D, screenTexture, 0);
// [...]
while (!WindowShouldClose)
{
    // [...]
    
    GL.BindFramebuffer(FramebufferTarget.Framebuffer, msFbo);
    ClearFrameBuffer();
    DrawScene();
    // now resolve multisampled buffer(s) into intermediate FBO
    GL.BindFramebuffer(FramebufferTarget.ReadFramebuffer, msFbo);
    GL.BindFramebuffer(FramebufferTarget.DrawFramebuffer, intermediateFbo);
    GL.BlitFramebuffer(0, 0, width, height, 0, 0, width, height, ClearBufferMask.ColorBufferBit, BlitFramebufferFilter.Nearest);
    // now scene is stored as 2D texture image, so use that image for post-processing
    GL.BindFramebuffer(FramebufferTarget.Framebuffer, GlControl.Framebuffer);
    ClearFramebuffer();
    GL.BindTexture(TextureTarget.Texture2D, screenTexture);
    DrawPostProcessingQuad();  
  
    // [...] 
}
```

اگر این را در کد post-processing فصل [framebuffers](https://learnopengl.com/Advanced-OpenGL/Framebuffers) پیاده کنیم، می‌توانیم انواع جلوه‌های post-processing جالب را روی texture یک صحنه با (تقریباً) هیچ لبهٔ دندانه‌داری بسازیم. با اعمال یک فیلتر post-processing خاکستری (grayscale) چیزی شبیه این می‌شود:

![تصویر post-processing روی صحنه‌ای که با MSAA در OpenGL رسم شده](assets/advanced-opengl/anti_aliasing_post_processing.png)

:::note
چون screen texture دوباره یک texture معمولی (غیر multisampled) است، بعضی فیلترهای post-processing مثل *edge-detection* دوباره لبه‌های دندانه‌دار را وارد می‌کنند. برای رفع این مشکل می‌توانید texture را بعداً blur کنید یا الگوریتم anti-aliasing خودتان را بسازید.
:::

می‌بینید که وقتی بخواهیم multisampling را با رندر خارج از صفحه ترکیب کنیم باید به چند مرحلهٔ اضافی توجه کنیم. با این حال این مراحل ارزش تلاش اضافی را دارند، چون multisampling کیفیت بصری صحنه را به‌طور چشمگیری بالا می‌برد. توجه کنید که فعال کردن multisampling هرچه تعداد sampleها را بیشتر کنید می‌تواند کارایی را به‌طور محسوسی کاهش دهد.

### الگوریتم Anti-Aliasing سفارشی

می‌توان یک multisampled texture را به‌جای اینکه ابتدا resolve کنیم، مستقیماً به یک fragment shader داد. GLSL این امکان را به ما می‌دهد که تصویر texture را به‌ازای هر subsample نمونه‌برداری کنیم، تا بتوانیم الگوریتم‌های anti-aliasing سفارشی خودمان را بسازیم.

برای گرفتن مقدار texture به‌ازای هر subsample باید sampler مربوط به texture uniform را به‌جای `sampler2D` معمول به‌صورت `sampler2DMS` تعریف کنید:

```glsl
uniform sampler2DMS screenTextureMS;
```

سپس با استفاده از تابع `texelFetch` می‌توان مقدار رنگ را به‌ازای هر sample گرفت:

```glsl
vec4 colorSample = texelFetch(screenTextureMS, TexCoords, 3);  // 4th subsample
```

ما اینجا وارد جزئیات ساخت تکنیک‌های anti-aliasing سفارشی نمی‌شویم، اما این ممکن است برای شروع ساختن یکی از آن‌ها توسط خودتان کافی باشد.

:::translator-note
**نمونه‌های C# این فصل:** دو نمونه، چون `Samples` در GLWpfControl یک تنظیم زمان `Start` است و روی فریم‌بافر خود کنترل اثر می‌گذارد.

- `samples/30-anti-aliasing-msaa` (مثال `11.1`): `GLWpfControlSettings.Samples = 4` معادل `glfwWindowHint(GLFW_SAMPLES, 4)` است و مکعب سبز با `GL.Enable(EnableCap.Multisample)` رسم می‌شود. کلید `M` فقط `GL_MULTISAMPLE` را روشن/خاموش می‌کند تا لبه‌های دندانه‌دار و هموار را مقایسه کنید؛ `WASD` و ماوس برای دوربین.
- `samples/31-anti-aliasing-offscreen` (مثال `11.2`): فریم‌بافر multisampled خودمان (`Texture2DMultisample` + renderbuffer multisampled) و FBO میانی برای resolve. کلید `G` بین «blit مستقیم به صفحه» (کد سادهٔ صفحه) و «blit به FBO میانی + grayscale post-processing» جابه‌جا می‌شود. این نمونه عمداً `Samples` را روی ۰ می‌گذارد تا فریم‌بافر خود کنترل single-sample باشد و blit واقعاً resolve کند.
- **فریم‌بافر ۰ نیست:** در بلوک blit، مقصد `GlControl.Framebuffer` است و بعد از آن `BindScreenFramebuffer()` صدا زده می‌شود. اگر `Samples` کنترل هم بزرگ‌تر از ۱ باشد، blit از یک FBO چندنمونه‌ای به یک فریم‌بافر چندنمونه‌ای دیگر فقط با تعداد sample برابر معتبر است؛ برای همین نمونهٔ ۳۱ کنترل را single-sample نگه می‌دارد.
- **اندازهٔ پنجره:** C++ اصلی اندازهٔ ثابت `SCR_WIDTH/HEIGHT` دارد؛ در WPF اندازهٔ فریم‌بافرها از `FrameBufferWidth/Height` (DPI-aware) گرفته می‌شود و با تغییر اندازه دوباره ساخته می‌شوند.
- **شبه‌کد صفحه:** کد دوم‌به‌آخر (`CreateFBOWithMultiSampledAttachments`، `DrawScene` و ...) در متن اصلی شبه‌کد است و در C# هم به‌صورت شبه‌کد مانده؛ نسخهٔ کامل و واقعی آن در نمونهٔ ۳۱ است. `glfwWindowShouldClose` هم با نام فرضی `WindowShouldClose` جایگزین شده است.
- **API:** `GL.TexImage2DMultisample(TextureTargetMultisample, int, PixelInternalFormat, int, int, bool)`، `GL.RenderbufferStorageMultisample(...)`، `GL.BlitFramebuffer(..., BlitFramebufferFilter)` و `EnableCap.Multisample` در مستندات XML بستهٔ OpenTK.Graphics 4.9.4 بررسی شدند؛ وجود `GLWpfControlSettings.Samples` در `GLWpfControl.dll` نسخهٔ 4.3.6 بررسی شد (و در کد منبع، control هنگام `Samples > 1` فریم‌بافر خودش را multisampled می‌سازد).
- کد نمونه روی ماشین ما کامپایل یا اجرا نشده است.
:::

:::tabs
```csharp include=samples/30-anti-aliasing-msaa/MainWindow.xaml.cs title="30-anti-aliasing-msaa / MainWindow.xaml.cs"
```

```glsl include=samples/30-anti-aliasing-msaa/shaders/anti_aliasing.vs title="30 / shaders/anti_aliasing.vs"
```

```glsl include=samples/30-anti-aliasing-msaa/shaders/anti_aliasing.fs title="30 / shaders/anti_aliasing.fs"
```

```csharp include=samples/31-anti-aliasing-offscreen/MainWindow.xaml.cs title="31-anti-aliasing-offscreen / MainWindow.xaml.cs"
```

```glsl include=samples/31-anti-aliasing-offscreen/shaders/aa_post.vs title="31 / shaders/aa_post.vs"
```

```glsl include=samples/31-anti-aliasing-offscreen/shaders/aa_post.fs title="31 / shaders/aa_post.fs"
```
:::
