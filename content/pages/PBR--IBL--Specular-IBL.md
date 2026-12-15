---
id: PBR/IBL/Specular-IBL
title: Specular IBL
titleFa: Specular IBL (IBL مربوط به specular)
---

در فصل [قبل](https://learnopengl.com/PBR/IBL/Diffuse-irradiance) با پیش‌محاسبهٔ یک <bdi>irradiance map</bdi> به‌عنوان بخش diffuse غیرمستقیم نورپردازی، <bdi>PBR</bdi> را همراه با <bdi>image based lighting</bdi> راه‌اندازی کردیم. در این فصل روی بخش specular از <bdi>reflectance equation</bdi> تمرکز می‌کنیم:

$$L_o(p,\omega_o) = \int\limits_{\Omega} 
    	(k_d\frac{c}{\pi} + k_s\frac{DFG}{4(\omega_o \cdot n)(\omega_i \cdot n)})
    	L_i(p,\omega_i) n \cdot \omega_i  d\omega_i$$

متوجه می‌شوید که بخش specular مدل Cook-Torrance (که در $kS$ ضرب شده است) روی انتگرال ثابت نیست و به جهت نور ورودی بستگی دارد، اما **همچنین** به جهت دید ورودی هم وابسته است. تلاش برای حل انتگرال به ازای همهٔ جهت‌های نور ورودی، آن هم با احتساب همهٔ جهت‌های دید ممکن، یک انفجار ترکیبی است و محاسبهٔ آن به‌صورت بی‌درنگ بسیار پرهزینه است. شرکت Epic Games راه‌حلی پیشنهاد کرد که در آن، با چند مصالحه، می‌توان بخش specular را برای مصارف بی‌درنگ از پیش convolve کرد؛ این راه‌حل به نام **split sum approximation** شناخته می‌شود.

<bdi>split sum approximation</bdi> بخش specular از reflectance equation را به دو بخش جدا تقسیم می‌کند که می‌توانیم هرکدام را به‌طور مستقل convolve کنیم و بعداً در <bdi>shader</bdi> مربوط به PBR برای نورپردازی غیرمستقیم specular مبتنی بر تصویر با هم ترکیب کنیم. درست مثل روشی که <bdi>irradiance</bdi> map را از پیش convolve کردیم، split sum approximation هم برای ورودی <bdi>convolution</bdi> به یک <bdi>environment map</bdi> از نوع <bdi>HDR</bdi> نیاز دارد. برای درک split sum approximation دوباره به reflectance equation نگاه می‌کنیم، اما این بار فقط روی بخش specular:

$$L_o(p,\omega_o) = 
		\int\limits_{\Omega} (k_s\frac{DFG}{4(\omega_o \cdot n)(\omega_i \cdot n)}
			L_i(p,\omega_i) n \cdot \omega_i  d\omega_i
			=
		\int\limits_{\Omega} f_r(p, \omega_i, \omega_o) L_i(p,\omega_i) n \cdot \omega_i  d\omega_i$$

به همان دلایلی (عملکردی) که در convolution مربوط به irradiance داشتیم، نمی‌توانیم بخش specular انتگرال را به‌صورت بی‌درنگ حل کنیم و انتظار کارایی معقولی هم داشته باشیم. پس ترجیحاً این انتگرال را از پیش محاسبه می‌کنیم تا چیزی شبیه یک specular IBL map به دست آید، آن را با normal مربوط به <bdi>fragment</bdi> نمونه‌برداری می‌کنیم و کار تمام است. اما اینجا کار کمی پیچیده می‌شود. ما توانستیم irradiance map را از پیش محاسبه کنیم، چون انتگرال فقط به $\omega_i$ بستگی داشت و می‌توانستیم عبارت‌های ثابت <bdi>albedo</bdi> مربوط به diffuse را از انتگرال بیرون ببریم. این بار، همان‌طور که از <bdi>BRDF</bdi> پیداست، انتگرال به چیزی بیش از $\omega_i$ وابسته است:

$$f_r(p, w_i, w_o) = \frac{DFG}{4(\omega_o \cdot n)(\omega_i \cdot n)}$$

انتگرال به $w_o$ هم وابسته است و واقعاً نمی‌توانیم یک <bdi>cubemap</bdi> از پیش محاسبه‌شده را با دو بردار جهت نمونه‌برداری کنیم. همان‌طور که در فصل قبل توضیح داده شد، موقعیت $p$ در اینجا بی‌اهمیت است. پیش‌محاسبهٔ این انتگرال برای هر ترکیب ممکن از $\omega_i$ و $\omega_o$ در یک محیط بی‌درنگ عملی نیست.

split sum approximation شرکت Epic Games این مشکل را با تقسیم پیش‌محاسبه به ۲ بخش جدا حل می‌کند که بعداً می‌توانیم آن‌ها را ترکیب کنیم تا به نتیجهٔ پیش‌محاسبه‌شده‌ای که دنبالش هستیم برسیم. split sum approximation انتگرال specular را به دو انتگرال جدا تقسیم می‌کند:

$$L_o(p,\omega_o) = 
		\int\limits_{\Omega} L_i(p,\omega_i) d\omega_i
		*
		\int\limits_{\Omega} f_r(p, \omega_i, \omega_o) n \cdot \omega_i d\omega_i$$

بخش اول (وقتی convolve شده باشد) به نام **<bdi>pre-filtered environment map</bdi>** شناخته می‌شود؛ این نقشه (مشابه irradiance map) یک نقشهٔ convolution از پیش محاسبه‌شده از محیط است، اما این بار <bdi>roughness</bdi> را هم در نظر می‌گیرد. با بالا رفتن سطح roughness، environment map با بردارهای نمونه‌ای که پراکنده‌تر هستند convolve می‌شود و بازتاب‌های محوتری می‌سازد. برای هر سطح roughness که convolve می‌کنیم، نتایج به‌ترتیب محوتر را در <bdi>mipmap</bdi> levelهای pre-filtered map ذخیره می‌کنیم. برای مثال، یک pre-filtered environment map که نتیجهٔ از پیش convolve‌شدهٔ ۵ مقدار مختلف roughness را در ۵ mipmap level خود ذخیره کرده است، این‌گونه به نظر می‌رسد:

![environment map از پیش convolve‌شده روی ۵ سطح roughness برای PBR](assets/pbr/ibl_prefilter_map.png)

بردارهای نمونه و میزان پراکندگی آن‌ها را با استفاده از <bdi>normal distribution function</bdi> (یا <bdi>NDF</bdi>) مربوط به BRDF مدل Cook-Torrance تولید می‌کنیم که هم جهت normal و هم جهت دید را به‌عنوان ورودی می‌گیرد. چون هنگام convolve کردن environment map از پیش جهت دید را نمی‌دانیم، Epic Games یک تقریب دیگر هم به کار می‌برد: فرض می‌کند جهت دید (و در نتیجه جهت بازتاب specular) برابر با جهت نمونهٔ خروجی $\omega_o$ است. این فرض به کد زیر ترجمه می‌شود:

```glsl
vec3 N = normalize(w_o);
vec3 R = N;
vec3 V = R;
```

به این ترتیب، convolution مربوط به pre-filtered environment لازم نیست از جهت دید خبر داشته باشد. البته این یعنی وقتی از یک زاویه به بازتاب‌های سطح specular نگاه می‌کنیم، بازتاب‌های specular زیبای grazing را نخواهیم داشت، همان‌طور که در تصویر زیر دیده می‌شود (با اجازهٔ مقالهٔ *Moving Frostbite to PBR*)؛ با این حال، این معمولاً یک مصالحهٔ قابل‌قبول به حساب می‌آید:

![حذف بازتاب‌های specular مربوط به grazing با split sum approximation با فرض V = R = N.](assets/pbr/ibl_grazing_angles.png)

بخش دوم معادلهٔ split sum برابر است با بخش BRDF از انتگرال specular. اگر وانمود کنیم <bdi>radiance</bdi> ورودی برای هر جهت کاملاً سفید است (در نتیجه $L(p, x) = 1.0$)، می‌توانیم پاسخ BRDF را به ازای یک roughness ورودی و یک زاویهٔ ورودی بین normal یعنی $n$ و جهت نور یعنی $\omega_i$، یا همان $n \cdot \omega_i$، از پیش محاسبه کنیم. Epic Games پاسخ BRDF از پیش محاسبه‌شده را برای هر ترکیب normal و جهت نور، روی مقادیر مختلف roughness، در یک بافت جست‌وجوی دوبعدی (LUT) ذخیره می‌کند که به نام نقشهٔ **BRDF integration** شناخته می‌شود. این بافت جست‌وجوی دوبعدی یک مقدار scale (قرمز) و یک مقدار bias (سبز) برای پاسخ Fresnel سطح خروجی می‌دهد و بخش دوم انتگرال specular تقسیم‌شده را به ما می‌دهد:

![تصویرسازی BRDF LUT دوبعدی بر اساس split sum approximation برای PBR در OpenGL.](assets/pbr/ibl_brdf_lut.png)

ما این بافت جست‌وجو را طوری تولید می‌کنیم که مختصات بافت افقی یک plane (در بازهٔ `0.0` تا `1.0`) را ورودی $n \cdot \omega_i$ مربوط به BRDF و مختصات بافت عمودی آن را مقدار roughness ورودی در نظر بگیریم. با این نقشهٔ BRDF integration و pre-filtered environment map می‌توانیم هر دو را ترکیب کنیم تا نتیجهٔ انتگرال specular به دست آید:

```glsl
float lod             = getMipLevelFromRoughness(roughness);
vec3 prefilteredColor = textureCubeLod(PrefilteredEnvMap, refVec, lod);
vec2 envBRDF          = texture2D(BRDFIntegrationMap, vec2(NdotV, roughness)).xy;
vec3 indirectSpecular = prefilteredColor * (F * envBRDF.x + envBRDF.y)
```

این توضیح باید تصویر کلی‌ای از اینکه split sum approximation شرکت Epic Games تقریباً چگونه به بخش specular غیرمستقیم reflectance equation نزدیک می‌شود به شما بدهد. حالا بیایید خودمان بخش‌های از پیش convolve‌شده را بسازیم.

## پیش‌فیلتر کردن یک environment map از نوع HDR (Pre-filtering an HDR environment map)

پیش‌فیلتر کردن یک environment map بسیار شبیه روشی است که irradiance map را convolve کردیم. تفاوت در این است که این بار roughness را هم در نظر می‌گیریم و بازتاب‌های به‌ترتیب زبرتر را در mip levelهای pre-filtered map ذخیره می‌کنیم.

اول باید یک cubemap جدید برای نگهداری داده‌های pre-filtered environment map تولید کنیم. برای اینکه مطمئن شویم حافظهٔ کافی برای mip levelهایش اختصاص یافته است، `glGenerateMipmap` را صدا می‌زنیم که راهی آسان برای تخصیص مقدار لازم حافظه است:

```csharp
_prefilterMap = GL.GenTexture();
GL.BindTexture(TextureTarget.TextureCubeMap, _prefilterMap);
for (int i = 0; i < 6; i++)
{
    GL.TexImage2D(TextureTarget.TextureCubeMapPositiveX + i, 0, PixelInternalFormat.Rgb16f, 128, 128, 0,
        PixelFormat.Rgb, PixelType.Float, IntPtr.Zero);
}
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapR, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.LinearMipmapLinear);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);

GL.GenerateMipmap(GenerateMipmapTarget.TextureCubeMap);
```

توجه کنید که چون قصد داریم از mipmapهای `prefilterMap` نمونه‌برداری کنیم، باید مطمئن شوید minification filter آن روی `GL_LINEAR_MIPMAP_LINEAR` تنظیم شده است تا trilinear filtering فعال شود. بازتاب‌های specular پیش‌فیلترشده را در base mip level با وضوح ۱۲۸ در ۱۲۸ برای هر وجه ذخیره می‌کنیم. این وضوح احتمالاً برای بیشتر بازتاب‌ها کافی است، اما اگر تعداد زیادی <bdi>material</bdi> صاف دارید (مثلاً بازتاب‌های روی بدنهٔ ماشین)، شاید بخواهید وضوح را بالاتر ببرید.

در فصل قبل، environment map را با تولید بردارهای نمونه‌ای که با مختصات کروی به‌طور یکنواخت روی <bdi>hemisphere</bdi> یعنی $\Omega$ پخش شده بودند convolve کردیم. این روش برای irradiance کاملاً خوب کار می‌کند، اما برای بازتاب‌های specular کارایی کمتری دارد. در بازتاب‌های specular، بسته به roughness سطح، نور نزدیک یا دور از یک بردار بازتاب $r$ حول normal یعنی $n$ بازتاب می‌شود، اما (مگر اینکه سطح فوق‌العاده زبر باشد) به هر حال اطراف همان بردار بازتاب:

![specular lobe بر اساس مدل سطح microfacet در PBR.](assets/pbr/ibl_specular_lobe.png)

شکل کلی بازتاب‌های ممکن نور خروجی به نام **<bdi>specular lobe</bdi>** شناخته می‌شود. با افزایش roughness اندازهٔ specular lobe بزرگ می‌شود؛ و شکل specular lobe با تغییر جهت نور ورودی هم تغییر می‌کند. بنابراین شکل specular lobe به‌شدت به material وابسته است.

در مدل microsurface می‌توانیم specular lobe را همان جهت‌گیری بازتاب حول بردارهای halfway مربوط به <bdi>microfacet</bdi>ها، به ازای یک جهت نور ورودی، تصور کنیم. از آنجا که بیشتر پرتوهای نور در یک specular lobe که حول بردارهای halfway مربوط به microfacetها بازتاب می‌شود قرار می‌گیرند، منطقی است که بردارهای نمونه را به همین شیوه تولید کنیم؛ وگرنه بیشترشان هدر می‌روند. این فرایند به نام **<bdi>importance <bdi>sampling</bdi></bdi>** شناخته می‌شود.

### انتگرال‌گیری Monte Carlo و importance sampling (Monte Carlo integration and importance sampling)

برای اینکه importance sampling را کاملاً بفهمیم، بهتر است اول به ساختار ریاضی‌ای به نام **<bdi>Monte Carlo integration</bdi>** بپردازیم. Monte Carlo integration بیشتر بر ترکیبی از آمار و نظریهٔ احتمال استوار است. Monte Carlo به ما کمک می‌کند مسئلهٔ یافتن یک آماره یا مقدار برای یک جامعهٔ آماری را به‌صورت گسسته حل کنیم، بدون اینکه مجبور باشیم **همهٔ** جامعه را در نظر بگیریم.

برای مثال، فرض کنید می‌خواهید میانگین قد همهٔ شهروندان یک کشور را به دست آورید. برای رسیدن به نتیجه می‌توانید قد **تک‌تک** شهروندان را اندازه بگیرید و میانگین بگیرید که **پاسخ دقیق** مورد نظر شما را می‌دهد. اما چون بیشتر کشورها جمعیت قابل‌توجهی دارند، این روش واقع‌بینانه نیست: زمان و تلاش بسیار زیادی لازم دارد.

رویکرد دیگر این است که یک زیرمجموعهٔ بسیار کوچک‌تر و **کاملاً تصادفی** (بدون سوگیری) از این جامعه را انتخاب کنیم، قدشان را اندازه بگیریم و از نتیجه میانگین بگیریم. این زیرمجموعه می‌تواند حتی ۱۰۰ نفر باشد. اگرچه به‌دقت پاسخ دقیق نیست، به جوابی می‌رسید که نسبتاً به مقدار واقعی نزدیک است. این پدیده به نام **law of large numbers** (قانون اعداد بزرگ) شناخته می‌شود. ایده این است که اگر مجموعه‌ای کوچک‌تر به اندازهٔ $N$ از نمونه‌های واقعاً تصادفی را از کل جامعه اندازه بگیریم، نتیجه نسبتاً به پاسخ واقعی نزدیک خواهد بود و با افزایش تعداد نمونه‌ها یعنی $N$ نزدیک‌تر هم می‌شود.

Monte Carlo integration بر پایهٔ همین law of large numbers بنا شده و برای حل یک انتگرال همین رویکرد را در پیش می‌گیرد. به‌جای حل انتگرال برای همهٔ مقادیر ممکن نمونهٔ $x$ (که از نظر نظری بی‌نهایت‌اند)، کافی است $N$ مقدار نمونه را که به‌طور تصادفی از کل جامعه انتخاب شده‌اند تولید کنیم و میانگین بگیریم. با افزایش $N$ تضمین می‌شود نتیجه‌ای نزدیک‌تر به پاسخ دقیق انتگرال بگیریم:

$$O =  \int\limits_{a}^{b} f(x) dx 
      = 
      \frac{1}{N} \sum_{i=0}^{N-1} \frac{f(x)}{pdf(x)}$$

برای حل انتگرال، $N$ نمونهٔ تصادفی روی جامعهٔ $a$ تا $b$ می‌گیریم، آن‌ها را با هم جمع می‌کنیم و برای میانگین‌گیری بر تعداد کل نمونه‌ها تقسیم می‌کنیم. $pdf$ مخفف **<bdi>probability density function</bdi>** است که احتمال رخ دادن یک نمونهٔ مشخص را روی کل مجموعهٔ نمونه‌ها به ما می‌گوید. برای مثال، pdf مربوط به قد یک جامعه چیزی شبیه این خواهد بود:

![نمونه‌ای از PDF (تابع توزیع احتمال).](assets/pbr/ibl_pdf.png)

از این نمودار می‌بینیم که اگر هر نمونهٔ تصادفی از جامعه برداریم، احتمال اینکه نمونه‌ای از فردی با قد ۱٫۷۰ انتخاب شود بیشتر از احتمال کمتر انتخاب نمونه‌ای با قد ۱٫۵۰ است.

در Monte Carlo integration ممکن است احتمال تولید بعضی نمونه‌ها بیشتر از بقیه باشد. به همین دلیل، در هر تخمین عمومی Monte Carlo مقدار نمونه‌برداری‌شده را بر اساس یک pdf بر احتمال نمونه تقسیم یا در آن ضرب می‌کنیم. تا اینجا در هر مورد تخمین انتگرال، نمونه‌هایی که تولید کردیم یکنواخت بودند و دقیقاً شانس یکسانی برای تولید شدن داشتند. تخمین‌های ما تا اینجا **بدون سوگیری (unbiased)** بودند، یعنی با افزایش مداوم تعداد نمونه‌ها سرانجام به جواب **دقیق** انتگرال **همگرا** می‌شویم.

با این حال، بعضی از تخمین‌گرهای Monte Carlo **سوگیرانه (biased)** هستند، یعنی نمونه‌های تولیدشده کاملاً تصادفی نیستند و به سمت یک مقدار یا جهت مشخص متمرکز شده‌اند. این تخمین‌گرهای Monte Carlo سوگیرانه **نرخ همگرایی سریع‌تری** دارند، یعنی می‌توانند با سرعت خیلی بیشتری به جواب دقیق همگرا شوند، اما به‌دلیل ماهیت سوگیرانه‌شان احتمالاً هیچ‌وقت دقیقاً به جواب دقیق نمی‌رسند. این معمولاً مصالحه‌ای قابل‌قبول است، به‌خصوص در گرافیک کامپیوتری، چون تا وقتی نتیجه از نظر بصری قابل‌قبول باشد، جواب دقیق اهمیت چندانی ندارد.
همان‌طور که به‌زودی با importance sampling (که از یک تخمین‌گر سوگیرانه استفاده می‌کند) خواهیم دید، نمونه‌های تولیدشده به سمت جهت‌های مشخصی سوگیری دارند و در این حالت این موضوع را با ضرب یا تقسیم هر نمونه در pdf متناظرش جبران می‌کنیم.

Monte Carlo integration در گرافیک کامپیوتری بسیار رایج است، چون راهی نسبتاً شهودی برای تقریب زدن انتگرال‌های پیوسته به‌شکل گسسته و کارآمد است: هر ناحیه/حجمی را که می‌خواهید روی آن نمونه‌برداری کنید (مثل hemisphere یعنی $\Omega$) بردارید، تعداد $N$ نمونهٔ تصادفی درون آن ناحیه/حجم تولید کنید، و سهم هر نمونه را جمع و وزن‌دهی کنید تا نتیجهٔ نهایی به دست آید.

Monte Carlo integration یک موضوع ریاضی گسترده است و من خیلی بیشتر وارد جزئیاتش نمی‌شوم، اما اشاره می‌کنیم که برای تولید *نمونه‌های تصادفی* چند راه وجود دارد. به‌طور پیش‌فرض هر نمونه، مثل چیزی که به آن عادت داریم، کاملاً (شبه‌)تصادفی است، اما با استفاده از ویژگی‌های خاصی از دنباله‌های نیمه‌تصادفی می‌توانیم بردارهای نمونه‌ای تولید کنیم که هنوز تصادفی‌اند اما ویژگی‌های جالبی دارند. برای مثال، می‌توانیم Monte Carlo integration را روی چیزی به نام **low-discrepancy sequences** انجام دهیم که هنوز نمونه‌های تصادفی تولید می‌کنند، اما هر نمونه یکنواخت‌تر توزیع شده است (تصویر با اجازهٔ James Heald):

![یک low discrepancy sequence.](assets/pbr/ibl_low_discrepancy_sequence.png)

وقتی برای تولید بردارهای نمونهٔ Monte Carlo از یک <bdi>low-discrepancy sequence</bdi> استفاده می‌کنیم، این فرایند **Quasi-Monte Carlo integration** نام دارد. روش‌های Quasi-Monte Carlo **نرخ همگرایی** سریع‌تری دارند و همین آن‌ها را برای کاربردهایی که عملکرد در آن‌ها حیاتی است جالب می‌کند.

با دانشی که حالا دربارهٔ Monte Carlo و Quasi-Monte Carlo integration به دست آوردیم، یک ویژگی جالب دیگر هم هست که می‌توانیم برای نرخ همگرایی باز هم سریع‌تر به کار ببریم و آن **importance sampling** است. پیش‌تر در همین فصل به آن اشاره کردیم، اما در بازتاب‌های specular نور، بردارهای نور بازتاب‌شده در یک specular lobe محدود می‌شوند که اندازه‌اش را roughness سطح تعیین می‌کند. از آنجا که هر نمونهٔ (شبه‌)تصادفیِ بیرون از specular lobe برای انتگرال specular بی‌ربط است، منطقی است تولید نمونه را درون specular lobe متمرکز کنیم، به بهای اینکه تخمین‌گر Monte Carlo سوگیرانه شود.

اساس importance sampling دقیقاً همین است: تولید بردارهای نمونه در ناحیه‌ای که roughness آن را محدود می‌کند و حول بردار halfway مربوط به microfacet جهت‌دهی شده است. با ترکیب نمونه‌برداری Quasi-Monte Carlo با یک low-discrepancy sequence و سوگیری دادن به بردارهای نمونه با importance sampling، به نرخ همگرایی بالایی می‌رسیم. چون با سرعت بیشتری به جواب می‌رسیم، برای رسیدن به تقریبی که به‌اندازهٔ کافی خوب باشد به نمونه‌های بسیار کمتری نیاز داریم.

### یک low-discrepancy sequence (A low-discrepancy sequence)

در این فصل بخش specular معادلهٔ بازتاب غیرمستقیم را با importance sampling و بر اساس یک low-discrepancy sequence تصادفی که بر روش Quasi-Monte Carlo مبتنی است از پیش محاسبه می‌کنیم. دنباله‌ای که استفاده می‌کنیم **Hammersley Sequence** نام دارد که [Holger Dammertz](http://holger.dammertz.org/stuff/notes_HammersleyOnHemisphere.html) آن را با دقت توضیح داده است. <bdi>Hammersley sequence</bdi> بر پایهٔ دنبالهٔ **Van Der Corput** است که نمایش دودویی یک عدد دهدهی را حول نقطهٔ اعشار آن آینه می‌کند.

با چند ترفند ساده روی بیت‌ها می‌توانیم دنبالهٔ Van Der Corput را در یک برنامهٔ shader به‌طور کارآمد تولید کنیم و از آن برای به دست آوردن نمونهٔ `i` از دنبالهٔ Hammersley روی `N` نمونهٔ کل استفاده کنیم:

```glsl
float RadicalInverse_VdC(uint bits) 
{
    bits = (bits << 16u) | (bits >> 16u);
    bits = ((bits & 0x55555555u) << 1u) | ((bits & 0xAAAAAAAAu) >> 1u);
    bits = ((bits & 0x33333333u) << 2u) | ((bits & 0xCCCCCCCCu) >> 2u);
    bits = ((bits & 0x0F0F0F0Fu) << 4u) | ((bits & 0xF0F0F0F0u) >> 4u);
    bits = ((bits & 0x00FF00FFu) << 8u) | ((bits & 0xFF00FF00u) >> 8u);
    return float(bits) * 2.3283064365386963e-10; // / 0x100000000
}
// ----------------------------------------------------------------------------
vec2 Hammersley(uint i, uint N)
{
    return vec2(float(i)/float(N), RadicalInverse_VdC(i));
}
```

تابع <bdi>GLSL</bdi> به نام `Hammersley` نمونهٔ low-discrepancy شمارهٔ `i` را از کل مجموعهٔ نمونه‌ها به اندازهٔ `N` به ما می‌دهد.

:::note
**دنبالهٔ Hammersley بدون پشتیبانی از عملگرهای بیتی**

همهٔ درایورهای مرتبط با <bdi>OpenGL</bdi> از عملگرهای بیتی پشتیبانی نمی‌کنند (برای مثال WebGL و OpenGL ES 2.0)، که در این صورت شاید بخواهید از نسخهٔ جایگزین دنبالهٔ Van Der Corput استفاده کنید که به عملگرهای بیتی وابسته نیست:

```glsl
float VanDerCorput(uint n, uint base)
{
    float invBase = 1.0 / float(base);
    float denom   = 1.0;
    float result  = 0.0;

    for(uint i = 0u; i < 32u; ++i)
    {
        if(n > 0u)
        {
            denom   = mod(float(n), 2.0);
            result += denom * invBase;
            invBase = invBase / 2.0;
            n       = uint(float(n) / 2.0);
        }
    }

    return result;
}
// ----------------------------------------------------------------------------
vec2 HammersleyNoBitOps(uint i, uint N)
{
    return vec2(float(i)/float(N), VanDerCorput(i, 2u));
}
```

توجه کنید که به‌دلیل محدودیت‌های حلقه در GLSL روی سخت‌افزارهای قدیمی‌تر، این دنباله روی همهٔ `32` بیت ممکن حلقه می‌زند. این نسخه کارایی کمتری دارد، اما اگر روزی بدون عملگرهای بیتی ماندید روی هر سخت‌افزاری کار می‌کند.
:::

### GGX Importance sampling (GGX Importance sampling)

به‌جای تولید یکنواخت یا تصادفی (Monte Carlo) بردارهای نمونه روی hemisphere انتگرال یعنی $\Omega$، بردارهای نمونه‌ای تولید می‌کنیم که بر اساس roughness سطح به سمت جهت‌گیری کلی بازتاب بردار halfway مربوط به microsurface سوگیری دارند. فرایند نمونه‌برداری شبیه چیزی است که قبلاً دیده‌ایم: یک حلقهٔ بزرگ شروع کنید، یک مقدار تصادفی (low-discrepancy) از دنباله تولید کنید، با آن مقدار یک بردار نمونه در <bdi>tangent space</bdi> بسازید، به <bdi>world space</bdi> ببرید و radiance صحنه را نمونه‌برداری کنید. تفاوت این است که حالا یک مقدار از دنبالهٔ low-discrepancy را ورودی می‌گیریم تا بردار نمونه تولید کنیم:

```glsl
const uint SAMPLE_COUNT = 4096u;
for(uint i = 0u; i < SAMPLE_COUNT; ++i)
{
    vec2 Xi = Hammersley(i, SAMPLE_COUNT);
```

علاوه بر این، برای ساختن یک بردار نمونه، به راهی برای جهت‌دهی و سوگیری دادن بردار نمونه به سمت specular lobe یک سطح با roughness مشخص نیاز داریم. می‌توانیم NDF را، همان‌طور که در فصل [تئوری](https://learnopengl.com/PBR/Theory) توضیح داده شد، با GGX NDF در فرایند بردار نمونهٔ کروی که Epic Games توصیف کرده است ترکیب کنیم:

```glsl
vec3 ImportanceSampleGGX(vec2 Xi, vec3 N, float roughness)
{
    float a = roughness*roughness;
	
    float phi = 2.0 * PI * Xi.x;
    float cosTheta = sqrt((1.0 - Xi.y) / (1.0 + (a*a - 1.0) * Xi.y));
    float sinTheta = sqrt(1.0 - cosTheta*cosTheta);
	
    // from spherical coordinates to cartesian coordinates
    vec3 H;
    H.x = cos(phi) * sinTheta;
    H.y = sin(phi) * sinTheta;
    H.z = cosTheta;
	
    // from tangent-space vector to world-space sample vector
    vec3 up        = abs(N.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
    vec3 tangent   = normalize(cross(up, N));
    vec3 bitangent = cross(N, tangent);
	
    vec3 sampleVec = tangent * H.x + bitangent * H.y + N * H.z;
    return normalize(sampleVec);
}
```

این کار به ما یک بردار نمونه می‌دهد که تقریباً حول بردار halfway مورد انتظار microsurface جهت‌دهی شده است، بر اساس یک roughness ورودی و مقدار دنبالهٔ low-discrepancy یعنی `Xi`. توجه کنید که Epic Games، بر اساس پژوهش اصلی PBR شرکت Disney، برای نتایج بصری بهتر از roughness به توان دو استفاده می‌کند.

حالا که دنبالهٔ low-discrepancy مربوط به Hammersley و تولید نمونه تعریف شده‌اند، می‌توانیم shader مربوط به convolution پیش‌فیلتر را نهایی کنیم:

```glsl
#version 330 core
out vec4 FragColor;
in vec3 localPos;

uniform samplerCube environmentMap;
uniform float roughness;

const float PI = 3.14159265359;

float RadicalInverse_VdC(uint bits);
vec2 Hammersley(uint i, uint N);
vec3 ImportanceSampleGGX(vec2 Xi, vec3 N, float roughness);
  
void main()
{		
    vec3 N = normalize(localPos);    
    vec3 R = N;
    vec3 V = R;

    const uint SAMPLE_COUNT = 1024u;
    float totalWeight = 0.0;   
    vec3 prefilteredColor = vec3(0.0);     
    for(uint i = 0u; i < SAMPLE_COUNT; ++i)
    {
        vec2 Xi = Hammersley(i, SAMPLE_COUNT);
        vec3 H  = ImportanceSampleGGX(Xi, N, roughness);
        vec3 L  = normalize(2.0 * dot(V, H) * H - V);

        float NdotL = max(dot(N, L), 0.0);
        if(NdotL > 0.0)
        {
            prefilteredColor += texture(environmentMap, L).rgb * NdotL;
            totalWeight      += NdotL;
        }
    }
    prefilteredColor = prefilteredColor / totalWeight;

    FragColor = vec4(prefilteredColor, 1.0);
}
```

ما environment را بر اساس یک roughness ورودی که روی هر mipmap level از cubemap پیش‌فیلتر تغییر می‌کند (از `0.0` تا `1.0`) پیش‌فیلتر می‌کنیم و نتیجه را در `prefilteredColor` می‌ریزیم. `prefilteredColor` حاصل بر وزن کل نمونه‌ها تقسیم می‌شود، به‌طوری که نمونه‌هایی که تأثیر کمتری بر نتیجهٔ نهایی دارند (برای `NdotL` کوچک) سهم کمتری در وزن نهایی دارند.

### ثبت mipmap levelهای پیش‌فیلتر (Capturing pre-filter mipmap levels)

آنچه باقی می‌ماند این است که بگذاریم OpenGL environment map را با مقادیر مختلف roughness روی چند mipmap level پیش‌فیلتر کند. انجام این کار با تنظیمات اولیهٔ فصل [irradiance](https://learnopengl.com/PBR/IBL/Diffuse-irradiance) در واقع بسیار آسان است:

```csharp
_prefilterShader.Use();
_prefilterShader.SetInt("environmentMap", 0);
_prefilterShader.SetMatrix4("projection", captureProjection);
GL.ActiveTexture(TextureUnit.Texture0);
GL.BindTexture(TextureTarget.TextureCubeMap, _envCubemap);

GL.BindFramebuffer(FramebufferTarget.Framebuffer, _captureFbo);
const int maxMipLevels = 5;
for (int mip = 0; mip < maxMipLevels; mip++)
{
    // resize framebuffer according to mip-level size.
    int mipWidth  = (int)(128 * Math.Pow(0.5, mip));
    int mipHeight = (int)(128 * Math.Pow(0.5, mip));
    GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, _captureRbo);
    GL.RenderbufferStorage(RenderbufferTarget.Renderbuffer, RenderbufferStorage.DepthComponent24, mipWidth, mipHeight);
    GL.Viewport(0, 0, mipWidth, mipHeight);

    float roughness = (float)mip / (maxMipLevels - 1);
    _prefilterShader.SetFloat("roughness", roughness);
    for (int i = 0; i < 6; i++)
    {
        _prefilterShader.SetMatrix4("view", captureViews[i]);
        GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0,
            TextureTarget.TextureCubeMapPositiveX + i, _prefilterMap, mip);

        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
        _cube.Draw();
    }
}
GlControl.BindScreenFramebuffer(); // not glBindFramebuffer(..., 0): the control's framebuffer is NOT 0
```

فرایند شبیه convolution مربوط به irradiance map است، اما این بار ابعاد <bdi>framebuffer</bdi> را با مقیاس mipmap مناسب تنظیم می‌کنیم و هر mip level ابعاد را به نصف کاهش می‌دهد. علاوه بر این، mip levelی را که در آن رندر می‌کنیم در آخرین پارامتر `glFramebufferTexture2D` مشخص می‌کنیم و roughness‌ای را که برایش پیش‌فیلتر می‌کنیم به shader مربوط به پیش‌فیلتر می‌دهیم.

این کار باید یک environment map پیش‌فیلترشدهٔ درست به ما بدهد که هرچه از mip level بالاتری به آن دسترسی پیدا کنیم بازتاب‌های محوتری برمی‌گرداند. اگر از cubemap مربوط به environment پیش‌فیلترشده در <bdi>skybox</bdi> shader استفاده کنیم و به‌اجبار کمی بالاتر از اولین mip level آن نمونه‌برداری کنیم، مثل این:

```glsl
vec3 envColor = textureLod(environmentMap, WorldPos, 1.2).rgb;
```

نتیجه‌ای می‌گیریم که واقعاً شبیه نسخهٔ محوتری از environment اصلی است:

![نمایش یک mip level (LOD) از environment map پیش‌فیلترشده در skybox.](assets/pbr/ibl_prefilter_map_sample.png)

اگر نتیجه کم‌وبیش شبیه این بود، HDR environment map را با موفقیت پیش‌فیلتر کرده‌اید. با mipmap levelهای مختلف بازی کنید تا ببینید pre-filter map با بالا رفتن mip level به‌تدریج از بازتاب‌های تیز به بازتاب‌های محو تغییر می‌کند.

## آرتیفکت‌های convolution پیش‌فیلتر (Pre-filter convolution artifacts)

اگرچه pre-filter map فعلی برای بیشتر کاربردها خوب کار می‌کند، دیر یا زود با چند آرتیفکت رندر روبه‌رو می‌شوید که مستقیماً به convolution پیش‌فیلتر مربوط‌اند. رایج‌ترین آن‌ها را اینجا فهرست می‌کنم و توضیح می‌دهم چگونه برطرف می‌شوند.

### درزهای cubemap در roughness بالا (Cubemap seams at high roughness)

نمونه‌برداری از pre-filter map روی سطوح زبر یعنی نمونه‌برداری از mip levelهای پایین‌تر آن. OpenGL هنگام نمونه‌برداری از cubemapها به‌طور پیش‌فرض **بین** وجه‌های cubemap درون‌یابی خطی انجام نمی‌دهد. چون mip levelهای پایین‌تر هم وضوح کمتری دارند و هم pre-filter map با یک lobe نمونه‌برداری بسیار بزرگ‌تر convolve شده است، نبودنِ *فیلتر بین وجه‌های مکعب* کاملاً آشکار می‌شود:

![درزهای قابل‌مشاهدهٔ cubemap در pre-filter map.](assets/pbr/ibl_prefilter_seams.png)

خوشبختانه OpenGL با فعال کردن `GL_TEXTURE_CUBE_MAP_SEAMLESS` این امکان را به ما می‌دهد که فیلتر کردن بین وجه‌های cubemap را درست انجام دهیم:

```csharp
GL.Enable(EnableCap.TextureCubeMapSeamless);
```

کافی است این ویژگی را جایی در ابتدای برنامه‌تان فعال کنید و درزها از بین می‌روند.

### نقطه‌های روشن در convolution پیش‌فیلتر (Bright dots in the pre-filter convolution)

به‌دلیل جزئیات فرکانس بالا و شدت‌های نور بسیار متغیر در بازتاب‌های specular، convolve کردن بازتاب‌های specular به تعداد نمونهٔ زیادی نیاز دارد تا ماهیت به‌شدت متغیر بازتاب‌های محیطی HDR درست در نظر گرفته شود. ما همین حالا هم تعداد بسیار زیادی نمونه می‌گیریم، اما در بعضی environmentها ممکن است در mip levelهای زبرتر باز هم کافی نباشد و در آن صورت الگوهای نقطه‌نقطه‌ای دور نواحی روشن ظاهر می‌شوند:

![نقطه‌های قابل‌مشاهده روی نقشه‌های HDR با فرکانس بالا در mip level (LOD) های عمیق‌تر یک pre-filter map.](assets/pbr/ibl_prefilter_dots.png)

یک راه این است که تعداد نمونه‌ها را باز هم بیشتر کنیم، اما این برای همهٔ environmentها کافی نیست. همان‌طور که [Chetan Jags](https://chetanjags.wordpress.com/2015/08/26/image-based-lighting/) توضیح داده است، می‌توانیم این آرتیفکت را کاهش دهیم: در طول convolution پیش‌فیلتر، مستقیماً از environment map نمونه‌برداری نکنیم، بلکه بر اساس PDF انتگرال و roughness از یک mip level از environment map نمونه‌برداری کنیم:

```glsl
float D   = DistributionGGX(NdotH, roughness);
float pdf = (D * NdotH / (4.0 * HdotV)) + 0.0001; 

float resolution = 512.0; // resolution of source cubemap (per face)
float saTexel  = 4.0 * PI / (6.0 * resolution * resolution);
float saSample = 1.0 / (float(SAMPLE_COUNT) * pdf + 0.0001);

float mipLevel = roughness == 0.0 ? 0.0 : 0.5 * log2(saSample / saTexel);
```

فراموش نکنید که روی environment map‌ای که می‌خواهید از mip levelهایش نمونه‌برداری کنید trilinear filtering را فعال کنید:

```csharp
GL.BindTexture(TextureTarget.TextureCubeMap, _envCubemap);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.LinearMipmapLinear);
```

و بگذارید OpenGL mipmapها را **بعد از** تنظیم بافت پایهٔ cubemap تولید کند:

```csharp
// convert HDR equirectangular environment map to cubemap equivalent
[...]
// then generate mipmaps
GL.BindTexture(TextureTarget.TextureCubeMap, _envCubemap);
GL.GenerateMipmap(GenerateMipmapTarget.TextureCubeMap);
```

این روش به‌طرز شگفت‌آوری خوب کار می‌کند و باید بیشتر نقطه‌ها (اگر نه همهٔ آن‌ها) را در pre-filter map شما روی سطوح زبرتر از بین ببرد.

## پیش‌محاسبهٔ BRDF (Pre-computing the BRDF)

حالا که environment پیش‌فیلترشده آماده و در حال کار است، می‌توانیم روی بخش دوم split-sum approximation یعنی BRDF تمرکز کنیم. بیایید یک بار دیگر به‌طور مختصر split sum approximation مربوط به specular را مرور کنیم:

$$L_o(p,\omega_o) = 
		\int\limits_{\Omega} L_i(p,\omega_i) d\omega_i
		*
		\int\limits_{\Omega} f_r(p, \omega_i, \omega_o) n \cdot \omega_i d\omega_i$$

ما بخش چپ split sum approximation را در pre-filter map روی سطوح مختلف roughness از پیش محاسبه کرده‌ایم. بخش راست از ما می‌خواهد معادلهٔ BRDF را روی زاویهٔ $n \cdot \omega_o$، roughness سطح و $F_0$ مربوط به Fresnel convolve کنیم. این کار مشابه انتگرال‌گیری BRDF مربوط به specular با یک environment کاملاً سفید یا یک radiance ثابت $L_i$ برابر `1.0` است. convolve کردن BRDF روی ۳ متغیر کمی زیاد است، اما می‌توانیم $F_0$ را از معادلهٔ BRDF مربوط به specular بیرون بکشیم:

$$\int\limits_{\Omega} f_r(p, \omega_i, \omega_o) n \cdot \omega_i d\omega_i = \int\limits_{\Omega} f_r(p, \omega_i, \omega_o) \frac{F(\omega_o, h)}{F(\omega_o, h)} n \cdot \omega_i d\omega_i$$

که در آن $F$ معادلهٔ Fresnel است. با منتقل کردن مخرج Fresnel به BRDF، معادلهٔ هم‌ارز زیر را به دست می‌آوریم:

$$\int\limits_{\Omega} \frac{f_r(p, \omega_i, \omega_o)}{F(\omega_o, h)} F(\omega_o, h)  n \cdot \omega_i d\omega_i$$

با جایگزین کردن $F$ سمت راست‌تر با تقریب Fresnel-Schlick داریم:

$$\int\limits_{\Omega} \frac{f_r(p, \omega_i, \omega_o)}{F(\omega_o, h)} (F_0 + (1 - F_0){(1 - \omega_o \cdot h)}^5)  n \cdot \omega_i d\omega_i$$

بیایید برای اینکه حل کردن نسبت به $F_0$ آسان‌تر شود، ${(1 - \omega_o \cdot h)}^5$ را با $\alpha$ جایگزین کنیم:

$$\int\limits_{\Omega} \frac{f_r(p, \omega_i, \omega_o)}{F(\omega_o, h)} (F_0 + (1 - F_0)\alpha)  n \cdot \omega_i d\omega_i$$
$$\int\limits_{\Omega} \frac{f_r(p, \omega_i, \omega_o)}{F(\omega_o, h)} (F_0 + 1*\alpha - F_0*\alpha)  n \cdot \omega_i d\omega_i$$
$$\int\limits_{\Omega} \frac{f_r(p, \omega_i, \omega_o)}{F(\omega_o, h)} (F_0 * (1 - \alpha) + \alpha)  n \cdot \omega_i d\omega_i$$

سپس تابع Fresnel یعنی $F$ را روی دو انتگرال تقسیم می‌کنیم:

$$\int\limits_{\Omega} \frac{f_r(p, \omega_i, \omega_o)}{F(\omega_o, h)} (F_0 * (1 - \alpha))  n \cdot \omega_i d\omega_i
              +
	\int\limits_{\Omega} \frac{f_r(p, \omega_i, \omega_o)}{F(\omega_o, h)} (\<bdi>alpha</bdi>)  n \cdot \omega_i d\omega_i$$

به این ترتیب $F_0$ روی انتگرال ثابت است و می‌توانیم $F_0$ را از انتگرال بیرون ببریم. سپس $\alpha$ را به شکل اولیه‌اش برمی‌گردانیم و معادلهٔ نهایی BRDF برای split sum را به دست می‌آوریم:

$$F_0 \int\limits_{\Omega} f_r(p, \omega_i, \omega_o)(1 - {(1 - \omega_o \cdot h)}^5)  n \cdot \omega_i d\omega_i
              +
	\int\limits_{\Omega} f_r(p, \omega_i, \omega_o) {(1 - \omega_o \cdot h)}^5  n \cdot \omega_i d\omega_i$$

دو انتگرال حاصل به‌ترتیب یک scale و یک bias برای $F_0$ را نشان می‌دهند. توجه کنید که چون $f_r(p, \omega_i, \omega_o)$ از قبل یک عبارت برای $F$ دارد، هر دو حذف می‌شوند و $F$ را از $f_r$ حذف می‌کنند.

به روشی مشابه با environment mapهای convolve‌شدهٔ قبلی، می‌توانیم معادلات BRDF را روی ورودی‌هایشان convolve کنیم: زاویهٔ بین $n$ و $\omega_o$ و roughness. نتایج convolve‌شده را در یک بافت جست‌وجوی دوبعدی (LUT) به نام نقشهٔ **BRDF integration** ذخیره می‌کنیم که بعداً در shader نورپردازی PBR خود برای به دست آوردن نتیجهٔ نهایی convolve‌شدهٔ specular غیرمستقیم از آن استفاده می‌کنیم.

shader مربوط به convolution مربوط به BRDF روی یک plane دوبعدی کار می‌کند و از مختصات بافت دوبعدی آن مستقیماً به‌عنوان ورودی convolution مربوط به BRDF (یعنی `NdotV` و `roughness`) استفاده می‌کند. کد convolution تا حد زیادی شبیه convolution پیش‌فیلتر است، با این تفاوت که حالا بردار نمونه را بر اساس تابع geometry مربوط به BRDF ما و تقریب Fresnel-Schlick پردازش می‌کند:

```glsl
          
vec2 IntegrateBRDF(float NdotV, float roughness)
{
    vec3 V;
    V.x = sqrt(1.0 - NdotV*NdotV);
    V.y = 0.0;
    V.z = NdotV;

    float A = 0.0;
    float B = 0.0;

    vec3 N = vec3(0.0, 0.0, 1.0);

    const uint SAMPLE_COUNT = 1024u;
    for(uint i = 0u; i < SAMPLE_COUNT; ++i)
    {
        vec2 Xi = Hammersley(i, SAMPLE_COUNT);
        vec3 H  = ImportanceSampleGGX(Xi, N, roughness);
        vec3 L  = normalize(2.0 * dot(V, H) * H - V);

        float NdotL = max(L.z, 0.0);
        float NdotH = max(H.z, 0.0);
        float VdotH = max(dot(V, H), 0.0);

        if(NdotL > 0.0)
        {
            float G = GeometrySmith(N, V, L, roughness);
            float G_Vis = (G * VdotH) / (NdotH * NdotV);
            float Fc = pow(1.0 - VdotH, 5.0);

            A += (1.0 - Fc) * G_Vis;
            B += Fc * G_Vis;
        }
    }
    A /= float(SAMPLE_COUNT);
    B /= float(SAMPLE_COUNT);
    return vec2(A, B);
}
// ----------------------------------------------------------------------------
void main() 
{
    vec2 integratedBRDF = IntegrateBRDF(TexCoords.x, TexCoords.y);
    FragColor = integratedBRDF;
}
```

همان‌طور که می‌بینید، convolution مربوط به BRDF ترجمهٔ مستقیم ریاضیات به کد است. هم زاویهٔ $\theta$ و هم roughness را به‌عنوان ورودی می‌گیریم، با importance sampling یک بردار نمونه تولید می‌کنیم، آن را روی تابع geometry و عبارت Fresnel استخراج‌شدهٔ BRDF پردازش می‌کنیم، و برای هر نمونه هم یک scale و هم یک bias برای $F_0$ خروجی می‌دهیم و در پایان از آن‌ها میانگین می‌گیریم.

شاید از فصل [تئوری](https://learnopengl.com/PBR/Theory) یادتان باشد که عبارت geometry در BRDF وقتی همراه با IBL به کار می‌رود کمی متفاوت است، چون متغیر $k$ آن تفسیر کمی متفاوتی دارد:

$$k_{direct} = \frac{(\alpha + 1)^2}{8}$$
$$k_{IBL} = \frac{\alpha^2}{2}$$

چون convolution مربوط به BRDF بخشی از انتگرال specular IBL است، برای تابع geometry مربوط به Schlick-GGX از $k_{IBL}$ استفاده می‌کنیم:

```glsl
float GeometrySchlickGGX(float NdotV, float roughness)
{
    float a = roughness;
    float k = (a * a) / 2.0;

    float nom   = NdotV;
    float denom = NdotV * (1.0 - k) + k;

    return nom / denom;
}
// ----------------------------------------------------------------------------
float GeometrySmith(vec3 N, vec3 V, vec3 L, float roughness)
{
    float NdotV = max(dot(N, V), 0.0);
    float NdotL = max(dot(N, L), 0.0);
    float ggx2 = GeometrySchlickGGX(NdotV, roughness);
    float ggx1 = GeometrySchlickGGX(NdotL, roughness);

    return ggx1 * ggx2;
}
```

توجه کنید که اگرچه $k$ پارامتر `a` را می‌گیرد، ما `roughness` را مثل آنچه در تفسیرهای دیگر `a` اول انجام دادیم به توان دو نرسانده‌ایم؛ احتمالاً چون `a` اینجا از قبل به توان دو رسیده است. مطمئن نیستم این یک ناسازگاری از طرف Epic Games است یا از مقالهٔ اصلی Disney، اما ترجمهٔ مستقیم `roughness` به `a` نقشهٔ BRDF integration‌ای می‌دهد که با نسخهٔ Epic Games یکسان است.

در نهایت، برای ذخیرهٔ نتیجهٔ convolution مربوط به BRDF یک بافت دوبعدی با وضوح ۵۱۲ در ۵۱۲ تولید می‌کنیم:

```csharp
_brdfLutTexture = GL.GenTexture();

// pre-allocate enough memory for the LUT texture.
GL.BindTexture(TextureTarget.Texture2D, _brdfLutTexture);
GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rg16f, 512, 512, 0, PixelFormat.Rg, PixelType.Float, IntPtr.Zero);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
```

توجه کنید که طبق توصیهٔ Epic Games از یک فرمت اعشاری با دقت ۱۶ بیت استفاده می‌کنیم. حتماً حالت wrapping را روی `GL_CLAMP_TO_EDGE` بگذارید تا از آرتیفکت‌های نمونه‌برداری در لبه‌ها جلوگیری شود.

سپس همان framebuffer object را دوباره استفاده می‌کنیم و این shader را روی یک quad در فضای <bdi>NDC</bdi> صفحه اجرا می‌کنیم:

```csharp
GL.BindFramebuffer(FramebufferTarget.Framebuffer, _captureFbo);
GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, _captureRbo);
GL.RenderbufferStorage(RenderbufferTarget.Renderbuffer, RenderbufferStorage.DepthComponent24, 512, 512);
GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, TextureTarget.Texture2D, _brdfLutTexture, 0);

GL.Viewport(0, 0, 512, 512);
_brdfShader.Use();
GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
_quad.Draw();

GlControl.BindScreenFramebuffer(); // not glBindFramebuffer(..., 0): the control's framebuffer is NOT 0
```

بخش convolve‌شدهٔ BRDF از انتگرال split sum باید نتیجهٔ زیر را به شما بدهد:

![BRDF LUT](assets/pbr/ibl_brdf_lut.png)

با داشتن هم environment map پیش‌فیلترشده و هم BRDF LUT دوبعدی می‌توانیم انتگرال specular غیرمستقیم را بر اساس split sum approximation بازسازی کنیم. نتیجهٔ ترکیبی آن‌گاه به‌عنوان نور specular غیرمستقیم یا ambient عمل می‌کند.

## کامل کردن بازتاب IBL (Completing the IBL reflectance)

برای اینکه بخش specular غیرمستقیم معادلهٔ بازتاب راه بیفتد، باید هر دو بخش split sum approximation را به هم بدوزیم. بیایید با افزودن داده‌های نورپردازی از پیش محاسبه‌شده به بالای shader مربوط به PBR شروع کنیم:

```glsl
uniform samplerCube prefilterMap;
uniform sampler2D   brdfLUT;
```

اول، بازتاب‌های specular غیرمستقیم سطح را با نمونه‌برداری از pre-filtered environment map با استفاده از بردار بازتاب به دست می‌آوریم. توجه کنید که mip level مناسب را بر اساس roughness سطح نمونه‌برداری می‌کنیم، که به سطوح زبرتر بازتاب‌های specular *محوتری* می‌دهد:

```glsl
void main()
{
    [...]
    vec3 R = reflect(-V, N);   

    const float MAX_REFLECTION_LOD = 4.0;
    vec3 prefilteredColor = textureLod(prefilterMap, R,  roughness * MAX_REFLECTION_LOD).rgb;    
    [...]
}
```

در مرحلهٔ پیش‌فیلتر، environment map را فقط تا حداکثر ۵ mip level (از ۰ تا ۴) convolve کردیم، که اینجا آن را با `MAX_REFLECTION_LOD` نشان می‌دهیم تا مطمئن شویم از mip levelی که داده‌ای (مرتبط) در آن نیست نمونه‌برداری نمی‌کنیم.

سپس با توجه به roughness مربوط به material و زاویهٔ بین بردار normal و بردار دید، از بافت جست‌وجوی BRDF نمونه‌برداری می‌کنیم:

```glsl
vec3 F        = FresnelSchlickRoughness(max(dot(N, V), 0.0), F0, roughness);
vec2 envBRDF  = texture(brdfLUT, vec2(max(dot(N, V), 0.0), roughness)).rg;
vec3 specular = prefilteredColor * (F * envBRDF.x + envBRDF.y);
```

با داشتن scale و bias مربوط به $F_0$ (که اینجا مستقیماً از نتیجهٔ Fresnel غیرمستقیم یعنی `F` استفاده می‌کنیم) از بافت جست‌وجوی BRDF، آن را با بخش چپ pre-filter از معادلهٔ بازتاب IBL ترکیب می‌کنیم و نتیجهٔ تقریبی انتگرال را با نام `specular` بازسازی می‌کنیم.

این کار بخش specular غیرمستقیم معادلهٔ بازتاب را به ما می‌دهد. حالا اگر آن را با بخش diffuse مربوط به IBL از معادلهٔ بازتاب، که در فصل [آخر](https://learnopengl.com/PBR/IBL/Diffuse-irradiance) آمد، ترکیب کنیم، نتیجهٔ کامل PBR IBL را به دست می‌آوریم:

```glsl
vec3 F = FresnelSchlickRoughness(max(dot(N, V), 0.0), F0, roughness);

vec3 kS = F;
vec3 kD = 1.0 - kS;
kD *= 1.0 - metallic;	  
  
vec3 irradiance = texture(irradianceMap, N).rgb;
vec3 diffuse    = irradiance * albedo;
  
const float MAX_REFLECTION_LOD = 4.0;
vec3 prefilteredColor = textureLod(prefilterMap, R,  roughness * MAX_REFLECTION_LOD).rgb;   
vec2 envBRDF  = texture(brdfLUT, vec2(max(dot(N, V), 0.0), roughness)).rg;
vec3 specular = prefilteredColor * (F * envBRDF.x + envBRDF.y);
  
vec3 ambient = (kD * diffuse + specular) * ao;
```

توجه کنید که `specular` را در `kS` ضرب نمی‌کنیم، چون از قبل یک ضرب Fresnel در آن وجود دارد.

حالا اگر دقیقاً همین کد را روی مجموعهٔ کره‌هایی که از نظر roughness و ویژگی‌های <bdi>metallic</bdi> با هم فرق دارند اجرا کنیم، بالاخره می‌توانیم رنگ‌های واقعی آن‌ها را در renderer نهایی PBR ببینیم:

![رندر در OpenGL از PBR کامل با IBL (image based lighting) روی کره‌هایی با roughness و ویژگی‌های metallic متغیر.](assets/pbr/ibl_specular_result.png)

حتی می‌توانیم کار را به جاهای باحال‌تر بکشانیم و از چند [material مربوط به PBR](http://freepbr.com) بافت‌دار جالب استفاده کنیم:

![رندر در OpenGL از PBR کامل با IBL (image based lighting) روی کره‌های بافت‌دار.](assets/pbr/ibl_specular_result_textured.png)

یا [این مدل سه‌بعدی PBR فوق‌العادهٔ رایگان](http://artisaverb.info/PBT.html) از Andrew Maximov را بارگذاری کنیم:

![رندر در OpenGL از PBR کامل با IBL (image based lighting) روی یک مدل سه‌بعدی PBR.](assets/pbr/ibl_specular_result_model.png)

مطمئنم همه موافقیم که نورپردازی ما حالا بسیار متقاعدکننده‌تر به نظر می‌رسد. از آن بهتر اینکه نورپردازی ما صرف‌نظر از اینکه از کدام environment map استفاده کنیم از نظر فیزیکی درست به نظر می‌رسد. در زیر چند HDR map مختلف از پیش محاسبه‌شده را می‌بینید که دینامیک نورپردازی را کاملاً عوض می‌کنند، اما بدون تغییر دادن حتی یک متغیر نورپردازی هنوز از نظر فیزیکی درست به نظر می‌رسند!

![رندر در OpenGL از PBR کامل با IBL (image based lighting) روی یک مدل سه‌بعدی PBR در چند environment مختلف (با شرایط نوری متغیر).](assets/pbr/ibl_specular_result_different_environments.png)

خب، این ماجراجویی PBR به سفری کاملاً طولانی تبدیل شد. مراحل زیادی وجود دارد و در نتیجه چیزهای زیادی هم ممکن است اشتباه پیش بروند، پس اگر گیر کردید با دقت کد نمونهٔ [صحنهٔ کره‌ها](https://learnopengl.com/code_viewer_gh.php?code=src/6.pbr/2.2.1.ibl_specular/ibl_specular.cpp) یا [صحنهٔ بافت‌دار](https://learnopengl.com/code_viewer_gh.php?code=src/6.pbr/2.2.2.ibl_specular_textured/ibl_specular_textured.cpp) (شامل همهٔ shaderها) را مرور کنید، یا در نظرها بررسی کنید و بپرسید.

### قدم بعدی چیست؟ (What's next?)

امیدوارم تا پایان این آموزش درک نسبتاً روشنی از اینکه PBR دربارهٔ چیست پیدا کرده باشید، و حتی یک renderer واقعی PBR را راه انداخته باشید. در این آموزش‌ها همهٔ داده‌های نورپردازی مبتنی بر تصویر مربوط به PBR را در ابتدای برنامه و پیش از حلقهٔ رندر از پیش محاسبه کردیم. این برای اهداف آموزشی خوب بود، اما برای هر کاربرد عملی از PBR چندان خوب نیست. اول اینکه، پیش‌محاسبه فقط یک بار باید انجام شود، نه در هر اجرای برنامه. و دوم اینکه، وقتی از چند environment map استفاده می‌کنید، باید همهٔ آن‌ها را در هر اجرا از پیش محاسبه کنید که زمانش روی هم انباشته می‌شود.

به همین دلیل معمولاً یک environment map را فقط یک بار به یک irradiance map و یک pre-filter map از پیش محاسبه می‌کنید و بعد روی دیسک ذخیره‌اش می‌کنید (توجه کنید که نقشهٔ BRDF integration به environment map وابسته نیست، پس فقط یک بار لازم است آن را محاسبه یا بارگذاری کنید). این یعنی باید یک فرمت تصویر سفارشی برای ذخیرهٔ cubemapهای HDR، شامل mip levelهایشان، ابداع کنید. یا اینکه آن را در یکی از فرمت‌های موجود (مثل .dds که ذخیرهٔ mip levelها را پشتیبانی می‌کند) ذخیره (و بارگذاری) کنید.

علاوه بر این، ما **کل** فرایند را در این آموزش‌ها توصیف کردیم، از جمله تولید تصاویر IBL از پیش محاسبه‌شده، تا درک ما از <bdi>pipeline</bdi> مربوط به PBR عمیق‌تر شود. اما با استفاده از چند ابزار عالی مانند [cmftStudio](https://github.com/dariomanesku/cmftStudio) یا [IBLBaker](https://github.com/derkreature/IBLBaker) که این نقشه‌های از پیش محاسبه‌شده را برایتان تولید می‌کنند هم دقیقاً به همان اندازه به نتیجه می‌رسید.

یک نکته‌ای که از آن رد شدیم، cubemapهای از پیش محاسبه‌شده به‌عنوان **<bdi>reflection</bdi> probes** است: درون‌یابی cubemap و parallax correction. این فرایند شامل قرار دادن چند <bdi>reflection probe</bdi> در صحنه است که در آن موقعیت مشخص یک عکس cubemap از صحنه می‌گیرند، و بعد می‌توانیم آن را به‌عنوان داده‌های IBL برای آن بخش از صحنه convolve کنیم. با درون‌یابی بین چند تا از این probeها بر اساس نزدیکی دوربین، می‌توانیم به نورپردازی مبتنی بر تصویر محلی با جزئیات بالا برسیم که فقط به تعداد reflection probeهایی که حاضریم قرار دهیم محدود است. به این ترتیب، برای مثال، هنگام حرکت از یک بخش روشن بیرونی صحنه به یک بخش تاریک‌تر درونی، نورپردازی مبتنی بر تصویر می‌تواند درست به‌روزرسانی شود. من در آینده یک آموزش دربارهٔ reflection probes خواهم نوشت، اما فعلاً مقالهٔ Chetan Jags را که در پایین آمده است پیشنهاد می‌کنم تا شروع خوبی داشته باشید.

:::translator-note
**نمونهٔ C# این فصل:** `samples/44-ibl-specular` (نسخهٔ `2.2.1.ibl_specular` از مخزن رسمی LearnOpenGL؛ همهٔ shaderها از همان مخزن کپی شده‌اند). نکته‌ها:

- **نام متغیر در shaderها:** مثل فصل قبل، متن صفحه `localPos` می‌نویسد، اما shaderهای مخزن (و نمونه) همان داده را `WorldPos` می‌نامند. shader مربوط به pre-filter در مخزن همان راه‌حل «نقطه‌های روشن» (نمونه‌برداری از mip level بر اساس PDF) را از پیش دارد، در حالی که قطعهٔ کامل متن (`CODE8`) نسخهٔ ساده‌تر و بدون آن است؛ نمونه از نسخهٔ مخزن استفاده می‌کند و به همین دلیل `envCubemap` mipmap دارد.
- **کد C++ به C#:** قطعه‌کدهای C++ متن (ساخت `prefilterMap`، حلقهٔ mip، seamless، `glGenerateMipmap`، بافت `RG16F` مربوط به BRDF و رندر quad) به کد C# معادل در همین پروژه برگردانده شده‌اند؛ `renderCube()` و `renderQuad()` در نمونه `_cube.Draw()` و `_quad.Draw()` هستند (کلاس `GlMesh`). `GL_TEXTURE_CUBE_MAP_SEAMLESS` در C# همان `EnableCap.TextureCubeMapSeamless` است.
- **framebuffer کنترل:** پس از ثبت همهٔ نقشه‌ها دوباره `GlControl.BindScreenFramebuffer()` صدا زده می‌شود (نه `glBindFramebuffer(..., 0)`) و <bdi>viewport</bdi> هر فریم به اندازهٔ پیکسلی کنترل برمی‌گردد.
- **Space:** به‌ترتیب environment map، pre-filter map (mip 0؛ سطح‌های بالاتر را با تغییر آرگومان `textureLod` در `background.fs` می‌توانید ببینید) و نقشهٔ BRDF را نشان می‌دهد؛ این همان خطوط توضیح‌شدهٔ (comment) کد اصلی است که تعاملی شده‌اند. در حالت BRDF دوباره همان shader انتگرال برای هر پیکسل اجرا می‌شود (کند اما درست، مثل نسخهٔ اصلی).
- **دوربین و فایل‌ها:** مثل دو فصل قبل دوربین از `(0, 0, 20)` شروع می‌شود. فایل `newport_loft.hdr` (حدود ۳٫۸ مگابایت) در zip دریافتی گم شده بود و دوباره از مخزن رسمی دانلود شد (`samples/resources/textures/hdr/`). صحنهٔ بافت‌دار `2.2.2.ibl_specular_textured` (آخرین بخش متن) به‌عنوان نمونهٔ جدا ساخته نشده است؛ تفاوتش استفاده از نقشه‌های بافت material (مثلاً `pbr/rusted_iron` که در نمونهٔ `42-pbr-lighting` هست) به‌جای مقادیر ثابت است.
- **وضعیت اجرا:** این نمونه فقط روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ کامپایل شده است (۰ خطا، ۰ هشدار) و هرگز اجرا نشده است. اجرا نشده‌ها: ثبت mip levelها با `FramebufferTexture2D(..., level)` در <bdi>FBO</bdi> جدا کنار FBO کنترل، mipmap برای cubemap با فرمت `Rgb16f`، `EnableCap.TextureCubeMapSeamless` و بافت `Rg16f`. حلقهٔ convolution (۱۰۲۴ نمونه برای هر <bdi>texel</bdi> در هر mip level، و مرحلهٔ BRDF با ۵۱۲×۵۱۲ پیکسل) فقط یک بار هنگام راه‌اندازی اجرا می‌شود و روی GPUهای ضعیف ممکن است چند ثانیه طول بکشد.
:::

:::tabs
```csharp include=samples/44-ibl-specular/MainWindow.xaml.cs title="44-ibl-specular / MainWindow.xaml.cs"
```

```csharp include=samples/44-ibl-specular/GlMesh.cs title="GlMesh.cs"
```

```glsl include=samples/44-ibl-specular/shaders/cubemap.vs title="shaders/cubemap.vs"
```

```glsl include=samples/44-ibl-specular/shaders/equirectangular_to_cubemap.fs title="shaders/equirectangular_to_cubemap.fs"
```

```glsl include=samples/44-ibl-specular/shaders/irradiance_convolution.fs title="shaders/irradiance_convolution.fs"
```

```glsl include=samples/44-ibl-specular/shaders/prefilter.fs title="shaders/prefilter.fs"
```

```glsl include=samples/44-ibl-specular/shaders/brdf.vs title="shaders/brdf.vs"
```

```glsl include=samples/44-ibl-specular/shaders/brdf.fs title="shaders/brdf.fs"
```

```glsl include=samples/44-ibl-specular/shaders/pbr.vs title="shaders/pbr.vs"
```

```glsl include=samples/44-ibl-specular/shaders/pbr.fs title="shaders/pbr.fs"
```

```glsl include=samples/44-ibl-specular/shaders/background.vs title="shaders/background.vs"
```

```glsl include=samples/44-ibl-specular/shaders/background.fs title="shaders/background.fs"
```
:::

## مطالعهٔ بیشتر (Further reading)

- [Real Shading in Unreal Engine 4](http://blog.selfshadow.com/publications/s2013-shading-course/karis/s2013_pbs_epic_notes_v2.pdf): split sum approximation شرکت Epic Games را توضیح می‌دهد. کد IBL PBR بر پایهٔ این مقاله است.
- [Physically Based Shading and Image Based Lighting](http://www.trentreed.net/blog/physically-based-shading-and-image-based-lighting/): نوشتهٔ عالی Trent Reed دربارهٔ ادغام specular IBL در یک pipeline بی‌درنگ PBR.
- [Image Based Lighting](https://chetanjags.wordpress.com/2015/08/26/image-based-lighting/): شرح بسیار جامع Chetan Jags دربارهٔ image based lighting مبتنی بر specular و چند نکتهٔ دشوار آن، از جمله درون‌یابی light probeها.
- [Moving Frostbite to PBR](https://seblagarde.files.wordpress.com/2015/07/course_notes_moving_frostbite_to_pbr_v32.pdf): مرور خوب‌نوشته و عمیق از ادغام PBR در یک موتور بازی AAA، نوشتهٔ Sébastien Lagarde و Charles de Rousiers.
- [Physically Based Rendering – Part Three](https://jmonkeyengine.github.io/wiki/jme3/advanced/pbr_part3.html): مرور سطح بالای نورپردازی IBL و PBR از تیم JMonkeyEngine.
- [Implementation Notes: Runtime Environment Map Filtering for Image Based Lighting](https://placeholderart.wordpress.com/2015/07/28/implementation-notes-runtime-environment-map-filtering-for-image-based-lighting/): شرح جامع Padraic Hennessy دربارهٔ پیش‌فیلتر کردن HDR environment mapها و بهینه‌سازی چشمگیر فرایند نمونه‌برداری.
