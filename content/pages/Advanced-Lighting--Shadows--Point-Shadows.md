---
id: Advanced-Lighting/Shadows/Point-Shadows
title: Point Shadows
titleFa: Point Shadows (سایه‌های نقطه‌ای)
---

در فصل قبل یاد گرفتیم با <bdi>shadow mapping</bdi> سایه‌های پویا (dynamic) بسازیم. این روش عالی کار می‌کند، اما بیشتر برای نورهای جهت‌دار (یا spot) مناسب است، چون سایه‌ها فقط در جهت منبع نور تولید می‌شوند. به همین دلیل به آن **directional shadow mapping** هم می‌گویند، چون <bdi>depth map</bdi> (یا shadow map) فقط از جهتی تولید می‌شود که نور به آن نگاه می‌کند.

این فصل بر تولید سایه‌های پویا در همهٔ جهت‌های اطراف تمرکز دارد. تکنیکی که استفاده می‌کنیم برای نورهای نقطه‌ای (<bdi>point light</bdi>) عالی است، چون یک نور نقطه‌ای واقعی در همهٔ جهت‌ها سایه می‌اندازد. این تکنیک با نام point (light) shadows یا به‌طور رسمی‌تر **omnidirectional shadow maps** شناخته می‌شود.

:::note
این فصل بر پایهٔ فصل قبلی [shadow mapping](https://learnopengl.com/Advanced-Lighting/Shadows/Shadow-Mapping) ساخته شده است، پس مگر اینکه با shadow mapping سنتی آشنا باشید، توصیه می‌شود ابتدا فصل shadow mapping را بخوانید.
:::

این تکنیک بیشتر شبیه directional shadow mapping است: یک depth map از دید (یا دیدهای) نور تولید می‌کنیم، بر اساس موقعیت fragment فعلی از depth map نمونه‌برداری می‌کنیم و هر fragment را با مقدار عمق ذخیره‌شده مقایسه می‌کنیم تا ببینیم در سایه است یا نه. تفاوت اصلی بین directional shadow mapping و omnidirectional shadow mapping در depth mapی است که استفاده می‌کنیم.

depth mapی که لازم داریم مستلزم رندر یک صحنه از همهٔ جهت‌های اطراف یک نور نقطه‌ای است و به همین دلیل یک depth map دوبعدی معمولی کار نمی‌کند؛ اگر به‌جای آن از یک [cubemap](https://learnopengl.com/Advanced-OpenGL/Cubemaps) استفاده کنیم چه؟ چون یک <bdi>cubemap</bdi> می‌تواند داده‌های کامل یک محیط را فقط با ۶ وجه ذخیره کند، می‌توان کل صحنه را روی هر یک از وجه‌های یک cubemap رندر کرد و این وجه‌ها را به‌عنوان مقادیر عمق اطراف نور نقطه‌ای نمونه‌برداری کرد.

![تصویری از نحوهٔ کار omnidirectional shadow mapping یا point shadows](assets/advanced-lighting/point_shadows_diagram.png)

<bdi>depth cubemap</bdi> تولیدشده سپس به <bdi>fragment shader</bdi> نورپردازی داده می‌شود؛ این shader با یک بردار جهت از cubemap نمونه‌برداری می‌کند تا نزدیک‌ترین عمق (از دید نور) را در آن fragment به دست آورد. بیشتر کارهای پیچیده را قبلاً در فصل shadow mapping بحث کرده‌ایم. چیزی که این تکنیک را کمی دشوارتر می‌کند تولید depth cubemap است.

## Generating the depth cubemap (تولید depth cubemap)

برای ساخت یک cubemap از مقادیر عمق اطراف یک نور، باید صحنه را ۶ بار رندر کنیم: یک بار برای هر وجه. یک راه (کاملاً بدیهی) برای این کار این است که صحنه را ۶ بار با ۶ ماتریس view متفاوت رندر کنیم و هر بار یک وجه متفاوت cubemap را به <bdi>framebuffer</bdi> object وصل کنیم. چیزی شبیه این می‌شود:

```csharp
for (int i = 0; i < 6; i++)
{
    TextureTarget face = TextureTarget.TextureCubeMapPositiveX + i;
    GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthAttachment, face, depthCubemap, 0);
    BindViewMatrix(lightViewMatrices[i]);
    RenderScene();  
}
```

اما این کار می‌تواند گران باشد، چون برای ساخت همین یک depth map به تعداد زیادی render call نیاز است. در این فصل از یک روش جایگزین (منظم‌تر) استفاده می‌کنیم که از یک ترفند کوچک در <bdi>geometry shader</bdi> بهره می‌برد و اجازه می‌دهد depth cubemap را فقط با یک render pass بسازیم.

ابتدا باید یک cubemap بسازیم:

```csharp
int depthCubemap = GL.GenTexture();
```

و به هر یک از وجه‌های cubemap یک تصویر texture دوبعدی با مقادیر عمق اختصاص دهیم:

```csharp
const int ShadowWidth = 1024, ShadowHeight = 1024;
GL.BindTexture(TextureTarget.TextureCubeMap, depthCubemap);
for (int i = 0; i < 6; ++i)
    GL.TexImage2D(TextureTarget.TextureCubeMapPositiveX + i, 0, PixelInternalFormat.DepthComponent, 
                  ShadowWidth, ShadowHeight, 0, PixelFormat.DepthComponent, PixelType.Float, IntPtr.Zero);
```

و فراموش نکنید پارامترهای texture را تنظیم کنید:

```csharp
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapR, (int)TextureWrapMode.ClampToEdge);
```

به‌طور معمول یک وجه از texture مربوط به cubemap را به framebuffer object وصل می‌کردیم و صحنه را ۶ بار رندر می‌کردیم و هر بار هدف <bdi>depth buffer</bdi> مربوط به framebuffer را به یک وجه متفاوت cubemap عوض می‌کردیم. چون قرار است از یک geometry shader استفاده کنیم که اجازه می‌دهد در یک pass به همهٔ وجه‌ها رندر کنیم، می‌توانیم cubemap را مستقیماً با `glFramebufferTexture` به‌عنوان depth attachment مربوط به framebuffer وصل کنیم:

```csharp
GL.BindFramebuffer(FramebufferTarget.Framebuffer, depthMapFbo);
GL.FramebufferTexture(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthAttachment, depthCubemap, 0);
GL.DrawBuffer(DrawBufferMode.None);
GL.ReadBuffer(ReadBufferMode.None);
GL.BindFramebuffer(FramebufferTarget.Framebuffer, GlControl.Framebuffer); // در GLFW این 0 است
```

باز هم به فراخوانی `glDrawBuffer` و `glReadBuffer` توجه کنید: هنگام تولید یک depth cubemap فقط به مقادیر عمق اهمیت می‌دهیم، پس باید صریحاً به <bdi>OpenGL</bdi> بگوییم این framebuffer object روی یک <bdi>color buffer</bdi> رندر نمی‌کند.

با omnidirectional shadow mapهای دو render pass داریم: اول depth cubemap را تولید می‌کنیم و دوم از depth cubemap در render pass معمولی استفاده می‌کنیم تا به صحنه سایه اضافه کنیم. این فرایند چیزی شبیه این است:

```csharp
// 1. first render to depth cubemap
GL.Viewport(0, 0, ShadowWidth, ShadowHeight);
GL.BindFramebuffer(FramebufferTarget.Framebuffer, depthMapFbo);
    GL.Clear(ClearBufferMask.DepthBufferBit);
    ConfigureShaderAndMatrices();
    RenderScene();
GL.BindFramebuffer(FramebufferTarget.Framebuffer, GlControl.Framebuffer); // در GLFW: 0
// 2. then render scene as normal with shadow mapping (using depth cubemap)
GL.Viewport(0, 0, ScreenWidth, ScreenHeight);
GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
ConfigureShaderAndMatrices();
GL.BindTexture(TextureTarget.TextureCubeMap, depthCubemap);
RenderScene();
```

فرایند دقیقاً مثل shadow mapping پیش‌فرض است، با این تفاوت که این بار به‌جای یک depth texture دوبعدی، روی یک depth texture از نوع cubemap رندر می‌کنیم و از آن استفاده می‌کنیم.

### Light space transform (تبدیل فضای نور)

با آماده بودن framebuffer و cubemap، به راهی نیاز داریم که همهٔ هندسهٔ صحنه را در هر ۶ جهت نور به فضاهای نور مربوطه تبدیل کنیم. درست مثل فصل [shadow mapping](https://learnopengl.com/Advanced-Lighting/Shadows/Shadow-Mapping) به یک ماتریس تبدیل فضای نور $T$ نیاز داریم، اما این بار یکی برای هر وجه.

هر ماتریس تبدیل فضای نور هم شامل یک ماتریس projection و هم یک ماتریس view است. برای ماتریس projection از یک ماتریس projection پرسپکتیو استفاده می‌کنیم؛ منبع نور یک نقطه در فضا را نشان می‌دهد و بنابراین projection پرسپکتیو بیشترین معنا را دارد. همهٔ ماتریس‌های تبدیل فضای نور از یک ماتریس projection مشترک استفاده می‌کنند:

```csharp
float aspect = (float)ShadowWidth / ShadowHeight;
float near = 1.0f;
float far = 25.0f;
Matrix4 shadowProj = Matrix4.CreatePerspectiveFieldOfView(MathHelper.DegreesToRadians(90.0f), aspect, near, far);
```

نکتهٔ مهم اینجا پارامتر <bdi>field of view</bdi> در `glm::perspective` است که آن را روی ۹۰ درجه گذاشته‌ایم. با تنظیم آن روی ۹۰ درجه مطمئن می‌شویم میدان دید دقیقاً به‌اندازهٔ کافی بزرگ است که یک وجه از cubemap را پر کند، به‌طوری که همهٔ وجه‌ها در لبه‌ها درست با هم هم‌تراز شوند.

چون ماتریس projection در هر جهت تغییر نمی‌کند، می‌توانیم آن را برای هر ۶ ماتریس تبدیل دوباره استفاده کنیم. برای هر جهت به یک ماتریس view متفاوت نیاز داریم. با `glm::lookAt` شش جهت نگاه می‌سازیم که هر کدام به یکی از وجه‌های cubemap نگاه می‌کنند، به ترتیب: راست، چپ، بالا، پایین، نزدیک و دور.

```csharp
// GLM: shadowProj * lookAt(...)؛ OpenTK (بردار سطری): lookAt(...) * shadowProj
Matrix4[] shadowTransforms =
[
    Matrix4.LookAt(lightPos, lightPos + new Vector3( 1.0f,  0.0f,  0.0f), new Vector3(0.0f, -1.0f,  0.0f)) * shadowProj,
    Matrix4.LookAt(lightPos, lightPos + new Vector3(-1.0f,  0.0f,  0.0f), new Vector3(0.0f, -1.0f,  0.0f)) * shadowProj,
    Matrix4.LookAt(lightPos, lightPos + new Vector3( 0.0f,  1.0f,  0.0f), new Vector3(0.0f,  0.0f,  1.0f)) * shadowProj,
    Matrix4.LookAt(lightPos, lightPos + new Vector3( 0.0f, -1.0f,  0.0f), new Vector3(0.0f,  0.0f, -1.0f)) * shadowProj,
    Matrix4.LookAt(lightPos, lightPos + new Vector3( 0.0f,  0.0f,  1.0f), new Vector3(0.0f, -1.0f,  0.0f)) * shadowProj,
    Matrix4.LookAt(lightPos, lightPos + new Vector3( 0.0f,  0.0f, -1.0f), new Vector3(0.0f, -1.0f,  0.0f)) * shadowProj,
];
```

اینجا ۶ ماتریس view می‌سازیم و آن‌ها را در ماتریس projection ضرب می‌کنیم تا در مجموع ۶ ماتریس تبدیل فضای نور متفاوت به دست آوریم. پارامتر `target` در `glm::lookAt` هر بار به جهت یک وجه از cubemap نگاه می‌کند.

این ماتریس‌های تبدیل به shaderهایی فرستاده می‌شوند که عمق را روی cubemap رندر می‌کنند.

### Depth shaders (shaderهای عمق)

برای رندر مقادیر عمق روی یک depth cubemap در مجموع به سه shader نیاز داریم: یک <bdi>vertex shader</bdi> و یک fragment shader و یک [geometry shader](https://learnopengl.com/Advanced-OpenGL/Geometry-Shader) در میان آن‌ها.

geometry shader مسئول تبدیل همهٔ vertexهای فضای world به ۶ فضای نور متفاوت خواهد بود. بنابراین vertex shader فقط vertexها را به فضای world تبدیل می‌کند و آن‌ها را به geometry shader می‌فرستد:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;

uniform mat4 model;

void main()
{
    gl_Position = model * vec4(aPos, 1.0);
}
```

geometry shader ۳ vertex از یک مثلث و یک آرایهٔ uniform از ماتریس‌های تبدیل فضای نور را به‌عنوان ورودی می‌گیرد. geometry shader مسئول تبدیل vertexها به فضاهای نور است؛ اینجا همان جایی است که کار جالب می‌شود.

geometry shader یک متغیر داخلی (built-in) به نام `gl_Layer` دارد که مشخص می‌کند primitive به کدام وجه cubemap فرستاده شود. اگر به آن دست نزنیم، geometry shader primitiveهایش را مثل همیشه به ادامهٔ pipeline می‌فرستد، اما وقتی این متغیر را به‌روز کنیم می‌توانیم کنترل کنیم برای هر primitive به کدام وجه cubemap رندر شود. البته این فقط وقتی کار می‌کند که یک texture از نوع cubemap به framebuffer فعال وصل شده باشد.

```glsl
#version 330 core
layout (triangles) in;
layout (triangle_strip, max_vertices=18) out;

uniform mat4 shadowMatrices[6];

out vec4 FragPos; // FragPos from GS (output per emitvertex)

void main()
{
    for(int face = 0; face < 6; ++face)
    {
        gl_Layer = face; // built-in variable that specifies to which face we render.
        for(int i = 0; i < 3; ++i) // for each triangle vertex
        {
            FragPos = gl_in[i].gl_Position;
            gl_Position = shadowMatrices[face] * FragPos;
            EmitVertex();
        }    
        EndPrimitive();
    }
}
```

این geometry shader نسبتاً سر راست است. یک مثلث را به‌عنوان ورودی می‌گیریم و در مجموع ۶ مثلث خروجی می‌دهیم (۶ ضرب در ۳ می‌شود ۱۸ vertex). در تابع `main` روی ۶ وجه cubemap حلقه می‌زنیم و هر وجه را با ذخیرهٔ عدد صحیح `face` در `gl_Layer` به‌عنوان وجه خروجی مشخص می‌کنیم. سپس مثلث‌های خروجی را با تبدیل هر vertex ورودی در فضای world به فضای نور مربوطه، یعنی ضرب `FragPos` در ماتریس تبدیل فضای نور آن وجه، تولید می‌کنیم. توجه کنید که متغیر `FragPos` حاصل را هم به fragment shader می‌فرستیم، چون برای محاسبهٔ مقدار عمق به آن نیاز داریم.

در فصل قبل از یک fragment shader خالی استفاده کردیم و گذاشتیم OpenGL مقادیر عمق depth map را خودش پیدا کند. این بار عمق (خطی) خودمان را محاسبه می‌کنیم: فاصلهٔ خطی بین موقعیت نزدیک‌ترین fragment و موقعیت منبع نور. محاسبهٔ مقادیر عمق توسط خودمان محاسبات بعدی سایه را کمی شهودی‌تر می‌کند.

```glsl
#version 330 core
in vec4 FragPos;

uniform vec3 lightPos;
uniform float far_plane;

void main()
{
    // get distance between fragment and light source
    float lightDistance = length(FragPos.xyz - lightPos);
    
    // map to [0;1] range by dividing by far_plane
    lightDistance = lightDistance / far_plane;
    
    // write this as modified depth
    gl_FragDepth = lightDistance;
}
```

fragment shader `FragPos` را از geometry shader، بردار موقعیت نور و مقدار far plane مربوط به frustum را به‌عنوان ورودی می‌گیرد. اینجا فاصلهٔ بین fragment و منبع نور را حساب می‌کنیم، آن را به بازهٔ [`0`,`1`] نگاشت می‌کنیم و به‌عنوان مقدار عمق fragment می‌نویسیم.

رندر صحنه با این shaderها و در حالی که framebuffer object متصل به cubemap فعال است، باید یک depth cubemap کاملاً پرشده برای محاسبات سایه در pass دوم به شما بدهد.

## Omnidirectional shadow maps

با آماده شدن همه‌چیز وقت رندر سایه‌های omnidirectional واقعی است. روش مشابه فصل directional shadow mapping است، با این تفاوت که این بار به‌جای یک texture دوبعدی یک texture از نوع cubemap را bind می‌کنیم و متغیر far plane مربوط به projection نور را هم به shaderها می‌دهیم.

```csharp
GL.Viewport(0, 0, ScreenWidth, ScreenHeight);
GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
shader.Use();  
// ... send uniforms to shader (including light's far_plane value)
GL.ActiveTexture(TextureUnit.Texture0);
GL.BindTexture(TextureTarget.TextureCubeMap, depthCubemap);
// ... bind other textures
RenderScene();
```

تابع `renderScene` اینجا چند مکعب را در یک اتاق مکعبی بزرگ و پخش‌شده دور یک منبع نور در مرکز صحنه رندر می‌کند.

vertex shader و fragment shader بیشتر شبیه shaderهای اصلی shadow mapping هستند: تفاوت در این است که fragment shader دیگر به موقعیت fragment در فضای نور نیاز ندارد، چون حالا می‌توانیم مقادیر عمق را با یک بردار جهت نمونه‌برداری کنیم.

به همین دلیل vertex shader لازم نیست بردارهای موقعیتش را به فضای نور تبدیل کند، پس می‌توانیم متغیر `FragPosLightSpace` را حذف کنیم:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 1) in vec3 aNormal;
layout (location = 2) in vec2 aTexCoords;

out vec2 TexCoords;

out VS_OUT {
    vec3 FragPos;
    vec3 Normal;
    vec2 TexCoords;
} vs_out;

uniform mat4 projection;
uniform mat4 view;
uniform mat4 model;

void main()
{
    vs_out.FragPos = vec3(model * vec4(aPos, 1.0));
    vs_out.Normal = transpose(inverse(mat3(model))) * aNormal;
    vs_out.TexCoords = aTexCoords;
    gl_Position = projection * view * model * vec4(aPos, 1.0);
}
```

کد نورپردازی <bdi>Blinn-Phong</bdi> در fragment shader دقیقاً همان است که قبلاً داشتیم، با یک ضرب سایه در انتها:

```glsl
#version 330 core
out vec4 FragColor;

in VS_OUT {
    vec3 FragPos;
    vec3 Normal;
    vec2 TexCoords;
} fs_in;

uniform sampler2D diffuseTexture;
uniform samplerCube depthMap;

uniform vec3 lightPos;
uniform vec3 viewPos;

uniform float far_plane;

float ShadowCalculation(vec3 fragPos)
{
    [...]
}

void main()
{           
    vec3 color = texture(diffuseTexture, fs_in.TexCoords).rgb;
    vec3 normal = normalize(fs_in.Normal);
    vec3 lightColor = vec3(0.3);
    // ambient
    vec3 ambient = 0.3 * color;
    // diffuse
    vec3 lightDir = normalize(lightPos - fs_in.FragPos);
    float diff = max(dot(lightDir, normal), 0.0);
    vec3 diffuse = diff * lightColor;
    // specular
    vec3 viewDir = normalize(viewPos - fs_in.FragPos);
    vec3 reflectDir = reflect(-lightDir, normal);
    float spec = 0.0;
    vec3 halfwayDir = normalize(lightDir + viewDir);  
    spec = pow(max(dot(normal, halfwayDir), 0.0), 64.0);
    vec3 specular = spec * lightColor;    
    // calculate shadow
    float shadow = ShadowCalculation(fs_in.FragPos);                      
    vec3 lighting = (ambient + (1.0 - shadow) * (diffuse + specular)) * color;    
    
    FragColor = vec4(lighting, 1.0);
}
```

چند تفاوت ظریف وجود دارد: کد نورپردازی همان است، اما حالا یک uniform از نوع `samplerCube` داریم و تابع `ShadowCalculation` به‌جای موقعیت fragment در فضای نور، موقعیت fragment فعلی را به‌عنوان آرگومان می‌گیرد. همچنین مقدار `far_plane` مربوط به frustum نور را هم اضافه کرده‌ایم که بعداً به آن نیاز خواهیم داشت.

بزرگ‌ترین تفاوت در محتوای تابع `ShadowCalculation` است که حالا به‌جای یک texture دوبعدی از یک cubemap مقادیر عمق را نمونه‌برداری می‌کند. بیایید محتوای آن را گام‌به‌گام بررسی کنیم.

اولین کاری که باید بکنیم بازیابی عمق از cubemap است. شاید از بخش cubemap همین فصل یادتان باشد که عمق را به‌صورت فاصلهٔ خطی بین fragment و موقعیت نور ذخیره کردیم؛ اینجا هم رویکرد مشابهی داریم:

```glsl
float ShadowCalculation(vec3 fragPos)
{
    vec3 fragToLight = fragPos - lightPos; 
    float closestDepth = texture(depthMap, fragToLight).r;
}
```

اینجا بردار تفاضل بین موقعیت fragment و موقعیت نور را می‌گیریم و از آن به‌عنوان بردار جهت برای نمونه‌برداری از cubemap استفاده می‌کنیم. بردار جهت لازم نیست برای نمونه‌برداری از cubemap یک بردار واحد باشد، پس نیازی به normalize کردن آن نیست. مقدار `closestDepth` حاصل، مقدار عمق normalize‌شدهٔ بین منبع نور و نزدیک‌ترین fragment قابل‌مشاهده برای آن است.

مقدار `closestDepth` فعلاً در بازهٔ [`0`,`1`] است، پس ابتدا با ضرب در `far_plane` آن را به [`0`,`far_plane`] برمی‌گردانیم.

```glsl
closestDepth *= far_plane;
```

سپس مقدار عمق بین fragment فعلی و منبع نور را به دست می‌آوریم که با توجه به نحوهٔ محاسبهٔ مقادیر عمق در cubemap، به‌آسانی با گرفتن طول `fragToLight` به دست می‌آید:

```glsl
float currentDepth = length(fragToLight);
```

این یک مقدار عمق در همان بازه (یا بازه‌ای بزرگ‌تر) از `closestDepth` برمی‌گرداند.

حالا می‌توانیم هر دو مقدار عمق را مقایسه کنیم تا ببینیم کدام نزدیک‌تر است و تعیین کنیم fragment فعلی در سایه است یا نه. همچنین یک <bdi>shadow bias</bdi> اضافه می‌کنیم تا همان‌طور که در فصل [قبل](https://learnopengl.com/Advanced-Lighting/Shadows/Shadow-Mapping) بحث شد، <bdi>shadow acne</bdi> نداشته باشیم.

```glsl
float bias = 0.05; 
float shadow = currentDepth -  bias > closestDepth ? 1.0 : 0.0;
```

`ShadowCalculation` کامل به این شکل درمی‌آید:

```glsl
float ShadowCalculation(vec3 fragPos)
{
    // get vector between fragment position and light position
    vec3 fragToLight = fragPos - lightPos;
    // use the light to fragment vector to sample from the depth map    
    float closestDepth = texture(depthMap, fragToLight).r;
    // it is currently in linear range between [0,1]. Re-transform back to original value
    closestDepth *= far_plane;
    // now get current linear depth as the length between the fragment and light position
    float currentDepth = length(fragToLight);
    // now test for shadows
    float bias = 0.05; 
    float shadow = currentDepth -  bias > closestDepth ? 1.0 : 0.0;

    return shadow;
}
```

با این shaderها همین حالا سایه‌های نسبتاً خوبی داریم و این بار در همهٔ جهت‌های اطراف یک نور نقطه‌ای. با یک نور نقطه‌ای که در مرکز یک صحنهٔ ساده قرار گرفته، چیزی شبیه این خواهد بود:

![سایه‌های نقطه‌ای omnidirectional در OpenGL](assets/advanced-lighting/point_shadows.png)

می‌توانید کد منبع این دمو را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/3.2.1.point_shadows/point_shadows.cpp) پیدا کنید.

### Visualizing cubemap depth buffer (نمایش depth buffer مربوط به cubemap)

اگر شما هم شبیه من باشید، احتمالاً بار اول این را درست انجام نمی‌دهید، پس منطقی است کمی debug کنیم و یکی از بدیهی‌ترین بررسی‌ها این است که ببینیم depth map درست ساخته شده یا نه. یک ترفند ساده برای نمایش depth buffer این است که متغیر `closestDepth` را در تابع `ShadowCalculation` بگیریم و آن را این‌طور نمایش دهیم:

```glsl
FragColor = vec4(vec3(closestDepth / far_plane), 1.0);
```

نتیجه یک صحنهٔ خاکستری است که در آن هر رنگ نمایانگر مقادیر عمق خطی صحنه است:

![نمایش depth cubemap مربوط به omnidirectional shadow maps](assets/advanced-lighting/point_shadows_depth_cubemap.png)

همچنین می‌توانید نواحی‌ای را که قرار است سایه‌دار شوند روی دیوار بیرونی ببینید. اگر ظاهرش تا حدی شبیه این بود، می‌دانید depth cubemap درست تولید شده است.

## PCF

چون omnidirectional shadow mapها بر همان اصول shadow mapping سنتی استوارند، artifactهای وابسته به رزولوشن مشابهی هم دارند. اگر به‌اندازهٔ کافی زوم کنید دوباره لبه‌های دندانه‌دار را می‌بینید. **Percentage-closer filtering** یا <bdi>PCF</bdi> به ما اجازه می‌دهد این لبه‌های دندانه‌دار را با فیلتر کردن چند نمونه در اطراف موقعیت fragment و میانگین‌گیری نتایج نرم کنیم.

اگر همان فیلتر PCF ساده فصل قبل را بگیریم و یک بُعد سوم به آن اضافه کنیم، به این می‌رسیم:

```glsl
float shadow  = 0.0;
float bias    = 0.05; 
float samples = 4.0;
float offset  = 0.1;
for(float x = -offset; x < offset; x += offset / (samples * 0.5))
{
    for(float y = -offset; y < offset; y += offset / (samples * 0.5))
    {
        for(float z = -offset; z < offset; z += offset / (samples * 0.5))
        {
            float closestDepth = texture(depthMap, fragToLight + vec3(x, y, z)).r; 
            closestDepth *= far_plane;   // undo mapping [0;1]
            if(currentDepth - bias > closestDepth)
                shadow += 1.0;
        }
    }
}
shadow /= (samples * samples * samples);
```

این کد چندان با کد shadow mapping سنتی فرق ندارد. offsetهای texture را برای هر محور بر اساس تعداد ثابتی نمونه به‌صورت پویا محاسبه و اضافه می‌کنیم. برای هر نمونه فرایند اصلی سایه را روی جهت نمونه‌برداری با offset تکرار می‌کنیم و در انتها نتایج را میانگین می‌گیریم.

سایه‌ها حالا نرم‌تر و صاف‌تر به نظر می‌رسند و نتایج باورپذیرتری می‌دهند.

![سایه‌های نرم با omnidirectional shadow mapping در OpenGL با استفاده از PCF](assets/advanced-lighting/point_shadows_soft.png)

با این حال، با تنظیم `samples` روی `4.0` برای هر fragment در مجموع `64` نمونه می‌گیریم که خیلی زیاد است!

چون بیشتر این نمونه‌ها زائد هستند، به این معنا که نزدیک بردار جهت اصلی نمونه‌برداری می‌کنند، شاید منطقی‌تر باشد فقط در جهت‌های عمود بر بردار جهت نمونه‌برداری کنیم. اما چون راهی (آسان) برای پیدا کردن اینکه کدام زیرجهت‌ها زائدند وجود ندارد، این کار دشوار می‌شود. یک ترفند که می‌توانیم استفاده کنیم گرفتن آرایه‌ای از جهت‌های offset است که همگی تقریباً از هم جدا (separable) هستند، یعنی هر کدام به جهتی کاملاً متفاوت اشاره می‌کند. این کار تعداد زیرجهت‌های نزدیک به هم را به‌شدت کاهش می‌دهد. در ادامه چنین آرایه‌ای با حداکثر `20` جهت offset آمده است:

```glsl
vec3 sampleOffsetDirections[20] = vec3[]
(
   vec3( 1,  1,  1), vec3( 1, -1,  1), vec3(-1, -1,  1), vec3(-1,  1,  1), 
   vec3( 1,  1, -1), vec3( 1, -1, -1), vec3(-1, -1, -1), vec3(-1,  1, -1),
   vec3( 1,  1,  0), vec3( 1, -1,  0), vec3(-1, -1,  0), vec3(-1,  1,  0),
   vec3( 1,  0,  1), vec3(-1,  0,  1), vec3( 1,  0, -1), vec3(-1,  0, -1),
   vec3( 0,  1,  1), vec3( 0, -1,  1), vec3( 0, -1, -1), vec3( 0,  1, -1)
);
```

از این‌جا می‌توانیم الگوریتم PCF را طوری تطبیق دهیم که تعداد ثابتی نمونه از `sampleOffsetDirections` بگیرد و از آن‌ها برای نمونه‌برداری از cubemap استفاده کند. مزیت این کار این است که برای رسیدن به نتایج ظاهراً مشابه به نمونه‌های بسیار کمتری نیاز داریم.

```glsl
float shadow = 0.0;
float bias   = 0.15;
int samples  = 20;
float viewDistance = length(viewPos - fragPos);
float diskRadius = 0.05;
for(int i = 0; i < samples; ++i)
{
    float closestDepth = texture(depthMap, fragToLight + sampleOffsetDirections[i] * diskRadius).r;
    closestDepth *= far_plane;   // undo mapping [0;1]
    if(currentDepth - bias > closestDepth)
        shadow += 1.0;
}
shadow /= float(samples);
```

اینجا چند offset را که با یک `diskRadius` مقیاس شده‌اند، دور بردار جهت اصلی `fragToLight` اضافه می‌کنیم تا از cubemap نمونه‌برداری کنیم.

ترفند جالب دیگری که می‌توانیم اینجا به کار ببریم این است که `diskRadius` را بر اساس فاصلهٔ بیننده از fragment تغییر دهیم، به‌طوری که سایه‌ها وقتی دور هستند نرم‌تر و وقتی نزدیک‌اند تیزتر باشند.

```glsl
float diskRadius = (1.0 + (viewDistance / far_plane)) / 25.0;
```

نتایج الگوریتم PCF به‌روزشده سایه‌های نرمی به همان خوبی، و شاید بهتر، می‌دهد:

![سایه‌های نرم با omnidirectional shadow mapping در OpenGL با استفاده از PCF، کارآمدتر](assets/advanced-lighting/point_shadows_soft_better.png)

البته `bias`ای که به هر نمونه اضافه می‌کنیم به‌شدت به زمینه (context) وابسته است و همیشه بر اساس صحنه‌ای که با آن کار می‌کنید نیاز به تنظیم دارد. با همهٔ مقادیر بازی کنید و ببینید چطور روی صحنه اثر می‌گذارند.

می‌توانید کد نهایی را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/3.2.2.point_shadows_soft/point_shadows_soft.cpp) پیدا کنید.

باید اشاره کنم که استفاده از geometry shaderها برای تولید یک depth map لزوماً سریع‌تر از رندر صحنه به‌صورت ۶ بار، یک بار برای هر وجه، نیست. استفاده از geometry shader به این شکل هزینه‌های کارایی خاص خودش را دارد که ممکن است از سودی که در وهلهٔ اول از استفاده‌اش می‌بریم بیشتر باشد. البته این به نوع محیط، درایورهای خاص کارت گرافیک و عوامل بسیار دیگر بستگی دارد. پس اگر واقعاً می‌خواهید بیشترین بهره را از سیستم‌تان ببرید، حتماً هر دو روش را profile کنید و روش کارآمدتر را برای صحنهٔ خود انتخاب کنید.

## Additional resources (منابع بیشتر)

- [Multipass Shadow Mapping With Point Lights](http://ogldev.atspace.co.uk/www/tutorial43/tutorial43.html): آموزش omnidirectional shadow mapping از ogldev.
- [Omni-directional Shadows](http://www.cg.tuwien.ac.at/~husky/RTR/OmnidirShadows-whyCaps.pdf): مجموعهٔ اسلایدهای خوب دربارهٔ omnidirectional shadow mapping از Peter Houska.

:::translator-note
**نمونهٔ C# این فصل:** `samples/35-point-shadows` (نسخهٔ نهایی `3.2.2.point_shadows_soft` از مخزن رسمی). صحنه: یک اتاق مکعبی بزرگ (با `reverse_normals`) و پنج مکعب چوبی، با نوری که بر اساس زمان روی محور z حرکت می‌کند. کلیدها: `Space` روشن/خاموش کردن سایه‌ها؛ `WASD` و ماوس (با کلیک) برای دوربین.

- **فریم‌بافر ۰ نیست:** پس از رندر depth cubemap به‌جای `glBindFramebuffer(GL_FRAMEBUFFER, 0)` باید `GlControl.Framebuffer` (یا `GlControl.BindScreenFramebuffer()`) bind شود. viewport مرحلهٔ دوم هم از `FrameBufferWidth/Height` گرفته می‌شود.
- **ماتریس‌ها:** در GLM ترکیب `shadowProj * lookAt(...)` است؛ در OpenTK (بردار سطری) همان تبدیل `lookAt(...) * shadowProj` نوشته می‌شود و بدون transpose آپلود می‌شود؛ shader (`shadowMatrices[face] * FragPos`) بدون تغییر می‌ماند. ترکیب مدل مکعب چرخان: `glm`: translate ← rotate ← scale؛ در C#: `scale * rotate * translate`. نام uniformهای آرایه‌ای به شکل `$"shadowMatrices[{i}]"` ساخته می‌شود.
- **`glFramebufferTexture` و `gl_Layer`:** `GL.FramebufferTexture(FramebufferTarget, FramebufferAttachment, int texture, int level)` در مستندات XML بستهٔ OpenTK.Graphics 4.9.4 بررسی شد؛ geometry shader و `gl_Layer` به OpenGL 3.2 به بالا نیاز دارند و context نمونه 3.3 core است. زمان (`glfwGetTime`) با جمع‌کردن `TimeSpan delta` رویداد `Render` جایگزین شده است.
- **نام آرایهٔ offset:** متن صفحه آرایه را `sampleOffsetDirections` می‌نامد؛ shader مخزن (که در نمونه استفاده شده) همان را `gridSamplingDisk` می‌نامد و کاملاً همان 20 جهت را دارد. shader نمونه همچنین uniform `shadows` (برای کلید Space) و `reverse_normals` را دارد که در متن صفحه نیامده‌اند.
- **اجرای واقعی:** کد نمونه فقط با یک کپی با `net10.0-windows` و SDK نسخهٔ 10 کامپایل شد (۰ خطا، ۰ هشدار)؛ هرگز اجرا نشده است. رفتار depth cubemap به‌عنوان attachment در کنار FBO خود GLWpfControl روی ماشین ما بررسی نشده است.
:::

:::tabs
```csharp include=samples/35-point-shadows/MainWindow.xaml.cs title="35-point-shadows / MainWindow.xaml.cs"
```

```glsl include=samples/35-point-shadows/shaders/point_shadows_depth.vs title="shaders/point_shadows_depth.vs"
```

```glsl include=samples/35-point-shadows/shaders/point_shadows_depth.gs title="shaders/point_shadows_depth.gs"
```

```glsl include=samples/35-point-shadows/shaders/point_shadows_depth.fs title="shaders/point_shadows_depth.fs"
```

```glsl include=samples/35-point-shadows/shaders/point_shadows.vs title="shaders/point_shadows.vs"
```

```glsl include=samples/35-point-shadows/shaders/point_shadows.fs title="shaders/point_shadows.fs"
```
:::
