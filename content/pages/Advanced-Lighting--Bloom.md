---
id: Advanced-Lighting/Bloom
title: Bloom
titleFa: Bloom (درخشش)
---

منابع نور درخشان و نواحی بسیار روشن اغلب به‌سختی به بیننده منتقل می‌شوند، چون بازهٔ شدت روشنایی یک نمایشگر محدود است. یکی از راه‌های متمایز کردن منابع نور درخشان روی نمایشگر این است که آن‌ها را بدرخشانیم؛ در این حالت نور دور منبع نور *نشت* می‌کند. این کار در عمل به بیننده این توهم را می‌دهد که این منابع نور یا نواحی روشن واقعاً بسیار پرنور هستند.

این نشت نور، یا افکت درخشش، با یک افکت <bdi>post-processing</bdi> به نام **<bdi>Bloom</bdi>** به دست می‌آید. Bloom به همهٔ نواحی بسیار روشن صحنه یک افکت شبیه درخشش می‌دهد. نمونه‌ای از یک صحنه با درخشش و بدون آن را می‌توانید در زیر ببینید (تصویر از Epic Games):

![نمونه‌ای از یک صحنه با افکت Bloom و بدون آن](assets/advanced-lighting/bloom_example.png)

Bloom نشانه‌های بصری قابل‌توجهی دربارهٔ روشنایی اشیاء می‌دهد. وقتی ظریف انجام شود (کاری که برخی بازی‌ها به‌شدت در آن شکست می‌خورند)، Bloom نورپردازی صحنه را به‌طور چشمگیری تقویت می‌کند و دامنهٔ وسیعی از افکت‌های دراماتیک را ممکن می‌سازد.

Bloom در ترکیب با رندر [<bdi>HDR</bdi>](https://learnopengl.com/Advanced-Lighting/HDR) بهترین کارایی را دارد. یک تصور نادرست رایج این است که HDR همان Bloom است، چون خیلی‌ها این دو اصطلاح را به‌جای هم به کار می‌برند. اما این دو تکنیک کاملاً متفاوتند و برای مقاصد متفاوتی استفاده می‌شوند. همان‌طور که می‌شود HDR را بدون افکت Bloom به کار برد، می‌شود Bloom را هم با framebufferهای پیش‌فرض ۸ بیتی پیاده‌سازی کرد. فقط HDR پیاده‌سازی Bloom را مؤثرتر می‌کند (همان‌طور که بعداً خواهیم دید).

برای پیاده‌سازی Bloom، یک صحنهٔ نورپردازی‌شده را مثل همیشه رندر می‌کنیم و هم <bdi>color buffer</bdi> HDR صحنه و هم تصویری از صحنه را که فقط نواحی روشنش در آن دیده می‌شود استخراج می‌کنیم. سپس این تصویر روشنایی استخراج‌شده را blur می‌کنیم و نتیجه را روی تصویر اصلی صحنهٔ HDR اضافه می‌کنیم.

بیایید این فرایند را گام‌به‌گام نشان دهیم. صحنه‌ای پر از ۴ منبع نور درخشان را رندر می‌کنیم که به‌شکل مکعب‌های رنگی نمایش داده شده‌اند. مقدار روشنایی این مکعب‌های نور رنگی بین `1.5` و `15.0` است. اگر این صحنه را در یک color buffer از نوع HDR رندر کنیم، چنین دیده می‌شود:

![تصویر یک صحنهٔ HDR که باید به آن افکت bloom یا درخشش را در OpenGL اضافه کنیم](assets/advanced-lighting/bloom_scene.png)

این texture مربوط به color buffer از نوع HDR را می‌گیریم و همهٔ fragmentهایی را که از یک روشنایی مشخص بیشتر می‌شوند استخراج می‌کنیم. نتیجه تصویری است که فقط نواحی رنگی روشن را نشان می‌دهد، چون شدت fragmentهای آن‌ها از یک آستانه (threshold) بیشتر بوده است:

![نواحی روشنی که از یک صحنه برای افکت post-processing مربوط به bloom یا درخشش در OpenGL استخراج شده‌اند](assets/advanced-lighting/bloom_extracted.png)

سپس این texture روشناییِ آستانه‌گذاری‌شده را می‌گیریم و نتیجه را blur می‌کنیم. قدرت افکت Bloom تا حد زیادی به بازه و قدرت فیلتر blur مورد استفاده بستگی دارد.

![نواحی روشن استخراج‌شده برای افکت درخشش یا bloom در OpenGL، blur شده‌اند](assets/advanced-lighting/bloom_blurred.png)

texture blur‌شدهٔ حاصل چیزی است که برای به دست آوردن افکت درخشش یا نشت نور از آن استفاده می‌کنیم. این texture blur‌شده روی texture اصلی صحنهٔ HDR اضافه می‌شود. چون نواحی روشن به‌خاطر فیلتر blur هم در عرض و هم در ارتفاع گسترش یافته‌اند، نواحی روشن صحنه به‌نظر می‌رسد که می‌درخشند یا نور *نشت* می‌کنند.

![نمونه‌ای از افکت post-processing مربوط به Bloom یا درخشش در OpenGL همراه با HDR](assets/advanced-lighting/bloom_small.png)

Bloom به‌تنهایی تکنیک پیچیده‌ای نیست، اما درست انجام دادنش دشوار است. بیشتر کیفیت بصری آن به کیفیت و نوع فیلتر blur مورد استفاده برای blur کردن نواحی روشنایی استخراج‌شده بستگی دارد. فقط با تغییر دادن فیلتر blur می‌توان کیفیت افکت Bloom را به‌شدت تغییر داد.

پیروی از این گام‌ها افکت post-processing مربوط به Bloom را به ما می‌دهد. تصویر بعدی گام‌های لازم برای پیاده‌سازی Bloom را به‌طور خلاصه نشان می‌دهد:

![گام‌های لازم برای پیاده‌سازی افکت post-processing مربوط به bloom یا درخشش در OpenGL](assets/advanced-lighting/bloom_steps.png)

گام اول این است که همهٔ رنگ‌های روشن یک صحنه را بر اساس یک آستانه استخراج کنیم. بیایید اول به همین بپردازیم.

## Extracting bright color (استخراج رنگ‌های روشن)

گام اول از ما می‌خواهد دو تصویر از یک صحنهٔ رندرشده استخراج کنیم. می‌توانستیم صحنه را دو بار رندر کنیم، هر بار روی یک framebuffer متفاوت و با shaderهای متفاوت، اما می‌توانیم از یک ترفند کوچک و جالب به نام **<bdi>Multiple Render Targets</bdi> (MRT)** هم استفاده کنیم که به ما اجازه می‌دهد بیش از یک خروجی برای fragment shader مشخص کنیم؛ این کار امکان می‌دهد دو تصویر اول را در یک <bdi>render pass</bdi> استخراج کنیم. با قرار دادن یک layout location specifier پیش از خروجی fragment shader می‌توانیم کنترل کنیم fragment shader در کدام color buffer بنویسد:

```glsl
layout (location = 0) out vec4 FragColor;
layout (location = 1) out vec4 BrightColor;
```

این فقط وقتی کار می‌کند که واقعاً چند بافر برای نوشتن داشته باشیم. برای استفاده از چند خروجی fragment shader، لازم است چند color buffer به <bdi>framebuffer object</bdi> فعلاً bind‌شده وصل شده باشد. شاید از فصل [framebufferها](https://learnopengl.com/Advanced-OpenGL/Framebuffers) به خاطر داشته باشید که هنگام وصل کردن یک texture به‌عنوان color buffer یک framebuffer می‌توانیم شمارهٔ color attachment را مشخص کنیم. تا اینجا همیشه از `GL_COLOR_ATTACHMENT0` استفاده کرده‌ایم، اما با استفاده از `GL_COLOR_ATTACHMENT1` هم می‌توانیم دو color buffer را به یک framebuffer object وصل کنیم:

```csharp
// set up floating point framebuffer to render scene to
int hdrFbo = GL.GenFramebuffer();
GL.BindFramebuffer(FramebufferTarget.Framebuffer, hdrFbo);
int[] colorBuffers = new int[2];
GL.GenTextures(2, colorBuffers);
for (int i = 0; i < 2; i++)
{
    GL.BindTexture(TextureTarget.Texture2D, colorBuffers[i]);
    GL.TexImage2D(
        TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba16f, ScreenWidth, ScreenHeight, 0,
        PixelFormat.Rgba, PixelType.Float, IntPtr.Zero
    );
    GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
    GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
    GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
    GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
    // attach texture to framebuffer
    GL.FramebufferTexture2D(
        FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0 + i, TextureTarget.Texture2D, colorBuffers[i], 0
    );
}
```

باید به OpenGL صریحاً بگوییم که از طریق `glDrawBuffers` در چند color buffer رندر می‌کنیم. OpenGL به‌طور پیش‌فرض فقط در اولین color attachment یک framebuffer رندر می‌کند و بقیه را نادیده می‌گیرد. این کار را می‌توانیم با دادن آرایه‌ای از enumهای color attachment که می‌خواهیم در عملیات بعدی در آن‌ها رندر شود انجام دهیم:

```csharp
DrawBuffersEnum[] attachments = [DrawBuffersEnum.ColorAttachment0, DrawBuffersEnum.ColorAttachment1];
GL.DrawBuffers(2, attachments);
```

هنگام رندر در این framebuffer، هر وقت یک fragment shader از layout location specifier استفاده کند، color buffer متناظر برای رندر کردن آن fragment به کار می‌رود. این عالی است، چون یک render pass اضافه برای استخراج نواحی روشن صرفه‌جویی می‌شود، زیرا حالا می‌توانیم آن‌ها را مستقیماً از fragmentی که قرار است رندر شود استخراج کنیم:

```glsl
#version 330 core
layout (location = 0) out vec4 FragColor;
layout (location = 1) out vec4 BrightColor;

[...]

void main()
{            
    [...] // first do normal lighting calculations and output results
    FragColor = vec4(lighting, 1.0);
    // check whether fragment output is higher than threshold, if so output as brightness color
    float brightness = dot(FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    if(brightness > 1.0)
        BrightColor = vec4(FragColor.rgb, 1.0);
    else
        BrightColor = vec4(0.0, 0.0, 0.0, 1.0);
}
```

اینجا ابتدا نورپردازی را مثل همیشه محاسبه می‌کنیم و آن را به متغیر خروجی fragment shader اول یعنی `FragColor` می‌دهیم. سپس از آنچه اکنون در `FragColor` ذخیره شده برای تشخیص اینکه روشنایی‌اش از یک آستانهٔ مشخص بیشتر است یا نه استفاده می‌کنیم. روشنایی یک fragment را با تبدیل درست آن به خاکستری (grayscale) محاسبه می‌کنیم (با گرفتن ضرب داخلی دو بردار، در واقع هر مؤلفهٔ دو بردار را در هم ضرب می‌کنیم و نتایج را با هم جمع می‌کنیم). اگر روشنایی از آستانه بیشتر باشد، رنگ را در color buffer دوم می‌نویسیم. همین کار را برای مکعب‌های نور هم انجام می‌دهیم.

این همچنین نشان می‌دهد چرا Bloom با رندر HDR فوق‌العاده خوب کار می‌کند. چون در high dynamic range رندر می‌کنیم، مقادیر رنگ می‌توانند از `1.0` بیشتر شوند و این به ما اجازه می‌دهد آستانهٔ روشنایی را بیرون از بازهٔ پیش‌فرض تعیین کنیم و کنترل بسیار بیشتری روی آنچه «روشن» حساب می‌شود داشته باشیم. بدون HDR مجبور می‌شدیم آستانه را کمتر از `1.0` بگذاریم؛ این هنوز ممکن است، اما نواحی خیلی سریع‌تر روشن به حساب می‌آیند. این گاهی باعث می‌شود افکت درخشش بیش از حد غالب شود (مثلاً برفِ سفید درخشان را در نظر بگیرید).

با این دو color buffer یک تصویر از صحنه به‌صورت عادی و یک تصویر از نواحی روشن استخراج‌شده داریم؛ هر دو در یک render pass واحد تولید شده‌اند.

![تصویر دو color buffer که از یک render pass واحد با چند color attachment برای افکت bloom یا درخشش در OpenGL به دست آمده‌اند](assets/advanced-lighting/bloom_attachments.png)

با داشتن تصویر نواحی روشن استخراج‌شده، حالا باید آن را blur کنیم. می‌توانیم این کار را با یک box filter ساده انجام دهیم، همان‌طور که در بخش post-processing فصل framebufferها کردیم، اما ترجیح می‌دهیم از یک فیلتر blur پیشرفته‌تر (و با ظاهر بهتر) به نام **<bdi>Gaussian blur</bdi>** استفاده کنیم.

## Gaussian blur

در blur فصل post-processing میانگین همهٔ پیکسل‌های اطراف یک تصویر را می‌گرفتیم. این روش blur ساده‌ای می‌دهد، اما بهترین نتیجه را نمی‌دهد. Gaussian blur بر پایهٔ منحنی گاوسی است که معمولاً به‌عنوان *منحنی زنگوله‌ای* توصیف می‌شود؛ منحنی‌ای که نزدیک مرکزش مقادیر بالایی می‌دهد و به‌تدریج با فاصله کاهش می‌یابد. منحنی گاوسی را می‌شود به شکل‌های مختلف ریاضی نوشت، اما معمولاً شکل کلی زیر را دارد:

![تصویر یک منحنی گاوسی که برای blur کردن تصویر bloom یا درخشش در OpenGL به کار می‌رود](assets/advanced-lighting/bloom_gaussian.png)

چون منحنی گاوسی نزدیک مرکزش مساحت بیشتری دارد، استفاده از مقادیرش به‌عنوان وزن برای blur کردن یک تصویر نتایج طبیعی‌تری می‌دهد، زیرا نمونه‌های نزدیک‌تر اولویت بیشتری دارند. برای مثال اگر یک جعبهٔ ۳۲×۳۲ را دور یک fragment نمونه‌برداری کنیم، هرچه فاصله از fragment بیشتر شود وزن‌های کوچک‌تر و کوچک‌تری به کار می‌بریم؛ این blur بهتر و واقع‌گرایانه‌تری می‌دهد که به آن **Gaussian blur** می‌گویند.

برای پیاده‌سازی یک فیلتر Gaussian blur به یک جعبهٔ دوبعدی از وزن‌ها نیاز داریم که می‌توان آن را از معادلهٔ منحنی گاوسی دوبعدی به دست آورد. مشکل این رویکرد این است که خیلی زود از نظر کارایی بسیار سنگین می‌شود. برای مثال یک blur kernel با اندازهٔ ۳۲ در ۳۲ را در نظر بگیرید؛ این کار برای هر fragment در مجموع ۱۰۲۴ بار نمونه‌برداری از texture لازم دارد!

خوشبختانه معادلهٔ گاوسی یک ویژگی بسیار جالب دارد که اجازه می‌دهد معادلهٔ دوبعدی را به دو معادلهٔ یک‌بعدی کوچک‌تر تفکیک کنیم: یکی که وزن‌های افقی را توصیف می‌کند و دیگری که وزن‌های عمودی را. آن‌گاه ابتدا با وزن‌های افقی یک blur افقی روی texture صحنه انجام می‌دهیم و سپس روی texture حاصل یک blur عمودی. به‌خاطر این ویژگی نتایج دقیقاً یکسان هستند، اما این بار مقدار شگفت‌انگیزی در کارایی صرفه‌جویی می‌کنیم، چون به‌جای ۱۰۲۴ فقط ۳۲ + ۳۲ نمونه‌برداری لازم است! به این روش **<bdi>two-pass Gaussian blur</bdi>** می‌گویند.

![تصویر two-pass Gaussian blur که نتیجه‌ای مشابه Gaussian blur عادی دارد، اما در OpenGL کارایی زیادی صرفه‌جویی می‌کند](assets/advanced-lighting/bloom_gaussian_two_pass.png)

این یعنی باید یک تصویر را دست‌کم دو بار blur کنیم و این کار با استفاده از framebuffer objectها بهترین نتیجه را می‌دهد. به‌طور مشخص برای two-pass Gaussian blur قرار است framebufferهای *<bdi>ping-pong</bdi>* را پیاده‌سازی کنیم. این یک جفت framebuffer است که در آن‌ها به تعداد دفعات مشخص، color buffer مربوط به framebuffer دیگر را با یک افکت shader متناوب در color buffer مربوط به framebuffer فعلی رندر می‌کنیم و جایشان را عوض می‌کنیم. در واقع پیوسته framebufferی را که در آن رندر می‌کنیم و textureی را که با آن رسم می‌کنیم عوض می‌کنیم. این به ما اجازه می‌دهد ابتدا texture صحنه را در framebuffer اول blur کنیم، سپس color buffer مربوط به framebuffer اول را در framebuffer دوم blur کنیم، بعد color buffer مربوط به framebuffer دوم را در اولی، و همین‌طور ادامه دهیم.

پیش از پرداختن به framebufferها، بیایید ابتدا fragment shader مربوط به Gaussian blur را بررسی کنیم:

```glsl
#version 330 core
out vec4 FragColor;
  
in vec2 TexCoords;

uniform sampler2D image;
  
uniform bool horizontal;
uniform float weight[5] = float[] (0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);

void main()
{             
    vec2 tex_offset = 1.0 / textureSize(image, 0); // gets size of single texel
    vec3 result = texture(image, TexCoords).rgb * weight[0]; // current fragment's contribution
    if(horizontal)
    {
        for(int i = 1; i < 5; ++i)
        {
            result += texture(image, TexCoords + vec2(tex_offset.x * i, 0.0)).rgb * weight[i];
            result += texture(image, TexCoords - vec2(tex_offset.x * i, 0.0)).rgb * weight[i];
        }
    }
    else
    {
        for(int i = 1; i < 5; ++i)
        {
            result += texture(image, TexCoords + vec2(0.0, tex_offset.y * i)).rgb * weight[i];
            result += texture(image, TexCoords - vec2(0.0, tex_offset.y * i)).rgb * weight[i];
        }
    }
    FragColor = vec4(result, 1.0);
}
```

اینجا نمونهٔ نسبتاً کوچکی از وزن‌های گاوسی را می‌گیریم که هر کدام را برای دادن یک وزن مشخص به نمونه‌های افقی یا عمودی اطراف fragment فعلی به کار می‌بریم. می‌بینید که فیلتر blur را بر اساس مقداری که به uniform با نام `horizontal` می‌دهیم به یک بخش افقی و یک بخش عمودی تقسیم کرده‌ایم. فاصلهٔ offset را بر اساس اندازهٔ دقیق یک texel پایه‌گذاری می‌کنیم که از تقسیم `1.0` بر اندازهٔ texture (یک `vec2` که از `textureSize` به دست می‌آید) حاصل می‌شود.

برای blur کردن یک تصویر دو framebuffer ساده می‌سازیم که هر کدام فقط یک texture به‌عنوان color buffer دارند:

```csharp
int[] pingpongFbo = new int[2];
int[] pingpongBuffer = new int[2];
GL.GenFramebuffers(2, pingpongFbo);
GL.GenTextures(2, pingpongBuffer);
for (int i = 0; i < 2; i++)
{
    GL.BindFramebuffer(FramebufferTarget.Framebuffer, pingpongFbo[i]);
    GL.BindTexture(TextureTarget.Texture2D, pingpongBuffer[i]);
    GL.TexImage2D(
        TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba16f, ScreenWidth, ScreenHeight, 0,
        PixelFormat.Rgba, PixelType.Float, IntPtr.Zero
    );
    GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
    GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
    GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
    GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
    GL.FramebufferTexture2D(
        FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, TextureTarget.Texture2D, pingpongBuffer[i], 0
    );
}
```

سپس پس از اینکه یک texture از نوع HDR و یک texture روشنایی استخراج‌شده به دست آوردیم، ابتدا یکی از framebufferهای ping-pong را با texture روشنایی پر می‌کنیم و سپس تصویر را ۱۰ بار blur می‌کنیم (۵ بار افقی و ۵ بار عمودی):

```csharp
bool horizontal = true, firstIteration = true;
int amount = 10;
shaderBlur.Use();
for (int i = 0; i < amount; i++)
{
    GL.BindFramebuffer(FramebufferTarget.Framebuffer, pingpongFbo[horizontal ? 1 : 0]); 
    shaderBlur.SetBool("horizontal", horizontal);
    GL.BindTexture(
        TextureTarget.Texture2D, firstIteration ? colorBuffers[1] : pingpongBuffer[horizontal ? 0 : 1]
    ); 
    RenderQuad();
    horizontal = !horizontal;
    if (firstIteration)
        firstIteration = false;
}
GlControl.BindScreenFramebuffer(); // در GLFW: glBindFramebuffer(GL_FRAMEBUFFER, 0)
```

در هر تکرار یکی از دو framebuffer را بر اساس اینکه می‌خواهیم افقی blur کنیم یا عمودی bind می‌کنیم و color buffer مربوط به framebuffer دیگر را به‌عنوان textureای که باید blur شود bind می‌کنیم. در اولین تکرار به‌طور مشخص textureای را که می‌خواهیم blur کنیم (`brightnessTexture`) bind می‌کنیم، چون در غیر این صورت هر دو color buffer خالی می‌ماندند. با تکرار این فرایند ۱۰ بار، تصویر روشنایی یک Gaussian blur کامل پیدا می‌کند که ۵ بار تکرار شده است. این ساختار به ما اجازه می‌دهد هر تصویری را هر تعداد بار که بخواهیم blur کنیم؛ هرچه تکرارهای Gaussian blur بیشتر باشد، blur قوی‌تر است.

:::translator-note
**نام‌ها در کد:** در متن اصلی آرایهٔ texture‌ها در کد اول `pingpongBuffer` و در کد دوم `pingpongBuffers` نوشته شده است (یک اشتباه تایپی در منبع). در نسخهٔ C# هر دو جا `pingpongBuffer` آمده است. همچنین `glBindFramebuffer(GL_FRAMEBUFFER, 0)` به `GlControl.BindScreenFramebuffer()` تبدیل شده، چون framebuffer مربوط به GLWpfControl صفر نیست. `GL.DrawBuffers` در OpenTK یک آرایه از `DrawBuffersEnum` می‌گیرد.
:::

با blur کردن texture روشنایی استخراج‌شده به‌مدت ۵ بار، یک تصویر درست blur‌شده از همهٔ نواحی روشن صحنه به دست می‌آوریم.

![تصویر blur‌شده با Gaussian Blur از نواحی روشنایی استخراج‌شده برای افکت درخشش یا bloom در OpenGL](assets/advanced-lighting/bloom_blurred_large.png)

آخرین گام برای تکمیل افکت Bloom ترکیب این texture روشنایی blur‌شده با texture HDR صحنهٔ اصلی است.

## Blending both textures (ترکیب دو texture)

با texture HDR صحنه و یک texture روشنایی blur‌شده از صحنه، برای رسیدن به افکت بدنام Bloom یا درخشش فقط باید این دو را با هم ترکیب کنیم. در fragment shader نهایی (که بسیار شبیه چیزی است که در فصل [HDR](https://learnopengl.com/Advanced-Lighting/HDR) استفاده کردیم) هر دو texture را به‌صورت جمعی (additive) با هم blend می‌کنیم:

```glsl
#version 330 core
out vec4 FragColor;
  
in vec2 TexCoords;

uniform sampler2D scene;
uniform sampler2D bloomBlur;
uniform float exposure;

void main()
{             
    const float gamma = 2.2;
    vec3 hdrColor = texture(scene, TexCoords).rgb;      
    vec3 bloomColor = texture(bloomBlur, TexCoords).rgb;
    hdrColor += bloomColor; // additive blending
    // tone mapping
    vec3 result = vec3(1.0) - exp(-hdrColor * exposure);
    // also gamma correct while we're at it       
    result = pow(result, vec3(1.0 / gamma));
    FragColor = vec4(result, 1.0);
}
```

نکتهٔ جالب اینجاست که افکت Bloom را پیش از اعمال tone mapping اضافه می‌کنیم. به این ترتیب روشنایی اضافه‌شدهٔ Bloom هم به‌نرمی به بازهٔ LDR تبدیل می‌شود و در نتیجه نورپردازی نسبی بهتری به دست می‌آید.

با جمع شدن هر دو texture، همهٔ نواحی روشن صحنهٔ ما حالا افکت درخشش مناسبی پیدا می‌کنند:

![نمونه‌ای از افکت post-processing مربوط به Bloom یا درخشش در OpenGL همراه با HDR](assets/advanced-lighting/bloom.png)

مکعب‌های رنگی حالا بسیار روشن‌تر به‌نظر می‌رسند و توهم بهتری از اشیای نورافشان می‌دهند. این صحنهٔ نسبتاً ساده‌ای است، پس افکت Bloom اینجا خیلی چشمگیر نیست، اما در صحنه‌های خوب نورپردازی‌شده، وقتی درست پیکربندی شود می‌تواند تفاوت قابل‌توجهی ایجاد کند. سورس‌کد این دموی ساده را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/7.bloom/bloom.cpp) پیدا کنید.

برای این فصل از یک فیلتر Gaussian blur نسبتاً ساده استفاده کردیم که در هر جهت فقط ۵ نمونه می‌گیرد. با گرفتن نمونه‌های بیشتر در شعاع بزرگ‌تر یا تکرار فیلتر blur به تعداد دفعات اضافه می‌توانیم افکت blur را بهتر کنیم. چون کیفیت blur مستقیماً با کیفیت افکت Bloom ارتباط دارد، بهبود گام blur می‌تواند پیشرفت چشمگیری ایجاد کند. برخی از این بهبودها فیلترهای blur را با kernelهای blur در اندازه‌های مختلف ترکیب می‌کنند یا از چند منحنی گاوسی برای ترکیب انتخابی وزن‌ها استفاده می‌کنند. منابع بیشتر از Kalogirou و Epic Games نشان می‌دهند چگونه می‌توان با بهبود Gaussian blur افکت Bloom را به‌طور چشمگیری بهتر کرد.

## Additional resources (منابع بیشتر)

- [Efficient Gaussian Blur with linear sampling](http://rastergrid.com/blog/2010/09/efficient-gaussian-blur-with-linear-sampling/): Gaussian blur را بسیار خوب توصیف می‌کند و نشان می‌دهد چگونه می‌توان کارایی آن را با استفاده از نمونه‌برداری bilinear از texture در OpenGL بهبود داد.
- [Bloom Post Process Effect](https://web.archive.org/web/20190128205221/https://udk-legacy.unrealengine.com/udk/Three/Bloom.html): مقاله‌ای از Epic Games دربارهٔ بهبود افکت Bloom با ترکیب چند منحنی گاوسی برای وزن‌های آن.
- [How to do good Bloom for HDR rendering](http://kalogirou.net/2006/05/20/how-to-do-good-bloom-for-hdr-rendering/): مقاله‌ای از Kalogirou که توضیح می‌دهد چگونه می‌توان افکت Bloom را با روش بهتری برای Gaussian blur بهبود داد.

:::translator-note
**نمونهٔ C# این فصل:** `samples/39-bloom` (نسخهٔ `7.bloom` از مخزن رسمی: shaderها و داده‌های مکعب/نورها از مخزن گرفته شده‌اند و داده‌های مکعب عددی با نمونهٔ 38 مقایسه شد). صحنه: یک مکعب بزرگ به‌عنوان کف، چند مکعب با texture `container2.png`، و چهار مکعب نور با روشنایی‌های `5`، `10`، `15` و `5`. کلیدها: `Space` روشن/خاموش کردن Bloom، `Q`/`E` کم/زیاد کردن exposure، `WASD` و ماوس (با کلیک) برای دوربین. وزن‌های Gaussian در shader مخزن (`0.2270270270` …) کمی دقیق‌تر از اعدادی هستند که در متن صفحه آمده است (`0.227027` …).

- **فریم‌بافر ۰ نیست:** سه framebuffer داریم (`hdrFbo` با دو `Rgba16f` و renderbuffer عمق، و دو framebuffer ping-pong). پس از مرحلهٔ blur باید `GlControl.BindScreenFramebuffer()` صدا زده شود، نه `glBindFramebuffer(…, 0)`.
- **اندازهٔ پنجره:** نسخهٔ اصلی اندازهٔ `SCR_WIDTH × SCR_HEIGHT` ثابت دارد؛ اینجا اندازهٔ همهٔ attachmentها با اندازهٔ پیکسلی control (`FrameBufferWidth/Height`) هماهنگ می‌ماند و هنگام تغییر اندازه دوباره ساخته می‌شود. چون `viewport` یک state سراسری است، پیش از رندر در FBOها و دوباره پیش از گام آخر تنظیم می‌شود.
- **ping-pong:** `pingpongBuffer[!horizontal]` در C++ به‌صورت `horizontal ? 0 : 1` نوشته شده است.
- **ترتیب ضرب ماتریس‌ها:** تبدیل‌های GLM به ترتیب `translate`، `rotate`، `scale` اعمال می‌شوند؛ در OpenTK (بردار سطری) ترتیب ضرب برعکس است: `scale * rotation * translation`.
- **اجرای واقعی:** کد نمونه فقط با یک کپی با `net10.0-windows` و SDK نسخهٔ 10 کامپایل شد؛ هرگز اجرا نشده است. وجود `GL.DrawBuffers(int, DrawBuffersEnum[])` و `FramebufferAttachment.ColorAttachment0 + i` در OpenTK 4.9.4 با همین کامپایل تأیید شد.
:::

:::tabs
```csharp include=samples/39-bloom/MainWindow.xaml.cs title="39-bloom / MainWindow.xaml.cs"
```

```glsl include=samples/39-bloom/shaders/bloom.vs title="shaders/bloom.vs"
```

```glsl include=samples/39-bloom/shaders/bloom.fs title="shaders/bloom.fs"
```

```glsl include=samples/39-bloom/shaders/light_box.fs title="shaders/light_box.fs"
```

```glsl include=samples/39-bloom/shaders/blur.vs title="shaders/blur.vs"
```

```glsl include=samples/39-bloom/shaders/blur.fs title="shaders/blur.fs"
```

```glsl include=samples/39-bloom/shaders/bloom_final.vs title="shaders/bloom_final.vs"
```

```glsl include=samples/39-bloom/shaders/bloom_final.fs title="shaders/bloom_final.fs"
```
:::
