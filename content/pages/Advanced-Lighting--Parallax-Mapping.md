---
id: Advanced-Lighting/Parallax-Mapping
title: Parallax Mapping
titleFa: Parallax Mapping (نگاشت اختلاف‌منظر)
---

<bdi>parallax mapping</bdi> تکنیکی شبیه <bdi>normal mapping</bdi> است، اما بر اصولی متفاوت استوار است. درست مثل normal mapping، تکنیکی است که جزئیات یک سطح texture‌دار را به‌طور قابل‌توجهی افزایش می‌دهد و به آن حس عمق می‌دهد. با اینکه آن هم یک توهم است، parallax mapping در انتقال حس عمق بسیار بهتر است و همراه با normal mapping نتایج فوق‌العاده واقع‌گرایانه‌ای می‌دهد. با اینکه parallax mapping لزوماً تکنیکی مستقیماً مرتبط با نورپردازی (پیشرفته) نیست، من همچنان آن را اینجا بحث می‌کنم، چون این تکنیک دنبالهٔ منطقی normal mapping است. توجه کنید که پیش از یادگیری parallax mapping، فهمیدن normal mapping، به‌ویژه <bdi>tangent space</bdi>، به‌شدت توصیه می‌شود.

parallax mapping ارتباط نزدیکی با خانوادهٔ تکنیک‌های **<bdi>displacement mapping</bdi>** دارد که vertexها را بر اساس اطلاعات هندسی ذخیره‌شده در یک texture *جابه‌جا* (displace یا offset) می‌کنند. یک راه برای انجام این کار این است که یک صفحه با حدود ۱۰۰۰ vertex بگیریم و هر یک از این vertexها را بر اساس مقداری در یک texture جابه‌جا کنیم که ارتفاع صفحه را در آن ناحیهٔ خاص به ما می‌گوید. چنین textureای که مقادیر ارتفاع را به‌ازای هر <bdi>texel</bdi> دارد **<bdi>height map</bdi>** نام دارد. یک نمونه height map که از ویژگی‌های هندسی یک سطح آجری ساده به دست آمده چیزی شبیه این است:

![height map مورد استفاده در OpenGL برای parallax mapping](assets/advanced-lighting/parallax_mapping_height_map.png)

وقتی روی یک صفحه گسترده شود، هر vertex بر اساس مقدار ارتفاع نمونه‌برداری‌شده در height map جابه‌جا می‌شود و یک صفحهٔ تخت را بر اساس ویژگی‌های هندسی یک material به سطحی زبر و برجسته‌دار تبدیل می‌کند. برای مثال، گرفتن یک صفحهٔ تخت که با height map بالا جابه‌جا شده باشد تصویر زیر را نتیجه می‌دهد:

![height map اعمال‌شده روی یک صفحهٔ ساده](assets/advanced-lighting/parallax_mapping_plane_heightmap.png)

مشکلی که جابه‌جا کردن vertexها به این روش دارد این است که یک صفحه برای رسیدن به یک جابه‌جایی واقع‌گرایانه باید تعداد بسیار زیادی مثلث داشته باشد، وگرنه جابه‌جایی بیش از حد بلوکی به نظر می‌رسد. چون هر سطح تخت ممکن است به بیش از ۱۰۰۰۰ vertex نیاز داشته باشد، این کار خیلی زود از نظر محاسباتی غیرعملی می‌شود. اگر بتوانیم به‌نحوی بدون نیاز به vertexهای اضافی به واقع‌گرایی مشابهی برسیم چه؟ در واقع، اگر بگویم سطح جابه‌جاشدهٔ نشان‌داده‌شده در بالا در واقع فقط با ۲ مثلث رندر شده چه؟ این سطح آجری با **parallax mapping** رندر شده است، یک تکنیک displacement mapping که برای انتقال عمق به داده‌های vertex اضافی نیاز ندارد، بلکه (شبیه normal mapping) از یک تکنیک هوشمندانه برای فریب کاربر استفاده می‌کند.

ایدهٔ parallax mapping تغییر مختصات texture به‌گونه‌ای است که به نظر برسد سطح یک fragment بالاتر یا پایین‌تر از آنچه واقعاً هست قرار دارد، که همه بر اساس جهت دید و یک heightmap انجام می‌شود. برای فهمیدن اینکه چطور کار می‌کند، به تصویر زیر از سطح آجری‌مان نگاه کنید:

![نمودار نحوهٔ کار parallax mapping در OpenGL](assets/advanced-lighting/parallax_mapping_plane_height.png)

اینجا خط قرمز زبر نمایانگر مقادیر heightmap به‌عنوان نمایش سطح هندسی سطح آجری است و بردار $\color{orange}{\bar{V}}$ جهت از سطح به سمت بیننده (`viewDir`) را نشان می‌دهد. اگر صفحه جابه‌جایی واقعی داشت، بیننده سطح را در نقطهٔ $\color{blue}B$ می‌دید. اما چون صفحهٔ ما جابه‌جایی واقعی ندارد، همان‌طور که انتظار داریم جهت دید از نقطهٔ $\color{green}A$ محاسبه می‌شود. parallax mapping هدفش این است که مختصات texture را در موقعیت fragment $\color{green}A$ طوری offset کند که مختصات texture در نقطهٔ $\color{blue}B$ به دست آید. سپس از مختصات texture در نقطهٔ $\color{blue}B$ برای همهٔ نمونه‌برداری‌های texture بعدی استفاده می‌کنیم و به نظر می‌رسد بیننده واقعاً به نقطهٔ $\color{blue}B$ نگاه می‌کند.

ترفند این است که بفهمیم چطور مختصات texture را در نقطهٔ $\color{blue}B$ از نقطهٔ $\color{green}A$ به دست آوریم. parallax mapping سعی می‌کند این مسئله را با مقیاس‌دهی بردار جهت fragment-به-بیننده $\color{orange}{\bar{V}}$ بر اساس ارتفاع در fragment $\color{green}A$ حل کند. پس طول $\color{orange}{\bar{V}}$ را طوری مقیاس می‌دهیم که برابر با مقدار نمونه‌برداری‌شده از heightmap، یعنی $\color{green}{H(A)}$، در موقعیت fragment $\color{green}A$ شود. تصویر زیر این بردار مقیاس‌داده‌شده $\color{brown}{\bar{P}}$ را نشان می‌دهد:

![نمودار نحوهٔ کار parallax mapping در OpenGL با برداری که با ارتفاع fragment مقیاس شده است](assets/advanced-lighting/parallax_mapping_scaled_height.png)

سپس این بردار $\color{brown}{\bar{P}}$ را می‌گیریم و مختصات برداری‌اش را که با صفحه هم‌تراز هستند به‌عنوان offset مختصات texture به کار می‌بریم. این کار می‌کند چون بردار $\color{brown}{\bar{P}}$ با استفاده از یک مقدار ارتفاع از heightmap محاسبه می‌شود. بنابراین هرچه ارتفاع یک fragment بیشتر باشد، مؤثرتر جابه‌جا می‌شود.

این ترفند کوچک بیشتر اوقات نتایج خوبی می‌دهد، اما همچنان یک تقریب واقعاً خام برای رسیدن به نقطهٔ $\color{blue}B$ است. وقتی ارتفاع‌ها روی یک سطح به‌سرعت تغییر می‌کنند، نتایج ناواقعی به نظر می‌رسند، چون بردار $\color{brown}{\bar{P}}$ به نقطهٔ $\color{blue}B$ نزدیک نمی‌شود، همان‌طور که در زیر می‌بینید:

![نمودار اینکه چرا parallax mapping پایه در تغییرات شدید ارتفاع نتیجهٔ نادرست می‌دهد](assets/advanced-lighting/parallax_mapping_incorrect_p.png)

مشکل دیگر parallax mapping این است که وقتی سطح به هر شکلی دلخواه چرخیده باشد، تشخیص اینکه کدام مختصات را باید از $\color{brown}{\bar{P}}$ بگیریم دشوار است. ترجیح می‌دهیم این کار را در یک فضای مختصات متفاوت انجام دهیم که در آن مؤلفه‌های `x` و `y` بردار $\color{brown}{\bar{P}}$ همیشه با سطح texture هم‌تراز باشند. اگر فصل [normal mapping](https://learnopengl.com/Advanced-Lighting/Normal-Mapping) را دنبال کرده باشید، احتمالاً حدس زده‌اید چطور می‌توانیم این کار را انجام دهیم. و بله، می‌خواهیم parallax mapping را در tangent space انجام دهیم.

با تبدیل بردار جهت fragment-به-بیننده $\color{orange}{\bar{V}}$ به tangent space، بردار تبدیل‌شدهٔ $\color{brown}{\bar{P}}$ مؤلفه‌های `x` و `y` خود را هم‌تراز با بردارهای <bdi>tangent</bdi> و <bdi>bitangent</bdi> سطح خواهد داشت. چون بردارهای tangent و bitangent در همان جهت مختصات texture سطح اشاره می‌کنند، می‌توانیم مؤلفه‌های `x` و `y` بردار $\color{brown}{\bar{P}}$ را بدون توجه به جهت‌گیری سطح، به‌عنوان offset مختصات texture به کار ببریم.

اما بس است دربارهٔ نظریه، بیایید پا به آب بزنیم و پیاده‌سازی parallax mapping واقعی را شروع کنیم.

## Parallax mapping

برای parallax mapping از یک صفحهٔ دوبعدی ساده استفاده می‌کنیم که بردارهای tangent و bitangent آن را پیش از فرستادن به GPU محاسبه کرده‌ایم؛ شبیه کاری که در فصل normal mapping کردیم. روی این صفحه یک [diffuse texture](https://learnopengl.com/img/textures/bricks2.jpg)، یک [normal map](https://learnopengl.com/img/textures/bricks2_normal.jpg) و یک [displacement map](https://learnopengl.com/img/textures/bricks2_disp.jpg) وصل می‌کنیم که می‌توانید از آدرس‌هایشان دانلود کنید. برای این مثال parallax mapping را همراه با normal mapping استفاده می‌کنیم. چون parallax mapping توهم جابه‌جایی یک سطح را می‌دهد، وقتی نورپردازی با آن مطابقت نداشته باشد توهم از بین می‌رود. چون normal mapها اغلب از heightmapها تولید می‌شوند، استفاده از یک <bdi>normal map</bdi> همراه با heightmap تضمین می‌کند نورپردازی با جابه‌جایی هماهنگ باشد.

شاید متوجه شده باشید displacement map لینک‌شده در بالا وارون heightmapی است که ابتدای این فصل نشان داده شد. در parallax mapping استفاده از وارون heightmap منطقی‌تر است، چون جعل عمق روی سطوح تخت آسان‌تر از جعل ارتفاع است. این کار کمی نحوهٔ درک ما از parallax mapping را تغییر می‌دهد، همان‌طور که در زیر نشان داده شده است:

![parallax mapping با استفاده از depth map به‌جای heightmap](assets/advanced-lighting/parallax_mapping_depth.png)

دوباره نقاط $\color{green}A$ و $\color{blue}B$ را داریم، اما این بار بردار $\color{brown}{\bar{P}}$ را با **کم کردن** بردار $\color{orange}{\bar{V}}$ از مختصات texture در نقطهٔ $\color{green}A$ به دست می‌آوریم. می‌توانیم به‌جای مقادیر ارتفاع، مقادیر عمق را با کم کردن مقادیر نمونه‌برداری‌شدهٔ heightmap از `1.0` در shaderها، یا با وارون کردن ساده مقادیر texture در نرم‌افزار ویرایش تصویر، همان‌طور که با depthmap لینک‌شده در بالا کردیم، به دست آوریم.

parallax mapping در <bdi>fragment shader</bdi> پیاده‌سازی می‌شود، چون اثر جابه‌جایی روی سطح یک مثلث در همه‌جا متفاوت است. در fragment shader باید بردار جهت fragment-به-بیننده $\color{orange}{\bar{V}}$ را محاسبه کنیم، پس به موقعیت بیننده و موقعیت یک fragment در tangent space نیاز داریم. در فصل normal mapping قبلاً یک <bdi>vertex shader</bdi> داشتیم که این بردارها را در tangent space می‌فرستد، پس می‌توانیم یک کپی دقیق از vertex shader آن فصل را بگیریم:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 1) in vec3 aNormal;
layout (location = 2) in vec2 aTexCoords;
layout (location = 3) in vec3 aTangent;
layout (location = 4) in vec3 aBitangent;

out VS_OUT {
    vec3 FragPos;
    vec2 TexCoords;
    vec3 TangentLightPos;
    vec3 TangentViewPos;
    vec3 TangentFragPos;
} vs_out;

uniform mat4 projection;
uniform mat4 view;
uniform mat4 model;

uniform vec3 lightPos;
uniform vec3 viewPos;

void main()
{
    gl_Position      = projection * view * model * vec4(aPos, 1.0);
    vs_out.FragPos   = vec3(model * vec4(aPos, 1.0));   
    vs_out.TexCoords = aTexCoords;    
    
    vec3 T   = normalize(mat3(model) * aTangent);
    vec3 B   = normalize(mat3(model) * aBitangent);
    vec3 N   = normalize(mat3(model) * aNormal);
    mat3 TBN = transpose(mat3(T, B, N));

    vs_out.TangentLightPos = TBN * lightPos;
    vs_out.TangentViewPos  = TBN * viewPos;
    vs_out.TangentFragPos  = TBN * vs_out.FragPos;
}
```

درون fragment shader سپس منطق parallax mapping را پیاده‌سازی می‌کنیم. fragment shader چیزی شبیه این است:

```glsl
#version 330 core
out vec4 FragColor;

in VS_OUT {
    vec3 FragPos;
    vec2 TexCoords;
    vec3 TangentLightPos;
    vec3 TangentViewPos;
    vec3 TangentFragPos;
} fs_in;

uniform sampler2D diffuseMap;
uniform sampler2D normalMap;
uniform sampler2D depthMap;
  
uniform float height_scale;
  
vec2 ParallaxMapping(vec2 texCoords, vec3 viewDir);
  
void main()
{           
    // offset texture coordinates with Parallax Mapping
    vec3 viewDir   = normalize(fs_in.TangentViewPos - fs_in.TangentFragPos);
    vec2 texCoords = ParallaxMapping(fs_in.TexCoords,  viewDir);

    // then sample textures with new texture coords
    vec3 diffuse = texture(diffuseMap, texCoords);
    vec3 normal  = texture(normalMap, texCoords);
    normal = normalize(normal * 2.0 - 1.0);
    // proceed with lighting code
    [...]    
}
```

تابعی به نام `ParallaxMapping` تعریف کرده‌ایم که مختصات texture مربوط به fragment و جهت fragment-به-بیننده $\color{orange}{\bar{V}}$ را در tangent space به‌عنوان ورودی می‌گیرد. تابع مختصات texture جابه‌جاشده را برمی‌گرداند. سپس از این مختصات texture *جابه‌جاشده* به‌عنوان مختصات texture برای نمونه‌برداری از <bdi>diffuse map</bdi> و normal map استفاده می‌کنیم. در نتیجه diffuse و بردار normal مربوط به fragment به‌درستی با هندسهٔ جابه‌جاشدهٔ سطح مطابقت دارند.

بیایید نگاهی به درون تابع `ParallaxMapping` بیندازیم:

```glsl
vec2 ParallaxMapping(vec2 texCoords, vec3 viewDir)
{ 
    float height =  texture(depthMap, texCoords).r;    
    vec2 p = viewDir.xy / viewDir.z * (height * height_scale);
    return texCoords - p;    
}
```

این تابع نسبتاً ساده ترجمهٔ مستقیم چیزی است که تا اینجا بحث کرده‌ایم. مختصات texture اصلی `texCoords` را می‌گیریم و از آن‌ها برای نمونه‌برداری از ارتفاع (یا عمق) از `depthMap` در fragment فعلی $\color{green}{A}$ به‌عنوان $\color{green}{H(A)}$ استفاده می‌کنیم. سپس $\color{brown}{\bar{P}}$ را به‌صورت مؤلفه‌های `x` و `y` بردار `viewDir` در tangent space تقسیم بر مؤلفهٔ `z` آن و مقیاس‌داده‌شده با $\color{green}{H(A)}$ محاسبه می‌کنیم. همچنین یک uniform به نام `height_scale` برای کنترل بیشتر اضافه کردیم، چون اثر parallax معمولاً بدون یک پارامتر مقیاس اضافی بیش از حد قوی است. سپس این بردار $\color{brown}{\bar{P}}$ را از مختصات texture کم می‌کنیم تا مختصات texture نهایی جابه‌جاشده را به دست آوریم.

نکتهٔ جالب اینجا تقسیم `viewDir.xy` بر `viewDir.z` است. چون بردار `viewDir` normalize شده، `viewDir.z` جایی بین `0.0` و `1.0` خواهد بود. وقتی `viewDir` عمدتاً موازی با سطح باشد، مؤلفهٔ `z` آن نزدیک به `0.0` است و تقسیم برداری بسیار بزرگ‌تر $\color{brown}{\bar{P}}$ برمی‌گرداند، در مقایسه با وقتی که `viewDir` عمدتاً عمود بر سطح است. اندازهٔ $\color{brown}{\bar{P}}$ را طوری تنظیم می‌کنیم که وقتی از یک زاویه به سطح نگاه می‌کنیم مختصات texture را در مقیاس بزرگ‌تری نسبت به وقتی که از بالا به آن نگاه می‌کنیم offset کند؛ این در زاویه‌ها نتایج واقع‌گرایانه‌تری می‌دهد.\
\
بعضی ترجیح می‌دهند تقسیم بر `viewDir.z` را از معادله حذف کنند، چون Parallax Mapping پیش‌فرض ممکن است در زاویه‌ها نتایج نامطلوبی تولید کند؛ این تکنیک آن‌گاه **Parallax Mapping with Offset Limiting** نامیده می‌شود. انتخاب اینکه کدام تکنیک را برگزینیم معمولاً به سلیقهٔ شخصی بستگی دارد.

از مختصات texture حاصل برای نمونه‌برداری از textureهای دیگر (diffuse و normal) استفاده می‌شود و این یک اثر جابه‌جایی بسیار زیبا می‌دهد، همان‌طور که در زیر با `height_scale` تقریباً `0.1` می‌بینید:

![تصویری از parallax mapping در OpenGL](assets/advanced-lighting/parallax_mapping.png)

اینجا تفاوت بین normal mapping و parallax mapping همراه با normal mapping را می‌بینید. چون parallax mapping سعی می‌کند عمق را شبیه‌سازی کند، در واقع ممکن است آجرها بر اساس جهتی که به آن‌ها نگاه می‌کنید روی آجرهای دیگر همپوشانی داشته باشند.

هنوز چند artifact عجیب در لبهٔ صفحهٔ parallax mapped می‌بینید. این اتفاق می‌افتد چون در لبه‌های صفحه مختصات texture جابه‌جاشده ممکن است خارج از بازهٔ [`0`, `1`] نمونه‌برداری کنند. این بسته به حالت(های) wrapping مربوط به texture نتایج ناواقعی می‌دهد. یک ترفند جالب برای حل این مشکل این است که هر وقت fragment خارج از بازهٔ پیش‌فرض مختصات texture نمونه‌برداری کرد، آن را <bdi>discard</bdi> کنیم:

```glsl
texCoords = ParallaxMapping(fs_in.TexCoords,  viewDir);
if(texCoords.x > 1.0 || texCoords.y > 1.0 || texCoords.x < 0.0 || texCoords.y < 0.0)
    discard;
```

همهٔ fragmentهایی که مختصات texture (جابه‌جاشده)شان خارج از بازهٔ پیش‌فرض است discard می‌شوند و Parallax Mapping آن‌گاه در اطراف لبه‌های یک سطح نتیجهٔ درستی می‌دهد. توجه کنید این ترفند روی همهٔ انواع سطوح کار نمی‌کند، اما وقتی روی یک صفحه اعمال شود نتایج عالی می‌دهد:

![parallax mapping همراه با discard شدن fragmentها در مرزها که artifactهای لبه را در OpenGL برطرف می‌کند](assets/advanced-lighting/parallax_mapping_edge_fix.png)

می‌توانید کد منبع را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/5.1.parallax_mapping/parallax_mapping.cpp) پیدا کنید.

عالی به نظر می‌رسد و نسبتاً سریع هم هست، چون برای کار کردن parallax mapping فقط به یک نمونه‌برداری texture اضافه نیاز داریم. اما چند مشکل هم دارد: وقتی از یک زاویه به آن نگاه می‌کنیم (مشابه normal mapping) تا حدی از کار می‌افتد و با تغییرات شدید ارتفاع نتایج نادرست می‌دهد، همان‌طور که در زیر می‌بینید:

![سه تصویر که مشکلات parallax mapping استاندارد را نشان می‌دهند: در زاویه‌ها از کار می‌افتد و با تغییرات شدید ارتفاع نتایج نادرست می‌دهد](assets/advanced-lighting/parallax_mapping_issues.png)

دلیل اینکه گاهی درست کار نمی‌کند این است که فقط یک تقریب خام از displacement mapping است. با این حال چند ترفند اضافی وجود دارد که همچنان اجازه می‌دهد حتی در تغییرات شدید ارتفاع و حتی وقتی از یک زاویه نگاه می‌کنیم به نتایجی تقریباً کامل برسیم. مثلاً، اگر به‌جای یک نمونه، چند نمونه بگیریم تا نزدیک‌ترین نقطه به $\color{blue}B$ را پیدا کنیم چه؟

## Steep Parallax Mapping

<bdi>Steep Parallax Mapping</bdi> گسترشی روی Parallax Mapping است، به این معنا که از همان اصول استفاده می‌کند، اما به‌جای ۱ نمونه، چند نمونه می‌گیرد تا بردار $\color{brown}{\bar{P}}$ را بهتر به $\color{blue}B$ برساند. این کار نتایج بسیار بهتری می‌دهد، حتی با تغییرات شدید ارتفاع، چون دقت تکنیک با تعداد نمونه‌ها افزایش می‌یابد.

ایدهٔ کلی Steep Parallax Mapping این است که کل بازهٔ عمق را به چند لایه با ارتفاع/عمق یکسان تقسیم می‌کند. برای هر یک از این لایه‌ها از depthmap نمونه‌برداری می‌کنیم و مختصات texture را در جهت $\color{brown}{\bar{P}}$ جابه‌جا می‌کنیم، تا وقتی که مقدار عمق نمونه‌برداری‌شده‌ای پیدا کنیم که از مقدار عمق لایهٔ فعلی کمتر باشد. به تصویر زیر نگاه کنید:

![نمودار نحوهٔ کار steep Parallax Mapping در OpenGL](assets/advanced-lighting/parallax_mapping_steep_parallax_mapping_diagram.png)

لایه‌های عمق را از بالا به پایین پیمایش می‌کنیم و برای هر لایه مقدار عمق آن را با مقدار عمق ذخیره‌شده در depthmap مقایسه می‌کنیم. اگر مقدار عمق لایه از مقدار depthmap کمتر باشد، یعنی این بخش از بردار $\color{brown}{\bar{P}}$ که مربوط به این لایه است زیر سطح نیست. این فرایند را ادامه می‌دهیم تا زمانی که عمق لایه بیشتر از مقدار ذخیره‌شده در depthmap شود: آن‌گاه این نقطه زیر سطح هندسی (جابه‌جاشده) است.

در این مثال می‌بینیم مقدار depthmap در لایهٔ دوم (D(2) = 0.73) کمتر از مقدار عمق لایهٔ دوم یعنی `0.4` است، پس ادامه می‌دهیم. در تکرار بعدی، مقدار عمق لایه `0.6` بیشتر از مقدار عمق نمونه‌برداری‌شدهٔ depthmap (D(3) = 0.37) است. بنابراین می‌توانیم فرض کنیم بردار $\color{brown}{\bar{P}}$ در لایهٔ سوم کارآمدترین موقعیت برای هندسهٔ جابه‌جاشده است. سپس offset مختصات texture یعنی $T_3$ را از بردار $\color{brown}{\bar{P_3}}$ می‌گیریم تا مختصات texture مربوط به fragment را جابه‌جا کنیم. می‌توانید ببینید دقت با لایه‌های عمق بیشتر چطور افزایش می‌یابد.

برای پیاده‌سازی این تکنیک فقط باید تابع `ParallaxMapping` را تغییر دهیم، چون همهٔ متغیرهای مورد نیاز را از قبل داریم:

```glsl
vec2 ParallaxMapping(vec2 texCoords, vec3 viewDir)
{ 
    // number of depth layers
    const float numLayers = 10;
    // calculate the size of each layer
    float layerDepth = 1.0 / numLayers;
    // depth of current layer
    float currentLayerDepth = 0.0;
    // the amount to shift the texture coordinates per layer (from vector P)
    vec2 P = viewDir.xy * height_scale; 
    vec2 deltaTexCoords = P / numLayers;
  
    [...]     
}
```

اینجا ابتدا مقدمات را فراهم می‌کنیم: تعداد لایه‌ها را مشخص می‌کنیم، offset عمق هر لایه را محاسبه می‌کنیم و در نهایت offset مختصات texture را محاسبه می‌کنیم که باید برای هر لایه در جهت $\color{brown}{\bar{P}}$ جابه‌جا کنیم.

سپس از بالا شروع می‌کنیم و روی همهٔ لایه‌ها تکرار می‌کنیم تا مقداری از depthmap پیدا کنیم که از مقدار عمق لایه کمتر باشد:

```glsl
// get initial values
vec2  currentTexCoords     = texCoords;
float currentDepthMapValue = texture(depthMap, currentTexCoords).r;
  
while(currentLayerDepth < currentDepthMapValue)
{
    // shift texture coordinates along direction of P
    currentTexCoords -= deltaTexCoords;
    // get depthmap value at current texture coordinates
    currentDepthMapValue = texture(depthMap, currentTexCoords).r;  
    // get depth of next layer
    currentLayerDepth += layerDepth;  
}

return currentTexCoords;
```

اینجا روی هر لایهٔ عمق حلقه می‌زنیم و وقتی offset مختصات texture را در امتداد بردار $\color{brown}{\bar{P}}$ پیدا کردیم که برای اولین بار عمقی زیر سطح (جابه‌جاشده) برمی‌گرداند توقف می‌کنیم. offset حاصل از مختصات texture مربوط به fragment کم می‌شود تا یک بردار مختصات texture جابه‌جاشدهٔ نهایی به دست آید، این بار با دقت بسیار بیشتر نسبت به parallax mapping سنتی.

با حدود `10` نمونه، سطح آجری حتی وقتی از یک زاویه به آن نگاه می‌کنیم قابل‌قبول‌تر به نظر می‌رسد، اما steep parallax mapping وقتی واقعاً می‌درخشد که یک سطح پیچیده با تغییرات شدید ارتفاع داشته باشیم؛ مثل سطح اسباب‌بازی چوبی که قبلاً نشان داده شد:

![Steep Parallax Mapping پیاده‌سازی‌شده در OpenGL](assets/advanced-lighting/parallax_mapping_steep_parallax_mapping.png)

می‌توانیم الگوریتم را با بهره‌گیری از یکی از ویژگی‌های Parallax Mapping کمی بهبود دهیم. وقتی مستقیم به یک سطح نگاه می‌کنیم جابه‌جایی texture چندان زیاد نیست، در حالی که وقتی از یک زاویه به سطح نگاه می‌کنیم جابه‌جایی بسیار زیاد است (جهت دید را در هر دو حالت تجسم کنید). با گرفتن نمونه‌های کمتر وقتی مستقیم به یک سطح نگاه می‌کنیم و نمونه‌های بیشتر وقتی از یک زاویه نگاه می‌کنیم، فقط به همان مقدار لازم نمونه‌برداری می‌کنیم:

```glsl
const float minLayers = 8.0;
const float maxLayers = 32.0;
float numLayers = mix(maxLayers, minLayers, max(dot(vec3(0.0, 0.0, 1.0), viewDir), 0.0));
```

اینجا <bdi>dot product</bdi> بین `viewDir` و جهت z مثبت را می‌گیریم و از نتیجهٔ آن برای تنظیم تعداد نمونه‌ها بین `minLayers` یا `maxLayers` بر اساس زاویه‌ای که به سطح نگاه می‌کنیم استفاده می‌کنیم (توجه کنید جهت z مثبت در tangent space برابر با بردار normal سطح است). اگر در جهتی موازی با سطح نگاه کنیم در مجموع از `32` لایه استفاده می‌کنیم.

می‌توانید کد منبع به‌روزشده را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/5.2.steep_parallax_mapping/steep_parallax_mapping.cpp) پیدا کنید. همچنین می‌توانید سطح جعبهٔ اسباب‌بازی چوبی را اینجا پیدا کنید: [diffuse](https://learnopengl.com/img/textures/wood.png)، [normal](https://learnopengl.com/img/textures/toy_box_normal.png) و [depth](https://learnopengl.com/img/textures/toy_box_disp.png).

Steep Parallax Mapping هم مشکلات خودش را دارد. چون این تکنیک بر تعداد محدودی نمونه استوار است، با اثرات <bdi>aliasing</bdi> مواجه می‌شویم و تمایز واضح بین لایه‌ها را به‌آسانی می‌توان دید:

![لایه‌های قابل‌مشاهدهٔ Steep Parallax Mapping با تعداد کم لایه به‌آسانی قابل‌تشخیص‌اند](assets/advanced-lighting/parallax_mapping_steep_artifact.png)

می‌توانیم با گرفتن تعداد نمونهٔ بیشتر این مشکل را کاهش دهیم، اما این خیلی زود بار سنگینی روی کارایی می‌شود. چند رویکرد وجود دارد که هدفشان رفع این مشکل است، نه با گرفتن اولین موقعیت زیر سطح (جابه‌جاشده)، بلکه با *درون‌یابی* (interpolating) بین دو لایهٔ عمق نزدیک‌ترین به موقعیت تا تطابق بسیار نزدیک‌تری با $\color{blue}B$ پیدا شود.

دو مورد از محبوب‌ترین این رویکردها **Relief Parallax Mapping** و **<bdi>Parallax Occlusion Mapping</bdi>** نام دارند که Relief Parallax Mapping دقیق‌ترین نتایج را می‌دهد اما در مقایسه با Parallax Occlusion Mapping سنگین‌تر هم هست. چون Parallax Occlusion Mapping نتایجی تقریباً مشابه Relief Parallax Mapping می‌دهد و کارآمدتر هم هست، اغلب رویکرد ترجیح‌داده‌شده است.

## Parallax Occlusion Mapping

Parallax Occlusion Mapping بر اصول مشابه Steep Parallax Mapping استوار است، اما به‌جای گرفتن مختصات texture اولین لایهٔ عمق بعد از برخورد، بین لایهٔ عمق بعد و قبل از برخورد به‌صورت خطی درون‌یابی می‌کنیم. وزن درون‌یابی خطی را بر اساس اینکه ارتفاع سطح چقدر از مقدار لایهٔ عمق هر دو لایه فاصله دارد تعیین می‌کنیم. به تصویر زیر نگاه کنید تا درک کنید چطور کار می‌کند:

![Parallax Occlusion Mapping در OpenGL چطور کار می‌کند](assets/advanced-lighting/parallax_mapping_parallax_occlusion_mapping_diagram.png)

همان‌طور که می‌بینید، تا حد زیادی شبیه Steep Parallax Mapping است و یک گام اضافه دارد: درون‌یابی خطی بین مختصات texture دو لایهٔ عمقی که نقطهٔ تقاطع را در میان می‌گیرند. این هم دوباره یک تقریب است، اما به‌طور قابل‌توجهی دقیق‌تر از Steep Parallax Mapping.

کد Parallax Occlusion Mapping گسترشی روی Steep Parallax Mapping و نه‌چندان دشوار است:

```glsl
[...] // steep parallax mapping code here
  
// get texture coordinates before collision (reverse operations)
vec2 prevTexCoords = currentTexCoords + deltaTexCoords;

// get depth after and before collision for linear interpolation
float afterDepth  = currentDepthMapValue - currentLayerDepth;
float beforeDepth = texture(depthMap, prevTexCoords).r - currentLayerDepth + layerDepth;
 
// interpolation of texture coordinates
float weight = afterDepth / (afterDepth - beforeDepth);
vec2 finalTexCoords = prevTexCoords * weight + currentTexCoords * (1.0 - weight);

return finalTexCoords;
```

بعد از اینکه لایهٔ عمقی را پیدا کردیم که پس از تقاطع با هندسهٔ سطح (جابه‌جاشده) قرار دارد، مختصات texture لایهٔ عمق قبل از تقاطع را هم به دست می‌آوریم. سپس فاصلهٔ عمق هندسهٔ (جابه‌جاشده) را از لایه‌های عمق متناظر محاسبه می‌کنیم و بین این دو مقدار درون‌یابی می‌کنیم. درون‌یابی خطی یک درون‌یابی ساده بین مختصات texture هر دو لایه است. تابع در نهایت مختصات texture درون‌یابی‌شدهٔ نهایی را برمی‌گرداند.

Parallax Occlusion Mapping نتایج شگفت‌آور خوبی می‌دهد و اگرچه هنوز چند artifact جزئی و مشکل aliasing دیده می‌شود، به‌طور کلی یک مصالحهٔ (trade-off) خوب است و فقط وقتی خیلی زوم شده باشد یا به زاویه‌های بسیار تند نگاه کنیم واقعاً دیده می‌شود.

![تصویری از Parallax Occlusion Mapping در OpenGL](assets/advanced-lighting/parallax_mapping_parallax_occlusion_mapping.png)

می‌توانید کد منبع را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/5.3.parallax_occlusion_mapping/parallax_occlusion_mapping.cpp) پیدا کنید.

Parallax Mapping تکنیک عالی‌ای برای افزایش جزئیات صحنه است، اما چند artifact دارد که هنگام استفاده باید در نظر بگیرید. بیشتر اوقات parallax mapping روی سطوح کف یا دیوارمانند استفاده می‌شود که تشخیص خط بیرونی سطح در آن‌ها چندان آسان نیست و زاویهٔ دید اغلب تقریباً عمود بر سطح است. به این ترتیب artifactهای Parallax Mapping آن‌قدر قابل‌توجه نیستند و آن را به تکنیکی فوق‌العاده جالب برای افزایش جزئیات اشیای شما تبدیل می‌کنند.

## Additional resources (منابع بیشتر)

- [How Parallax Displacement Mapping Works](https://www.youtube.com/watch?v=xvOT62L-fQI): یک ویدیوی آموزشی خوب دربارهٔ نحوهٔ کار parallax mapping از TheBennyBox.

:::translator-note
**نمونهٔ C# این فصل:** `samples/37-parallax-mapping` (نسخهٔ نهایی `5.3.parallax_occlusion_mapping` از مخزن رسمی، یعنی Parallax Occlusion Mapping). صحنه همان quad چرخان و نور نمونهٔ normal mapping است، با textureهای `bricks2.jpg`، `bricks2_normal.jpg` و `bricks2_disp.jpg` (از لینک‌های داخل متن). کلیدها: `Q`/`E` کم/زیاد کردن `heightScale` (در برنامهٔ اصلی با گام `0.0005` در هر فریم؛ اینجا با `0.03` در ثانیه، یعنی همان مقدار در ۶۰ فریم بر ثانیه، تا به نرخ فریم وابسته نباشد)، `WASD` و ماوس (با کلیک) برای دوربین.

- **تفاوت با متن صفحه:** shader نمونه نسخهٔ نهایی مخزن است و با تکه‌کدهای صفحه کمی فرق دارد: uniform آن `heightScale` نام دارد (در متن `height_scale`)، `P = viewDir.xy / viewDir.z * heightScale` (متن صفحه برای Steep Parallax Mapping `viewDir.xy * height_scale` دارد)، `minLayers = 8` و از `abs(dot(...))` استفاده می‌کند (متن: `max(dot(...), 0.0)`) و تقاطع را با درون‌یابی POM تصحیح می‌کند. مخزن نسخه‌های `5.1` (parallax mapping ساده) و `5.2` (steep) را هم دارد؛ برای آن‌ها نمونهٔ جداگانه نساخته‌ایم و فقط نسخهٔ نهایی آمده است.
- **فریم‌بافر ۰ نیست** و اینجا فقط یک pass داریم؛ viewport و aspect ratio از `FrameBufferWidth/Height` گرفته می‌شود. زمان با جمع‌کردن `TimeSpan delta` رویداد `Render` به دست می‌آید. ترتیب ماتریس‌ها: در C# `model` مستقیم با `Matrix4.CreateFromAxisAngle` ساخته و بدون transpose آپلود می‌شود؛ shader بدون تغییر `projection * view * model` را می‌نویسد.
- **اجرای واقعی:** این صفحه هیچ کد C++ ندارد (همهٔ بلوک‌های کد GLSL هستند و بدون تغییر آمده‌اند). کد نمونه فقط با یک کپی با `net10.0-windows` و SDK نسخهٔ 10 کامپایل شد (۰ خطا، ۰ هشدار)؛ هرگز اجرا نشده است.
:::

:::tabs
```csharp include=samples/37-parallax-mapping/MainWindow.xaml.cs title="37-parallax-mapping / MainWindow.xaml.cs"
```

```glsl include=samples/37-parallax-mapping/shaders/parallax_mapping.vs title="shaders/parallax_mapping.vs"
```

```glsl include=samples/37-parallax-mapping/shaders/parallax_mapping.fs title="shaders/parallax_mapping.fs"
```
:::
