---
id: PBR/Lighting
title: Lighting
titleFa: نورپردازی (Lighting)
---

در فصل [قبل](https://learnopengl.com/PBR/Theory) پایه‌ای برای راه‌اندازی یک renderer واقع‌گرایانهٔ مبتنی بر فیزیک گذاشتیم. در این فصل روی تبدیل نظریه‌ای که پیش‌تر بحث شد به یک renderer واقعی تمرکز می‌کنیم که از منابع نور مستقیم (یا تحلیلی) استفاده می‌کند: point lightها، directional lightها و/یا spotlightها را در نظر بگیرید.

بیایید با مرور دوبارهٔ <bdi>reflectance equation</bdi> نهایی از فصل قبل شروع کنیم:

$$L_o(p,\omega_o) = \int\limits_{\Omega} 
    	(k_d\frac{c}{\pi} + \frac{DFG}{4(\omega_o \cdot n)(\omega_i \cdot n)})
    	L_i(p,\omega_i) n \cdot \omega_i  d\omega_i$$

اکنون تا حد زیادی می‌دانیم چه خبر است، اما آنچه هنوز یک مجهول بزرگ باقی مانده این است که دقیقاً چگونه می‌خواهیم <bdi>irradiance</bdi>، یعنی <bdi>radiance</bdi> کل $L$ صحنه را نمایش دهیم. می‌دانیم که radiance $L$ (آن‌گونه که در دنیای گرافیک کامپیوتری تعبیر می‌شود) <bdi>radiant flux</bdi> یعنی $\phi$ یا انرژی نوری یک منبع نور را روی یک <bdi>solid angle</bdi> مشخص $\omega$ اندازه می‌گیرد. در مورد ما فرض کردیم solid angle یعنی $\omega$ بی‌نهایت کوچک است و در این حالت radiance شار یک منبع نور را روی یک پرتو نور منفرد یا یک بردار جهت اندازه می‌گیرد.

با این دانسته‌ها، چگونه این را به بخشی از دانش نورپردازی‌ای که در فصل‌های قبل اندوخته‌ایم ترجمه کنیم؟ خب، تصور کنید یک point light منفرد داریم (منبع نوری که در همهٔ جهت‌ها به‌طور یکسان روشن می‌تابد) با radiant flux برابر `(23.47, 21.31, 20.79)` که به‌صورت یک سه‌تایی RGB ترجمه شده است. <bdi>radiant intensity</bdi> این منبع نور در همهٔ پرتوهای جهت خروجی برابر با radiant flux آن است. با این حال هنگام shade کردن یک نقطهٔ مشخص $p$ روی یک سطح، از میان همهٔ جهت‌های نور ورودی ممکن روی <bdi>hemisphere</bdi> آن یعنی $\Omega$، فقط یک بردار جهت ورودی $w_i$ مستقیماً از منبع point light می‌آید. چون در صحنهٔ ما فقط یک منبع نور داریم، که یک نقطهٔ منفرد در فضا فرض شده است، همهٔ جهت‌های نور ورودی ممکن دیگر radiance صفر روی نقطهٔ سطح $p$ دارند:

![Radiance روی نقطهٔ p از یک منبع point light بدون attenuation که فقط در solid angle بی‌نهایت کوچک Wi یا بردار جهت نور Wi مقداری غیر صفر برمی‌گرداند](assets/pbr/lighting_radiance_direct.png)

اگر در ابتدا فرض کنیم attenuation نور (کم‌رنگ شدن نور با فاصله) روی منبع point light اثری ندارد، radiance پرتو نور ورودی صرف‌نظر از جایی که نور را قرار می‌دهیم یکسان است (به‌جز مقیاس شدن radiance با زاویهٔ فرود $\cos  \theta$). دلیلش این است که point light بدون توجه به زاویه‌ای که از آن نگاهش می‌کنیم radiant intensity یکسانی دارد، و در عمل radiant intensity آن را همان radiant flux آن مدل می‌کند: یک بردار ثابت `(23.47, 21.31, 20.79)`.

با این حال radiance یک موقعیت $p$ هم به‌عنوان ورودی می‌گیرد و چون هر منبع point light واقع‌گرایانه attenuation نور را در نظر می‌گیرد، radiant intensity منبع point light با معیاری از فاصلهٔ بین نقطهٔ $p$ و منبع نور مقیاس می‌شود. سپس، همان‌طور که از معادلهٔ اصلی radiance بیرون کشیده شد، نتیجه با حاصل‌ضرب داخلی بین normal سطح $n$ و جهت نور ورودی $w_i$ مقیاس می‌شود.

برای اینکه این را عملی‌تر بگوییم: در مورد یک point light مستقیم، تابع radiance یعنی $L$ رنگ نور را اندازه می‌گیرد که روی فاصله‌اش تا $p$ attenuate شده و با $n \cdot w_i$ مقیاس شده است، اما فقط روی پرتو نور منفرد $w_i$ که به $p$ برخورد می‌کند و برابر بردار جهت نور از $p$ است.
  در کد این‌گونه ترجمه می‌شود:

```glsl
vec3  lightColor  = vec3(23.47, 21.31, 20.79);
vec3  wi          = normalize(lightPos - fragPos);
float cosTheta    = max(dot(N, Wi), 0.0);
float attenuation = calculateAttenuation(fragPos, lightPos);
vec3  radiance    = lightColor * attenuation * cosTheta;
```

جدا از اصطلاحات متفاوت، این تکه کد باید برایتان به‌شدت آشنا باشد: این دقیقاً همان روشی است که تا اینجا نورپردازی diffuse را انجام می‌دادیم. وقتی نوبت به نورپردازی مستقیم می‌رسد، radiance شبیه همان روشی که قبلاً نورپردازی را حساب می‌کردیم محاسبه می‌شود، چون فقط یک بردار جهت نور در radiance سطح سهیم است.

:::note
توجه کنید که این فرض برقرار است چون point lightها بی‌نهایت کوچک‌اند و فقط یک نقطهٔ منفرد در فضا هستند. اگر نوری را مدل کنیم که مساحت یا حجم دارد، radiance آن در بیش از یک جهت نور ورودی غیر صفر خواهد بود.
:::

برای انواع دیگر منابع نور که از یک نقطهٔ منفرد سرچشمه می‌گیرند، radiance را به همین شکل حساب می‌کنیم. برای مثال، یک منبع directional light یک $w_i$ ثابت و بدون ضریب attenuation دارد. و یک spotlight radiant intensity ثابت نخواهد داشت، بلکه radiant intensity آن با بردار جهت جلوی spotlight مقیاس می‌شود.

این ما را به انتگرال $\int$ روی hemisphere سطح یعنی $\Omega$ هم برمی‌گرداند. از آنجا که هنگام shade کردن یک نقطهٔ سطح، از پیش جایگاه‌های منفرد همهٔ منابع نور مؤثر را می‌دانیم، لازم نیست سعی کنیم انتگرال را حل کنیم. می‌توانیم مستقیماً تعداد (معلوم) منابع نور را برداریم و irradiance کل آن‌ها را حساب کنیم، با توجه به اینکه هر منبع نور فقط یک بردار جهت نور دارد که روی radiance سطح اثر می‌گذارد. این کار PBR روی منابع نور مستقیم را نسبتاً ساده می‌کند، چون عملاً فقط باید روی منابع نور مؤثر حلقه بزنیم. وقتی بعداً در فصل‌های [IBL](https://learnopengl.com/PBR/IBL/Diffuse-irradiance) نورپردازی محیط را در نظر بگیریم، باید انتگرال را وارد حساب کنیم، چون نور می‌تواند از هر جهتی بیاید.

## یک مدل سطح PBR (A PBR surface model)

بیایید با نوشتن یک fragment shader شروع کنیم که مدل‌های PBR توصیف‌شده را پیاده‌سازی می‌کند. ابتدا باید ورودی‌های PBR مربوطی را که برای shade کردن سطح لازم‌اند بگیریم:

```glsl
#version 330 core
out vec4 FragColor;
in vec2 TexCoords;
in vec3 WorldPos;
in vec3 Normal;
  
uniform vec3 camPos;
  
uniform vec3  albedo;
uniform float metallic;
uniform float roughness;
uniform float ao;
```

ورودی‌های استانداردی را که از یک vertex shader عمومی محاسبه شده‌اند، و مجموعه‌ای از ویژگی‌های ثابت material روی سطح شیء را می‌گیریم.

سپس در ابتدای fragment shader محاسبات معمولی‌ای را که هر الگوریتم نورپردازی لازم دارد انجام می‌دهیم:

```glsl
void main()
{
    vec3 N = normalize(Normal); 
    vec3 V = normalize(camPos - WorldPos);
    [...]
}
```

### نورپردازی مستقیم (Direct lighting)

در نمونهٔ نمایشی این فصل در مجموع ۴ point light داریم که با هم irradiance صحنه را نمایش می‌دهند. برای ارضای reflectance equation روی هر منبع نور حلقه می‌زنیم، radiance تک‌تک آن‌ها را حساب می‌کنیم و سهمشان را که با <bdi>BRDF</bdi> و زاویهٔ فرود نور مقیاس شده جمع می‌زنیم. می‌توانیم این حلقه را حل‌کنندهٔ انتگرال $\int$ روی $\Omega$ برای منابع نور مستقیم در نظر بگیریم. ابتدا متغیرهای مربوط به هر نور را حساب می‌کنیم:

```glsl
vec3 Lo = vec3(0.0);
for(int i = 0; i < 4; ++i) 
{
    vec3 L = normalize(lightPositions[i] - WorldPos);
    vec3 H = normalize(V + L);
  
    float distance    = length(lightPositions[i] - WorldPos);
    float attenuation = 1.0 / (distance * distance);
    vec3 radiance     = lightColors[i] * attenuation; 
    [...]
```

چون نورپردازی را در linear space حساب می‌کنیم (در پایان shader [gamma correct](https://learnopengl.com/Advanced-Lighting/Gamma-Correction) می‌کنیم)، منابع نور را با **inverse-square law** که از نظر فیزیکی درست‌تر است attenuate می‌کنیم.

:::note
با اینکه این از نظر فیزیکی درست است، شاید همچنان بخواهید از معادلهٔ attenuation ثابت-خطی-مربعی استفاده کنید که (هرچند از نظر فیزیکی درست نیست) می‌تواند کنترل به‌مراتب بیشتری بر افت انرژی نور به شما بدهد.
:::

سپس برای هر نور می‌خواهیم عبارت کامل Cook-Torrance specular BRDF را حساب کنیم:

$$\frac{DFG}{4(\omega_o \cdot n)(\omega_i \cdot n)}$$

اولین کاری که می‌خواهیم انجام دهیم محاسبهٔ نسبت بین بازتاب specular و diffuse است، یا اینکه سطح چقدر نور را بازتاب می‌کند در مقابل اینکه چقدر نور را می‌شکند. از فصل [قبل](https://learnopengl.com/PBR/Theory) می‌دانیم که معادلهٔ <bdi>Fresnel</bdi> دقیقاً همین را حساب می‌کند (به `clamp` در اینجا توجه کنید که از لکه‌های سیاه جلوگیری می‌کند):

```glsl
vec3 fresnelSchlick(float cosTheta, vec3 F0)
{
    return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}
```

تقریب Fresnel-Schlick پارامتری به نام `F0` انتظار دارد که با نام *surface reflection at zero incidence* (بازتاب سطح در تابش صفر) شناخته می‌شود، یعنی اگر مستقیم به سطح نگاه کنیم سطح چقدر بازتاب می‌کند. `F0` برای هر material فرق می‌کند و روی فلزات رنگی است، همان‌طور که در پایگاه‌داده‌های بزرگ material می‌یابیم. در <bdi>metallic</bdi> workflow مربوط به PBR این ساده‌سازی را می‌پذیریم که بیشتر سطوح <bdi>dielectric</bdi> با یک `F0` ثابت برابر `0.04` از نظر بصری درست به نظر می‌رسند، در حالی که برای سطوح فلزی `F0` را مشخص می‌کنیم، که آن‌گاه با مقدار albedo داده می‌شود. این در کد چنین ترجمه می‌شود:

```glsl
vec3 F0 = vec3(0.04); 
F0      = mix(F0, albedo, metallic);
vec3 F  = fresnelSchlick(max(dot(H, V), 0.0), F0);
```

همان‌طور که می‌بینید، برای سطوح غیرفلزی `F0` همیشه `0.04` است. برای سطوح فلزی، با درون‌یابی خطی بین `F0` اصلی و مقدار albedo بر اساس ویژگی `metallic`، `F0` را تغییر می‌دهیم.

با داشتن $F$، عبارت‌های باقی‌مانده برای محاسبه تابع توزیع normal یعنی $D$ و تابع geometry یعنی $G$ هستند.

در یک shader نورپردازی مستقیم PBR، معادل‌های کدشان این‌ها هستند:

```glsl
float DistributionGGX(vec3 N, vec3 H, float roughness)
{
    float a      = roughness*roughness;
    float a2     = a*a;
    float NdotH  = max(dot(N, H), 0.0);
    float NdotH2 = NdotH*NdotH;
	
    float num   = a2;
    float denom = (NdotH2 * (a2 - 1.0) + 1.0);
    denom = PI * denom * denom;
	
    return num / denom;
}

float GeometrySchlickGGX(float NdotV, float roughness)
{
    float r = (roughness + 1.0);
    float k = (r*r) / 8.0;

    float num   = NdotV;
    float denom = NdotV * (1.0 - k) + k;
	
    return num / denom;
}
float GeometrySmith(vec3 N, vec3 V, vec3 L, float roughness)
{
    float NdotV = max(dot(N, V), 0.0);
    float NdotL = max(dot(N, L), 0.0);
    float ggx2  = GeometrySchlickGGX(NdotV, roughness);
    float ggx1  = GeometrySchlickGGX(NdotL, roughness);
	
    return ggx1 * ggx2;
}
```

نکتهٔ مهمی که در اینجا باید به آن توجه کرد این است که برخلاف فصل [نظریه](https://learnopengl.com/PBR/Theory)، پارامتر <bdi>roughness</bdi> را مستقیماً به این توابع می‌دهیم؛ به این ترتیب می‌توانیم روی مقدار اصلی roughness تغییراتی مخصوص هر عبارت اعمال کنیم. بر اساس مشاهدات Disney که Epic Games آن را پذیرفت، نورپردازی با به‌توان دو رساندن roughness هم در تابع geometry و هم در تابع توزیع normal درست‌تر به نظر می‌رسد.

با تعریف هر دو تابع، محاسبهٔ <bdi>NDF</bdi> و عبارت G در حلقهٔ بازتاب ساده است:

```glsl
float NDF = DistributionGGX(N, H, roughness);       
float G   = GeometrySmith(N, V, L, roughness);
```

این برای محاسبهٔ <bdi>Cook-Torrance BRDF</bdi> کافی است:

```glsl
vec3 numerator    = NDF * G * F;
float denominator = 4.0 * max(dot(N, V), 0.0) * max(dot(N, L), 0.0)  + 0.0001;
vec3 specular     = numerator / denominator;
```

توجه کنید که `0.0001` را به مخرج اضافه می‌کنیم تا اگر هر حاصل‌ضرب داخلی `0.0` شد، از تقسیم بر صفر جلوگیری شود.

اکنون سرانجام می‌توانیم سهم هر نور را در reflectance equation حساب کنیم. چون مقدار Fresnel مستقیماً با $k_S$ متناظر است، می‌توانیم از `F` برای نشان دادن سهم specular هر نوری که به سطح برخورد می‌کند استفاده کنیم. از $k_S$ می‌توانیم نسبت شکست یعنی $k_D$ را حساب کنیم:

```glsl
vec3 kS = F;
vec3 kD = vec3(1.0) - kS;
  
kD *= 1.0 - metallic;
```

با توجه به اینکه `kS` نمایانگر انرژی نوری است که بازتاب می‌شود، نسبت باقی‌ماندهٔ انرژی نور همان نوری است که شکسته می‌شود و آن را در `kD` ذخیره می‌کنیم. افزون بر این، چون سطوح فلزی نور را نمی‌شکنند و بنابراین بازتاب diffuse ندارند، این ویژگی را با صفر کردن `kD` در صورت فلزی بودن سطح اعمال می‌کنیم.  این آخرین داده‌ای را که برای محاسبهٔ مقدار بازتاب خروجی هر نور لازم داریم به ما می‌دهد:

```glsl
    const float PI = 3.14159265359;
  
    float NdotL = max(dot(N, L), 0.0);        
    Lo += (kD * albedo / PI + specular) * radiance * NdotL;
}
```

مقدار حاصل `Lo`، یا همان radiance خروجی، عملاً نتیجهٔ انتگرال $\int$ در reflectance equation روی $\Omega$ است.  لازم نیست واقعاً سعی کنیم انتگرال را برای همهٔ جهت‌های نور ورودی ممکن حل کنیم، چون دقیقاً ۴ جهت نور ورودی را که می‌توانند روی fragment اثر بگذارند می‌دانیم. به همین دلیل می‌توانیم مستقیماً روی این جهت‌های نور ورودی حلقه بزنیم، یعنی روی تعداد نورهای صحنه.

آنچه باقی می‌ماند اضافه کردن یک عبارت ambient (بداهه) به نتیجهٔ نورپردازی مستقیم `Lo` است و آن‌گاه رنگ نهایی روشن‌شدهٔ fragment را داریم:

```glsl
vec3 ambient = vec3(0.03) * albedo * ao;
vec3 color   = ambient + Lo;
```

### رندر خطی و HDR (Linear and HDR rendering)

تا اینجا فرض کرده‌ایم همهٔ محاسباتمان در linear color space است و برای در نظر گرفتن این موضوع باید در پایان shader [gamma correct](https://learnopengl.com/Advanced-Lighting/Gamma-Correction) کنیم. محاسبهٔ نورپردازی در linear space فوق‌العاده مهم است، چون PBR نیاز دارد همهٔ ورودی‌ها خطی باشند. در نظر نگرفتن این موضوع به نورپردازی نادرست می‌انجامد. افزون بر این، می‌خواهیم ورودی‌های نور به معادل‌های فیزیکی‌شان نزدیک باشند، به‌طوری که مقادیر radiance یا رنگ آن‌ها بتواند در یک طیف وسیع از مقادیر به‌شدت تغییر کند. در نتیجه `Lo` می‌تواند به‌سرعت بسیار بزرگ شود و سپس به‌دلیل خروجی پیش‌فرض low dynamic range (LDR) بین `0.0` و `1.0` clamp می‌شود. این را با گرفتن `Lo` و tone یا exposure map کردن درست مقدار [high dynamic range](https://learnopengl.com/Advanced-Lighting/HDR) (HDR) به LDR پیش از gamma correction رفع می‌کنیم:

```glsl
color = color / (color + vec3(1.0));
color = pow(color, vec3(1.0/2.2));
```

در اینجا رنگ HDR را با عملگر Reinhard، tone map می‌کنیم و بدین ترتیب high dynamic range یک irradiance که احتمالاً به‌شدت متغیر است حفظ می‌شود، و پس از آن رنگ را gamma correct می‌کنیم. ما یک framebuffer جداگانه یا مرحلهٔ post-processing نداریم، بنابراین می‌توانیم هر دو گام tone mapping و gamma correction را مستقیماً در انتهای forward fragment shader اعمال کنیم.

![تفاوتی که رندر خطی و HDR در یک renderer مربوط به PBR در OpenGL ایجاد می‌کند.](assets/pbr/lighting_linear_vs_non_linear_and_hdr.png)

در نظر گرفتن هم linear color space و هم high dynamic range در یک pipeline مربوط به PBR فوق‌العاده مهم است. بدون این‌ها غیرممکن است جزئیات روشن و تاریک شدت‌های مختلف نور را درست ثبت کرد و محاسبات شما نادرست از آب درمی‌آید و در نتیجه از نظر بصری ناخوشایند است.

### shader کامل PBR برای نورپردازی مستقیم (Full direct lighting PBR shader)

تنها چیزی که باقی مانده این است که رنگ نهایی tone map‌شده و gamma correct‌شده را به کانال خروجی fragment shader بدهیم و آن‌گاه یک shader نورپردازی مستقیم PBR داریم. برای کامل بودن، تابع `main` کامل در زیر آمده است:

```glsl
#version 330 core
out vec4 FragColor;
in vec2 TexCoords;
in vec3 WorldPos;
in vec3 Normal;

// material parameters
uniform vec3  albedo;
uniform float metallic;
uniform float roughness;
uniform float ao;

// lights
uniform vec3 lightPositions[4];
uniform vec3 lightColors[4];

uniform vec3 camPos;

const float PI = 3.14159265359;
  
float DistributionGGX(vec3 N, vec3 H, float roughness);
float GeometrySchlickGGX(float NdotV, float roughness);
float GeometrySmith(vec3 N, vec3 V, vec3 L, float roughness);
vec3 fresnelSchlick(float cosTheta, vec3 F0);

void main()
{		
    vec3 N = normalize(Normal);
    vec3 V = normalize(camPos - WorldPos);

    vec3 F0 = vec3(0.04); 
    F0 = mix(F0, albedo, metallic);
	           
    // reflectance equation
    vec3 Lo = vec3(0.0);
    for(int i = 0; i < 4; ++i) 
    {
        // calculate per-light radiance
        vec3 L = normalize(lightPositions[i] - WorldPos);
        vec3 H = normalize(V + L);
        float distance    = length(lightPositions[i] - WorldPos);
        float attenuation = 1.0 / (distance * distance);
        vec3 radiance     = lightColors[i] * attenuation;        
        
        // cook-torrance brdf
        float NDF = DistributionGGX(N, H, roughness);        
        float G   = GeometrySmith(N, V, L, roughness);      
        vec3 F    = fresnelSchlick(max(dot(H, V), 0.0), F0);       
        
        vec3 kS = F;
        vec3 kD = vec3(1.0) - kS;
        kD *= 1.0 - metallic;	  
        
        vec3 numerator    = NDF * G * F;
        float denominator = 4.0 * max(dot(N, V), 0.0) * max(dot(N, L), 0.0) + 0.0001;
        vec3 specular     = numerator / denominator;  
            
        // add to outgoing radiance Lo
        float NdotL = max(dot(N, L), 0.0);                
        Lo += (kD * albedo / PI + specular) * radiance * NdotL; 
    }   
  
    vec3 ambient = vec3(0.03) * albedo * ao;
    vec3 color = ambient + Lo;
	
    color = color / (color + vec3(1.0));
    color = pow(color, vec3(1.0/2.2));  
   
    FragColor = vec4(color, 1.0);
}
```

امیدواریم با [نظریه](https://learnopengl.com/PBR/Theory) فصل قبل و دانش reflectance equation دیگر این shader به‌اندازهٔ قبل ترسناک نباشد. اگر این shader، ۴ point light و تعداد زیادی کره را بگیریم که مقادیر metallic و roughness‌شان را به‌ترتیب روی محور عمودی و افقی تغییر می‌دهیم، چیزی شبیه این می‌گیریم:

![رندر کره‌های PBR با مقادیر متغیر roughness و metallic در OpenGL.](assets/pbr/lighting_result.png)

از پایین به بالا مقدار metallic از `0.0` تا `1.0` می‌رود، و roughness از چپ به راست از `0.0` تا `1.0` افزایش می‌یابد. می‌بینید که فقط با تغییر همین دو پارامتر ساده و قابل‌فهم، می‌توانیم از قبل طیف گسترده‌ای از materialهای مختلف را نمایش دهیم.

می‌توانید کد منبع کامل این demo را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/6.pbr/1.1.lighting/lighting.cpp) ببینید.

## PBR دارای texture (Textured PBR)

گسترش سیستم به‌طوری که پارامترهای سطحش را به‌جای مقادیر uniform به‌صورت texture بپذیرد، کنترل per-fragment روی ویژگی‌های material سطح به ما می‌دهد:

```glsl
[...]
uniform sampler2D albedoMap;
uniform sampler2D normalMap;
uniform sampler2D metallicMap;
uniform sampler2D roughnessMap;
uniform sampler2D aoMap;
  
void main()
{
    vec3 albedo     = pow(texture(albedoMap, TexCoords).rgb, 2.2);
    vec3 normal     = getNormalFromNormalMap();
    float metallic  = texture(metallicMap, TexCoords).r;
    float roughness = texture(roughnessMap, TexCoords).r;
    float ao        = texture(aoMap, TexCoords).r;
    [...]
}
```

توجه کنید که textureهای albedo که از هنرمندان می‌آیند معمولاً در فضای sRGB ساخته شده‌اند و به همین دلیل ابتدا آن‌ها را پیش از استفاده از albedo در محاسبات نورپردازی به linear space تبدیل می‌کنیم. بسته به سیستمی که هنرمندان برای تولید نقشه‌های ambient occlusion به کار می‌برند، ممکن است لازم باشد آن‌ها را هم از sRGB به linear space تبدیل کنید. نقشه‌های metallic و roughness تقریباً همیشه در linear space ساخته می‌شوند.

جایگزین کردن ویژگی‌های material مجموعهٔ قبلی کره‌ها با texture، همین حالا بهبود بصری بزرگی را نسبت به الگوریتم‌های نورپردازی قبلی که به کار برده‌ایم نشان می‌دهد:

![رندر کره‌های PBR با یک material PBR دارای texture در OpenGL.](assets/pbr/lighting_textured.png)

می‌توانید کد منبع کامل demo دارای texture را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/6.pbr/1.2.lighting_textured/lighting_textured.cpp) و مجموعهٔ textureهای استفاده‌شده را [اینجا](http://freepbr.com/materials/rusted-iron-pbr-metal-material-alt/) (با یک نقشهٔ ao سفید) ببینید. به یاد داشته باشید که سطوح فلزی در محیط‌های نورپردازی مستقیم تمایل دارند بیش از حد تیره به نظر برسند، چون بازتاب diffuse ندارند. وقتی نورپردازی ambient specular محیط در نظر گرفته شود درست‌تر به نظر می‌رسند، که در فصل‌های بعدی روی آن تمرکز می‌کنیم.

هرچند از نظر بصری به اندازهٔ برخی demoهای رندر PBR که می‌بینید چشمگیر نیست، چون هنوز [image based lighting](https://learnopengl.com/PBR/IBL/Diffuse-irradiance) در آن تعبیه نشده، سیستمی که اکنون داریم همچنان یک renderer مبتنی بر فیزیک است، و حتی بدون <bdi>IBL</bdi> هم خواهید دید نورپردازی‌تان بسیار واقع‌گرایانه‌تر به نظر می‌رسد.

:::translator-note
**نمونهٔ C# این فصل:** `samples/42-pbr-lighting` (نسخه‌های `1.1.lighting` و `1.2.lighting_textured` از مخزن رسمی LearnOpenGL؛ shaderها از همان مخزن کپی شده‌اند، نه از حافظه). با **Space** بین دو نسخه جابه‌جا می‌شوید: ۴۹ کرهٔ ۷×۷ با مقادیر uniform برای `metallic`/`roughness` (۴ نور)، و همان ۴۹ کره با material «rusted iron» از پنج texture (یک نور).

- **کره:** `CreateSphere()` همان `renderSphere()` اصلی است (۶۴×۶۴ بخش، یک triangle strip با index، داده‌های position/normal/uv در یک VBO). برای normal matrix در C# همان `Matrix3(model).Inverted().Transposed()` را با `transpose: false` آپلود می‌کنیم (با row vectorهای OpenTK این دقیقاً معادل `transpose(inverse(mat3(model)))` در GLM است). ترتیب `model` برای نورها `CreateScale * CreateTranslation` است.
- **موقعیت دوربین:** نسخهٔ اصلی دوربین را در `(0, 0, 3)` می‌گذارد و فرض می‌کند به عقب بروید؛ این نمونه از `(0, 0, 20)` شروع می‌کند تا کل شبکه دیده شود. جابه‌جایی با WASD و ماوس مثل نمونه‌های قبلی است (کلیک: capture، Esc: آزاد کردن).
- **uniformهای نور:** نسخهٔ اصلی uniformهای نور را داخل حلقهٔ رسم کرهٔ نورها، یعنی بعد از رسم کره‌ها می‌فرستد (فریم اول بدون نور رسم می‌شود). اینجا پیش از رسم هر چیزی فرستاده می‌شوند.
- **نسخهٔ texture‌دار:** مثل اصل فقط یک نور `(0, 0, 10)` با رنگ `150` دارد؛ سه نور دیگر رنگ صفر دارند چون shader چهار نور را حلقه می‌زند. textureهای `rusted_iron` از مخزن رسمی (`resources/textures/pbr/rusted_iron`) در `samples/resources/textures/pbr/rusted_iron` قرار دارند (حدود ۲۵ مگابایت). فایل albedo و بقیه فقط با `ImageResult.FromStream` به RGBA رمزگشایی و با mipmap آپلود می‌شوند؛ تبدیل sRGB→linear را مثل متن صفحه خود shader با `pow(..., 2.2)` انجام می‌دهد.
- **کد اصلی `main` در متن:** تابع‌های `DistributionGGX` و `GeometrySchlickGGX` فصل قبل (پارامتر `a` و `k`) در این فصل با `roughness` مستقیم نوشته شده‌اند؛ shader نمونه دقیقاً نسخهٔ فصل حاضر است.
- **وضعیت:** این نمونه روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ روی لینوکس کامپایل شد (۰ خطا، ۰ هشدار؛ از جمله `GL.UniformMatrix3(int, bool, ref Matrix3)` در OpenTK 4.9.4)، اما هرگز اجرا نشده است؛ ظاهر نهایی، بارگذاری textureها و mouse capture روی ویندوز تأیید نشده‌اند.
:::

:::tabs
```csharp include=samples/42-pbr-lighting/MainWindow.xaml.cs title="42-pbr-lighting / MainWindow.xaml.cs"
```

```glsl include=samples/42-pbr-lighting/shaders/pbr.vs title="shaders/pbr.vs"
```

```glsl include=samples/42-pbr-lighting/shaders/pbr.fs title="shaders/pbr.fs"
```

```glsl include=samples/42-pbr-lighting/shaders/pbr_textured.fs title="shaders/pbr_textured.fs"
```
:::
