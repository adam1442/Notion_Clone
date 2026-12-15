---
id: Advanced-Lighting/Deferred-Shading
title: Deferred Shading
titleFa: Deferred Shading (سایه‌زنی تأخیری)
---

روشی که تا اینجا برای نورپردازی به کار برده‌ایم **<bdi>forward rendering</bdi>** یا **forward shading** نام دارد. این یک رویکرد سرراست است که در آن یک شیء را رندر می‌کنیم و بر اساس همهٔ منابع نور صحنه نورپردازی‌اش می‌کنیم. این کار را برای هر شیء صحنه به‌صورت جداگانه انجام می‌دهیم. با اینکه فهم و پیاده‌سازی آن بسیار آسان است، از نظر کارایی هم بسیار سنگین است، چون هر شیء رندرشده باید برای هر fragment رندرشده روی همهٔ منابع نور پیمایش کند، که بسیار زیاد است! همچنین forward rendering در صحنه‌هایی با depth complexity بالا (چند شیء که یک پیکسل صفحه را می‌پوشانند) تمایل دارد تعداد زیادی اجرای fragment shader را هدر بدهد، چون خروجی fragment shaderها بازنویسی می‌شود.

**<bdi>Deferred shading</bdi>** یا **deferred rendering** با تغییر اساسی نحوهٔ رندر اشیاء می‌خواهد بر این مشکلات غلبه کند. این کار چند گزینهٔ جدید به ما می‌دهد تا صحنه‌هایی با تعداد زیادی نور را به‌طور چشمگیری بهینه کنیم و صدها (یا حتی هزاران) نور را با نرخ فریم قابل‌قبول رندر کنیم. تصویر زیر صحنه‌ای با ۱۸۴۷ نور نقطه‌ای است که با deferred shading رندر شده است (تصویر از Hannes Nevalainen)؛ کاری که با forward rendering ممکن نبود.

![نمونه‌ای از قدرت deferred shading در OpenGL که در آن می‌توان هزاران نور را با نرخ فریم قابل‌قبول رندر کرد](assets/advanced-lighting/deferred_example.png)

Deferred shading بر این ایده استوار است که بیشتر رندر سنگین (مثل نورپردازی) را به مرحله‌ای بعدی *موکول* یا *به تعویق* بیندازیم. Deferred shading از دو pass تشکیل می‌شود: در pass اول، که **<bdi>geometry pass</bdi>** نام دارد، صحنه را یک‌بار رندر می‌کنیم و انواع اطلاعات هندسی اشیاء را، که در مجموعه‌ای از textureها به نام **<bdi>G-buffer</bdi>** ذخیره می‌کنیم، به دست می‌آوریم؛ مثلاً بردارهای موقعیت، بردارهای رنگ، بردارهای normal و/یا مقادیر specular. اطلاعات هندسی صحنه که در **G-buffer** ذخیره شده بعداً برای محاسبات نورپردازی (پیچیده‌تر) به کار می‌رود. در زیر محتوای G-buffer در یک فریم را می‌بینید:

![نمونه‌ای از G-Buffer که با داده‌های هندسی یک صحنه در OpenGL پر شده است](assets/advanced-lighting/deferred_g_buffer.png)

از textureهای G-buffer در pass دوم به نام **<bdi>lighting pass</bdi>** استفاده می‌کنیم؛ در آن یک quad پرکنندهٔ صفحه را رندر می‌کنیم و نورپردازی صحنه را برای هر fragment با استفاده از اطلاعات هندسی ذخیره‌شده در G-buffer محاسبه می‌کنیم؛ پیکسل به پیکسل G-buffer را پیمایش می‌کنیم. به‌جای اینکه هر شیء را از vertex shader تا fragment shader پیش ببریم، پردازش‌های پیشرفتهٔ fragment آن را به مرحله‌ای بعدی جدا می‌کنیم. محاسبات نورپردازی دقیقاً همان‌ها هستند، اما این بار همهٔ متغیرهای ورودی لازم را از textureهای متناظر G-buffer می‌گیریم، نه از vertex shader (به‌علاوهٔ چند متغیر uniform).

تصویر زیر فرایند deferred shading را به‌خوبی نشان می‌دهد.

![نمای کلی تکنیک deferred shading در OpenGL](assets/advanced-lighting/deferred_overview.png)

یک مزیت بزرگ این رویکرد این است که هر fragmentی که در G-buffer باقی می‌ماند، همان اطلاعات واقعی fragmentی است که در نهایت به یک پیکسل صفحه تبدیل می‌شود. depth test قبلاً مشخص کرده است که این fragment آخرین و بالاترین fragment است. این تضمین می‌کند که برای هر پیکسلی که در lighting pass پردازش می‌کنیم، نورپردازی را فقط یک‌بار محاسبه می‌کنیم. علاوه بر این، deferred rendering امکان بهینه‌سازی‌های بیشتری را باز می‌کند که اجازه می‌دهد در مقایسه با forward rendering تعداد بسیار بیشتری منبع نور رندر کنیم.

این رویکرد چند ضرر هم دارد، چون G-buffer از ما می‌خواهد مقدار نسبتاً زیادی داده‌های صحنه را در color bufferهای texture خود ذخیره کنیم. این حافظه مصرف می‌کند، به‌ویژه چون داده‌های صحنه مثل بردارهای موقعیت دقت بالایی لازم دارند. ضرر دیگر این است که blending را پشتیبانی نمی‌کند (چون فقط اطلاعات بالاترین fragment را داریم) و MSAA دیگر کار نمی‌کند. چند راه‌حل برای این‌ها وجود دارد که در انتهای فصل به آن‌ها می‌رسیم.

پر کردن G-buffer (در geometry pass) چندان پرهزینه نیست، چون اطلاعات شیء مثل موقعیت، رنگ یا normalها را با پردازش کم یا بدون پردازش مستقیماً در یک framebuffer ذخیره می‌کنیم. با استفاده از **<bdi>multiple render targets</bdi>** (MRT) حتی می‌توانیم همهٔ این کار را در یک render pass واحد انجام دهیم.

## The G-buffer

**G-buffer** اصطلاح جمعی برای همهٔ textureهایی است که برای ذخیرهٔ داده‌های مرتبط با نورپردازی در lighting pass نهایی به کار می‌روند. بیایید لحظه‌ای همهٔ داده‌هایی را که برای نورپردازی یک fragment با forward rendering لازم داریم مرور کنیم:

- یک بردار **موقعیت** سه‌بعدی در world-space برای محاسبهٔ متغیر موقعیت (درون‌یابی‌شدهٔ) fragment که برای `lightDir` و `viewDir` استفاده می‌شود.
- یک بردار **رنگ** diffuse از نوع RGB که با نام **<bdi>albedo</bdi>** هم شناخته می‌شود.
- یک بردار **normal** سه‌بعدی برای تعیین شیب سطح.
- یک مقدار float برای **شدت specular**.
- همهٔ بردارهای موقعیت و رنگ منابع نور.
- بردار موقعیت بازیکن یا بیننده.

با این متغیرهای (به‌ازای هر fragment) در اختیار، می‌توانیم نورپردازی (Blinn-)Phong آشنای خودمان را محاسبه کنیم. موقعیت‌ها و رنگ‌های منابع نور و موقعیت دید بازیکن را می‌توان با متغیرهای uniform پیکربندی کرد، اما بقیهٔ متغیرها همگی مخصوص هر fragment هستند. اگر بتوانیم به‌نحوی دقیقاً همین داده‌ها را به lighting pass نهایی deferred برسانیم، می‌توانیم همان افکت‌های نورپردازی را محاسبه کنیم، با اینکه fragmentهای یک quad دوبعدی را رندر می‌کنیم.

در OpenGL هیچ محدودیتی برای آنچه می‌توانیم در یک texture ذخیره کنیم وجود ندارد، پس منطقی است که همهٔ داده‌های هر fragment را در یک یا چند texture پرکنندهٔ صفحه در G-buffer ذخیره کنیم و بعداً در lighting pass از آن‌ها استفاده کنیم. چون textureهای G-buffer هم‌اندازهٔ quad دوبعدی lighting pass خواهند بود، دقیقاً همان داده‌های fragment را که در forward rendering می‌داشتیم به دست می‌آوریم، ولی این بار در lighting pass؛ یک نگاشت یک‌به‌یک وجود دارد.

به‌صورت شبه‌کد، کل فرایند چیزی شبیه این خواهد بود:

```csharp
while (...) // render loop
{
    // 1. geometry pass: render all geometric/color data to g-buffer 
    GL.BindFramebuffer(FramebufferTarget.Framebuffer, gBuffer);
    GL.ClearColor(0.0f, 0.0f, 0.0f, 1.0f); // keep it black so it doesn't leak into g-buffer
    GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
    gBufferShader.Use();
    foreach (Object obj in Objects)
    {
        ConfigureShaderTransformsAndUniforms();
        obj.Draw();
    }  
    // 2. lighting pass: use g-buffer to calculate the scene's lighting
    GlControl.BindScreenFramebuffer(); // در GLFW: glBindFramebuffer(GL_FRAMEBUFFER, 0)
    lightingPassShader.Use();
    BindAllGBufferTextures();
    SetLightingUniforms();
    RenderQuad();
}
```

داده‌ای که از هر fragment باید ذخیره کنیم یک بردار **موقعیت**، یک بردار **normal**، یک بردار **رنگ** و یک مقدار **شدت specular** است. در geometry pass باید همهٔ اشیای صحنه را رندر کنیم و این مؤلفه‌های داده را در G-buffer ذخیره کنیم. می‌توانیم دوباره از **multiple render targets** برای رندر در چند color buffer در یک render pass واحد استفاده کنیم؛ این موضوع به‌اختصار در فصل [Bloom](https://learnopengl.com/Advanced-Lighting/Bloom) بحث شد.

برای geometry pass باید یک framebuffer object با نام `gBuffer` را مقداردهی اولیه کنیم که چند color buffer و یک renderbuffer object عمق به آن وصل است. برای texture موقعیت و normal ترجیحاً از یک texture با دقت بالا (۱۶ یا ۳۲ بیت ممیز شناور برای هر مؤلفه) استفاده می‌کنیم. برای مقادیر albedo و specular دقت پیش‌فرض texture (۸ بیت برای هر مؤلفه) کافی است. توجه کنید که `GL_RGBA16F` را به‌جای `GL_RGB16F` به کار می‌بریم، چون GPUها به‌خاطر byte alignment عموماً فرمت‌های ۴ مؤلفه‌ای را بر فرمت‌های ۳ مؤلفه‌ای ترجیح می‌دهند؛ در غیر این صورت برخی درایورها ممکن است framebuffer را کامل نکنند.

```csharp
int gBuffer = GL.GenFramebuffer();
GL.BindFramebuffer(FramebufferTarget.Framebuffer, gBuffer);
int gPosition, gNormal, gAlbedoSpec;
  
// - position color buffer
gPosition = GL.GenTexture();
GL.BindTexture(TextureTarget.Texture2D, gPosition);
GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba16f, ScreenWidth, ScreenHeight, 0, PixelFormat.Rgba, PixelType.Float, IntPtr.Zero);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, TextureTarget.Texture2D, gPosition, 0);
  
// - normal color buffer
gNormal = GL.GenTexture();
GL.BindTexture(TextureTarget.Texture2D, gNormal);
GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba16f, ScreenWidth, ScreenHeight, 0, PixelFormat.Rgba, PixelType.Float, IntPtr.Zero);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment1, TextureTarget.Texture2D, gNormal, 0);
  
// - color + specular color buffer
gAlbedoSpec = GL.GenTexture();
GL.BindTexture(TextureTarget.Texture2D, gAlbedoSpec);
GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba, ScreenWidth, ScreenHeight, 0, PixelFormat.Rgba, PixelType.UnsignedByte, IntPtr.Zero);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment2, TextureTarget.Texture2D, gAlbedoSpec, 0);
  
// - tell OpenGL which color attachments we'll use (of this framebuffer) for rendering 
DrawBuffersEnum[] attachments = [DrawBuffersEnum.ColorAttachment0, DrawBuffersEnum.ColorAttachment1, DrawBuffersEnum.ColorAttachment2];
GL.DrawBuffers(3, attachments);
  
// then also add render buffer object as depth buffer and check for completeness.
[...]
```

چون از multiple render targets استفاده می‌کنیم، باید با `glDrawBuffers` صریحاً به OpenGL بگوییم می‌خواهیم در کدام یک از color bufferهای مرتبط با `GBuffer` رندر کنیم. نکتهٔ جالب دیگر این است که داده‌های رنگ و شدت specular را در یک texture واحد `RGBA` ترکیب می‌کنیم؛ این کار باعث می‌شود نیازی به تعریف یک texture color buffer اضافه نباشد. هرچه pipeline مربوط به deferred shading شما پیچیده‌تر شود و داده‌های بیشتری لازم داشته باشد، خیلی زود راه‌های جدیدی برای ترکیب داده‌ها در textureهای جداگانه پیدا خواهید کرد.

:::translator-note
در متن اصلی نام متغیر texture سوم در تعریف `unsigned int gPosition, gNormal, gColorSpec;` به‌صورت `gColorSpec` آمده، اما در بقیهٔ کد از `gAlbedoSpec` استفاده می‌شود (یک ناهماهنگی در منبع). در نسخهٔ C# همه‌جا `gAlbedoSpec` نوشته شده است. اندازهٔ `ScreenWidth`/`ScreenHeight` در نمونهٔ کامل اندازهٔ پیکسلی control است.
:::

سپس باید در G-buffer رندر کنیم. با فرض اینکه هر شیء یک texture از نوع diffuse، normal و specular دارد، برای رندر در G-buffer از fragment shaderای شبیه این استفاده می‌کنیم:

```glsl
#version 330 core
layout (location = 0) out vec3 gPosition;
layout (location = 1) out vec3 gNormal;
layout (location = 2) out vec4 gAlbedoSpec;

in vec2 TexCoords;
in vec3 FragPos;
in vec3 Normal;

uniform sampler2D texture_diffuse1;
uniform sampler2D texture_specular1;

void main()
{    
    // store the fragment position vector in the first gbuffer texture
    gPosition = FragPos;
    // also store the per-fragment normals into the gbuffer
    gNormal = normalize(Normal);
    // and the diffuse per-fragment color
    gAlbedoSpec.rgb = texture(texture_diffuse1, TexCoords).rgb;
    // store specular intensity in gAlbedoSpec's alpha component
    gAlbedoSpec.a = texture(texture_specular1, TexCoords).r;
}
```

چون از multiple render targets استفاده می‌کنیم، layout specifier به OpenGL می‌گوید در کدام color buffer از framebuffer فعال رندر کنیم. توجه کنید که شدت specular را در یک color buffer texture جداگانه ذخیره نمی‌کنیم، چون می‌توانیم مقدار float تکی آن را در مؤلفهٔ alpha یکی از textureهای color buffer دیگر ذخیره کنیم.

:::warning
به یاد داشته باشید که در محاسبات نورپردازی بسیار مهم است که همهٔ متغیرهای مرتبط در یک فضای مختصات یکسان نگه داشته شوند. در اینجا همهٔ متغیرها را در world-space ذخیره (و محاسبه) می‌کنیم.
:::

اگر حالا مجموعهٔ بزرگی از اشیای backpack را در framebuffer `gBuffer` رندر کنیم و محتوای آن را با تصویر کردن color bufferها یکی‌یکی روی یک quad پرکنندهٔ صفحه نمایش دهیم، چیزی شبیه این می‌بینیم:

![تصویر یک G-Buffer در OpenGL با چند backpack](assets/advanced-lighting/deferred_g_buffer.png)

سعی کنید تجسم کنید که بردارهای موقعیت و normal در world-space واقعاً درست هستند. برای مثال، normalهایی که به راست اشاره می‌کنند به رنگ قرمز نزدیک‌ترند، و همین‌طور بردارهای موقعیتی که از مبدأ صحنه به سمت راست اشاره می‌کنند. به‌محض اینکه از محتوای G-buffer راضی شدید، وقت آن است که به گام بعدی برویم: lighting pass.

## The deferred lighting pass (lighting pass در deferred)

با مجموعهٔ بزرگی از داده‌های fragment در G-Buffer می‌توانیم رنگ‌های نورپردازی‌شدهٔ نهایی صحنه را کاملاً محاسبه کنیم. این کار را با پیمایش پیکسل به پیکسل روی هر یک از textureهای G-Buffer و استفاده از محتوای آن‌ها به‌عنوان ورودی الگوریتم‌های نورپردازی انجام می‌دهیم. چون مقادیر texture G-buffer همگی نمایندهٔ مقادیر نهایی تبدیل‌شدهٔ fragment هستند، عملیات پرهزینهٔ نورپردازی را فقط یک‌بار برای هر پیکسل انجام می‌دهیم. این به‌ویژه در صحنه‌های پیچیده مفید است، جایی که در forward rendering به‌راحتی چند بار فراخوانی گران fragment shader در هر پیکسل خواهیم داشت.

برای lighting pass یک quad دوبعدی پرکنندهٔ صفحه را رندر می‌کنیم (کمی شبیه یک افکت post-processing) و یک fragment shader نورپردازی پرهزینه را روی هر پیکسل اجرا می‌کنیم:

```csharp
GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
GL.ActiveTexture(TextureUnit.Texture0);
GL.BindTexture(TextureTarget.Texture2D, gPosition);
GL.ActiveTexture(TextureUnit.Texture1);
GL.BindTexture(TextureTarget.Texture2D, gNormal);
GL.ActiveTexture(TextureUnit.Texture2);
GL.BindTexture(TextureTarget.Texture2D, gAlbedoSpec);
// also send light relevant uniforms
shaderLightingPass.Use();
SendAllLightUniformsToShader(shaderLightingPass);
shaderLightingPass.SetVector3("viewPos", camera.Position);
RenderQuad();
```

پیش از رندر همهٔ textureهای مرتبط G-buffer را bind می‌کنیم و متغیرهای uniform مرتبط با نورپردازی را هم به shader می‌فرستیم.

fragment shader مربوط به lighting pass تا حد زیادی شبیه shaderهای فصل نورپردازی است که تا اینجا استفاده کرده‌ایم. چیز جدید، روش به دست آوردن متغیرهای ورودی نورپردازی است که حالا مستقیماً از G-buffer نمونه‌برداری می‌کنیم:

```glsl
#version 330 core
out vec4 FragColor;
  
in vec2 TexCoords;

uniform sampler2D gPosition;
uniform sampler2D gNormal;
uniform sampler2D gAlbedoSpec;

struct Light {
    vec3 Position;
    vec3 Color;
};
const int NR_LIGHTS = 32;
uniform Light lights[NR_LIGHTS];
uniform vec3 viewPos;

void main()
{             
    // retrieve data from G-buffer
    vec3 FragPos = texture(gPosition, TexCoords).rgb;
    vec3 Normal = texture(gNormal, TexCoords).rgb;
    vec3 Albedo = texture(gAlbedoSpec, TexCoords).rgb;
    float Specular = texture(gAlbedoSpec, TexCoords).a;
    
    // then calculate lighting as usual
    vec3 lighting = Albedo * 0.1; // hard-coded ambient component
    vec3 viewDir = normalize(viewPos - FragPos);
    for(int i = 0; i < NR_LIGHTS; ++i)
    {
        // diffuse
        vec3 lightDir = normalize(lights[i].Position - FragPos);
        vec3 diffuse = max(dot(Normal, lightDir), 0.0) * Albedo * lights[i].Color;
        lighting += diffuse;
    }
    
    FragColor = vec4(lighting, 1.0);
}
```

shader مربوط به lighting pass ۳ texture از نوع uniform می‌پذیرد که G-buffer را نمایندگی می‌کنند و همهٔ داده‌هایی را که در geometry pass ذخیره کرده‌ایم نگه می‌دارند. اگر با مختصات texture مربوط به fragment فعلی از این‌ها نمونه‌برداری کنیم، دقیقاً همان مقادیر fragmentی را به دست می‌آوریم که اگر هندسه را مستقیماً رندر می‌کردیم می‌داشتیم. توجه کنید که هم رنگ `Albedo` و هم شدت `Specular` را از texture واحد `gAlbedoSpec` می‌گیریم.

چون حالا متغیرهای هر fragment (و متغیرهای uniform مرتبط) لازم برای محاسبهٔ نورپردازی Blinn-Phong را داریم، لازم نیست هیچ تغییری در کد نورپردازی بدهیم. تنها چیزی که در deferred shading عوض می‌کنیم روش به دست آوردن متغیرهای ورودی نورپردازی است.

اجرای یک دموی ساده با مجموعاً `32` نور کوچک چیزی شبیه این است:

![نمونه‌ای از Deferred Shading در OpenGL](assets/advanced-lighting/deferred_shading.png)

یکی از ضررهای deferred shading این است که انجام [blending](https://learnopengl.com/Advanced-OpenGL/Blending) ممکن نیست، چون همهٔ مقادیر G-buffer از fragmentهای تکی هستند، در حالی که blending روی ترکیب چند fragment عمل می‌کند. ضرر دیگر این است که deferred shading شما را مجبور می‌کند برای بیشتر نورپردازی صحنه از یک الگوریتم نورپردازی یکسان استفاده کنید؛ با گنجاندن داده‌های مخصوص‌تر مربوط به material در G-buffer می‌توانید این را تا حدی تخفیف دهید.

برای غلبه بر این ضررها (به‌ویژه blending) اغلب renderer را به دو بخش تقسیم می‌کنیم: یک بخش deferred rendering و بخش دیگر یک forward rendering که مخصوص blending یا افکت‌های ویژهٔ shader است که برای pipeline مربوط به deferred rendering مناسب نیستند. برای نشان دادن اینکه این کار چگونه انجام می‌شود، منابع نور را به‌صورت مکعب‌های کوچک با forward renderer رندر می‌کنیم، چون مکعب‌های نور به یک shader مخصوص نیاز دارند (که فقط یک رنگ نور را خروجی می‌دهد).

## Combining deferred rendering with forward rendering (ترکیب deferred rendering با forward rendering)

فرض کنید می‌خواهیم هر یک از منابع نور را به‌صورت یک مکعب سه‌بعدی رندر کنیم که در موقعیت منبع نور قرار دارد و رنگ نور را ساطع می‌کند. اولین ایده‌ای که به ذهن می‌رسد این است که در پایان pipeline مربوط به deferred shading، همهٔ منابع نور را با forward rendering روی quad نورپردازی deferred رندر کنیم. یعنی در اصل مکعب‌ها را مثل همیشه رندر کنیم، اما فقط پس از اینکه عملیات deferred rendering تمام شد. در کد چیزی شبیه این می‌شود:

```csharp
// deferred lighting pass
[...]
RenderQuad();
  
// now render all light cubes with forward rendering as we'd normally do
shaderLightBox.Use();
shaderLightBox.SetMatrix4("projection", projection);
shaderLightBox.SetMatrix4("view", view);
for (int i = 0; i < lightPositions.Count; i++)
{
    model = Matrix4.CreateScale(0.25f) * Matrix4.CreateTranslation(lightPositions[i]);
    shaderLightBox.SetMatrix4("model", model);
    shaderLightBox.SetVector3("lightColor", lightColors[i]);
    RenderCube();
}
```

با این حال، این مکعب‌های رندرشده هیچ‌یک از اطلاعات عمق هندسهٔ ذخیره‌شدهٔ deferred renderer را در نظر نمی‌گیرند و در نتیجه همیشه روی اشیای قبلاً رندرشده رندر می‌شوند؛ این نتیجه‌ای نیست که دنبالش بودیم.

![تصویر deferred rendering همراه با forward rendering که در آن داده‌های depth buffer کپی نشده‌اند و نورها در OpenGL روی همهٔ هندسه رندر می‌شوند](assets/advanced-lighting/deferred_lights_no_depth.png)

کاری که باید بکنیم این است که ابتدا اطلاعات عمق ذخیره‌شده در geometry pass را به depth buffer مربوط به framebuffer پیش‌فرض کپی کنیم و فقط پس از آن مکعب‌های نور را رندر کنیم. به این ترتیب fragmentهای مکعب‌های نور فقط وقتی رندر می‌شوند که روی هندسهٔ قبلاً رندرشده قرار داشته باشند.

می‌توانیم محتوای یک framebuffer را با کمک `glBlitFramebuffer` در محتوای framebuffer دیگری کپی کنیم؛ تابعی که در فصل [anti-aliasing](https://learnopengl.com/Advanced-OpenGL/Anti-Aliasing) هم برای resolve کردن framebufferهای multisampled به کار بردیم. تابع `glBlitFramebuffer` اجازه می‌دهد ناحیه‌ای تعریف‌شده توسط کاربر از یک framebuffer را در ناحیه‌ای تعریف‌شده توسط کاربر از framebuffer دیگر کپی کنیم.

عمق همهٔ اشیای رندرشده در geometry pass مربوط به deferred را در FBO با نام `gBuffer` ذخیره کرده‌ایم. اگر محتوای depth buffer آن را در depth buffer مربوط به framebuffer پیش‌فرض کپی کنیم، مکعب‌های نور طوری رندر می‌شوند که انگار همهٔ هندسهٔ صحنه با forward rendering رندر شده است. همان‌طور که در فصل anti-aliasing به‌اختصار توضیح داده شد، باید یک framebuffer را به‌عنوان read framebuffer و به‌طور مشابه یک framebuffer را به‌عنوان write framebuffer مشخص کنیم:

```csharp
GL.BindFramebuffer(FramebufferTarget.ReadFramebuffer, gBuffer);
GL.BindFramebuffer(FramebufferTarget.DrawFramebuffer, GlControl.Framebuffer); // write to default framebuffer (در GLFW: 0)
GL.BlitFramebuffer(
  0, 0, ScreenWidth, ScreenHeight, 0, 0, ScreenWidth, ScreenHeight, ClearBufferMask.DepthBufferBit, BlitFramebufferFilter.Nearest
);
GlControl.BindScreenFramebuffer();
// now render light cubes as before
[...]
```

اینجا کل محتوای depth buffer مربوط به read framebuffer را در depth buffer مربوط به framebuffer پیش‌فرض کپی می‌کنیم؛ این کار را به‌طور مشابه برای color bufferها و stencil bufferها هم می‌توان انجام داد. اگر حالا مکعب‌های نور را رندر کنیم، مکعب‌ها واقعاً درست روی هندسهٔ صحنه رندر می‌شوند:

![تصویر deferred rendering همراه با forward rendering که در آن داده‌های depth buffer کپی شده‌اند و نورها در OpenGL به‌درستی همراه با همهٔ هندسه رندر می‌شوند](assets/advanced-lighting/deferred_lights_depth.png)

سورس‌کد کامل دمو را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/8.1.deferred_shading/deferred_shading.cpp) پیدا کنید.

با این رویکرد می‌توانیم به‌راحتی deferred shading را با forward shading ترکیب کنیم. این عالی است، چون حالا همچنان می‌توانیم blending را اعمال کنیم و اشیایی را که به افکت‌های ویژهٔ shader نیاز دارند رندر کنیم؛ کاری که در یک زمینهٔ deferred rendering خالص ممکن نیست.

:::translator-note
**Blit عمق در GLWpfControl:** در نمونهٔ C# مقصد blit فریم‌بافر خود control است (`GlControl.Framebuffer`)، نه `0`. چون blit عمق به یکسان بودن فرمت داخلی depth در دو طرف حساس است (کامنت کد اصلی هم همین هشدار را می‌دهد)، renderbuffer عمق `gBuffer` با `Depth24Stencil8` ساخته شده است، همان فرمتی که framebuffer خود control دارد (طبق سورس GLWpfControl). اینکه روی کارت گرافیک شما بدون خطا کار کند اجرا نشده و تأیید‌نشده است.
:::

## A larger number of lights (تعداد بیشتری نور)

چیزی که از deferred rendering اغلب تعریف می‌شود توانایی آن در رندر تعداد عظیمی منبع نور بدون هزینهٔ سنگین کارایی است. Deferred rendering به‌تنهایی اجازهٔ تعداد خیلی زیادی منبع نور را نمی‌دهد، چون هنوز باید مؤلفهٔ نورپردازی هر fragment را برای هر یک از منابع نور صحنه محاسبه کنیم. چیزی که تعداد زیاد منابع نور را ممکن می‌کند یک بهینه‌سازی بسیار جالب است که می‌توانیم روی pipeline مربوط به deferred rendering اعمال کنیم: **<bdi>light volumes</bdi>**.

معمولاً وقتی در یک صحنهٔ بزرگ نورپردازی‌شده یک fragment را رندر می‌کنیم، سهم **هر** منبع نور صحنه را بدون توجه به فاصله‌اش تا fragment محاسبه می‌کنیم. بخش بزرگی از این منابع نور هرگز به fragment نمی‌رسند، پس چرا این همه محاسبهٔ نورپردازی را هدر بدهیم؟

ایدهٔ پشت light volumeها این است که شعاع یا حجم یک منبع نور، یعنی ناحیه‌ای را که نور آن می‌تواند به fragmentها برسد، محاسبه کنیم. چون بیشتر منابع نور از نوعی attenuation استفاده می‌کنند، می‌توانیم از آن برای محاسبهٔ بیشینه فاصله یا شعاعی که نورشان می‌تواند برسد بهره ببریم. آن‌گاه محاسبات نورپردازی پرهزینه را فقط وقتی انجام می‌دهیم که یک fragment درون یک یا چند تا از این light volumeها باشد. این می‌تواند مقدار قابل‌توجهی محاسبه صرفه‌جویی کند، چون اکنون نورپردازی را فقط جایی که لازم است محاسبه می‌کنیم.

ترفند این رویکرد بیشتر در این است که اندازه یا شعاع light volume یک منبع نور را به دست بیاوریم.

### Calculating a light's volume or radius (محاسبهٔ حجم یا شعاع یک نور)

برای به دست آوردن شعاع حجم یک نور باید معادلهٔ attenuation را برای وقتی که سهم نور آن `0.0` می‌شود حل کنیم. برای تابع attenuation از تابعی استفاده می‌کنیم که در فصل [light casters](https://learnopengl.com/Lighting/Light-casters) معرفی شد:

$$F_{light} = \frac{I}{K_c + K_l * d + K_q * d^2}$$

چیزی که می‌خواهیم این است که این معادله را برای وقتی که $F_{light}$ برابر `0.0` است حل کنیم. با این حال، این معادله هرگز دقیقاً به مقدار `0.0` نمی‌رسد، پس جوابی وجود نخواهد داشت. اما می‌توانیم معادله را برای `0.0` حل نکنیم و آن را برای یک مقدار روشنایی حل کنیم که نزدیک به `0.0` است، ولی هنوز تاریک دیده می‌شود. مقدار روشنایی $5/256$ برای صحنهٔ دموی این فصل قابل‌قبول است؛ بر ۲۵۶ تقسیم شده چون framebuffer پیش‌فرض ۸ بیتی فقط همین تعداد شدت برای هر مؤلفه می‌تواند نمایش دهد.

:::note
تابع attenuationی که استفاده می‌شود در بازهٔ قابل‌مشاهده‌اش بیشتر تاریک است. اگر آن را به روشنایی تاریک‌تر از $5/256$ محدود کنیم، light volume بیش از حد بزرگ می‌شود و در نتیجه کارایی کمتری دارد. تا زمانی که کاربر نتواند قطع ناگهانی یک منبع نور را در مرزهای حجمش ببیند، مشکلی نداریم. البته این همیشه به نوع صحنه بستگی دارد؛ آستانهٔ روشنایی بالاتر light volumeهای کوچک‌تر و در نتیجه کارایی بهتری می‌دهد، اما می‌تواند artifactهای قابل‌توجهی ایجاد کند که در آن‌ها نورپردازی در مرزهای حجم شکسته به‌نظر می‌رسد.
:::

معادلهٔ attenuationای که باید حل کنیم به این شکل در می‌آید:

$$\frac{5}{256} = \frac{I_{max}}{Attenuation}$$

اینجا $I_{max}$ روشن‌ترین مؤلفهٔ رنگ منبع نور است. از روشن‌ترین مؤلفهٔ رنگ یک منبع نور استفاده می‌کنیم، چون حل معادله برای بیشینهٔ شدت روشنایی یک نور بهترین بازتاب‌دهندهٔ شعاع ایدهآل light volume است.

از اینجا به بعد حل معادله را ادامه می‌دهیم:

$$\frac{5}{256} * Attenuation = I_{max}$$
$$5 * Attenuation = I_{max} * 256$$
$$Attenuation = I_{max} * \frac{256}{5}$$
$$K_c + K_l * d + K_q * d^2 = I_{max} * \frac{256}{5}$$
$$K_q * d^2 + K_l * d + K_c - I_{max} * \frac{256}{5} = 0$$

معادلهٔ آخر معادله‌ای به شکل $ax^2 + bx + c = 0$ است که می‌توانیم آن را با فرمول معادلهٔ درجه‌دوم حل کنیم:

$$x = \frac{-K_l + \sqrt{K_l^2 - 4 * K_q * (K_c - I_{max} * \frac{256}{5})}}{2 * K_q}$$

این یک معادلهٔ کلی به ما می‌دهد که اجازه می‌دهد $x$ یعنی شعاع light volume را برای منبع نور با داشتن پارامترهای constant، linear و quadratic محاسبه کنیم:

```csharp
float constant  = 1.0f; 
float linear    = 0.7f;
float quadratic = 1.8f;
float lightMax  = MathF.Max(MathF.Max(lightColor.X, lightColor.Y), lightColor.Z);
float radius    = 
  (-linear +  MathF.Sqrt(linear * linear - 4 * quadratic * (constant - (256.0f / 5.0f) * lightMax))) 
  / (2 * quadratic);
```

این شعاع را برای هر منبع نور صحنه محاسبه می‌کنیم و از آن استفاده می‌کنیم تا نورپردازی آن منبع نور فقط وقتی محاسبه شود که یک fragment درون حجم آن منبع نور باشد. در زیر fragment shader به‌روزشدهٔ lighting pass آمده که light volumeهای محاسبه‌شده را در نظر می‌گیرد. توجه کنید که این رویکرد صرفاً برای اهداف آموزشی انجام شده و در عمل کاربردی نیست، همان‌طور که به‌زودی بحث می‌کنیم:

```glsl
struct Light {
    [...]
    float Radius;
}; 
  
void main()
{
    [...]
    for(int i = 0; i < NR_LIGHTS; ++i)
    {
        // calculate distance between light source and current fragment
        float distance = length(lights[i].Position - FragPos);
        if(distance < lights[i].Radius)
        {
            // do expensive lighting
            [...]
        }
    }   
}
```

نتایج دقیقاً مثل قبل است، اما این بار هر نور فقط برای منابع نوری که fragment درون حجمشان قرار دارد نورپردازی را محاسبه می‌کند.

سورس‌کد نهایی دمو را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/8.2.deferred_shading_volumes/deferred_shading_volumes.cpp) پیدا کنید.

### How we really use light volumes (در عمل چگونه از light volumeها استفاده می‌کنیم)

fragment shaderای که در بالا نشان داده شد در عمل واقعاً کار نمی‌کند و فقط نشان می‌دهد چگونه می‌توانیم *تا حدی* از حجم یک نور برای کاهش محاسبات نورپردازی استفاده کنیم. واقعیت این است که GPU و GLSL شما در بهینه‌سازی حلقه‌ها و شاخه‌ها خیلی ضعیف هستند. دلیلش این است که اجرای shader روی GPU بسیار موازی است و بیشتر معماری‌ها این الزام را دارند که برای مجموعهٔ بزرگی از threadها دقیقاً همان کد shader اجرا شود تا کارآمد باشد. این اغلب به این معنی است که shaderای اجرا می‌شود که **همهٔ** شاخه‌های یک دستور `if` را اجرا می‌کند تا اجرای shader برای آن گروه از threadها یکسان باشد؛ و این بهینه‌سازی *بررسی شعاع* قبلی ما را کاملاً بی‌فایده می‌کند؛ هنوز نورپردازی را برای همهٔ منابع نور محاسبه می‌کنیم!

رویکرد مناسب برای استفاده از light volumeها این است که کره‌های واقعی را رندر کنیم که با شعاع light volume مقیاس شده‌اند. مرکز این کره‌ها در موقعیت منبع نور قرار می‌گیرد و چون با شعاع light volume مقیاس شده‌اند، کره دقیقاً حجم قابل‌مشاهدهٔ نور را در بر می‌گیرد. اینجاست که ترفند وارد می‌شود: از shader نورپردازی deferred برای رندر کردن کره‌ها استفاده می‌کنیم. چون یک کرهٔ رندرشده فراخوانی‌های fragment shaderی تولید می‌کند که دقیقاً با پیکسل‌هایی که منبع نور روی آن‌ها اثر دارد منطبق هستند، فقط پیکسل‌های مرتبط را رندر می‌کنیم و بقیهٔ پیکسل‌ها را نادیده می‌گیریم. تصویر زیر این را نشان می‌دهد:

![تصویر یک light volume که با fragment shader مربوط به deferred در OpenGL رندر شده است](assets/advanced-lighting/deferred_light_volume_rendered.png)

این کار برای هر منبع نور صحنه انجام می‌شود و fragmentهای حاصل به‌صورت جمعی (additive) با هم blend می‌شوند. نتیجه دقیقاً همان صحنهٔ قبلی است، اما این بار برای هر منبع نور فقط fragmentهای مرتبط رندر می‌شوند. این در عمل محاسبات را از `nr_objects * nr_lights` به `nr_objects + nr_lights` کاهش می‌دهد، که آن را در صحنه‌هایی با تعداد زیاد نور فوق‌العاده کارآمد می‌کند. همین رویکرد است که deferred rendering را برای رندر تعداد زیاد نور چنین مناسب می‌کند.

با این رویکرد هنوز یک مشکل هست: باید face culling فعال باشد (وگرنه اثر یک نور را دو بار رندر می‌کنیم) و وقتی فعال است ممکن است کاربر وارد حجم یک منبع نور شود و پس از آن حجم دیگر رندر نشود (به‌خاطر back-face culling) و تأثیر آن منبع نور حذف شود؛ می‌توانیم این را با رندر کردن فقط وجه‌های پشتی کره‌ها حل کنیم.

رندر light volumeها هزینهٔ کارایی خودش را دارد، و با اینکه برای رندر تعداد زیاد نور عموماً بسیار سریع‌تر از deferred shading عادی است، هنوز جا برای بهینه‌سازی بیشتر هست. دو افزونهٔ محبوب (و کارآمدتر) دیگر روی deferred shading وجود دارد به نام‌های **<bdi>deferred lighting</bdi>** و **<bdi>tile-based deferred shading</bdi>**. این‌ها در رندر تعداد زیاد نور باز هم کارآمدترند و MSAA نسبتاً کارآمد را هم ممکن می‌کنند.

## Deferred rendering vs forward rendering (مقایسهٔ deferred rendering با forward rendering)

deferred shading به‌تنهایی (بدون light volumeها) یک بهینه‌سازی خوب است، چون هر پیکسل فقط یک fragment shader را اجرا می‌کند، در مقایسه با forward rendering که در آن اغلب fragment shader را چند بار برای هر پیکسل اجرا می‌کنیم. با این حال deferred rendering چند ضرر دارد: سربار حافظهٔ زیاد، نبود MSAA، و اینکه blending همچنان باید با forward rendering انجام شود.

وقتی صحنهٔ کوچکی دارید و نور زیادی ندارید، deferred rendering لزوماً سریع‌تر نیست و گاهی حتی کندتر هم هست، چون سربار آن بر مزایای deferred rendering می‌چربد. در صحنه‌های پیچیده‌تر، deferred rendering خیلی زود به یک بهینه‌سازی مهم تبدیل می‌شود؛ به‌ویژه با افزونه‌های بهینه‌سازی پیشرفته‌تر. علاوه بر این، برخی افکت‌های رندر (به‌ویژه افکت‌های post-processing) در یک pipeline مربوط به deferred ارزان‌تر می‌شوند، چون بسیاری از ورودی‌های صحنه از قبل از G-buffer در دسترس هستند.

به‌عنوان نکتهٔ پایانی می‌خواهم اشاره کنم که اساساً همهٔ افکت‌هایی که با forward rendering قابل دستیابی‌اند، در یک زمینهٔ deferred rendering هم قابل پیاده‌سازی‌اند؛ این اغلب فقط به یک گام ترجمهٔ کوچک نیاز دارد. برای مثال، اگر بخواهیم در یک deferred renderer از normal mapping استفاده کنیم، shaderهای geometry pass را تغییر می‌دهیم تا به‌جای normal سطح، یک normal در world-space را که از normal map استخراج شده (با استفاده از ماتریس TBN) خروجی دهند؛ محاسبات نورپردازی در lighting pass اصلاً نیاز به تغییر ندارند. و اگر بخواهید parallax mapping کار کند، می‌خواهید ابتدا در geometry pass مختصات texture را جابه‌جا کنید و بعد از textureهای diffuse، specular و normal شیء نمونه‌برداری کنید. به‌محض اینکه ایدهٔ پشت deferred rendering را بفهمید، خلاق شدن چندان دشوار نیست.

## Additional resources (منابع بیشتر)

- [Tutorial 35: Deferred Shading - Part 1](http://ogldev.atspace.co.uk/www/tutorial35/tutorial35.html): یک آموزش سه‌قسمتی deferred shading از OGLDev.
- [Deferred Rendering for Current and Future Rendering Pipelines](https://software.intel.com/sites/default/files/m/d/4/1/d/8/lauritzen_deferred_shading_siggraph_2010.pdf): اسلایدهایی از Andrew Lauritzen که tile-based deferred shading و deferred lighting را در سطح بالا بحث می‌کنند.

:::translator-note
**نمونهٔ C# این فصل:** `samples/40-deferred-shading` (ترکیب `8.1.deferred_shading` و `8.2.deferred_shading_volumes` از مخزن رسمی؛ shaderها و داده‌های مکعب از مخزن گرفته شده‌اند و داده‌های مکعب عددی با نمونهٔ 38 مقایسه شد). ۹ مدل backpack در یک شبکهٔ ۳×۳ و ۳۲ نور کوچک رندر می‌شوند. کلید `V` بین shader نورپردازی ساده (`8.1`، همهٔ نورها برای همهٔ پیکسل‌ها) و shader با بررسی شعاع (`8.2`، همان نسخهٔ آموزشی که صفحه می‌گوید در عمل مزیتی ندارد) جابه‌جا می‌شود؛ `WASD` و ماوس (با کلیک) برای دوربین. مدل backpack همراه پروژه نیست (مثل نمونهٔ 19): `backpack.zip` را از `learnopengl.com/data/models/backpack.zip` در `samples/resources/models/backpack/` باز کنید؛ بدون آن، برنامه یک پیام می‌دهد و فقط نورهای مکعبی رندر می‌شوند. کلاس‌های `Model`/`Mesh` همان نسخهٔ Silk.NET.Assimp نمونه‌های 19 و 28 هستند.

- **فریم‌بافر ۰ نیست:** geometry pass در `gBuffer` رندر می‌شود؛ lighting pass و مکعب‌های نور در `GlControl.Framebuffer`. اندازهٔ G-buffer با اندازهٔ پیکسلی control هماهنگ می‌ماند و هنگام تغییر اندازه دوباره ساخته می‌شود.
- **عدد تصادفی:** برنامهٔ اصلی با `srand(13)` و `rand()` زبان C موقعیت و رنگ نورها را می‌سازد؛ نتیجهٔ آن وابسته به پیاده‌سازی است و در .NET قابل بازتولید نیست. نمونه از `new Random(13)` با همان فرمول‌ها استفاده می‌کند، پس چیدمان نورها با تصویر صفحه یکسان نیست.
- **ترتیب ضرب ماتریس‌ها:** `translate` سپس `scale` در GLM یعنی در OpenTK (بردار سطری) `scale * translation`.
- **اجرای واقعی:** کد نمونه فقط با یک کپی با `net10.0-windows` و SDK نسخهٔ 10 کامپایل شد؛ هرگز اجرا نشده است (نه رندر G-buffer، نه blit عمق، نه بارگذاری مدل). شکل `GL.BlitFramebuffer(…, ClearBufferMask, BlitFramebufferFilter)` با همین کامپایل تأیید شد.
:::

:::tabs
```csharp include=samples/40-deferred-shading/MainWindow.xaml.cs title="40-deferred-shading / MainWindow.xaml.cs"
```

```glsl include=samples/40-deferred-shading/shaders/g_buffer.vs title="shaders/g_buffer.vs"
```

```glsl include=samples/40-deferred-shading/shaders/g_buffer.fs title="shaders/g_buffer.fs"
```

```glsl include=samples/40-deferred-shading/shaders/deferred_shading.vs title="shaders/deferred_shading.vs"
```

```glsl include=samples/40-deferred-shading/shaders/deferred_shading.fs title="shaders/deferred_shading.fs (8.1)"
```

```glsl include=samples/40-deferred-shading/shaders/deferred_shading_volumes.fs title="shaders/deferred_shading_volumes.fs (8.2)"
```

```glsl include=samples/40-deferred-shading/shaders/deferred_light_box.vs title="shaders/deferred_light_box.vs"
```

```glsl include=samples/40-deferred-shading/shaders/deferred_light_box.fs title="shaders/deferred_light_box.fs"
```
:::
