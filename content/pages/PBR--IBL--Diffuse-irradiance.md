---
id: PBR/IBL/Diffuse-irradiance
title: Diffuse irradiance
titleFa: Diffuse irradiance (تابش‌دریافتی diffuse)
---

<bdi>IBL</bdi> یا **<bdi>image based lighting</bdi>**، مجموعه‌ای از تکنیک‌ها برای نورپردازی اشیا است که در آن نه با نورهای تحلیلیِ مستقیم مانند فصل [قبل](https://learnopengl.com/PBR/Lighting)، بلکه با در نظر گرفتن محیط اطراف به‌عنوان یک منبع نور بزرگ کار می‌کنیم. این کار معمولاً با دست‌کاری یک <bdi>environment map</bdi> از نوع cubemap (که از دنیای واقعی گرفته شده یا از یک صحنهٔ سه‌بعدی تولید شده) انجام می‌شود، به‌طوری که بتوانیم مستقیماً در معادله‌های نورپردازی از آن استفاده کنیم: هر texel از cubemap را یک ساطع‌کنندهٔ نور در نظر بگیریم. به این ترتیب می‌توانیم نورپردازی سراسری و حس کلی یک محیط را ثبت کنیم و به اشیا حس بهتری از *تعلق داشتن* به محیطشان بدهیم.

چون الگوریتم‌های image based lighting نورپردازی یک محیط (سراسری) را ثبت می‌کنند، ورودی آن‌ها شکل دقیق‌تری از ambient lighting، و حتی یک تقریب خام از global illumination به حساب می‌آید. همین IBL را برای PBR جالب می‌کند، چون وقتی نورپردازی محیط را در نظر بگیریم، اشیا از نظر فیزیکی به‌طور چشمگیری دقیق‌تر به نظر می‌رسند.

برای اینکه IBL را وارد سیستم PBR خود کنیم، بیایید دوباره نگاه سریعی به <bdi>reflectance equation</bdi> بیندازیم:

$$L_o(p,\omega_o) = \int\limits_{\Omega} 
    	(k_d\frac{c}{\pi} + k_s\frac{DFG}{4(\omega_o \cdot n)(\omega_i \cdot n)})
    	L_i(p,\omega_i) n \cdot \omega_i  d\omega_i$$

همان‌طور که پیش‌تر توضیح داده شد، هدف اصلی ما حل انتگرال همهٔ جهت‌های نور ورودی $w_i$ روی <bdi>hemisphere</bdi> یعنی $\Omega$ است. حل انتگرال در فصل قبل آسان بود، چون از پیش دقیقاً چند جهت نور معدود $w_i$ را که در انتگرال سهم داشتند می‌دانستیم.
  اما این بار **هر** جهت نور ورودی $w_i$ از محیط اطراف بالقوه می‌تواند <bdi>radiance</bdi> داشته باشد و همین حل انتگرال را کمتر بدیهی می‌کند. این دو الزام اصلی برای حل انتگرال به ما می‌دهد:

- باید راهی داشته باشیم که با داشتن هر بردار جهت $w_i$ بتوانیم radiance صحنه را بازیابی کنیم.
- حل انتگرال باید سریع و بی‌درنگ (real-time) باشد.

الزام اول نسبتاً آسان است. قبلاً به آن اشاره کرده‌ایم، اما یک راه نمایش <bdi>irradiance</bdi> یک محیط یا صحنه، به‌شکل یک environment cubemap (پردازش‌شده) است. با داشتن چنین cubemap ای می‌توانیم هر texel آن را به‌صورت یک منبع نور ساطع‌کنندهٔ منفرد مجسم کنیم. با نمونه‌برداری از این cubemap با هر بردار جهت $w_i$، radiance صحنه را از آن جهت بازیابی می‌کنیم.

بازیابی radiance صحنه با داشتن هر بردار جهت $w_i$ آن‌گاه به این سادگی است:

```glsl
vec3 radiance = texture(_cubemapEnvironment, w_i).rgb;
```

با این حال، حل انتگرال از ما می‌خواهد از environment map نه فقط از یک جهت، بلکه از همهٔ جهت‌های ممکن $w_i$ روی hemisphere یعنی $\Omega$ نمونه‌برداری کنیم، که برای هر فراخوانی fragment shader بسیار پرهزینه است. برای حل کارآمدتر انتگرال، می‌خواهیم بیشتر محاسبات را *پیش‌پردازش* یا **پیش‌محاسبه** کنیم. برای این کار باید کمی عمیق‌تر به reflectance equation نگاه کنیم:

$$L_o(p,\omega_o) = \int\limits_{\Omega} 
    	(k_d\frac{c}{\pi} + k_s\frac{DFG}{4(\omega_o \cdot n)(\omega_i \cdot n)})
    	L_i(p,\omega_i) n \cdot \omega_i  d\omega_i$$

با نگاه دقیق به reflectance equation می‌بینیم که عبارت‌های diffuse یعنی $k_d$ و specular یعنی $k_s$ در <bdi>BRDF</bdi> از هم مستقل‌اند و می‌توانیم انتگرال را به دو بخش تقسیم کنیم:

$$L_o(p,\omega_o) = 
		\int\limits_{\Omega} (k_d\frac{c}{\pi}) L_i(p,\omega_i) n \cdot \omega_i  d\omega_i
		+ 
		\int\limits_{\Omega} (k_s\frac{DFG}{4(\omega_o \cdot n)(\omega_i \cdot n)})
			L_i(p,\omega_i) n \cdot \omega_i  d\omega_i$$

با تقسیم انتگرال به دو بخش می‌توانیم روی عبارت diffuse و specular جداگانه تمرکز کنیم؛ تمرکز این فصل روی انتگرال diffuse است.

با نگاه دقیق‌تر به انتگرال diffuse می‌بینیم که عبارت <bdi>Lambertian diffuse</bdi> یک عبارت ثابت است (رنگ $c$، نسبت شکست $k_d$ و $\pi$ روی انتگرال ثابت‌اند) و به هیچ‌یک از متغیرهای انتگرال وابسته نیست. با توجه به این، می‌توانیم عبارت ثابت را از انتگرال diffuse بیرون ببریم:

$$L_o(p,\omega_o) = 
		k_d\frac{c}{\pi} \int\limits_{\Omega} L_i(p,\omega_i) n \cdot \omega_i  d\omega_i$$

این انتگرالی به ما می‌دهد که فقط به $w_i$ وابسته است (با فرض اینکه $p$ در مرکز environment map باشد). با این دانسته می‌توانیم یک cubemap جدید را محاسبه یا *پیش‌محاسبه* کنیم که در هر جهت نمونه (یا texel) یعنی $w_o$ نتیجهٔ انتگرال diffuse را با **<bdi>convolution</bdi>** ذخیره می‌کند.

Convolution یعنی اعمال یک محاسبه روی هر عنصر یک مجموعه‌داده با در نظر گرفتن همهٔ عناصر دیگر آن مجموعه؛ مجموعه‌داده در اینجا radiance صحنه یا همان environment map است. بنابراین برای هر جهت نمونه در cubemap، همهٔ جهت‌های نمونهٔ دیگر روی hemisphere یعنی $\Omega$ را در نظر می‌گیریم.

برای convolve کردن یک environment map، انتگرال را برای هر جهت نمونهٔ خروجی $w_o$ حل می‌کنیم؛ به این صورت که تعداد زیادی جهت $w_i$ را روی hemisphere یعنی $\Omega$ به‌صورت گسسته نمونه‌برداری می‌کنیم و radiance آن‌ها را میانگین می‌گیریم. hemisphere ای که جهت‌های نمونهٔ $w_i$ را از آن می‌سازیم، به سمت جهت نمونهٔ خروجی $w_o$ که در حال convolve کردنش هستیم جهت‌گیری شده است.

![Convolve کردن یک cubemap روی یک hemisphere برای irradiance map در PBR.](assets/pbr/ibl_hemisphere_sample.png)

این cubemap پیش‌محاسبه‌شده، که برای هر جهت نمونهٔ $w_o$ نتیجهٔ انتگرال را ذخیره می‌کند، را می‌توان مجموع پیش‌محاسبه‌شدهٔ همهٔ نور diffuse غیرمستقیم صحنه در نظر گرفت که به سطحی در راستای جهت $w_o$ می‌تابد. چنین cubemap ای **<bdi>irradiance map</bdi>** نام دارد، چون cubemap convolve‌شده عملاً به ما اجازه می‌دهد irradiance (پیش‌محاسبه‌شدهٔ) صحنه را مستقیماً از هر جهت $w_o$ نمونه‌برداری کنیم.

:::note
معادلهٔ radiance به یک موقعیت $p$ هم وابسته است که فرض کرده‌ایم در مرکز irradiance map قرار دارد. این به این معنا است که همهٔ نور غیرمستقیم diffuse باید از یک environment map واحد بیاید، که ممکن است توهم واقعیت را (به‌ویژه در فضاهای داخلی) از بین ببرد. موتورهای رندر این مشکل را با قرار دادن **<bdi>reflection probe</bdi>**ها در سراسر صحنه حل می‌کنند که هر reflection probe irradiance map مخصوص به محیط اطراف خودش را محاسبه می‌کند. به این ترتیب، irradiance (و radiance) در موقعیت $p$ همان irradiance درون‌یابی‌شده بین نزدیک‌ترین reflection probeها است. فعلاً فرض می‌کنیم environment map را همیشه از مرکزش نمونه‌برداری می‌کنیم.
:::

در زیر نمونه‌ای از یک cubemap environment map و irradiance map حاصل از آن را می‌بینید (با تشکر از [wave engine](http://www.indiedb.com/features/using-image-based-lighting-ibl))، که radiance صحنه را برای هر جهت $w_o$ میانگین می‌گیرد.

![اثر convolve کردن یک cubemap environment map.](assets/pbr/ibl_irradiance.png)

با ذخیرهٔ نتیجهٔ convolve‌شده در هر texel از cubemap (در جهت $w_o$)، irradiance map به‌نوعی مانند نمایشی از رنگ میانگین یا نورپردازی محیط به نظر می‌رسد. نمونه‌برداری از هر جهت این environment map، irradiance صحنه را در همان جهت مشخص به ما می‌دهد.

## PBR و HDR (PBR and HDR)

در فصل [قبل](https://learnopengl.com/PBR/Lighting) مختصراً به آن اشاره کردیم: در نظر گرفتن high dynamic range نورپردازی صحنه در یک pipeline مربوط به PBR فوق‌العاده مهم است. چون PBR بیشتر ورودی‌هایش را بر ویژگی‌ها و اندازه‌گیری‌های فیزیکی واقعی بنا می‌کند، منطقی است که مقادیر نور ورودی را به معادل‌های فیزیکی‌شان نزدیک کنیم. چه برای <bdi>radiant flux</bdi> هر نور حدس‌های سنجیده بزنیم و چه از [معادل فیزیکی مستقیم](https://en.wikipedia.org/wiki/Lumen_(unit)) آن‌ها استفاده کنیم، در هر دو صورت تفاوت میان یک لامپ ساده و خورشید قابل‌توجه است. بدون کار کردن در یک محیط رندر [HDR](https://learnopengl.com/Advanced-Lighting/HDR) غیرممکن است شدت نسبی هر نور را درست مشخص کنیم.

پس PBR و HDR دست‌به‌دست هم می‌روند، اما این‌ها همه چه ارتباطی با image based lighting دارند؟ در فصل قبل دیدیم که کار کردن PBR در HDR نسبتاً آسان است. با این حال، چون در image based lighting شدت نور غیرمستقیم محیط را بر مقادیر رنگ یک environment cubemap بنا می‌کنیم، به راهی نیاز داریم که high dynamic range نورپردازی را در یک environment map ذخیره کنیم.

environment mapهایی که تا اینجا به‌صورت cubemap به کار برده‌ایم (برای مثال به‌عنوان [skybox](https://learnopengl.com/Advanced-OpenGL/Cubemaps)) از نوع low dynamic range (LDR) هستند. ما مستقیماً مقادیر رنگ آن‌ها را از تصاویر تک‌تک وجه‌ها که بین `0.0` و `1.0` بودند به کار بردیم و همان‌طور که بودند پردازششان کردیم. هرچند این برای خروجی بصری ممکن است خوب کار کند، وقتی آن‌ها را به‌عنوان پارامتر ورودی فیزیکی در نظر می‌گیریم جواب نمی‌دهد.

### فرمت فایل HDR از نوع Radiance (The radiance HDR file format)

اینجا فرمت فایل radiance وارد می‌شود. فرمت فایل radiance (با پسوند `.hdr`) یک cubemap کامل با هر ۶ وجه را به‌صورت داده‌های floating point ذخیره می‌کند. این به ما اجازه می‌دهد مقادیر رنگی بیرون از بازهٔ `0.0` تا `1.0` تعیین کنیم تا به نورها شدت رنگ درستشان را بدهیم. این فرمت فایل همچنین از یک ترفند هوشمندانه برای ذخیرهٔ هر مقدار floating point استفاده می‌کند، نه به‌صورت یک مقدار ۳۲ بیتی برای هر کانال، بلکه ۸ بیت برای هر کانال با استفاده از کانال alpha رنگ به‌عنوان توان (exponent) (این با از دست رفتن دقت همراه است). این روش کاملاً خوب جواب می‌دهد، اما برنامهٔ تجزیه‌کننده باید هر رنگ را دوباره به معادل floating point آن تبدیل کند.

چندین environment map از نوع radiance HDR به‌صورت رایگان از منابعی مانند [sIBL archive](http://www.hdrlabs.com/sibl/archive.html) در دسترس‌اند که نمونه‌ای از آن را در زیر می‌بینید:

![نمونه‌ای از یک equirectangular map](assets/pbr/ibl_hdr_radiance.png)

شاید این دقیقاً چیزی نباشد که انتظارش را داشتید، چون تصویر کج‌ومعوج به نظر می‌رسد و هیچ‌یک از ۶ وجه جداگانهٔ environment mapهای cubemap ای را که قبلاً دیده‌ایم نشان نمی‌دهد. این environment map از یک کره روی یک صفحهٔ تخت پروژه شده است، تا بتوانیم محیط را آسان‌تر در یک تصویر واحد ذخیره کنیم که **<bdi>equirectangular map</bdi>** نام دارد. این با یک اشکال کوچک همراه است، چون بیشتر وضوح بصری در جهت دید افقی ذخیره می‌شود و در جهت‌های پایین و بالا کمتر حفظ می‌شود. در بیشتر موارد این سازش مناسبی است، چون در تقریباً هر renderer ای بیشتر نورپردازی و محیط جالب را در جهت‌های دید افقی می‌یابید.

### HDR و stb_image.h (HDR and stb_image.h)

بارگذاری مستقیم تصاویر radiance HDR مستلزم کمی دانش دربارهٔ [فرمت فایل](http://radsite.lbl.gov/radiance/refer/Notes/picture_format.html) است که چندان دشوار نیست، اما به‌هرحال دست‌وپاگیر است. خوشبختانه برای ما، کتابخانهٔ محبوب تک‌هدری [stb_image.h](https://github.com/nothings/stb/blob/master/stb_image.h) بارگذاری مستقیم تصاویر radiance HDR را به‌صورت آرایه‌ای از مقادیر floating point پشتیبانی می‌کند که کاملاً با نیاز ما سازگار است. با افزودن `stb_image` به پروژه، بارگذاری یک تصویر HDR اکنون به این سادگی است:

```csharp
using StbImageSharp;
[...]

StbImage.stbi_set_flip_vertically_on_load(1);
// stbi_loadf -> ImageResultFloat (32 bits per channel); here 3 components (RGB)
using FileStream stream = File.OpenRead("newport_loft.hdr");
ImageResultFloat image = ImageResultFloat.FromStream(stream, ColorComponents.RedGreenBlue);
int hdrTexture = GL.GenTexture();
GL.BindTexture(TextureTarget.Texture2D, hdrTexture);
GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgb16f, image.Width, image.Height, 0,
              PixelFormat.Rgb, PixelType.Float, image.Data);

GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
```

`stb_image.h` مقادیر HDR را به‌طور خودکار به فهرستی از مقادیر floating point نگاشت می‌کند: به‌طور پیش‌فرض ۳۲ بیت برای هر کانال و ۳ کانال برای هر رنگ. این همهٔ چیزی است که برای ذخیرهٔ environment map ای HDR از نوع equirectangular در یک texture دوبعدی floating point لازم داریم.

### از Equirectangular به Cubemap (From Equirectangular to Cubemap)

می‌شود از equirectangular map مستقیماً برای جست‌وجوی environment استفاده کرد، اما این عملیات می‌توانند نسبتاً پرهزینه باشند و در این حالت نمونه‌برداری مستقیم از cubemap کارآمدتر است. بنابراین در این فصل ابتدا تصویر equirectangular را برای پردازش‌های بعدی به cubemap تبدیل می‌کنیم. توجه کنید که در این فرایند نشان می‌دهیم چگونه از یک equirectangular map نمونه‌برداری کنیم گویی یک environment map سه‌بعدی است، که در این صورت آزادید هر راه‌حلی را که ترجیح می‌دهید انتخاب کنید.

برای تبدیل یک تصویر equirectangular به cubemap، باید یک مکعب (واحد) رندر کنیم و equirectangular map را از داخل روی همهٔ وجه‌های مکعب پروژه کنیم و از هر یک از ضلع‌های مکعب ۶ تصویر بگیریم تا به‌صورت یک وجه cubemap درآید. vertex shader این مکعب، مکعب را همان‌طور که هست رندر می‌کند و موقعیت محلی آن را به‌عنوان یک بردار نمونه‌برداری سه‌بعدی به fragment shader می‌دهد:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;

out vec3 localPos;

uniform mat4 projection;
uniform mat4 view;

void main()
{
    localPos = aPos;  
    gl_Position =  projection * view * vec4(localPos, 1.0);
}
```

برای fragment shader، هر بخش از مکعب را طوری رنگ می‌کنیم که گویی equirectangular map را مرتب روی هر ضلع مکعب تا کرده‌ایم. برای این کار، جهت نمونه‌برداری fragment را که از موقعیت محلی مکعب درون‌یابی شده است می‌گیریم و سپس با این بردار جهت و کمی جادوی مثلثاتی (spherical to cartesian) از equirectangular map نمونه‌برداری می‌کنیم، گویی خودش یک cubemap است. نتیجه را مستقیماً روی fragment وجه مکعب ذخیره می‌کنیم، که باید همهٔ آنچه لازم داریم باشد:

```glsl
#version 330 core
out vec4 FragColor;
in vec3 localPos;

uniform sampler2D equirectangularMap;

const vec2 invAtan = vec2(0.1591, 0.3183);
vec2 SampleSphericalMap(vec3 v)
{
    vec2 uv = vec2(atan(v.z, v.x), asin(v.y));
    uv *= invAtan;
    uv += 0.5;
    return uv;
}

void main()
{		
    vec2 uv = SampleSphericalMap(normalize(localPos)); // make sure to normalize localPos
    vec3 color = texture(equirectangularMap, uv).rgb;
    
    FragColor = vec4(color, 1.0);
}
```

اگر با داشتن یک equirectangular map از نوع HDR یک مکعب را در مرکز صحنه رندر کنید، چیزی شبیه این می‌گیرید:

![رندر OpenGL از یک equirectangular map که به cubemap تبدیل شده است.](assets/pbr/ibl_equirectangular_projection.png)

این نشان می‌دهد که ما عملاً یک تصویر equirectangular را روی یک شکل مکعبی نگاشت کرده‌ایم، اما هنوز به ما در تبدیل تصویر HDR منبع به یک texture از نوع cubemap کمک نمی‌کند. برای این کار باید همان مکعب را ۶ بار رندر کنیم، هر بار به یکی از وجه‌های مکعب نگاه کنیم، و نتیجهٔ بصری را با یک شیء [framebuffer](https://learnopengl.com/Advanced-OpenGL/Framebuffers) ثبت کنیم:

```csharp
int captureFbo = GL.GenFramebuffer();
int captureRbo = GL.GenRenderbuffer();

GL.BindFramebuffer(FramebufferTarget.Framebuffer, captureFbo);
GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, captureRbo);
GL.RenderbufferStorage(RenderbufferTarget.Renderbuffer, RenderbufferStorage.DepthComponent24, 512, 512);
GL.FramebufferRenderbuffer(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthAttachment, RenderbufferTarget.Renderbuffer, captureRbo);
```

البته سپس textureهای رنگی cubemap متناظر را هم می‌سازیم و برای هر یک از ۶ وجه آن حافظه از پیش اختصاص می‌دهیم:

```csharp
int envCubemap = GL.GenTexture();
GL.BindTexture(TextureTarget.TextureCubeMap, envCubemap);
for (int i = 0; i < 6; i++)
{
    // note that we store each face with 16 bit floating point values
    GL.TexImage2D((TextureTarget)((int)TextureTarget.TextureCubeMapPositiveX + i), 0, PixelInternalFormat.Rgb16f,
                  512, 512, 0, PixelFormat.Rgb, PixelType.Float, IntPtr.Zero);
}
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapR, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
```

سپس کاری که باقی می‌ماند ثبت texture دوبعدی equirectangular روی وجه‌های cubemap است.

وارد جزئیات نمی‌شوم، چون کد مربوط به موضوع‌هایی است که قبلاً در فصل‌های [framebuffer](https://learnopengl.com/Advanced-OpenGL/Framebuffers) و [point shadows](https://learnopengl.com/Advanced-Lighting/Shadows/Point-Shadows) بحث شد، اما در عمل خلاصه می‌شود در راه‌اندازی ۶ ماتریس view مختلف (رو به هر ضلع مکعب)، راه‌اندازی یک ماتریس projection با fov برابر `90` درجه برای ثبت کل وجه، و رندر یک مکعب برای ۶ بار با ذخیرهٔ نتایج در یک framebuffer از نوع floating point:

```csharp
Matrix4 captureProjection = Matrix4.CreatePerspectiveFieldOfView(MathHelper.DegreesToRadians(90.0f), 1.0f, 0.1f, 10.0f);
Matrix4[] captureViews =
[
    Matrix4.LookAt(Vector3.Zero, new Vector3( 1.0f,  0.0f,  0.0f), new Vector3(0.0f, -1.0f,  0.0f)),
    Matrix4.LookAt(Vector3.Zero, new Vector3(-1.0f,  0.0f,  0.0f), new Vector3(0.0f, -1.0f,  0.0f)),
    Matrix4.LookAt(Vector3.Zero, new Vector3( 0.0f,  1.0f,  0.0f), new Vector3(0.0f,  0.0f,  1.0f)),
    Matrix4.LookAt(Vector3.Zero, new Vector3( 0.0f, -1.0f,  0.0f), new Vector3(0.0f,  0.0f, -1.0f)),
    Matrix4.LookAt(Vector3.Zero, new Vector3( 0.0f,  0.0f,  1.0f), new Vector3(0.0f, -1.0f,  0.0f)),
    Matrix4.LookAt(Vector3.Zero, new Vector3( 0.0f,  0.0f, -1.0f), new Vector3(0.0f, -1.0f,  0.0f)),
];

// convert HDR equirectangular environment map to cubemap equivalent
equirectangularToCubemapShader.Use();
equirectangularToCubemapShader.SetInt("equirectangularMap", 0);
equirectangularToCubemapShader.SetMatrix4("projection", captureProjection);
GL.ActiveTexture(TextureUnit.Texture0);
GL.BindTexture(TextureTarget.Texture2D, hdrTexture);

GL.Viewport(0, 0, 512, 512); // don't forget to configure the viewport to the capture dimensions.
GL.BindFramebuffer(FramebufferTarget.Framebuffer, captureFbo);
for (int i = 0; i < 6; i++)
{
    equirectangularToCubemapShader.SetMatrix4("view", captureViews[i]);
    GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0,
                            (TextureTarget)((int)TextureTarget.TextureCubeMapPositiveX + i), envCubemap, 0);
    GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);

    cube.Draw(); // renders a 1x1 cube
}
GlControl.BindScreenFramebuffer(); // GLWpfControl's framebuffer is NOT 0
```

رنگ‌پیوست (color attachment) framebuffer را می‌گیریم و texture target آن را برای هر وجه cubemap عوض می‌کنیم، و صحنه را مستقیماً درون یکی از وجه‌های cubemap رندر می‌کنیم. وقتی این روال تمام شود (که فقط یک بار باید انجامش دهیم)، cubemap یعنی `envCubemap` باید نسخهٔ cubemap شدهٔ environment تصویر HDR اصلی ما باشد.

بیایید با نوشتن یک skybox shader بسیار ساده برای نمایش cubemap در اطرافمان، cubemap را آزمایش کنیم:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;

uniform mat4 projection;
uniform mat4 view;

out vec3 localPos;

void main()
{
    localPos = aPos;

    mat4 rotView = mat4(mat3(view)); // remove translation from the view matrix
    vec4 clipPos = projection * rotView * vec4(localPos, 1.0);

    gl_Position = clipPos.xyww;
}
```

به ترفند `xyww` در اینجا توجه کنید که تضمین می‌کند مقدار depth fragmentهای مکعب رندرشده همیشه `1.0` یعنی بیشینهٔ مقدار depth باشد، همان‌طور که در فصل [cubemap](https://learnopengl.com/Advanced-OpenGL/Cubemaps) توضیح داده شد. توجه کنید که باید تابع مقایسهٔ depth را به `GL_LEQUAL` تغییر دهیم:

```csharp
GL.DepthFunc(DepthFunction.Lequal);
```

سپس fragment shader مستقیماً از environment map از نوع cubemap با استفاده از موقعیت محلی fragment مکعب نمونه‌برداری می‌کند:

```glsl
#version 330 core
out vec4 FragColor;

in vec3 localPos;
  
uniform samplerCube environmentMap;
  
void main()
{
    vec3 envColor = texture(environmentMap, localPos).rgb;
    
    envColor = envColor / (envColor + vec3(1.0));
    envColor = pow(envColor, vec3(1.0/2.2)); 
  
    FragColor = vec4(envColor, 1.0);
}
```

ما از environment map با استفاده از موقعیت‌های درون‌یابی‌شدهٔ vertexهای مکعب نمونه‌برداری می‌کنیم که مستقیماً با بردار جهت درست برای نمونه‌برداری متناظرند. چون مؤلفه‌های translation دوربین نادیده گرفته می‌شوند، رندر این shader روی یک مکعب باید environment map را به‌عنوان پس‌زمینه‌ای ثابت به شما بدهد. همچنین چون مقادیر HDR environment map را مستقیماً به framebuffer پیش‌فرض LDR خروجی می‌دهیم، می‌خواهیم مقادیر رنگ را درست tone map کنیم. علاوه بر این، تقریباً همهٔ نقشه‌های HDR به‌طور پیش‌فرض در linear color space هستند، بنابراین پیش از نوشتن در framebuffer پیش‌فرض باید [gamma correction](https://learnopengl.com/Advanced-Lighting/Gamma-Correction) را اعمال کنیم.

اکنون رندر environment map نمونه‌برداری‌شده روی کره‌هایی که قبلاً رندر شدند باید چیزی شبیه این به نظر برسد:

![رندر cubemap تبدیل‌شده به‌عنوان یک skybox.](assets/pbr/ibl_hdr_environment_mapped.png)

خب... رسیدن به اینجا کلی راه‌اندازی لازم داشت، اما با موفقیت توانستیم یک environment map از نوع HDR را بخوانیم، آن را از نگاشت equirectangular به cubemap تبدیل کنیم و cubemap HDR را به‌عنوان یک skybox در صحنه رندر کنیم. علاوه بر این، یک سیستم کوچک برای رندر روی هر ۶ وجه یک cubemap راه انداختیم که هنگام **convolve کردن** environment map دوباره به آن نیاز داریم. می‌توانید کد منبع کل فرایند تبدیل را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/6.pbr/2.1.1.ibl_irradiance_conversion/ibl_irradiance_conversion.cpp) ببینید.

## Convolution روی cubemap (Cubemap convolution)

همان‌طور که در ابتدای فصل توضیح داده شد، هدف اصلی ما حل انتگرال برای همهٔ نورپردازی غیرمستقیم diffuse است، با داشتن irradiance صحنه به‌شکل یک environment map از نوع cubemap. می‌دانیم که می‌توانیم radiance صحنه یعنی $L(p, w_i)$ را در یک جهت مشخص با نمونه‌برداری از یک environment map از نوع HDR در جهت $w_i$ به دست آوریم. برای حل انتگرال باید radiance صحنه را برای هر fragment از همهٔ جهت‌های ممکن درون hemisphere یعنی $\Omega$ نمونه‌برداری کنیم.

با این حال از نظر محاسباتی غیرممکن است که نورپردازی محیط را از هر جهت ممکن در $\Omega$ نمونه‌برداری کنیم، چون تعداد جهت‌های ممکن از نظر تئوری بی‌نهایت است. اما می‌توانیم تعداد جهت‌ها را با برداشتن تعداد متناهی جهت یا نمونه، که یکنواخت فاصله گرفته‌اند یا تصادفی از درون hemisphere انتخاب شده‌اند، تقریب بزنیم و تقریب نسبتاً دقیقی از irradiance بگیریم؛ یعنی عملاً انتگرال $\int$ را به‌صورت گسسته حل کنیم.

با این حال انجام این کار برای هر fragment به‌صورت بی‌درنگ هنوز بسیار پرهزینه است، چون برای نتایج مناسب تعداد نمونه‌ها باید قابل‌توجه بزرگ باشد، پس می‌خواهیم این را **پیش‌محاسبه** کنیم. چون جهت‌گیری hemisphere تعیین می‌کند irradiance را از کجا ثبت می‌کنیم، می‌توانیم irradiance را برای هر جهت‌گیری ممکن hemisphere که حول همهٔ جهت‌های خروجی $w_o$ جهت‌گیری شده است از پیش حساب کنیم:

$$L_o(p,\omega_o) = 
		k_d\frac{c}{\pi} \int\limits_{\Omega} L_i(p,\omega_i) n \cdot \omega_i  d\omega_i$$

با داشتن هر بردار جهت $w_i$ در lighting pass، می‌توانیم سپس از irradiance map پیش‌محاسبه‌شده نمونه‌برداری کنیم تا irradiance کل diffuse را از جهت $w_i$ بازیابی کنیم. برای تعیین مقدار نور غیرمستقیم diffuse (irradiant) روی سطح یک fragment، irradiance کل را از hemisphere ای که حول normal سطح آن جهت‌گیری شده بازیابی می‌کنیم. به دست آوردن irradiance صحنه آن‌گاه به این سادگی است:

```glsl
vec3 irradiance = texture(irradianceMap, N).rgb;
```

حالا برای تولید irradiance map، باید نورپردازی محیطی را که به cubemap تبدیل شده convolve کنیم. با توجه به اینکه برای هر fragment، hemisphere سطح در راستای بردار normal یعنی $N$ جهت‌گیری شده است، convolve کردن یک cubemap برابر است با محاسبهٔ radiance میانگین کل هر جهت $w_i$ در hemisphere یعنی $\Omega$ که در راستای $N$ جهت‌گیری شده است.

![Convolve کردن یک cubemap روی یک hemisphere (جهت‌گیری‌شده حول normal) برای irradiance map در PBR.](assets/pbr/ibl_hemisphere_sample_normal.png)

خوشبختانه همهٔ راه‌اندازی دست‌وپاگیر این فصل بی‌دلیل نبود، چون اکنون می‌توانیم مستقیماً cubemap تبدیل‌شده را برداریم، آن را در یک fragment shader convolve کنیم و نتیجه‌اش را با یک framebuffer که روی هر ۶ جهت وجه رندر می‌کند در یک cubemap جدید ثبت کنیم. چون این را قبلاً برای تبدیل equirectangular environment map به cubemap راه انداخته‌ایم، می‌توانیم دقیقاً همان رویکرد را با یک fragment shader متفاوت به کار ببریم:

```glsl
#version 330 core
out vec4 FragColor;
in vec3 localPos;

uniform samplerCube environmentMap;

const float PI = 3.14159265359;

void main()
{		
    // the sample direction equals the hemisphere's orientation 
    vec3 normal = normalize(localPos);
  
    vec3 irradiance = vec3(0.0);
  
    [...] // convolution code
  
    FragColor = vec4(irradiance, 1.0);
}
```

که در آن `environmentMap` همان cubemap HDR است که از equirectangular HDR environment map تبدیل شده است.

راه‌های زیادی برای convolve کردن environment map وجود دارد، اما در این فصل برای هر texel از cubemap تعداد ثابتی بردار نمونه را روی hemisphere یعنی $\Omega$ که حول جهت نمونه جهت‌گیری شده است تولید می‌کنیم و نتایج را میانگین می‌گیریم. تعداد ثابت بردارهای نمونه به‌طور یکنواخت درون hemisphere پخش می‌شوند. توجه کنید که انتگرال یک تابع پیوسته است و نمونه‌برداری گسستهٔ تابع آن با تعداد ثابتی بردار نمونه یک تقریب خواهد بود. هرچه بردارهای نمونهٔ بیشتری به کار ببریم، انتگرال را بهتر تقریب می‌زنیم.

انتگرال $\int$ در reflectance equation حول <bdi>solid angle</bdi> یعنی $dw$ می‌چرخد که کار کردن با آن نسبتاً دشوار است. به‌جای انتگرال‌گیری روی solid angle یعنی $dw$، روی مختصات کروی معادل آن یعنی $\theta$ و $\phi$ انتگرال می‌گیریم.

![تبدیل solid angle به زاویه‌های قطبی معادل: سمت (azimuth) و میل (inclination) برای PBR](assets/pbr/ibl_spherical_integrate.png)

از زاویهٔ سمت قطبی $\phi$ برای نمونه‌برداری حول حلقهٔ hemisphere بین $0$ و $2\pi$ استفاده می‌کنیم، و از زاویهٔ میل (zenith) یعنی $\theta$ بین $0$ و $\frac{1}{2}\pi$ برای نمونه‌برداری از حلقه‌های رو‌به‌رشد hemisphere. این انتگرال به‌روزشدهٔ بازتاب را به ما می‌دهد:

$$L_o(p,\phi_o, \theta_o) = 
        k_d\frac{c}{\pi} \int_{\phi = 0}^{2\pi} \int_{\theta = 0}^{\frac{1}{2}\pi} L_i(p,\phi_i, \theta_i) \cos(\theta) \sin(\theta)  d\phi d\theta$$

حل انتگرال از ما می‌خواهد تعداد ثابتی نمونهٔ گسسته درون hemisphere یعنی $\Omega$ برداریم و نتایجشان را میانگین بگیریم. این انتگرال را به نسخهٔ گسستهٔ زیر ترجمه می‌کند که بر پایهٔ [Riemann sum](https://en.wikipedia.org/wiki/Riemann_sum) و با داشتن $n1$ و $n2$ نمونهٔ گسسته به‌ترتیب روی هر مختصات کروی است:

$$L_o(p,\phi_o, \theta_o) = 
        k_d \frac{c\pi}{n1 n2} \sum_{\phi = 0}^{n1} \sum_{\theta = 0}^{n2} L_i(p,\phi_i, \theta_i) \cos(\theta) \sin(\theta)  d\phi d\theta$$

چون هر دو مقدار کروی را گسسته نمونه‌برداری می‌کنیم، هر نمونه مساحتی روی hemisphere را تقریب می‌زند یا میانگین می‌گیرد، همان‌طور که تصویر قبل نشان می‌دهد. توجه کنید که (به‌دلیل ویژگی‌های کلی شکل کروی) مساحت نمونهٔ گسستهٔ hemisphere هرچه زاویهٔ zenith یعنی $\theta$ بالاتر می‌رود کوچک‌تر می‌شود، چون ناحیه‌های نمونه به سمت مرکز بالا همگرا می‌شوند. برای جبران مساحت‌های کوچک‌تر، سهم آن را با مقیاس دادن مساحت با $\sin \theta$ وزن‌دهی می‌کنیم.

نمونه‌برداری گسستهٔ hemisphere با داشتن مختصات کروی انتگرال به این کد fragment ترجمه می‌شود:

```glsl
vec3 irradiance = vec3(0.0);  

vec3 up    = vec3(0.0, 1.0, 0.0);
vec3 right = normalize(cross(up, normal));
up         = normalize(cross(normal, right));

float sampleDelta = 0.025;
float nrSamples = 0.0; 
for(float phi = 0.0; phi < 2.0 * PI; phi += sampleDelta)
{
    for(float theta = 0.0; theta < 0.5 * PI; theta += sampleDelta)
    {
        // spherical to cartesian (in tangent space)
        vec3 tangentSample = vec3(sin(theta) * cos(phi),  sin(theta) * sin(phi), cos(theta));
        // tangent space to world
        vec3 sampleVec = tangentSample.x * right + tangentSample.y * up + tangentSample.z * N; 

        irradiance += texture(environmentMap, sampleVec).rgb * cos(theta) * sin(theta);
        nrSamples++;
    }
}
irradiance = PI * irradiance * (1.0 / float(nrSamples));
```

برای پیمایش hemisphere یک مقدار دلتای ثابت `sampleDelta` مشخص می‌کنیم؛ کاهش یا افزایش این دلتا به‌ترتیب دقت را افزایش یا کاهش می‌دهد.

درون هر دو حلقه، هر دو مختصات کروی را به یک بردار نمونهٔ دکارتی سه‌بعدی تبدیل می‌کنیم، نمونه را از tangent space به world space که حول normal جهت‌گیری شده تبدیل می‌کنیم و از این بردار نمونه برای نمونه‌برداری مستقیم از environment map از نوع HDR استفاده می‌کنیم.  نتیجهٔ هر نمونه را به `irradiance` اضافه می‌کنیم که در پایان آن را بر تعداد کل نمونه‌های برداشته‌شده تقسیم می‌کنیم و irradiance نمونه‌برداری‌شدهٔ میانگین را می‌گیریم. توجه کنید که مقدار رنگ نمونه‌برداری‌شده را به‌دلیل ضعیف‌تر بودن نور در زاویه‌های بزرگ‌تر با `cos(theta)` و برای در نظر گرفتن مساحت‌های کوچک‌تر نمونه در ناحیه‌های بالاتر hemisphere با `sin(theta)` مقیاس می‌دهیم.

اکنون کاری که باقی مانده راه‌اندازی کد رندر OpenGL است، به‌طوری که بتوانیم `envCubemap` ثبت‌شدهٔ قبلی را convolve کنیم. ابتدا irradiance cubemap را می‌سازیم (باز هم، فقط یک بار پیش از render loop باید این کار را بکنیم):

```csharp
int irradianceMap = GL.GenTexture();
GL.BindTexture(TextureTarget.TextureCubeMap, irradianceMap);
for (int i = 0; i < 6; i++)
{
    GL.TexImage2D((TextureTarget)((int)TextureTarget.TextureCubeMapPositiveX + i), 0, PixelInternalFormat.Rgb16f, 32, 32, 0,
                  PixelFormat.Rgb, PixelType.Float, IntPtr.Zero);
}
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapR, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
```

چون irradiance map همهٔ radiance اطراف را به‌طور یکنواخت میانگین می‌گیرد، جزئیات فرکانس بالای زیادی ندارد، پس می‌توانیم نقشه را با وضوح پایین (۳۲×۳۲) ذخیره کنیم و بگذاریم linear filtering در OpenGL بیشتر کار را انجام دهد. سپس capture framebuffer را به وضوح جدید تغییر اندازه می‌دهیم:

```csharp
GL.BindFramebuffer(FramebufferTarget.Framebuffer, captureFbo);
GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, captureRbo);
GL.RenderbufferStorage(RenderbufferTarget.Renderbuffer, RenderbufferStorage.DepthComponent24, 32, 32);
```

با استفاده از convolution shader، environment map را شبیه به روشی که environment cubemap را ثبت کردیم رندر می‌کنیم:

```csharp
irradianceShader.Use();
irradianceShader.SetInt("environmentMap", 0);
irradianceShader.SetMatrix4("projection", captureProjection);
GL.ActiveTexture(TextureUnit.Texture0);
GL.BindTexture(TextureTarget.TextureCubeMap, envCubemap);

GL.Viewport(0, 0, 32, 32); // don't forget to configure the viewport to the capture dimensions.
GL.BindFramebuffer(FramebufferTarget.Framebuffer, captureFbo);
for (int i = 0; i < 6; i++)
{
    irradianceShader.SetMatrix4("view", captureViews[i]);
    GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0,
                            (TextureTarget)((int)TextureTarget.TextureCubeMapPositiveX + i), irradianceMap, 0);
    GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);

    cube.Draw();
}
GlControl.BindScreenFramebuffer(); // not framebuffer 0!
```

حالا پس از این روال باید یک irradiance map پیش‌محاسبه‌شده داشته باشیم که می‌توانیم مستقیماً برای image based lighting از نوع diffuse به کار ببریم. برای دیدن اینکه آیا environment map را با موفقیت convolve کرده‌ایم، environment map را با irradiance map به‌عنوان sampler محیط skybox جایگزین می‌کنیم:

![نمایش یک irradiance map از PBR به‌عنوان پس‌زمینهٔ skybox.](assets/pbr/ibl_irradiance_map_background.png)

اگر شبیه نسخه‌ای به‌شدت محوشده از environment map به نظر می‌رسد، environment map را با موفقیت convolve کرده‌اید.

## PBR و نورپردازی irradiance غیرمستقیم (PBR and indirect irradiance lighting)

irradiance map بخش diffuse انتگرال بازتاب را که از همهٔ نور غیرمستقیم اطراف انباشته شده نمایش می‌دهد. چون نور از منابع نور مستقیم نمی‌آید، بلکه از محیط اطراف می‌آید، نورپردازی غیرمستقیم diffuse و specular را هر دو به‌عنوان نورپردازی ambient در نظر می‌گیریم و عبارت ثابتی را که قبلاً تعیین کرده بودیم جایگزین می‌کنیم.

ابتدا مطمئن شوید irradiance map پیش‌محاسبه‌شده را به‌صورت یک cube sampler اضافه کرده‌اید:

```glsl
uniform samplerCube irradianceMap;
```

با داشتن irradiance map که همهٔ نور غیرمستقیم diffuse صحنه را در خود دارد، بازیابی irradiance‌ای که بر fragment اثر می‌گذارد با داشتن normal سطح به‌سادگی یک نمونه‌برداری texture است:

```glsl
// vec3 ambient = vec3(0.03);
vec3 ambient = texture(irradianceMap, N).rgb;
```

با این حال، چون نورپردازی غیرمستقیم هم بخش diffuse و هم بخش specular دارد (همان‌طور که از نسخهٔ تقسیم‌شدهٔ reflectance equation دیدیم)، باید بخش diffuse را متناسب وزن‌دهی کنیم. مشابه کاری که در فصل قبل کردیم، از معادلهٔ <bdi>Fresnel</bdi> برای تعیین نسبت بازتاب غیرمستقیم سطح استفاده می‌کنیم و از آن نسبت شکست (یا diffuse) را به دست می‌آوریم:

```glsl
vec3 kS = fresnelSchlick(max(dot(N, V), 0.0), F0);
vec3 kD = 1.0 - kS;
vec3 irradiance = texture(irradianceMap, N).rgb;
vec3 diffuse    = irradiance * albedo;
vec3 ambient    = (kD * diffuse) * ao;
```

چون نور ambient از همهٔ جهت‌های درون hemisphere ای که حول normal یعنی `N` جهت‌گیری شده می‌آید، هیچ halfway vector منفردی برای تعیین پاسخ Fresnel وجود ندارد. برای اینکه باز هم Fresnel را شبیه‌سازی کنیم، Fresnel را از زاویهٔ بین بردار normal و بردار دید حساب می‌کنیم. با این حال، پیش‌تر از halfway vector ریزسطح، که تحت تأثیر <bdi>roughness</bdi> سطح است، به‌عنوان ورودی معادلهٔ Fresnel استفاده می‌کردیم. چون فعلاً roughness را در نظر نمی‌گیریم، نسبت بازتابی سطح همیشه نسبتاً بالا خواهد بود. نور غیرمستقیم از همان ویژگی‌های نور مستقیم پیروی می‌کند، پس انتظار داریم سطوح زبرتر روی لبه‌های سطح ضعیف‌تر بازتاب کنند. به همین دلیل شدت بازتاب غیرمستقیم Fresnel روی سطوح زبر غیرفلزی نادرست به نظر می‌رسد (برای نمایش کمی اغراق‌شده):

![معادلهٔ Fresnel برای IBL بدون در نظر گرفتن roughness.](assets/pbr/lighting_fresnel_no_roughness.png)

می‌توانیم این مشکل را با تزریق یک عبارت roughness در معادلهٔ Fresnel-Schlick، آن‌گونه که [Sébastien Lagarde](https://seblagarde.wordpress.com/2011/08/17/hello-world/) توصیف کرده است، تخفیف دهیم:

```glsl
vec3 fresnelSchlickRoughness(float cosTheta, vec3 F0, float roughness)
{
    return F0 + (max(vec3(1.0 - roughness), F0) - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}
```

با در نظر گرفتن roughness سطح هنگام محاسبهٔ پاسخ Fresnel، کد ambient به این صورت درمی‌آید:

```glsl
vec3 kS = fresnelSchlickRoughness(max(dot(N, V), 0.0), F0, roughness); 
vec3 kD = 1.0 - kS;
vec3 irradiance = texture(irradianceMap, N).rgb;
vec3 diffuse    = irradiance * albedo;
vec3 ambient    = (kD * diffuse) * ao;
```

همان‌طور که می‌بینید، محاسبهٔ واقعی image based lighting کاملاً ساده است و فقط به یک جست‌وجوی texture از نوع cubemap نیاز دارد؛ بیشتر کار در پیش‌محاسبه یا convolve کردن irradiance map است.

اگر صحنهٔ اولیهٔ فصل [lighting](https://learnopengl.com/PBR/Lighting) در PBR را برداریم، که در آن هر کره مقدار <bdi>metallic</bdi> که به‌صورت عمودی و roughness که به‌صورت افقی افزایش می‌یابد دارد، و image based lighting از نوع diffuse را به آن اضافه کنیم، چیزی شبیه این به نظر می‌رسد:

![نتیجهٔ convolve کردن یک irradiance map در OpenGL که توسط shader مربوط به PBR به کار رفته است.](assets/pbr/ibl_irradiance_result.png)

هنوز کمی عجیب به نظر می‌رسد، چون کره‌های فلزی‌تر **نیاز دارند** به نوعی بازتاب داشته باشند تا واقعاً شبیه سطوح فلزی شوند (چون سطوح فلزی نور diffuse را بازتاب نمی‌کنند)، که در حال حاضر فقط (به‌سختی) از منابع point light می‌آید. با این حال، همین حالا هم می‌توان فهمید کره‌ها در محیط *جاافتاده‌تر* حس می‌شوند (به‌ویژه اگر بین environment mapها جابه‌جا شوید)، چون پاسخ سطح متناسب با نورپردازی ambient محیط واکنش نشان می‌دهد.

می‌توانید کد منبع کامل موضوعات بحث‌شده را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/6.pbr/2.1.2.ibl_irradiance/ibl_irradiance.cpp) بیابید. در فصل [بعد](https://learnopengl.com/PBR/IBL/Specular-IBL) بخش specular غیرمستقیم انتگرال بازتاب را اضافه می‌کنیم که در آن مرحله واقعاً قدرت PBR را خواهیم دید.

:::translator-note
**نمونهٔ C# این فصل:** `samples/43-ibl-irradiance` (نسخهٔ `2.1.2.ibl_irradiance` از مخزن رسمی LearnOpenGL؛ shaderها از همان مخزن کپی شده‌اند). نکته‌ها:

- **نام متغیر در shaderها:** متن صفحه در shaderها `localPos` می‌نویسد، اما shaderهای مخزن (و نمونه) همان داده را `WorldPos` می‌نامند؛ منطق یکی است. در متن همان `localPos` صفحه حفظ شده است.
- **کد C++ به C#:** قطعه‌کدهای C++ متن اصلی (بارگذاری HDR، capture FBO، cubemap، view ماتریس‌ها، convolution) به کد C# معادل در همین پروژه برگردانده شده‌اند؛ `renderCube()` در نمونه `_cube.Draw()` است (کلاس `GlMesh` که کره، مکعب و quad را می‌سازد). برای HDR از `ImageResultFloat.FromStream(stream, ColorComponents.RedGreenBlue)` در StbImageSharp استفاده می‌شود (معادل `stbi_loadf`).
- **ماتریس‌ها:** `captureViews` با `Matrix4.LookAt(eye, target, up)` ساخته می‌شود و مثل بقیهٔ نمونه‌ها بدون transpose آپلود می‌شود؛ GLSL همان `projection * view * ...` است.
- **framebuffer کنترل:** پس از ثبت cubemapها دوباره `GlControl.BindScreenFramebuffer()` صدا زده می‌شود (نه `glBindFramebuffer(..., 0)`)، و viewport به اندازهٔ پیکسلی کنترل برمی‌گردد؛ projection با aspect ratio کنترل در هر فریم ساخته می‌شود.
- **Space:** پس‌زمینه را بین `envCubemap` و `irradianceMap` جابه‌جا می‌کند (همان آزمایش متن).
- **موقعیت دوربین و فایل‌ها:** مثل فصل قبل دوربین از `(0, 0, 20)` شروع می‌شود (نسخهٔ اصلی `z = 3`). فایل `newport_loft.hdr` (حدود ۳٫۸ مگابایت) از مخزن رسمی در `samples/resources/textures/hdr/` قرار دارد.
- **وضعیت اجرا:** ثبت cubemap در یک FBO جدا کنار FBO خود GLWpfControl و بارگذاری `ImageResultFloat` هرگز اجرا نشده‌اند. نمونه فقط روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ کامپایل شده است (۰ خطا، ۰ هشدار). حلقهٔ convolution (حدود ۱۵ هزار نمونه برای هر texel از ۶×۳۲×۳۲) فقط یک بار هنگام راه‌اندازی اجرا می‌شود.
:::

:::tabs
```csharp include=samples/43-ibl-irradiance/MainWindow.xaml.cs title="43-ibl-irradiance / MainWindow.xaml.cs"
```

```csharp include=samples/43-ibl-irradiance/GlMesh.cs title="GlMesh.cs"
```

```glsl include=samples/43-ibl-irradiance/shaders/cubemap.vs title="shaders/cubemap.vs"
```

```glsl include=samples/43-ibl-irradiance/shaders/equirectangular_to_cubemap.fs title="shaders/equirectangular_to_cubemap.fs"
```

```glsl include=samples/43-ibl-irradiance/shaders/irradiance_convolution.fs title="shaders/irradiance_convolution.fs"
```

```glsl include=samples/43-ibl-irradiance/shaders/pbr.vs title="shaders/pbr.vs"
```

```glsl include=samples/43-ibl-irradiance/shaders/pbr.fs title="shaders/pbr.fs"
```

```glsl include=samples/43-ibl-irradiance/shaders/background.vs title="shaders/background.vs"
```

```glsl include=samples/43-ibl-irradiance/shaders/background.fs title="shaders/background.fs"
```
:::

## مطالعهٔ بیشتر (Further reading)

- [Coding Labs: Physically based rendering](http://www.codinglabs.net/article_physically_based_rendering.aspx): مقدمه‌ای بر PBR و اینکه چگونه و چرا یک irradiance map تولید می‌شود.
- [The Mathematics of Shading](http://www.scratchapixel.com/lessons/mathematics-physics-for-computer-graphics/mathematics-of-shading): مقدمه‌ای کوتاه از ScratchAPixel بر چندین مورد از ریاضیاتی که در این آموزش توصیف شد، به‌ویژه مختصات قطبی و انتگرال‌ها.
