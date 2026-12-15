---
id: Advanced-OpenGL/Framebuffers
title: Framebuffers
titleFa: فریم‌بافرها (Framebuffers)
---

تا اینجا چند نوع screen buffer را به کار برده‌ایم: یک color buffer برای نوشتن مقادیر رنگ، یک depth buffer برای نوشتن و آزمودن اطلاعات عمق، و در نهایت یک stencil buffer که به ما اجازه می‌دهد fragmentهای مشخصی را بر اساس یک شرط دور بریزیم. ترکیب این bufferها جایی در حافظهٔ GPU ذخیره می‌شود و **framebuffer** نام دارد. <bdi>OpenGL</bdi> این انعطاف را به ما می‌دهد که framebufferهای خودمان را تعریف کنیم و به این ترتیب color buffer (و در صورت دلخواه depth و stencil buffer) خودمان را داشته باشیم.

عملیات رندری که تا اینجا انجام داده‌ایم همگی روی renderbufferهای متصل به **default framebuffer** انجام شده است. default framebuffer هنگام ساخت پنجرهٔ شما ساخته و پیکربندی می‌شود (GLFW این کار را برایمان انجام می‌دهد). با ساختن framebuffer خودمان یک مقصد رندر اضافه به دست می‌آوریم.

کاربرد framebufferها شاید در نگاه اول چندان بدیهی نباشد، اما رندر کردن صحنه در یک framebuffer دیگر به ما اجازه می‌دهد از آن نتیجه مثلاً برای ساختن آینه در صحنه یا انجام جلوه‌های post-processing جذاب استفاده کنیم. ابتدا دربارهٔ اینکه واقعاً چطور کار می‌کنند صحبت می‌کنیم و بعد با پیاده‌سازی همان جلوه‌های post-processing جذاب از آن‌ها استفاده می‌کنیم.

## ساختن یک framebuffer (Creating a framebuffer)

مثل هر شیء دیگر در <bdi>OpenGL</bdi>، می‌توانیم با تابعی به نام `glGenFramebuffers` یک شیء framebuffer (به‌اختصار FBO) بسازیم:

```csharp
int fbo = GL.GenFramebuffer();
```

این الگوی ساخت و استفاده از اشیا را ده‌ها بار دیده‌ایم، پس توابع استفاده از آن شبیه همهٔ اشیای دیگری است که دیده‌ایم: ابتدا یک شیء framebuffer می‌سازیم، آن را به‌عنوان framebuffer فعال bind می‌کنیم، چند عملیات انجام می‌دهیم و framebuffer را unbind می‌کنیم. برای bind کردن framebuffer از `glBindFramebuffer` استفاده می‌کنیم:

```csharp
GL.BindFramebuffer(FramebufferTarget.Framebuffer, fbo);
```

با bind کردن به target ـِ `GL_FRAMEBUFFER`، همهٔ عملیات *خواندن* و *نوشتن* بعدی روی framebuffer در حال حاضر bind شده اثر می‌گذارند. همچنین می‌توان framebuffer را به‌طور مشخص به target خواندن یا نوشتن bind کرد، به ترتیب با bind کردن به `GL_READ_FRAMEBUFFER` یا `GL_DRAW_FRAMEBUFFER`. framebufferی که به `GL_READ_FRAMEBUFFER` bind شده برای همهٔ عملیات خواندن مثل `glReadPixels` استفاده می‌شود و framebufferی که به `GL_DRAW_FRAMEBUFFER` bind شده به‌عنوان مقصد رندر، پاک کردن و سایر عملیات نوشتن به کار می‌رود. اما در بیشتر موارد لازم نیست این تفاوت را قائل شوید و معمولاً با `GL_FRAMEBUFFER` هر دو را bind می‌کنید.

متأسفانه هنوز نمی‌توانیم از framebufferمان استفاده کنیم، چون **complete** نیست. برای اینکه یک framebuffer کامل باشد باید شرایط زیر برقرار باشد:

- باید دست‌کم یک buffer (color، depth یا stencil buffer) را attach کنیم.
- باید دست‌کم یک color attachment وجود داشته باشد.
- همهٔ attachmentها هم باید کامل باشند (حافظه برایشان رزرو شده باشد).
- هر buffer باید تعداد sample یکسانی داشته باشد.

اگر نمی‌دانید sample چیست نگران نباشید، در یک فصل [بعدی](https://learnopengl.com/Advanced-OpenGL/Anti-Aliasing) به آن‌ها می‌رسیم.

از این الزامات باید روشن شده باشد که باید برای framebuffer نوعی attachment بسازیم و آن را به framebuffer وصل کنیم. بعد از برآورده کردن همهٔ الزامات می‌توانیم با صدا زدن `glCheckFramebufferStatus` با `GL_FRAMEBUFFER` بررسی کنیم که آیا واقعاً framebuffer را با موفقیت کامل کرده‌ایم. این تابع framebuffer در حال حاضر bind شده را بررسی می‌کند و هر یک از [این](https://www.khronos.org/registry/OpenGL-Refpages/gl4/html/%67lCheckFramebufferStatus.xhtml) مقادیر موجود در مشخصات (specification) را برمی‌گرداند. اگر `GL_FRAMEBUFFER_COMPLETE` برگرداند، آماده‌ایم:

```csharp
if (GL.CheckFramebufferStatus(FramebufferTarget.Framebuffer) == FramebufferErrorCode.FramebufferComplete)
{
    // execute victory dance
}
```

همهٔ عملیات رندر بعدی اکنون روی attachmentهای framebuffer در حال حاضر bind شده رندر می‌کنند. چون framebuffer ما default framebuffer نیست، دستورهای رندر هیچ تأثیری بر خروجی دیداری پنجرهٔ شما نخواهند داشت. به همین دلیل وقتی در framebuffer دیگری رندر می‌کنیم به آن **off-screen rendering** (رندر خارج از صفحه) می‌گویند. اگر بخواهیم همهٔ عملیات رندر دوباره اثر دیداری روی پنجرهٔ اصلی داشته باشند، باید با bind کردن به `0` دوباره default framebuffer را فعال کنیم:

```csharp
GL.BindFramebuffer(FramebufferTarget.Framebuffer, 0);
```

وقتی کار با همهٔ عملیات framebuffer تمام شد، فراموش نکنید شیء framebuffer را حذف کنید:

```csharp
GL.DeleteFramebuffer(fbo);
```

حالا پیش از اجرای بررسی کامل بودن (completeness check)، باید یک یا چند attachment به framebuffer وصل کنیم. یک **attachment** یک مکان حافظه است که می‌تواند به‌عنوان buffer برای framebuffer عمل کند؛ آن را مثل یک تصویر در نظر بگیرید. هنگام ساختن یک attachment دو گزینه داریم: textureها یا اشیای **renderbuffer**.

:::translator-note
**GLWpfControl و «framebuffer صفر»:** در این آموزش «default framebuffer» همان framebuffer صفر پنجرهٔ GLFW است. در پروژهٔ ما رندر داخل framebuffer خود `GLWpfControl` انجام می‌شود (که بعداً WPF آن را روی صفحه می‌گذارد) و شناسهٔ آن **صفر نیست**؛ در `GlControl.Framebuffer` است. بنابراین هر جا متن می‌گوید «به `0` bind کن» در C# باید `GL.BindFramebuffer(FramebufferTarget.Framebuffer, GlControl.Framebuffer)` را بنویسیم؛ برای کوتاه‌تر شدن، تابع کمکی `GlControl.BindScreenFramebuffer()` در `GLWpfControlExtensions.cs` همین کار را می‌کند. اگر به‌اشتباه `0` را bind کنید خروجی در پنجره ظاهر نمی‌شود (یا سیاه می‌ماند). قطعه‌کدهای کوتاه همین صفحه عمداً مثل متن اصلی `0` را نشان می‌دهند، اما نمونهٔ کامل `samples/24-framebuffers` از `BindScreenFramebuffer()` استفاده می‌کند.
:::

### Texture attachmentها (Texture attachments)

وقتی یک texture را به framebuffer وصل می‌کنیم، همهٔ دستورهای رندر در آن texture می‌نویسند، انگار یک color/depth یا stencil buffer معمولی است. مزیت استفاده از textureها این است که خروجی رندر در تصویر texture ذخیره می‌شود و می‌توانیم آن را به‌راحتی در shaderهایمان به کار ببریم.

ساختن یک texture برای framebuffer تقریباً مثل ساختن یک texture معمولی است:

```csharp
int texture = GL.GenTexture();
GL.BindTexture(TextureTarget.Texture2D, texture);

GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgb, 800, 600, 0, PixelFormat.Rgb, PixelType.UnsignedByte, IntPtr.Zero);

GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
```

تفاوت‌های اصلی اینجا این است که ابعاد را برابر اندازهٔ صفحه تنظیم می‌کنیم (هرچند الزامی نیست) و به‌جای داده‌های texture مقدار `NULL` می‌دهیم. برای این texture فقط حافظه تخصیص می‌دهیم و آن را پر نمی‌کنیم. پر شدن texture به‌محض رندر کردن در framebuffer اتفاق می‌افتد. همچنین توجه کنید که به روش‌های wrapping یا mipmapping اهمیتی نمی‌دهیم، چون در بیشتر موارد به آن‌ها نیاز نخواهیم داشت.

:::note
اگر می‌خواهید کل صفحه را در یک texture با اندازهٔ کوچک‌تر یا بزرگ‌تر رندر کنید، باید (پیش از رندر در framebufferتان) دوباره `glViewport` را با ابعاد جدید texture صدا بزنید، وگرنه دستورهای رندر فقط بخشی از texture را پر می‌کنند.
:::

حالا که یک texture ساخته‌ایم، آخرین کار این است که آن را واقعاً به framebuffer وصل کنیم:

```csharp
GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, TextureTarget.Texture2D, texture, 0);
```

تابع `glFrameBufferTexture2D` پارامترهای زیر را دارد:

- `target`: نوع framebufferی که هدف قرار می‌دهیم (draw، read یا هر دو).
- `attachment`: نوع attachmentی که می‌خواهیم وصل کنیم. فعلاً یک color attachment وصل می‌کنیم. توجه کنید که `0` در انتها نشان می‌دهد می‌توانیم بیش از ۱ color attachment وصل کنیم. در یک فصل بعدی به آن می‌رسیم.
- `textarget`: نوع texture‌ای که می‌خواهید وصل کنید.
- `texture`: خود texture‌ای که باید وصل شود.
- `level`: سطح mipmap. آن را روی `0` نگه می‌داریم.

علاوه بر color attachmentها، می‌توانیم یک depth texture و یک stencil texture هم به شیء framebuffer وصل کنیم. برای وصل کردن یک depth attachment، نوع attachment را `GL_DEPTH_ATTACHMENT` مشخص می‌کنیم. توجه کنید که در این حالت **format** و **internalformat** مربوط به texture باید `GL_DEPTH_COMPONENT` شود تا قالب ذخیره‌سازی depth buffer را منعکس کند. برای وصل کردن یک stencil buffer از `GL_STENCIL_ATTACHMENT` به‌عنوان آرگومان دوم استفاده می‌کنید و format ‌های texture را `GL_STENCIL_INDEX` قرار می‌دهید.

همچنین می‌توان هم depth buffer و هم stencil buffer را به‌صورت یک texture واحد وصل کرد. در این حالت هر مقدار ۳۲ بیتی texture شامل ۲۴ بیت اطلاعات depth و ۸ بیت اطلاعات stencil است. برای وصل کردن depth و stencil buffer به‌صورت یک texture از نوع `GL_DEPTH_STENCIL_ATTACHMENT` استفاده می‌کنیم و format‌های texture را طوری پیکربندی می‌کنیم که مقادیر ترکیبی depth و stencil را نگه دارد. نمونه‌ای از وصل کردن depth و stencil buffer به‌صورت یک texture به framebuffer در زیر آمده است:

```csharp
GL.TexImage2D(
    TextureTarget.Texture2D, 0, PixelInternalFormat.Depth24Stencil8, 800, 600, 0,
    PixelFormat.DepthStencil, PixelType.UnsignedInt248, IntPtr.Zero
);

GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthStencilAttachment, TextureTarget.Texture2D, texture, 0);
```

### Renderbuffer object attachmentها (Renderbuffer object attachments)

**Renderbuffer objectها** پس از textureها به‌عنوان یک نوع ممکن از attachment برای framebuffer به <bdi>OpenGL</bdi> اضافه شدند. درست مثل یک تصویر texture، یک renderbuffer object یک buffer واقعی است، یعنی آرایه‌ای از بایت‌ها، عددهای صحیح، پیکسل‌ها یا هر چیز دیگر. با این حال، از یک renderbuffer object نمی‌توان مستقیماً خواند. این موضوع مزیت اضافه‌ای به آن می‌دهد: <bdi>OpenGL</bdi> می‌تواند چند بهینه‌سازی حافظه انجام دهد که برای off-screen rendering در یک framebuffer به آن برتری عملکردی نسبت به textureها بدهد.

renderbuffer objectها همهٔ داده‌های رندر را مستقیماً در buffer خودشان ذخیره می‌کنند، بدون هیچ تبدیلی به فرمت‌های مخصوص texture، و همین آن‌ها را به‌عنوان یک رسانهٔ ذخیره‌سازی قابل‌نوشتن سریع‌تر می‌کند. نمی‌توانید مستقیماً از آن‌ها بخوانید، اما خواندن از طریق `glReadPixels` ـِ کند ممکن است. این تابع یک ناحیهٔ مشخص از پیکسل‌ها را از framebuffer در حال حاضر bind شده برمی‌گرداند، اما نه مستقیماً از خود attachment.

چون داده‌هایشان در یک قالب بومی (native) است، هنگام نوشتن داده یا کپی کردن داده به bufferهای دیگر بسیار سریع‌اند. بنابراین عملیاتی مثل جابه‌جا کردن bufferها هنگام استفاده از renderbuffer objectها بسیار سریع است. تابع `glfwSwapBuffers` که در پایان هر فریم به کار برده‌ایم هم می‌تواند با renderbuffer objectها پیاده‌سازی شود: ما فقط در یک تصویر renderbuffer می‌نویسیم و در پایان به تصویر دیگر سوییچ می‌کنیم. renderbuffer objectها برای چنین عملیاتی عالی‌اند.

ساختن یک renderbuffer object شبیه کد framebuffer است:

```csharp
int rbo = GL.GenRenderbuffer();
```

و به‌طور مشابه می‌خواهیم renderbuffer object را bind کنیم تا همهٔ عملیات renderbuffer بعدی روی `rbo` فعلی اثر بگذارند:

```csharp
GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, rbo);
```

چون renderbuffer objectها فقط‌نوشتنی (write-only) هستند، اغلب به‌عنوان depth و stencil attachment به کار می‌روند، زیرا در بیشتر موارد واقعاً لازم نیست مقادیر آن‌ها را بخوانیم، اما به depth و stencil testing اهمیت می‌دهیم. ما مقادیر depth و stencil را برای آزمودن **نیاز داریم**، اما لازم نیست آن‌ها را *sample* کنیم؛ پس یک renderbuffer object کاملاً مناسب است. وقتی از این bufferها sample نمی‌گیریم، معمولاً renderbuffer object ترجیح داده می‌شود.

ساختن یک renderbuffer object برای depth و stencil با صدا زدن تابع `glRenderbufferStorage` انجام می‌شود:

```csharp
GL.RenderbufferStorage(RenderbufferTarget.Renderbuffer, RenderbufferStorage.Depth24Stencil8, 800, 600);
```

ساختن یک renderbuffer object شبیه شیء‌های texture است، با این تفاوت که این شیء به‌طور مشخص طراحی شده تا به‌عنوان attachment فریم‌بافر به کار رود، و نه یک buffer داده با کاربرد عمومی مثل texture. اینجا `GL_DEPTH24_STENCIL8` را به‌عنوان internal format انتخاب کرده‌ایم که هم depth و هم stencil buffer را به ترتیب با ۲۴ و ۸ بیت نگه می‌دارد.

آخرین کار این است که renderbuffer object را واقعاً attach کنیم:

```csharp
GL.FramebufferRenderbuffer(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthStencilAttachment, RenderbufferTarget.Renderbuffer, rbo);
```

renderbuffer objectها برای پروژه‌های off-screen render شما می‌توانند کارآمدتر باشند، اما مهم است بدانید چه زمانی از renderbuffer object و چه زمانی از texture استفاده کنید. قاعدهٔ کلی این است که اگر هرگز لازم نیست از یک buffer مشخص داده sample کنید، عاقلانه است برای آن buffer از renderbuffer object استفاده کنید. اگر لازم است از یک buffer مشخص مثل رنگ‌ها یا مقادیر depth sample بگیرید، به‌جای آن باید از texture attachment استفاده کنید.

## رندر در یک texture (Rendering to a texture)

حالا که (تا حدی) می‌دانیم framebufferها چطور کار می‌کنند، وقت آن است که از آن‌ها استفاده‌ی درست کنیم. می‌خواهیم صحنه را در یک color texture رندر کنیم که به یک شیء framebuffer که ساخته‌ایم وصل است و سپس این texture را روی یک quad ساده که کل صفحه را پوشش می‌دهد رسم کنیم. خروجی دیداری دقیقاً همان است که بدون framebuffer بود، اما این بار همه‌چیز روی یک quad چاپ می‌شود. حالا این به چه دردی می‌خورد؟ در بخش بعد می‌بینیم.

اولین کار ساختن یک شیء framebuffer واقعی و bind کردن آن است؛ این کار نسبتاً ساده است:

```csharp
int framebuffer = GL.GenFramebuffer();
GL.BindFramebuffer(FramebufferTarget.Framebuffer, framebuffer);
```

سپس یک تصویر texture می‌سازیم که به‌عنوان color attachment به framebuffer وصل می‌کنیم. ابعاد texture را برابر عرض و ارتفاع پنجره می‌گذاریم و داده‌هایش را مقداردهی‌نشده می‌گذاریم:

```csharp
// generate texture
int textureColorbuffer = GL.GenTexture();
GL.BindTexture(TextureTarget.Texture2D, textureColorbuffer);
GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgb, 800, 600, 0, PixelFormat.Rgb, PixelType.UnsignedByte, IntPtr.Zero);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
GL.BindTexture(TextureTarget.Texture2D, 0);

// attach it to currently bound framebuffer object
GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, TextureTarget.Texture2D, textureColorbuffer, 0);
```

می‌خواهیم مطمئن شویم <bdi>OpenGL</bdi> می‌تواند depth testing (و در صورت دلخواه stencil testing) انجام دهد، پس باید حتماً یک depth (و stencil) attachment هم به framebuffer اضافه کنیم. چون فقط از color buffer sample می‌گیریم و از بقیهٔ bufferها نه، می‌توانیم برای این منظور یک renderbuffer object بسازیم.

ساختن یک renderbuffer object چندان سخت نیست. تنها چیزی که باید به خاطر داشته باشیم این است که آن را به‌عنوان یک renderbuffer object برای depth **و** stencil می‌سازیم. *internal format* آن را `GL_DEPTH24_STENCIL8` می‌گذاریم که برای اهداف ما دقت کافی دارد:

```csharp
int rbo = GL.GenRenderbuffer();
GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, rbo);
GL.RenderbufferStorage(RenderbufferTarget.Renderbuffer, RenderbufferStorage.Depth24Stencil8, 800, 600);
GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, 0);
```

وقتی حافظهٔ کافی برای renderbuffer object تخصیص دادیم، می‌توانیم renderbuffer را unbind کنیم.

سپس، به‌عنوان گام آخر پیش از کامل کردن framebuffer، renderbuffer object را به depth **و** stencil attachment مربوط به framebuffer وصل می‌کنیم:

```csharp
GL.FramebufferRenderbuffer(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthStencilAttachment, RenderbufferTarget.Renderbuffer, rbo);
```

بعد می‌خواهیم بررسی کنیم framebuffer کامل است یا نه و اگر نبود یک پیام خطا چاپ کنیم.

```csharp
if (GL.CheckFramebufferStatus(FramebufferTarget.Framebuffer) != FramebufferErrorCode.FramebufferComplete)
    throw new InvalidOperationException("ERROR::FRAMEBUFFER:: Framebuffer is not complete!");
GL.BindFramebuffer(FramebufferTarget.Framebuffer, GlControl.Framebuffer);
```

حتماً framebuffer را unbind کنید تا مطمئن شوید به‌اشتباه در framebuffer نادرست رندر نمی‌کنیم.

حالا که framebuffer کامل است، تنها کاری که باید بکنیم تا به‌جای default framebuffer در bufferهای این framebuffer رندر شود، bind کردن شیء framebuffer است. همهٔ دستورهای رندر بعدی روی framebuffer در حال حاضر bind شده اثر می‌گذارند. همهٔ عملیات depth و stencil هم (در صورت وجود) از depth و stencil attachmentهای framebuffer در حال حاضر bind شده می‌خوانند. مثلاً اگر یک depth buffer نگذاشته باشید، همهٔ عملیات depth testing دیگر کار نخواهند کرد.

پس برای رسم صحنه در یک texture واحد باید این مراحل را انجام دهیم:

1. صحنه را مثل همیشه رندر کنید، اما این بار framebuffer جدید را به‌عنوان framebuffer فعال bind کنید.
2. به default framebuffer bind کنید.
3. یک quad بکشید که کل صفحه را بپوشاند و color buffer مربوط به framebuffer جدید را به‌عنوان texture آن به کار ببرید.

همان صحنه‌ای را رندر می‌کنیم که در فصل [depth testing](https://learnopengl.com/Advanced-OpenGL/Depth-testing) به کار بردیم، اما این بار با texture قدیمی و آشنای [container](https://learnopengl.com/img/textures/container.jpg).

برای رندر کردن quad یک مجموعهٔ تازه از shaderهای ساده می‌سازیم. از تبدیل‌های ماتریسی پیچیده استفاده نمی‌کنیم، چون [مختصات vertexها را به‌صورت normalized device coordinates](https://learnopengl.com/code_viewer.php?code=advanced/framebuffers_quad_vertices) می‌دهیم تا بتوانیم مستقیماً آن‌ها را به‌عنوان خروجی vertex shader ارسال کنیم. vertex shader این شکلی است:

```glsl
#version 330 core
layout (location = 0) in vec2 aPos;
layout (location = 1) in vec2 aTexCoords;

out vec2 TexCoords;

void main()
{
    gl_Position = vec4(aPos.x, aPos.y, 0.0, 1.0); 
    TexCoords = aTexCoords;
}
```

چیز خاصی نیست. fragment shader حتی ساده‌تر است، چون تنها کاری که باید بکنیم sample کردن از یک texture است:

```glsl
#version 330 core
out vec4 FragColor;
  
in vec2 TexCoords;

uniform sampler2D screenTexture;

void main()
{ 
    FragColor = texture(screenTexture, TexCoords);
}
```

ساختن و پیکربندی یک VAO برای quad صفحه به عهدهٔ خودتان است. یک تکرار رندر از روال framebuffer ساختاری مثل این دارد:

```csharp
// first pass
GL.BindFramebuffer(FramebufferTarget.Framebuffer, framebuffer);
GL.ClearColor(0.1f, 0.1f, 0.1f, 1.0f);
GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit); // we're not using the stencil buffer now
GL.Enable(EnableCap.DepthTest);
DrawScene();

// second pass
GlControl.BindScreenFramebuffer(); // back to default (GLWpfControl's own framebuffer, not 0)
GL.ClearColor(1.0f, 1.0f, 1.0f, 1.0f);
GL.Clear(ClearBufferMask.ColorBufferBit);

screenShader.Use();
GL.BindVertexArray(quadVAO);
GL.Disable(EnableCap.DepthTest);
GL.BindTexture(TextureTarget.Texture2D, textureColorbuffer);
GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
```

چند نکته را باید در نظر داشت. اول اینکه چون هر framebufferی که استفاده می‌کنیم مجموعهٔ bufferهای مخصوص خودش را دارد، می‌خواهیم هر کدام از آن bufferها را با صدا زدن `glClear` و با بیت‌های مناسب پاک کنیم. دوم اینکه هنگام رسم quad، depth testing را غیرفعال می‌کنیم چون می‌خواهیم مطمئن باشیم quad همیشه جلوی هر چیز دیگر رندر می‌شود؛ البته هنگام رسم صحنهٔ عادی باید دوباره depth testing را فعال کنیم.

در اینجا چند مرحله وجود دارد که ممکن است اشتباه پیش بروند، پس اگر خروجی‌ای ندارید، هر جا ممکن است دیباگ کنید و بخش‌های مرتبط فصل را دوباره بخوانید. اگر همه‌چیز موفقیت‌آمیز پیش رفته باشد نتیجهٔ دیداری‌ای شبیه این به دست می‌آورید:

![تصویر یک صحنهٔ سه‌بعدی در OpenGL که از طریق framebuffer در یک texture رندر شده است](assets/advanced-opengl/framebuffers_screen_texture.png)

سمت چپ خروجی دیداری را نشان می‌دهد که دقیقاً همان است که در فصل [depth testing](https://learnopengl.com/Advanced-OpenGL/Depth-testing) دیدیم، اما این بار روی یک quad ساده رندر شده است. اگر صحنه را به‌صورت wireframe رندر کنیم واضح است که در default framebuffer فقط یک quad رسم کرده‌ایم.

می‌توانید کد منبع این برنامه را از [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/5.1.framebuffers/framebuffers.cpp) ببینید.

پس این کار چه فایده‌ای داشت؟ خب، چون حالا می‌توانیم آزادانه به هر یک از پیکسل‌های صحنهٔ کاملاً رندرشده، به‌صورت یک تصویر texture واحد، دسترسی داشته باشیم، می‌توانیم در fragment shader جلوه‌های جالبی بسازیم.

## پردازش پس از رندر (Post-processing)

حالا که کل صحنه در یک texture واحد رندر شده است، می‌توانیم با دستکاری texture صحنه جلوه‌های **post-processing** جذابی بسازیم. در این بخش چند جلوهٔ post-processing محبوب‌تر را نشان می‌دهیم و اینکه چطور می‌توانید با کمی خلاقیت بیشتر جلوه‌های خودتان را بسازید.

بیایید با یکی از ساده‌ترین جلوه‌های post-processing شروع کنیم.

### وارونگی رنگ (Inversion)

به هر یک از رنگ‌های خروجی رندر دسترسی داریم، پس برگرداندن رنگ وارونهٔ آن‌ها در fragment shader چندان سخت نیست. می‌توانیم رنگ texture صفحه را بگیریم و با کم کردن آن از `1.0` وارونه‌اش کنیم:

```glsl
void main()
{
    FragColor = vec4(vec3(1.0 - texture(screenTexture, TexCoords)), 1.0);
}
```

با اینکه وارونگی یک جلوهٔ post-processing نسبتاً ساده است، همین‌حالا هم نتایج جالبی می‌سازد:

![تصویر post-processing شدهٔ یک صحنهٔ سه‌بعدی در OpenGL با رنگ‌های وارونه](assets/advanced-opengl/framebuffers_inverse.png)

اکنون همهٔ رنگ‌های کل صحنه با فقط یک خط کد در fragment shader وارونه شده‌اند. جالب است، نه؟

### مقیاس خاکستری (Grayscale)

جلوهٔ جالب دیگر حذف همهٔ رنگ‌ها از صحنه است به‌جز رنگ‌های سفید، خاکستری و سیاه؛ یعنی در عمل خاکستری کردن کل تصویر. یک راه ساده برای این کار گرفتن همهٔ مؤلفه‌های رنگ و میانگین‌گیری از آن‌هاست:

```glsl
void main()
{
    FragColor = texture(screenTexture, TexCoords);
    float average = (FragColor.r + FragColor.g + FragColor.b) / 3.0;
    FragColor = vec4(average, average, average, 1.0);
}
```

این روش همین‌حالا هم نتایج نسبتاً خوبی می‌دهد، اما چشم انسان نسبت به رنگ‌های سبز حساس‌تر و نسبت به آبی کم‌حساس‌ترین است. پس برای دقیق‌ترین نتیجهٔ فیزیکی باید از کانال‌های وزن‌دار استفاده کنیم:

```glsl
void main()
{
    FragColor = texture(screenTexture, TexCoords);
    float average = 0.2126 * FragColor.r + 0.7152 * FragColor.g + 0.0722 * FragColor.b;
    FragColor = vec4(average, average, average, 1.0);
}
```

![تصویر post-processing شدهٔ یک صحنهٔ سه‌بعدی در OpenGL با رنگ‌های خاکستری](assets/advanced-opengl/framebuffers_grayscale.png)

احتمالاً فوراً تفاوت را متوجه نمی‌شوید، اما در صحنه‌های پیچیده‌تر، چنین جلوهٔ خاکستری‌سازی وزن‌دار واقع‌گرایانه‌تر است.

### جلوه‌های Kernel (Kernel effects)

مزیت دیگر انجام post-processing روی یک تصویر texture واحد این است که می‌توانیم مقادیر رنگ را از بخش‌های دیگر texture که مختص fragment فعلی نیستند هم sample کنیم. مثلاً می‌توانیم یک ناحیهٔ کوچک اطراف مختصات texture فعلی را بگیریم و چند مقدار texture را در اطراف مقدار فعلی sample کنیم. سپس می‌توانیم با ترکیب خلاقانهٔ آن‌ها جلوه‌های جالبی بسازیم.

یک **kernel** (یا ماتریس کانولوشن) آرایهٔ کوچکی از مقادیر شبیه ماتریس است که مرکزش روی پیکسل فعلی قرار دارد و مقادیر پیکسل‌های اطراف را در مقادیر kernel خودش ضرب می‌کند و همه را جمع می‌کند تا یک مقدار واحد بسازد. ما یک offset کوچک به مختصات texture در جهت‌های اطراف پیکسل فعلی اضافه می‌کنیم و نتایج را بر اساس kernel ترکیب می‌کنیم. نمونه‌ای از یک kernel در زیر آمده است:

$\begin{bmatrix}2 & 2 & 2 \\ 2 & -15 & 2 \\ 2 & 2 & 2 \end{bmatrix}$

این kernel مقادیر ۸ پیکسل اطراف را می‌گیرد و در `2` ضرب می‌کند و پیکسل فعلی را در `-15`. این kernel نمونه پیکسل‌های اطراف را در چند وزن مشخص‌شده در kernel ضرب می‌کند و با ضرب پیکسل فعلی در یک وزن منفی بزرگ نتیجه را متعادل می‌کند.

:::note
بیشتر kernelهایی که در اینترنت پیدا می‌کنید اگر همهٔ وزن‌ها را با هم جمع کنید حاصل `1` می‌شود. اگر مجموع آن‌ها `1` نشود، یعنی رنگ texture نتیجه نسبت به مقدار texture اصلی روشن‌تر یا تاریک‌تر می‌شود.
:::

kernelها ابزار فوق‌العاده مفیدی برای post-processing هستند، چون استفاده و آزمایش با آن‌ها نسبتاً آسان است و نمونه‌های زیادی از آن‌ها آنلاین پیدا می‌شود. برای اینکه واقعاً از kernelها پشتیبانی کنیم باید fragment shader را کمی تطبیق دهیم. فرض می‌کنیم هر kernelی که استفاده می‌کنیم یک kernel ۳×۳ است (که بیشتر kernelها این‌طورند):

```glsl
const float offset = 1.0 / 300.0;  

void main()
{
    vec2 offsets[9] = vec2[](
        vec2(-offset,  offset), // top-left
        vec2( 0.0f,    offset), // top-center
        vec2( offset,  offset), // top-right
        vec2(-offset,  0.0f),   // center-left
        vec2( 0.0f,    0.0f),   // center-center
        vec2( offset,  0.0f),   // center-right
        vec2(-offset, -offset), // bottom-left
        vec2( 0.0f,   -offset), // bottom-center
        vec2( offset, -offset)  // bottom-right    
    );

    float kernel[9] = float[](
        -1, -1, -1,
        -1,  9, -1,
        -1, -1, -1
    );
    
    vec3 sampleTex[9];
    for(int i = 0; i < 9; i++)
    {
        sampleTex[i] = vec3(texture(screenTexture, TexCoords.st + offsets[i]));
    }
    vec3 col = vec3(0.0);
    for(int i = 0; i < 9; i++)
        col += sampleTex[i] * kernel[i];
    
    FragColor = vec4(col, 1.0);
}
```

در fragment shader ابتدا یک آرایه از ۹ offset از نوع `vec2` برای هر مختصات texture اطراف می‌سازیم. offset یک مقدار ثابت است که می‌توانید به دلخواه خودتان تنظیمش کنید. سپس kernel را تعریف می‌کنیم که در این مورد یک kernel از نوع **sharpen** است و هر مقدار رنگ را با sample گرفتن از همهٔ پیکسل‌های اطراف به شیوه‌ای جالب شارپ می‌کند. در آخر، هنگام sample گرفتن هر offset را به مختصات texture فعلی اضافه می‌کنیم و این مقادیر texture را در مقادیر وزن‌دار kernel ضرب می‌کنیم و با هم جمع می‌کنیم.

این kernel شارپ خاص به این شکل است:

![تصویر post-processing شدهٔ یک صحنهٔ سه‌بعدی در OpenGL با رنگ‌های محو](assets/advanced-opengl/framebuffers_sharpen.png)

این می‌تواند پایهٔ جلوه‌های جالبی باشد که مثلاً بازیکن شما در یک ماجراجویی مخدر است.

#### محو کردن (Blur)

یک kernel که جلوهٔ **blur** می‌سازد به این صورت تعریف می‌شود:

$\begin{bmatrix} 1 & 2 & 1 \\ 2 & 4 & 2 \\ 1 & 2 & 1 \end{bmatrix} / 16$

چون همهٔ مقادیر مجموعاً ۱۶ می‌شوند، برگرداندن مستقیم رنگ‌های sample شدهٔ ترکیب‌شده رنگی بسیار روشن می‌سازد، پس باید هر مقدار kernel را بر `16` تقسیم کنیم. آرایهٔ kernel حاصل این می‌شود:

```glsl
float kernel[9] = float[](
    1.0 / 16, 2.0 / 16, 1.0 / 16,
    2.0 / 16, 4.0 / 16, 2.0 / 16,
    1.0 / 16, 2.0 / 16, 1.0 / 16  
);
```

فقط با تغییر آرایهٔ kernel در fragment shader می‌توانیم جلوهٔ post-processing را کاملاً عوض کنیم. حالا چیزی شبیه این به نظر می‌رسد:

![تصویر post-processing شدهٔ یک صحنهٔ سه‌بعدی در OpenGL با رنگ‌های شارپ‌شده](assets/advanced-opengl/framebuffers_blur.png)

چنین جلوهٔ blur امکانات جالبی می‌سازد. می‌توانیم میزان blur را با گذشت زمان تغییر دهیم تا جلوهٔ مست بودن یک نفر را بسازیم، یا هر زمان شخصیت اصلی عینک نزده است blur را بیشتر کنیم. blur همچنین می‌تواند ابزار مفیدی برای نرم کردن مقادیر رنگ باشد که در فصل‌های بعدی کاربردش را می‌بینیم.

می‌بینید که وقتی چنین پیاده‌سازی کوچکی از kernel را داشته باشیم، ساختن جلوه‌های post-processing جذاب بسیار آسان است. برای پایان دادن به این بحث، یک جلوهٔ محبوب دیگر را هم نشان می‌دهیم.

#### تشخیص لبه (Edge detection)

در زیر یک kernel **تشخیص لبه** (edge-detection) می‌بینید که شبیه kernel شارپ است:

$\begin{bmatrix} 1 & 1 & 1 \\ 1 & -8 & 1 \\ 1 & 1 & 1 \end{bmatrix}$

این kernel همهٔ لبه‌ها را برجسته می‌کند و بقیه را تیره، که وقتی فقط به لبه‌های یک تصویر اهمیت می‌دهیم کاملاً مفید است.

![تصویر post-processing شدهٔ یک صحنهٔ سه‌بعدی در OpenGL با فیلتر تشخیص لبه](assets/advanced-opengl/framebuffers_edge_detection.png)

احتمالاً تعجب نمی‌کنید که kernelهایی مثل این به‌عنوان ابزار/فیلتر دستکاری تصویر در ابزارهایی مثل Photoshop استفاده می‌شوند. به‌دلیل توانایی کارت گرافیک در پردازش fragmentها با قابلیت‌های موازی‌سازی بسیار بالا، می‌توانیم با سهولت نسبی تصاویر را به‌صورت پیکسل‌به‌پیکسل و بی‌درنگ (real-time) دستکاری کنیم. به همین دلیل ابزارهای ویرایش تصویر هم تمایل دارند برای پردازش تصویر از کارت‌های گرافیک استفاده کنند.

## تمرین‌ها (Exercises)

- آیا می‌توانید با framebufferها یک آینهٔ دید عقب بسازید؟ برای این کار باید صحنه‌تان را دو بار رسم کنید: یک بار با دوربینی که ۱۸۰ درجه چرخیده و بار دیگر به‌صورت عادی. سعی کنید یک quad کوچک در بالای صفحه بسازید و texture آینه را روی آن بگذارید، چیزی شبیه [این](https://learnopengl.com/img/advanced/framebuffers_mirror.png)؛ [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/5.2.framebuffers_exercise1/framebuffers_exercise1.cpp).
- با مقادیر kernel بازی کنید و جلوه‌های post-processing جالب خودتان را بسازید. در اینترنت هم دنبال kernelهای جالب دیگر بگردید.

:::translator-note
**نمونهٔ C# این فصل:** `samples/24-framebuffers` (صحنهٔ depth testing با texture‌های container و metal، رندر در FBO و سپس رسم روی یک quad تمام‌صفحه). کلیدهای `0` تا `5` جلوه را عوض می‌کنند: بدون جلوه، inversion، grayscale (وزن‌دار)، sharpen، blur، edge detection. یک fragment shader با `uniform int effect` همهٔ جلوه‌های همین فصل را نگه می‌دارد (متن اصلی هر جلوه را جدا نشان می‌دهد، اما کد هر جلوه عیناً همان است). نکته‌ها:

- **framebuffer صفر نیست:** بعد از رندر در FBO خودمان با `GlControl.BindScreenFramebuffer()` (یعنی `GlControl.Framebuffer`) به «صفحه» برمی‌گردیم. این موضوع در نمونهٔ بالا هم دیده می‌شود، و فراموش کردنش رایج‌ترین دلیل «صفحهٔ خالی» در WPF است.
- **تغییر اندازهٔ پنجره:** متن اصلی ابعاد ثابت ۸۰۰×۶۰۰ دارد. در نمونه، هر بار `GlControl.PixelSize` عوض شود texture رنگ و renderbuffer دوباره با `TexImage2D` / `RenderbufferStorage` و ابعاد جدید تخصیص داده می‌شوند و `GL.Viewport` هر فریم برابر همین اندازه تنظیم می‌شود (این همان نکتهٔ `glViewport` در  note متن اصلی است: ابعاد viewport باید با ابعاد texture بخواند).
- **معادل‌های OpenTK:** `GL_COLOR_ATTACHMENT0` ← `FramebufferAttachment.ColorAttachment0`، `GL_DEPTH_STENCIL_ATTACHMENT` ← `FramebufferAttachment.DepthStencilAttachment`، `GL_DEPTH24_STENCIL8` ← `RenderbufferStorage.Depth24Stencil8` برای renderbuffer و `PixelInternalFormat.Depth24Stencil8` + `PixelFormat.DepthStencil` + `PixelType.UnsignedInt248` برای texture، `GL_FRAMEBUFFER_COMPLETE` ← `FramebufferErrorCode.FramebufferComplete`. وجود همهٔ این‌ها (و `GL.GenFramebuffer`، `GL.GenRenderbuffer`، `GL.FramebufferTexture2D`، `GL.FramebufferRenderbuffer`، `GL.RenderbufferStorage`، `GL.CheckFramebufferStatus`) در مستندات XML بستهٔ OpenTK.Graphics 4.9.4 بررسی شد. آرگومان `NULL` برای `glTexImage2D` در OpenTK `IntPtr.Zero` است.
- **پیام خطا:** متن اصلی با `std::cout` چاپ می‌کند؛ برنامهٔ WPF کنسول ندارد، پس مثل `Shader.cs` پروژه یک `InvalidOperationException` پرتاب می‌شود.
- **تمرین‌ها:** نمونه آینهٔ دید عقب (تمرین ۱) را ندارد؛ تمرین‌ها و راه‌حل‌ها در این پروژه پیاده نشده‌اند.
- ماتریس‌ها مثل همیشه `model * view * projection` در C# و `transpose: false`. کد نمونه روی ماشین ما کامپایل یا اجرا نشده است.
:::

:::tabs
```csharp include=samples/24-framebuffers/MainWindow.xaml.cs title="24-framebuffers / MainWindow.xaml.cs"
```

```glsl include=samples/24-framebuffers/shaders/framebuffers.vs title="shaders/framebuffers.vs"
```

```glsl include=samples/24-framebuffers/shaders/framebuffers.fs title="shaders/framebuffers.fs"
```

```glsl include=samples/24-framebuffers/shaders/framebuffers_screen.vs title="shaders/framebuffers_screen.vs"
```

```glsl include=samples/24-framebuffers/shaders/framebuffers_screen.fs title="shaders/framebuffers_screen.fs"
```
:::
