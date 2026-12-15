---
id: Advanced-Lighting/Shadows/Shadow-Mapping
title: Shadow Mapping
titleFa: Shadow Mapping (نگاشت سایه)
---

سایه‌ها نتیجهٔ نبودن نور به‌خاطر مسدود شدن (occlusion) هستند. وقتی پرتوهای نور یک منبع نور به یک شیء نمی‌رسند چون شیء دیگری جلوی آن‌ها را گرفته، آن شیء در سایه است. سایه‌ها مقدار زیادی واقع‌گرایی به صحنهٔ نورپردازی‌شده اضافه می‌کنند و درک روابط فضایی بین اشیا را برای بیننده آسان‌تر می‌کنند. آن‌ها حس عمق بیشتری به صحنه و اشیا می‌دهند. برای مثال، تصویر زیر را ببینید که یک صحنه را با سایه و بدون سایه نشان می‌دهد:

![مقایسهٔ سایه‌ها در یک صحنه، با و بدون آن‌ها، در OpenGL](assets/advanced-lighting/shadow_mapping_with_without.png)

می‌بینید که با وجود سایه‌ها ارتباط اشیا با یکدیگر بسیار آشکارتر می‌شود. مثلاً اینکه یکی از مکعب‌ها بالای بقیه شناور است فقط وقتی واقعاً قابل‌توجه می‌شود که سایه داشته باشیم.

با این حال پیاده‌سازی سایه‌ها کمی دشوار است، به‌ویژه چون در پژوهش‌های فعلی رندر بی‌درنگ (گرافیک rasterized) هنوز الگوریتم سایهٔ کاملی ساخته نشده است. چند تکنیک خوب برای تقریب سایه وجود دارد، اما همهٔ آن‌ها نقص‌ها و مزاحمت‌های کوچک خودشان را دارند که باید در نظر بگیریم.

یکی از تکنیک‌هایی که بیشتر بازی‌های ویدیویی استفاده می‌کنند و نتایج مناسبی می‌دهد و نسبتاً پیاده‌سازی‌اش آسان است **shadow mapping** است. فهمیدن shadow mapping چندان سخت نیست، هزینهٔ کارایی زیادی ندارد و به‌آسانی به الگوریتم‌های پیشرفته‌تر (مثل [Omnidirectional Shadow Maps](https://learnopengl.com/Advanced-Lighting/Shadows/Point-Shadows) و [Cascaded Shadow Maps](https://learnopengl.com/Guest-Articles/2021/CSM)) گسترش می‌یابد.

### Shadow mapping

ایدهٔ پشت shadow mapping بسیار ساده است: صحنه را از دید منبع نور رندر می‌کنیم و هر چیزی که از دید نور می‌بینیم روشن است و هر چیزی را که نمی‌توانیم ببینیم باید در سایه باشد. بخشی از کف را تصور کنید که یک جعبهٔ بزرگ بین آن و یک منبع نور قرار دارد. چون منبع نور هنگام نگاه کردن در جهت خودش این جعبه را می‌بیند و نه آن بخش از کف را، آن بخش مشخص از کف باید در سایه باشد.

![توضیح تصویری shadow mapping](assets/advanced-lighting/shadow_mapping_theory.png)

اینجا همهٔ خط‌های آبی نشان‌دهندهٔ fragmentهایی هستند که منبع نور می‌تواند ببیند. fragmentهای مسدودشده با خط‌های سیاه نشان داده شده‌اند: این‌ها به‌صورت سایه‌دار رندر می‌شوند. اگر یک خط یا **پرتو** (ray) از منبع نور به یک fragment روی جعبهٔ سمت راست‌ترین بکشیم، می‌بینیم پرتو ابتدا به ظرف شناور برخورد می‌کند و بعد به ظرف سمت راست‌ترین. در نتیجه fragment ظرف شناور روشن است و fragment ظرف سمت راست‌ترین روشن نیست و بنابراین در سایه است.

می‌خواهیم نقطه‌ای را روی پرتو که برای اولین بار به یک شیء برخورد می‌کند به دست آوریم و این *نزدیک‌ترین نقطه* را با نقاط دیگر روی این پرتو مقایسه کنیم. سپس یک آزمون ساده انجام می‌دهیم تا ببینیم موقعیت پرتو برای یک نقطهٔ آزمون از نزدیک‌ترین نقطه جلوتر روی پرتو است یا نه، و اگر بود آن نقطهٔ آزمون باید در سایه باشد. پیمایش هزاران پرتو نور احتمالی از چنین منبع نوری رویکردی بی‌نهایت ناکارآمد است و برای رندر بی‌درنگ مناسب نیست. می‌توانیم کاری مشابه انجام دهیم، اما بدون پرتاب پرتوهای نور. در عوض از چیزی استفاده می‌کنیم که کاملاً با آن آشنا هستیم: depth buffer.

شاید از فصل [depth testing](https://learnopengl.com/Advanced-OpenGL/Depth-testing) یادتان باشد که یک مقدار در depth buffer متناظر با عمق یک fragment است که از دید دوربین به بازهٔ [0,1] محدود شده است. چه می‌شد اگر صحنه را از دید نور رندر کنیم و مقادیر عمق حاصل را در یک texture ذخیره کنیم؟ به این ترتیب می‌توانیم نزدیک‌ترین مقادیر عمق را آن‌طور که از دید نور دیده می‌شوند نمونه‌برداری کنیم. به هر حال مقادیر عمق اولین fragment قابل‌مشاهده از دید نور را نشان می‌دهند. همهٔ این مقادیر عمق را در یک texture ذخیره می‌کنیم که آن را **depth map** یا **shadow map** می‌نامیم.

![فضاها / تبدیل‌های مختصاتی متفاوت برای shadow mapping](assets/advanced-lighting/shadow_mapping_theory_spaces.png)

تصویر سمت چپ یک منبع نور جهت‌دار (directional) را نشان می‌دهد (همهٔ پرتوهای نور موازی‌اند) که روی سطح زیر مکعب سایه می‌اندازد. با استفاده از مقادیر عمق ذخیره‌شده در depth map نزدیک‌ترین نقطه را پیدا می‌کنیم و از آن برای تعیین اینکه fragmentها در سایه‌اند یا نه استفاده می‌کنیم. depth map را با رندر صحنه (از دید نور) و با استفاده از یک ماتریس view و projection مخصوص آن منبع نور می‌سازیم. این ماتریس projection و view با هم یک تبدیل $T$ می‌سازند که هر موقعیت سه‌بعدی را به فضای مختصات (قابل‌مشاهدهٔ) نور تبدیل می‌کند.

:::note
یک نور جهت‌دار موقعیت ندارد چون به‌صورت بی‌نهایت دور مدل می‌شود. با این حال، برای shadow mapping لازم است صحنه را از دید یک نور رندر کنیم و بنابراین صحنه را از موقعیتی در جایی در امتداد خطوط جهت نور رندر می‌کنیم.
:::

در تصویر سمت راست همان نور جهت‌دار و بیننده را می‌بینیم. fragmentی را در نقطهٔ $\bar{\color{red}{P}}$ رندر می‌کنیم که باید تعیین کنیم در سایه است یا نه. برای این کار ابتدا نقطهٔ $\bar{\color{red}{P}}$ را با $T$ به فضای مختصات نور تبدیل می‌کنیم. چون نقطهٔ $\bar{\color{red}{P}}$ حالا همان‌طور که از دید نور دیده می‌شود است، مختصات `z` آن متناظر با عمق آن است که در این مثال `0.9` است. با استفاده از نقطهٔ $\bar{\color{red}{P}}$ همچنین می‌توانیم depth/shadow map را اندیس‌گذاری کنیم تا نزدیک‌ترین عمق قابل‌مشاهده از دید نور را به دست آوریم، که در نقطهٔ $\bar{\color{green}{C}}$ با عمق نمونه‌برداری‌شدهٔ `0.4` است. چون اندیس‌گذاری depth map عمقی کوچک‌تر از عمق در نقطهٔ $\bar{\color{red}{P}}$ برمی‌گرداند، نتیجه می‌گیریم نقطهٔ $\bar{\color{red}{P}}$ مسدود شده و در نتیجه در سایه است.

بنابراین shadow mapping از دو مرحله (pass) تشکیل می‌شود: ابتدا depth map را رندر می‌کنیم و در مرحلهٔ دوم صحنه را مثل همیشه رندر می‌کنیم و از depth map تولیدشده برای محاسبهٔ اینکه fragmentها در سایه‌اند یا نه استفاده می‌کنیم. ممکن است کمی پیچیده به نظر برسد، اما به‌محض اینکه گام‌به‌گام این تکنیک را مرور کنیم احتمالاً معنا پیدا می‌کند.

### depth map

مرحلهٔ اول از ما می‌خواهد یک depth map تولید کنیم. depth map همان depth texture است که از دید نور رندر شده و آن را برای آزمون سایه‌ها استفاده می‌کنیم. چون باید نتیجهٔ رندرشدهٔ یک صحنه را در یک texture ذخیره کنیم، دوباره به [framebufferها](https://learnopengl.com/Advanced-OpenGL/Framebuffers) نیاز داریم.

ابتدا یک framebuffer object برای رندر depth map می‌سازیم:

```csharp
int depthMapFbo = GL.GenFramebuffer();
```

سپس یک texture دوبعدی می‌سازیم که به‌عنوان depth buffer مربوط به framebuffer از آن استفاده می‌کنیم:

```csharp
const int ShadowWidth = 1024, ShadowHeight = 1024;

int depthMap = GL.GenTexture();
GL.BindTexture(TextureTarget.Texture2D, depthMap);
GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.DepthComponent, 
              ShadowWidth, ShadowHeight, 0, PixelFormat.DepthComponent, PixelType.Float, IntPtr.Zero);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.Repeat); 
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.Repeat);
```

ساخت depth map نباید خیلی پیچیده به نظر برسد. چون فقط به مقادیر عمق اهمیت می‌دهیم، فرمت texture را `GL_DEPTH_COMPONENT` مشخص می‌کنیم. همچنین عرض و ارتفاع texture را `1024` می‌گذاریم: این رزولوشن depth map است.

با depth textureی که ساخته شد می‌توانیم آن را به‌عنوان depth buffer مربوط به framebuffer وصل کنیم:

```csharp
GL.BindFramebuffer(FramebufferTarget.Framebuffer, depthMapFbo);
GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthAttachment, TextureTarget.Texture2D, depthMap, 0);
GL.DrawBuffer(DrawBufferMode.None);
GL.ReadBuffer(ReadBufferMode.None);
GL.BindFramebuffer(FramebufferTarget.Framebuffer, GlControl.Framebuffer); // در GLFW این 0 است
```

هنگام رندر صحنه از دید نور فقط به اطلاعات عمق نیاز داریم، پس به color buffer نیازی نیست. اما یک framebuffer object بدون color buffer کامل نیست، پس باید صریحاً به <bdi>OpenGL</bdi> بگوییم قرار نیست هیچ داده رنگی رندر کنیم. این کار را با تنظیم هر دو read و draw buffer روی `GL_NONE` با `glDrawBuffer` و `glReadbuffer` انجام می‌دهیم.

با framebufferای که درست پیکربندی شده و مقادیر عمق را در یک texture رندر می‌کند، می‌توانیم مرحلهٔ اول را شروع کنیم: تولید depth map. وقتی با مرحلهٔ دوم ترکیب شود، مرحلهٔ رندر کامل چیزی شبیه این می‌شود:

```csharp
// 1. first render to depth map
GL.Viewport(0, 0, ShadowWidth, ShadowHeight);
GL.BindFramebuffer(FramebufferTarget.Framebuffer, depthMapFbo);
    GL.Clear(ClearBufferMask.DepthBufferBit);
    ConfigureShaderAndMatrices();
    RenderScene();
GL.BindFramebuffer(FramebufferTarget.Framebuffer, GlControl.Framebuffer); // در GLFW: 0
// 2. then render scene as normal with shadow mapping (using depth map)
GL.Viewport(0, 0, ScreenWidth, ScreenHeight);
GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
ConfigureShaderAndMatrices();
GL.BindTexture(TextureTarget.Texture2D, depthMap);
RenderScene();
```

این کد برخی جزئیات را کنار گذاشته، اما ایدهٔ کلی shadow mapping را به شما می‌دهد. نکتهٔ مهم اینجا فراخوانی‌های `glViewport` است. چون shadow mapها اغلب رزولوشن متفاوتی نسبت به رزولوشنی دارند که صحنه را در ابتدا در آن رندر می‌کنیم (معمولاً رزولوشن پنجره)، باید پارامترهای viewport را متناسب با اندازهٔ shadow map تغییر دهیم. اگر فراموش کنیم پارامترهای viewport را به‌روز کنیم، depth map حاصل یا ناقص خواهد بود یا خیلی کوچک.

#### تبدیل فضای نور (Light space transform)

مجهول موجود در قطعه کد قبلی تابع `ConfigureShaderAndMatrices` است. در مرحلهٔ دوم این کار همان کار همیشگی است: مطمئن شوید ماتریس‌های projection و view مناسب تنظیم شده‌اند و ماتریس‌های model مربوط را برای هر شیء تنظیم کنید. اما در مرحلهٔ اول باید از ماتریس projection و view متفاوتی برای رندر صحنه از دید نور استفاده کنیم.

چون یک منبع نور جهت‌دار را مدل می‌کنیم، همهٔ پرتوهای نور آن موازی‌اند. به همین دلیل برای منبع نور از یک ماتریس projection orthographic استفاده می‌کنیم که در آن تغییر شکل ناشی از پرسپکتیو وجود ندارد:

```csharp
float nearPlane = 1.0f, farPlane = 7.5f;
Matrix4 lightProjection = Matrix4.CreateOrthographicOffCenter(-10.0f, 10.0f, -10.0f, 10.0f, nearPlane, farPlane);
```

این یک نمونه ماتریس projection orthographic است که در صحنهٔ دموی این فصل استفاده شده. چون یک ماتریس projection به‌طور غیرمستقیم بازهٔ چیزهای قابل‌مشاهده (مثلاً چیزی که clip نمی‌شود) را تعیین می‌کند، باید مطمئن شوید اندازهٔ frustum مربوط به projection درست اشیایی را که می‌خواهید در depth map باشند دربرمی‌گیرد. وقتی اشیا یا fragmentها در depth map نباشند، سایه تولید نمی‌کنند.

برای ساخت یک ماتریس view که هر شیء را طوری تبدیل کند که از دید نور قابل‌مشاهده باشد، از تابع بدنام `glm::lookAt` استفاده می‌کنیم؛ این بار با موقعیت منبع نور که به مرکز صحنه نگاه می‌کند.

```csharp
Matrix4 lightView = Matrix4.LookAt(new Vector3(-2.0f, 4.0f, -1.0f), 
                                   new Vector3( 0.0f, 0.0f,  0.0f), 
                                   new Vector3( 0.0f, 1.0f,  0.0f));
```

ترکیب این دو یک ماتریس تبدیل فضای نور به ما می‌دهد که هر بردار world-space را به فضایی که از منبع نور دیده می‌شود تبدیل می‌کند؛ دقیقاً همان چیزی که برای رندر depth map نیاز داریم.

```csharp
// OpenTK uses row vectors: "first view, then projection" is written view * projection (GLM: projection * view)
Matrix4 lightSpaceMatrix = lightView * lightProjection;
```

این `lightSpaceMatrix` همان ماتریس تبدیلی است که پیش‌تر آن را $T$ نامیدیم. با این `lightSpaceMatrix` می‌توانیم صحنه را مثل همیشه رندر کنیم، به شرط اینکه به هر shader معادل‌های فضای نور ماتریس‌های projection و view را بدهیم. اما ما فقط به مقادیر عمق اهمیت می‌دهیم و نه به همهٔ محاسبات پرهزینهٔ fragment (نورپردازی). برای صرفه‌جویی در کارایی از یک shader متفاوت اما بسیار ساده‌تر برای رندر روی depth map استفاده می‌کنیم.

#### رندر روی depth map

وقتی صحنه را از دید نور رندر می‌کنیم، ترجیح می‌دهیم از یک shader ساده استفاده کنیم که فقط vertexها را به فضای نور تبدیل کند و بیش از این کاری نکند. برای چنین shader ساده‌ای به نام `simpleDepthShader` از vertex shader زیر استفاده می‌کنیم:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;

uniform mat4 lightSpaceMatrix;
uniform mat4 model;

void main()
{
    gl_Position = lightSpaceMatrix * model * vec4(aPos, 1.0);
}
```

این vertex shader یک model مخصوص هر شیء و یک vertex را می‌گیرد و همهٔ vertexها را با `lightSpaceMatrix` به فضای نور تبدیل می‌کند.

چون color buffer نداریم و draw و read buffer را غیرفعال کرده‌ایم، fragmentهای حاصل به هیچ پردازشی نیاز ندارند، پس می‌توانیم به‌سادگی از یک fragment shader خالی استفاده کنیم:

```glsl
#version 330 core

void main()
{             
    // gl_FragDepth = gl_FragCoord.z;
}
```

این fragment shader خالی هیچ پردازشی انجام نمی‌دهد و در پایان اجرایش depth buffer به‌روز می‌شود. می‌توانیم با برداشتن comment از تک خط آن عمق را صریحاً تنظیم کنیم، اما عملاً همین اتفاق در پشت صحنه می‌افتد.

رندر depth/shadow map حالا عملاً این می‌شود:

```csharp
simpleDepthShader.Use();
GL.UniformMatrix4(lightSpaceMatrixLocation, false, ref lightSpaceMatrix);

GL.Viewport(0, 0, ShadowWidth, ShadowHeight);
GL.BindFramebuffer(FramebufferTarget.Framebuffer, depthMapFbo);
    GL.Clear(ClearBufferMask.DepthBufferBit);
    RenderScene(simpleDepthShader);
GL.BindFramebuffer(FramebufferTarget.Framebuffer, GlControl.Framebuffer); // در GLFW: 0
```

اینجا تابع `RenderScene` یک shader program می‌گیرد، همهٔ توابع رسم مربوط را صدا می‌زند و در جاهای لازم ماتریس‌های model متناظر را تنظیم می‌کند.

نتیجه یک depth buffer پر شدهٔ زیبا است که نزدیک‌ترین عمق هر fragment قابل‌مشاهده را از دید نور نگه می‌دارد. با رندر این texture روی یک quad دوبعدی که کل صفحه را پر می‌کند (شبیه کاری که در بخش post-processing در انتهای فصل [framebuffers](https://learnopengl.com/Advanced-OpenGL/Framebuffers) کردیم) چیزی شبیه این می‌گیریم:

![depth map (یا shadow map) در تکنیک shadow mapping](assets/advanced-lighting/shadow_mapping_depth_map.png)

برای رندر depth map روی یک quad از fragment shader زیر استفاده کردیم:

```glsl
#version 330 core
out vec4 FragColor;
  
in vec2 TexCoords;

uniform sampler2D depthMap;

void main()
{             
    float depthValue = texture(depthMap, TexCoords).r;
    FragColor = vec4(vec3(depthValue), 1.0);
}
```

توجه کنید که هنگام نمایش عمق با ماتریس projection پرسپکتیو به‌جای ماتریس projection orthographic چند تفاوت ظریف وجود دارد، چون عمق در projection پرسپکتیو غیرخطی است. در انتهای این فصل دربارهٔ برخی از این تفاوت‌های ظریف بحث می‌کنیم.

کد منبع رندر یک صحنه روی depth map را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/3.1.1.shadow_mapping_depth/shadow_mapping_depth.cpp) می‌توانید پیدا کنید.

### رندر سایه‌ها

با یک depth map درست تولیدشده می‌توانیم رندر سایه‌های واقعی را شروع کنیم. کد بررسی اینکه یک fragment در سایه است یا نه (کاملاً بدیهی است که) در fragment shader اجرا می‌شود، اما تبدیل به فضای نور را در vertex shader انجام می‌دهیم:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 1) in vec3 aNormal;
layout (location = 2) in vec2 aTexCoords;

out VS_OUT {
    vec3 FragPos;
    vec3 Normal;
    vec2 TexCoords;
    vec4 FragPosLightSpace;
} vs_out;

uniform mat4 projection;
uniform mat4 view;
uniform mat4 model;
uniform mat4 lightSpaceMatrix;

void main()
{    
    vs_out.FragPos = vec3(model * vec4(aPos, 1.0));
    vs_out.Normal = transpose(inverse(mat3(model))) * aNormal;
    vs_out.TexCoords = aTexCoords;
    vs_out.FragPosLightSpace = lightSpaceMatrix * vec4(vs_out.FragPos, 1.0);
    gl_Position = projection * view * vec4(vs_out.FragPos, 1.0);
}
```

چیز جدید اینجا بردار خروجی اضافی `FragPosLightSpace` است. همان `lightSpaceMatrix` را (که در مرحلهٔ depth map برای تبدیل vertexها به فضای نور استفاده شد) می‌گیریم و موقعیت vertex در world-space را برای استفاده در fragment shader به فضای نور تبدیل می‌کنیم.

fragment shader اصلی که برای رندر صحنه استفاده می‌کنیم از مدل نورپردازی Blinn-Phong استفاده می‌کند. سپس داخل fragment shader یک مقدار `shadow` محاسبه می‌کنیم که وقتی fragment در سایه است `1.0` و وقتی در سایه نیست `0.0` است. مؤلفه‌های `diffuse` و `specular` حاصل سپس در این مؤلفهٔ سایه ضرب می‌شوند. چون سایه‌ها به‌ندرت کاملاً تاریک‌اند (به‌خاطر پراکندگی نور)، مؤلفهٔ `ambient` را از ضرب‌های سایه کنار می‌گذاریم.

```glsl
#version 330 core
out vec4 FragColor;

in VS_OUT {
    vec3 FragPos;
    vec3 Normal;
    vec2 TexCoords;
    vec4 FragPosLightSpace;
} fs_in;

uniform sampler2D diffuseTexture;
uniform sampler2D shadowMap;

uniform vec3 lightPos;
uniform vec3 viewPos;

float ShadowCalculation(vec4 fragPosLightSpace)
{
    [...]
}

void main()
{           
    vec3 color = texture(diffuseTexture, fs_in.TexCoords).rgb;
    vec3 normal = normalize(fs_in.Normal);
    vec3 lightColor = vec3(1.0);
    // ambient
    vec3 ambient = 0.15 * lightColor;
    // diffuse
    vec3 lightDir = normalize(lightPos - fs_in.FragPos);
    float diff = max(dot(lightDir, normal), 0.0);
    vec3 diffuse = diff * lightColor;
    // specular
    vec3 viewDir = normalize(viewPos - fs_in.FragPos);
    float spec = 0.0;
    vec3 halfwayDir = normalize(lightDir + viewDir);  
    spec = pow(max(dot(normal, halfwayDir), 0.0), 64.0);
    vec3 specular = spec * lightColor;    
    // calculate shadow
    float shadow = ShadowCalculation(fs_in.FragPosLightSpace);       
    vec3 lighting = (ambient + (1.0 - shadow) * (diffuse + specular)) * color;    
    
    FragColor = vec4(lighting, 1.0);
}
```

این fragment shader تا حد زیادی کپی چیزی است که در فصل [advanced lighting](https://learnopengl.com/Advanced-Lighting/Advanced-Lighting) استفاده کردیم، اما با یک محاسبهٔ سایهٔ اضافه. تابعی به نام `ShadowCalculation` اعلام کردیم که بیشتر کار مربوط به سایه را انجام می‌دهد. در انتهای fragment shader، سهم‌های diffuse و specular را در معکوس مؤلفهٔ `shadow` ضرب می‌کنیم، یعنی اینکه fragment چقدر *در سایه نیست*. این fragment shader به‌عنوان ورودی اضافی موقعیت fragment در فضای نور و depth map تولیدشده در مرحلهٔ رندر اول را می‌گیرد.

اولین کاری که برای بررسی اینکه یک fragment در سایه است یا نه باید انجام داد، تبدیل موقعیت fragment در فضای نور که در clip-space است به normalized device coordinates است. وقتی در vertex shader موقعیت vertex در clip-space را به `gl_Position` خروجی می‌دهیم، <bdi>OpenGL</bdi> به‌طور خودکار یک perspective divide انجام می‌دهد، یعنی مختصات clip-space در بازهٔ [`-w`,`w`] را با تقسیم مؤلفه‌های `x`، `y` و `z` بر مؤلفهٔ `w` بردار به [`-1`,`1`] تبدیل می‌کند. چون `FragPosLightSpace` در clip-space از طریق `gl_Position` به fragment shader فرستاده نمی‌شود، باید این perspective divide را خودمان انجام دهیم:

```glsl
float ShadowCalculation(vec4 fragPosLightSpace)
{
    // perform perspective divide
    vec3 projCoords = fragPosLightSpace.xyz / fragPosLightSpace.w;
    [...]
}
```

این موقعیت fragment در فضای نور را در بازهٔ [`-1`,`1`] برمی‌گرداند.

:::note
هنگام استفاده از ماتریس projection orthographic مؤلفهٔ `w` یک vertex دست‌نخورده می‌ماند، پس این گام در واقع کاملاً بی‌معناست. اما هنگام استفاده از projection پرسپکتیو ضروری است، پس نگه داشتن این خط تضمین می‌کند با هر دو ماتریس projection کار کند.
:::

چون عمق از depth map در بازهٔ [`0`,`1`] است و می‌خواهیم از `projCoords` برای نمونه‌برداری از depth map هم استفاده کنیم، مختصات NDC را به بازهٔ [`0`,`1`] تبدیل می‌کنیم:

```glsl
projCoords = projCoords * 0.5 + 0.5;
```

با این مختصات projectشده می‌توانیم depth map را نمونه‌برداری کنیم، چون مختصات [`0`,`1`] حاصل از `projCoords` مستقیماً متناظر با مختصات NDC تبدیل‌شده از مرحلهٔ رندر اول است. این نزدیک‌ترین عمق را از دید نور به ما می‌دهد:

```glsl
float closestDepth = texture(shadowMap, projCoords.xy).r;
```

برای گرفتن عمق فعلی این fragment، به‌سادگی مختصات `z` بردار projectشده را می‌گیریم که برابر با عمق این fragment از دید نور است.

```glsl
float currentDepth = projCoords.z;
```

مقایسهٔ واقعی سپس فقط بررسی این است که `currentDepth` از `closestDepth` بیشتر است یا نه، و اگر بود fragment در سایه است:

```glsl
float shadow = currentDepth > closestDepth  ? 1.0 : 0.0;
```

تابع کامل `ShadowCalculation` سپس این می‌شود:

```glsl
float ShadowCalculation(vec4 fragPosLightSpace)
{
    // perform perspective divide
    vec3 projCoords = fragPosLightSpace.xyz / fragPosLightSpace.w;
    // transform to [0,1] range
    projCoords = projCoords * 0.5 + 0.5;
    // get closest depth value from light's perspective (using [0,1] range fragPosLight as coords)
    float closestDepth = texture(shadowMap, projCoords.xy).r; 
    // get depth of current fragment from light's perspective
    float currentDepth = projCoords.z;
    // check whether current frag pos is in shadow
    float shadow = currentDepth > closestDepth  ? 1.0 : 0.0;

    return shadow;
}
```

فعال کردن این shader، bind کردن textureهای مناسب و فعال کردن ماتریس‌های projection و view پیش‌فرض در مرحلهٔ رندر دوم باید نتیجه‌ای شبیه تصویر زیر به شما بدهد:

![تصاویر shadow mapped، بدون بهبودها](assets/advanced-lighting/shadow_mapping_shadows.png)

اگر کارها را درست انجام داده باشید باید واقعاً (هرچند با تعداد زیادی آرتیفکت) سایه‌ها را روی کف و مکعب‌ها ببینید. کد منبع برنامهٔ دمو را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/3.1.2.shadow_mapping_base/shadow_mapping_base.cpp) می‌توانید پیدا کنید.

### بهبود shadow mapها

ما موفق شدیم اصول shadow mapping را به کار بیندازیم، اما همان‌طور که می‌بینید هنوز کامل نیست، چون چند آرتیفکت (به‌وضوح قابل‌مشاهده) مربوط به shadow mapping داریم که باید رفعشان کنیم. در بخش‌های بعدی روی رفع این آرتیفکت‌ها تمرکز می‌کنیم.

#### Shadow acne

از تصویر قبلی مشخص است که چیزی اشتباه است. بزرگ‌نمایی نزدیک‌تر یک الگوی بسیار آشکار شبیه Moiré را به ما نشان می‌دهد:

![تصویر shadow acne به‌صورت الگوی Moiré در shadow mapping](assets/advanced-lighting/shadow_mapping_acne.png)

می‌بینیم بخش بزرگی از quad کف با خط‌های سیاه آشکار به‌صورت متناوب رندر شده است. این آرتیفکت shadow mapping **shadow acne** نام دارد و با تصویر زیر قابل توضیح است:

![توضیح shadow acne](assets/advanced-lighting/shadow_mapping_acne_diagram.png)

چون shadow map به رزولوشن محدود است، چند fragment وقتی نسبتاً از منبع نور دور هستند می‌توانند یک مقدار یکسان را از depth map نمونه‌برداری کنند. تصویر کف را نشان می‌دهد که در آن هر پنل زردِ کج نشان‌دهندهٔ یک texel از depth map است. همان‌طور که می‌بینید، چند fragment یک نمونهٔ عمق یکسان را نمونه‌برداری می‌کنند.

اگرچه این موضوع عموماً اشکالی ندارد، وقتی منبع نور با زاویه به سطح نگاه می‌کند مشکل می‌شود، چون در آن حالت depth map هم با زاویه رندر شده است. سپس چند fragment به همان texel عمق کج دسترسی پیدا می‌کنند که بعضی بالای کف و بعضی زیر آن‌اند؛ ناهمخوانی سایه می‌گیریم. به همین دلیل بعضی fragmentها در سایه فرض می‌شوند و بعضی نه، که الگوی راه‌راه تصویر را می‌دهد.

می‌توانیم این مشکل را با یک ترفند کوچک به نام **shadow bias** حل کنیم، که در آن به‌سادگی عمق سطح (یا shadow map) را به اندازهٔ یک مقدار کوچک bias جابه‌جا می‌کنیم تا fragmentها به‌اشتباه بالای سطح فرض نشوند.

![Shadow mapping، با رفع shadow acne با استفاده از shadow bias](assets/advanced-lighting/shadow_mapping_acne_bias.png)

با اعمال bias، همهٔ نمونه‌ها عمقی کوچک‌تر از عمق سطح می‌گیرند و بنابراین کل سطح بدون هیچ سایه‌ای درست روشن می‌شود. می‌توانیم چنین bias را به این شکل پیاده کنیم:

```glsl
float bias = 0.005;
float shadow = currentDepth - bias > closestDepth  ? 1.0 : 0.0;
```

یک shadow bias برابر `0.005` مشکلات صحنهٔ ما را تا حد زیادی حل می‌کند، اما می‌توانید تصور کنید مقدار bias به‌شدت به زاویهٔ بین منبع نور و سطح وابسته است. اگر سطح زاویهٔ تندی با منبع نور داشته باشد، سایه‌ها ممکن است هنوز shadow acne نشان دهند. رویکرد مطمئن‌تر تغییر مقدار bias بر اساس زاویهٔ سطح نسبت به نور است: چیزی که با dot product قابل حل است:

```glsl
float bias = max(0.05 * (1.0 - dot(normal, lightDir)), 0.005);
```

اینجا بر اساس normal سطح و جهت نور یک bias حداکثر `0.05` و حداقل `0.005` داریم. به این ترتیب سطوحی مثل کف که تقریباً بر منبع نور عمودند bias کوچکی می‌گیرند، در حالی که سطوحی مثل وجه‌های کناری مکعب bias بسیار بزرگ‌تری می‌گیرند. تصویر زیر همان صحنه را نشان می‌دهد، اما حالا با shadow bias:

![تصاویر shadow mapped، با اعمال shadow bias (شیب‌دار)](assets/advanced-lighting/shadow_mapping_with_bias.png)

انتخاب مقدار(های) درست bias کمی آزمون و خطا لازم دارد چون برای هر صحنه متفاوت است، اما بیشتر اوقات فقط مسئلهٔ افزایش آهستهٔ bias تا زمان حذف همهٔ acne است.

#### Peter panning

عیب استفاده از shadow bias این است که به عمق واقعی اشیا یک offset اعمال می‌کنید. در نتیجه، bias ممکن است آن‌قدر بزرگ شود که جابه‌جایی قابل‌مشاهدهٔ سایه‌ها نسبت به موقعیت واقعی اشیا دیده شود، همان‌طور که در زیر می‌بینید (با مقدار bias اغراق‌شده):

![Peter panning در پیاده‌سازی shadow mapping](assets/advanced-lighting/shadow_mapping_peter_panning.png)

این آرتیفکت سایه **peter panning** نام دارد، چون اشیا کمی از سایه‌هایشان *جدا* به نظر می‌رسند. می‌توانیم با یک ترفند کوچک و استفاده از front face culling هنگام رندر depth map بیشتر مشکل peter panning را حل کنیم. شاید از فصل [face culling](https://learnopengl.com/Advanced-OpenGL/Face-Culling) یادتان باشد که <bdi>OpenGL</bdi> به‌طور پیش‌فرض back faceها را cull می‌کند. با گفتن به <bdi>OpenGL</bdi> که می‌خواهیم در مرحلهٔ shadow map، front faceها cull شوند، این ترتیب را عوض می‌کنیم.

چون برای depth map فقط به مقادیر عمق نیاز داریم، برای اشیای توپر فرقی نمی‌کند که عمق front faceهایشان را بگیریم یا back faceهایشان. استفاده از عمق back faceها نتایج غلط نمی‌دهد چون مهم نیست داخل اشیا سایه داشته باشیم؛ به هر حال آنجا را نمی‌بینیم.

![Shadow mapping که نشان می‌دهد front face culling چگونه به حل peter panning کمک می‌کند](assets/advanced-lighting/shadow_mapping_culling.png)

برای رفع peter panning همهٔ front faceها را هنگام تولید shadow map cull می‌کنیم. توجه کنید که ابتدا باید `GL_CULL_FACE` را فعال کنید.

```csharp
GL.CullFace(CullFaceMode.Front);
RenderSceneToDepthMap();
GL.CullFace(CullFaceMode.Back); // don't forget to reset original culling face
```

این عملاً مشکلات peter panning را حل می‌کند، اما **فقط برای اشیای توپر** که واقعاً یک داخل بدون دهانه دارند. مثلاً در صحنهٔ ما این روی مکعب‌ها کاملاً درست کار می‌کند. اما روی کف به همان خوبی کار نمی‌کند، چون cull کردن front face کف را کاملاً از معادله حذف می‌کند. کف یک صفحهٔ واحد است و در نتیجه کاملاً cull می‌شود. اگر کسی بخواهد با این ترفند peter panning را حل کند، باید دقت کند فقط front faceهای اشیایی را cull کند که منطقی است.

ملاحظهٔ دیگر این است که اشیایی که به دریافت‌کنندهٔ سایه نزدیک‌اند (مثل مکعب دور) ممکن است هنوز نتایج نادرست بدهند. با این حال با مقادیر bias معمولی عموماً می‌توانید از peter panning اجتناب کنید.

#### Over sampling

ناهمخوانی بصری دیگری که ممکن است دوست داشته باشید یا نداشته باشید این است که نواحی بیرون از frustum قابل‌مشاهدهٔ نور در سایه فرض می‌شوند، در حالی که (معمولاً) نیستند. دلیلش این است که مختصات projectشده بیرون از frustum نور بزرگ‌تر از `1.0` هستند و بنابراین depth texture را بیرون از بازهٔ پیش‌فرض [`0`,`1`] نمونه‌برداری می‌کنند. بسته به روش wrapping مربوط به texture، نتایج عمق نادرستی می‌گیریم که بر اساس مقادیر عمق واقعی منبع نور نیستند.

![Shadow mapping با لبه‌های قابل‌مشاهدهٔ depth map، texture wrapping](assets/advanced-lighting/shadow_mapping_outside_frustum.png)

در تصویر می‌بینید که نوعی ناحیهٔ خیالی از نور وجود دارد و بخش بزرگی بیرون از این ناحیه در سایه است؛ این ناحیه اندازهٔ depth map را نشان می‌دهد که روی کف project شده است. دلیل این اتفاق این است که قبلاً گزینه‌های wrapping مربوط به depth map را روی `GL_REPEAT` گذاشتیم.

آنچه ترجیح می‌دهیم این است که همهٔ مختصات بیرون از بازهٔ depth map عمق `1.0` داشته باشند، که در نتیجه یعنی این مختصات هرگز در سایه نخواهند بود (چون هیچ شیئی عمقی بزرگ‌تر از `1.0` نخواهد داشت). می‌توانیم این کار را با پیکربندی یک border color برای texture و تنظیم گزینه‌های texture wrap مربوط به depth map روی `GL_CLAMP_TO_BORDER` انجام دهیم:

```csharp
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToBorder);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToBorder);
float[] borderColor = [1.0f, 1.0f, 1.0f, 1.0f];
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureBorderColor, borderColor);
```

حالا هر وقت بیرون از بازهٔ مختصات [`0`,`1`] مربوط به depth map نمونه‌برداری کنیم، تابع `texture` همیشه عمق `1.0` برمی‌گرداند و مقدار `shadow` برابر `0.0` می‌شود. نتیجه حالا باورپذیرتر به نظر می‌رسد:

![Shadow mapping با texture wrapping روی clamp به border color](assets/advanced-lighting/shadow_mapping_clamp_edge.png)

به نظر می‌رسد هنوز یک بخش ناحیهٔ تاریک نشان می‌دهد. این‌ها مختصات بیرون از far plane مربوط به frustum orthographic نور هستند. با نگاه به جهت سایه‌ها می‌بینید که این ناحیهٔ تاریک همیشه در انتهای دور frustum منبع نور رخ می‌دهد.

مختصات fragment که در فضای نور project شده وقتی از far plane نور دورتر است که مختصات `z` آن بزرگ‌تر از `1.0` باشد. در آن حالت روش wrapping با نام `GL_CLAMP_TO_BORDER` دیگر کار نمی‌کند چون مؤلفهٔ `z` مختصات را با مقادیر depth map مقایسه می‌کنیم؛ این برای `z` بزرگ‌تر از `1.0` همیشه true برمی‌گرداند.

رفع این مشکل هم نسبتاً آسان است: هر وقت مختصات `z` بردار projectشده بزرگ‌تر از `1.0` بود به‌سادگی مقدار `shadow` را به‌زور `0.0` می‌کنیم:

```glsl
float ShadowCalculation(vec4 fragPosLightSpace)
{
    [...]
    if(projCoords.z > 1.0)
        shadow = 0.0;
    
    return shadow;
}
```

بررسی far plane و clamp کردن depth map به یک border color که دستی تعیین کرده‌ایم، over-sampling مربوط به depth map را حل می‌کند. این بالاخره نتیجه‌ای را که دنبالش بودیم به ما می‌دهد:

![Shadow mapping با رفع over sampling با clamp کردن به border color و اصلاح far plane](assets/advanced-lighting/shadow_mapping_over_sampling_fixed.png)

نتیجهٔ همهٔ این‌ها این است که ما فقط جایی سایه داریم که مختصات fragment projectشده درون بازهٔ depth map باشد، پس هر چیزی بیرون از frustum نور سایهٔ قابل‌مشاهده نخواهد داشت. چون بازی‌ها معمولاً مطمئن می‌شوند این فقط در دوردست رخ دهد، این اثر بسیار باورپذیرتر از ناحیه‌های سیاه آشکاری است که قبلاً داشتیم.

### PCF

سایه‌ها فعلاً اضافهٔ زیبایی به صحنه‌اند، اما هنوز دقیقاً چیزی نیست که می‌خواهیم. اگر روی سایه‌ها بزرگ‌نمایی کنید، وابستگی shadow mapping به رزولوشن خیلی زود آشکار می‌شود.

![بزرگ‌نمایی سایه‌ها با تکنیک shadow mapping لبه‌های دندانه‌دار نشان می‌دهد](assets/advanced-lighting/shadow_mapping_zoom.png)

چون depth map رزولوشن ثابتی دارد، عمق معمولاً اغلب بیش از یک fragment را در هر texel می‌پوشاند. در نتیجه چند fragment یک مقدار عمق یکسان را از depth map نمونه‌برداری می‌کنند و به نتیجه‌گیری‌های یکسانی دربارهٔ سایه می‌رسند، که این لبه‌های دندانه‌دار و بلوکی را تولید می‌کند.

می‌توانید با افزایش رزولوشن depth map یا با تلاش برای اینکه frustum نور را تا حد ممکن به صحنه نزدیک کنید، این سایه‌های بلوکی را کاهش دهید.

راه‌حل (جزئی) دیگر برای این لبه‌های دندانه‌دار PCF یا **percentage-closer filtering** نام دارد، که اصطلاحی است که توابع فیلتر متفاوت بسیاری را دربرمی‌گیرد که سایه‌های *نرم‌تر* تولید می‌کنند و آن‌ها را کمتر بلوکی یا سخت نشان می‌دهند. ایده این است که بیش از یک بار از depth map نمونه‌برداری کنیم، هر بار با مختصات texture کمی متفاوت. برای هر نمونهٔ جداگانه بررسی می‌کنیم در سایه است یا نه. سپس همهٔ زیرنتایج با هم ترکیب و میانگین‌گیری می‌شوند و یک سایهٔ نرم و زیبا به دست می‌آوریم.

یک پیاده‌سازی ساده از PCF نمونه‌برداری از texelهای اطراف depth map و میانگین‌گیری نتایج است:

```glsl
float shadow = 0.0;
vec2 texelSize = 1.0 / textureSize(shadowMap, 0);
for(int x = -1; x <= 1; ++x)
{
    for(int y = -1; y <= 1; ++y)
    {
        float pcfDepth = texture(shadowMap, projCoords.xy + vec2(x, y) * texelSize).r; 
        shadow += currentDepth - bias > pcfDepth ? 1.0 : 0.0;        
    }    
}
shadow /= 9.0;
```

اینجا `textureSize` یک `vec2` از عرض و ارتفاع sampler texture داده‌شده در سطح mipmap برابر `0` برمی‌گرداند. ۱ تقسیم بر این مقدار اندازهٔ یک texel را برمی‌گرداند که از آن برای offset دادن مختصات texture استفاده می‌کنیم تا هر نمونهٔ جدید یک مقدار عمق متفاوت را نمونه‌برداری کند. اینجا ۹ مقدار را دور مقادیر `x` و `y` مختصات projectشده نمونه‌برداری می‌کنیم، آزمون مسدود شدن سایه را انجام می‌دهیم و در نهایت نتایج را بر تعداد کل نمونه‌های گرفته‌شده میانگین می‌گیریم.

با استفاده از نمونه‌های بیشتر و/یا تغییر متغیر `texelSize` می‌توانید کیفیت سایه‌های نرم را بالا ببرید. در زیر سایه‌ها را با PCF ساده اعمال‌شده می‌بینید:

![سایه‌های نرم با PCF و shadow mapping](assets/advanced-lighting/shadow_mapping_soft_shadows.png)

از فاصله، سایه‌ها بسیار بهتر و کمتر سخت به نظر می‌رسند. اگر بزرگ‌نمایی کنید هنوز آرتیفکت‌های رزولوشن مربوط به shadow mapping را می‌بینید، اما عموماً برای بیشتر کاربردها نتایج خوبی می‌دهد.

کد منبع کامل این مثال را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/3.1.3.shadow_mapping/shadow_mapping.cpp) می‌توانید پیدا کنید.

در واقع PCF خیلی بیش از این است و تکنیک‌های زیادی برای بهبود قابل‌توجه کیفیت سایه‌های نرم وجود دارد، اما به‌خاطر طول این فصل آن را به بحثی بعدی موکول می‌کنیم.

### Orthographic در برابر perspective

بین رندر depth map با ماتریس projection orthographic یا perspective تفاوت وجود دارد. یک ماتریس projection orthographic صحنه را با پرسپکتیو تغییر شکل نمی‌دهد، پس همهٔ پرتوهای دید/نور موازی‌اند. این آن را برای نورهای جهت‌دار به ماتریس projection عالی تبدیل می‌کند. اما یک ماتریس projection پرسپکتیو همهٔ vertexها را بر اساس پرسپکتیو تغییر شکل می‌دهد که نتایج متفاوتی می‌دهد. تصویر زیر نواحی سایهٔ متفاوت هر دو روش projection را نشان می‌دهد:

![تفاوت shadow mapping بین projection orthographic و perspective](assets/advanced-lighting/shadow_mapping_projection.png)

projectionهای پرسپکتیو برای منابع نوری که موقعیت واقعی دارند، برخلاف نورهای جهت‌دار، بیشترین معنا را دارند. projectionهای پرسپکتیو اغلب با spotlightها و point lightها استفاده می‌شوند، در حالی که projectionهای orthographic برای نورهای جهت‌دار به کار می‌روند.

تفاوت ظریف دیگر در استفاده از ماتریس projection پرسپکتیو این است که نمایش depth buffer اغلب نتیجه‌ای تقریباً کاملاً سفید می‌دهد. دلیلش این است که با projection پرسپکتیو، عمق به مقادیر عمق غیرخطی تبدیل می‌شود که بیشتر بازهٔ قابل‌توجه آن نزدیک near plane است. برای اینکه بتوانیم مقادیر عمق را درست همان‌طور که با projection orthographic دیدیم مشاهده کنیم، ابتدا باید مقادیر عمق غیرخطی را به خطی تبدیل کنید، همان‌طور که در فصل [depth testing](https://learnopengl.com/Advanced-OpenGL/Depth-testing) بحث کردیم:

```glsl
#version 330 core
out vec4 FragColor;
  
in vec2 TexCoords;

uniform sampler2D depthMap;
uniform float near_plane;
uniform float far_plane;

float LinearizeDepth(float depth)
{
    float z = depth * 2.0 - 1.0; // Back to NDC 
    return (2.0 * near_plane * far_plane) / (far_plane + near_plane - z * (far_plane - near_plane));
}

void main()
{             
    float depthValue = texture(depthMap, TexCoords).r;
    FragColor = vec4(vec3(LinearizeDepth(depthValue) / far_plane), 1.0); // perspective
    // FragColor = vec4(vec3(depthValue), 1.0); // orthographic
}
```

این مقادیر عمقی شبیه آنچه با projection orthographic دیده‌ایم نشان می‌دهد. توجه کنید که این فقط برای اشکال‌زدایی مفید است؛ بررسی‌های عمق با ماتریس‌های orthographic یا perspective یکسان می‌مانند چون عمق‌های نسبی تغییر نمی‌کنند.

### منابع بیشتر

- [Tutorial 16 : Shadow mapping](http://www.opengl-tutorial.org/intermediate-tutorials/tutorial-16-shadow-mapping/): آموزش shadow mapping مشابه از opengl-tutorial.org با چند نکتهٔ اضافی.
- [Shadow Mapping - Part 1](http://ogldev.atspace.co.uk/www/tutorial23/tutorial23.html): آموزش دیگری دربارهٔ shadow mapping از ogldev.
- [How Shadow Mapping Works](https://www.youtube.com/watch?v=EsccgeUpdsM): آموزش ۳ قسمتی یوتیوب از TheBennyBox دربارهٔ shadow mapping و پیاده‌سازی آن.
- [Common Techniques to Improve Shadow Depth Maps](https://msdn.microsoft.com/en-us/library/windows/desktop/ee416324%28v=vs.85%29.aspx): مقالهٔ عالی از Microsoft که تعداد زیادی تکنیک برای بهبود کیفیت shadow mapها فهرست می‌کند.
- [How I Implemented Shadows in my Game Engine](https://www.youtube.com/watch?v=uueB2kVvbHo): ویدیوی عالی از ThinMatrix دربارهٔ روش‌هایش برای بهبود shadow mapها.

:::translator-note
**نمونهٔ C# این فصل:** `samples/34-shadow-mapping` (نسخهٔ نهایی مثال `3.1.3` با PCF و bias شیب‌دار، همراه با clamp-to-border و بررسی far plane). صحنه: کف چوبی (`wood.png`) و سه مکعب. کلیدها: `Q` نمایش depth map روی یک quad تمام‌صفحه (در برنامهٔ اصلی `//renderQuad();` کامنت شده است)؛ `C` روشن/خاموش کردن front-face culling فقط هنگام رندر depth map (کد peter panning صفحه؛ با آن کف سایه نمی‌اندازد، چون یک صفحه است)؛ `WASD` و ماوس برای دوربین.

- **فریم‌بافر ۰ نیست:** پس از رندر depth map به‌جای `glBindFramebuffer(GL_FRAMEBUFFER, 0)` باید `GlControl.Framebuffer` (یا `GlControl.BindScreenFramebuffer()`) bind شود؛ در بلوک‌های کد صفحه این در یک comment نوشته شده است. viewport مرحلهٔ دوم هم از `FrameBufferWidth/Height` گرفته می‌شود، نه ثابت `SCR_WIDTH/HEIGHT`.
- **ماتریس‌ها:** `glm::ortho(-10,10,-10,10,near,far)` ← `Matrix4.CreateOrthographicOffCenter(left, right, bottom, top, near, far)` (همان ترتیب پارامترها)؛ `glm::lookAt` ← `Matrix4.LookAt`. در GLM ترکیب `lightProjection * lightView` است؛ در OpenTK (بردار سطری) همان تبدیل `lightView * lightProjection` نوشته می‌شود و بدون transpose آپلود می‌شود تا `lightSpaceMatrix * model * vec4(...)` در GLSL درست کار کند. ترکیب مدل مکعب سوم: `glm`: translate ← rotate ← scale؛ در C#: `scale * rotate * translate`.
- **مقادیر مخزن اصلی:** shaderهای نمونه دقیقاً نسخهٔ نهایی مخزن‌اند؛ `lightColor = vec3(0.3)` و `ambient = 0.3 * lightColor` (در متن صفحه برای نمایش `vec3(1.0)` و `0.15` آمده) و PCF و bias شیب‌دار در `ShadowCalculation` یکجا هستند. داده‌های vertex مکعب (۳۶ vertex، ۸ عدد برای هر vertex) از کد `renderCube` همان مخزن گرفته شده‌اند. `texture` کف `wood.png` از `https://learnopengl.com/img/textures/wood.png` دانلود شده است.
- **GL API:** وجود `GL.DrawBuffer(DrawBufferMode)`، `GL.ReadBuffer(ReadBufferMode)`، `TextureWrapMode.ClampToBorder`، `TextureParameterName.TextureBorderColor` و `PrimitiveType.TriangleStrip` در مستندات XML بستهٔ OpenTK.Graphics 4.9.4 بررسی شد. `GL.TexParameter(..., float[])` برای border color از روی الگوی نام‌گذاری OpenTK استفاده شده و جداگانه بررسی نشده است.
- **اجرای واقعی:** رفتار depth attachment و framebuffer بدون color attachment در کنار FBO خود GLWpfControl روی ماشین ما بررسی نشده است.
- کد نمونه روی ماشین ما کامپایل یا اجرا نشده است.
:::

:::tabs
```csharp include=samples/34-shadow-mapping/MainWindow.xaml.cs title="34-shadow-mapping / MainWindow.xaml.cs"
```

```glsl include=samples/34-shadow-mapping/shaders/shadow_mapping_depth.vs title="shaders/shadow_mapping_depth.vs"
```

```glsl include=samples/34-shadow-mapping/shaders/shadow_mapping_depth.fs title="shaders/shadow_mapping_depth.fs"
```

```glsl include=samples/34-shadow-mapping/shaders/shadow_mapping.vs title="shaders/shadow_mapping.vs"
```

```glsl include=samples/34-shadow-mapping/shaders/shadow_mapping.fs title="shaders/shadow_mapping.fs"
```

```glsl include=samples/34-shadow-mapping/shaders/debug_quad.vs title="shaders/debug_quad.vs"
```

```glsl include=samples/34-shadow-mapping/shaders/debug_quad_depth.fs title="shaders/debug_quad_depth.fs"
```
:::
