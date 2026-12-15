---
id: Advanced-Lighting/Advanced-Lighting
title: Advanced Lighting
titleFa: نورپردازی پیشرفته (Advanced Lighting)
---

در فصل‌های [نورپردازی](https://learnopengl.com/Lighting/Basic-Lighting) به‌طور مختصر مدل نورپردازی Phong را معرفی کردیم تا مقدار پایه‌ای از واقع‌گرایی را به صحنه‌هایمان بیاوریم. مدل Phong خوب به نظر می‌رسد، اما چند ظرافت دارد که در این فصل رویشان تمرکز می‌کنیم.

### Blinn-Phong

نورپردازی Phong تقریب بسیار خوب و کارآمدی از نورپردازی است، اما بازتاب‌های specular آن در شرایطی خاص از کار می‌افتند، به‌ویژه وقتی ویژگی shininess پایین باشد و در نتیجه ناحیهٔ specular بزرگ (زبر) به دست آید. تصویر زیر نشان می‌دهد وقتی روی یک صفحهٔ تخت دارای texture از توان specular shininess برابر `1.0` استفاده کنیم چه اتفاقی می‌افتد:

![نتیجهٔ بازتاب specular مدل Phong با توان کم](assets/advanced-lighting/advanced_lighting_phong_limit.png)

در لبه‌ها می‌بینید که ناحیهٔ specular ناگهان بریده می‌شود. دلیل این اتفاق این است که زاویهٔ بین بردار دید (view) و بردار بازتاب (reflection) از ۹۰ درجه بیشتر نمی‌شود. اگر زاویه بزرگ‌تر از ۹۰ درجه باشد، dot product حاصل منفی می‌شود و در نتیجه توان specular برابر `0.0` می‌شود. احتمالاً فکر می‌کنید این مشکلی نیست، چون به‌هرحال نباید با زاویه‌های بیشتر از ۹۰ درجه نوری بگیریم، درست است؟

نه، این فقط برای مؤلفهٔ diffuse صدق می‌کند، که در آن زاویهٔ بیشتر از ۹۰ درجه بین normal و منبع نور یعنی منبع نور زیر سطح روشن‌شده است و بنابراین سهم diffuse نور باید برابر `0.0` باشد. اما در نورپردازی specular زاویهٔ بین منبع نور و normal را اندازه نمی‌گیریم، بلکه زاویهٔ بین بردار دید و بردار بازتاب را اندازه می‌گیریم. به دو تصویر زیر نگاه کنید:

![تصویری که نشان می‌دهد بردارهای بازتاب Phong وقتی بزرگ‌تر از ۹۰ درجه‌اند نادرست‌اند](assets/advanced-lighting/advanced_lighting_over_90.png)

اینجا مشکل باید آشکار شود. تصویر سمت چپ بازتاب‌های Phong را همان‌طور که آشنا هستیم نشان می‌دهد، با $\theta$ کمتر از ۹۰ درجه. در تصویر سمت راست می‌بینیم که زاویهٔ $\theta$ بین بردار دید و بردار بازتاب بزرگ‌تر از ۹۰ درجه است و در نتیجه سهم specular را صفر می‌کند. این معمولاً مشکلی نیست چون جهت دید از جهت بازتاب فاصلهٔ زیادی دارد، اما اگر از توان specular کم استفاده کنیم، شعاع specular آن‌قدر بزرگ است که در این شرایط هم سهمی دارد. چون این سهم را در زاویه‌های بزرگ‌تر از ۹۰ درجه صفر می‌کنیم، آن آرتیفکتی را که در تصویر اول دیدیم به دست می‌آوریم.

در سال ۱۹۷۷ مدل سایه‌زنی **Blinn-Phong** توسط James F. Blinn به‌عنوان توسعه‌ای از سایه‌زنی Phong که تا اینجا استفاده کرده‌ایم معرفی شد. مدل Blinn-Phong تا حد زیادی مشابه است، اما به مدل specular کمی متفاوت می‌پردازد و در نتیجه مشکل ما را برطرف می‌کند. به‌جای اتکا به بردار بازتاب، از یک بردار به اصطلاح **halfway vector** استفاده می‌کنیم که یک بردار واحد است که دقیقاً در میانهٔ جهت دید و جهت نور قرار دارد. هرچه این halfway vector بیشتر با بردار normal سطح هم‌راستا باشد، سهم specular بیشتر است.

![تصویری از halfway vector در Blinn-Phong](assets/advanced-lighting/advanced_lighting_halfway_vector.png)

وقتی جهت دید دقیقاً با بردار بازتاب (که حالا خیالی است) هم‌راستا باشد، halfway vector دقیقاً با بردار normal هم‌راستا می‌شود. هرچه جهت دید به جهت بازتاب اصلی نزدیک‌تر باشد، highlight specular قوی‌تر است.

اینجا می‌بینید که بیننده از هر جهتی که نگاه کند، زاویهٔ بین halfway vector و normal سطح هرگز از ۹۰ درجه بیشتر نمی‌شود (البته مگر اینکه نور خیلی پایین‌تر از سطح باشد). نتایج کمی با بازتاب‌های Phong فرق دارند، اما معمولاً از نظر بصری باورپذیرترند، به‌خصوص با توان‌های specular پایین. مدل سایه‌زنی Blinn-Phong دقیقاً همان مدل سایه‌زنی‌ای است که در pipeline قدیمی fixed function در <bdi>OpenGL</bdi> استفاده می‌شد.

به‌دست آوردن halfway vector آسان است: بردار جهت نور و بردار دید را با هم جمع می‌کنیم و نتیجه را normalize می‌کنیم:

$\bar{H} = \frac{\bar{L} + \bar{V}}{||\bar{L} + \bar{V}||}$

این در کد GLSL به این صورت ترجمه می‌شود:

```glsl
vec3 lightDir   = normalize(lightPos - FragPos);
vec3 viewDir    = normalize(viewPos - FragPos);
vec3 halfwayDir = normalize(lightDir + viewDir);
```

سپس محاسبهٔ واقعی جملهٔ specular به یک dot product محدودشده (clamped) بین normal سطح و halfway vector تبدیل می‌شود تا کسینوس زاویهٔ بین آن‌ها به دست آید و دوباره آن را به توان یک توان specular shininess می‌رسانیم:

```glsl
float spec = pow(max(dot(normal, halfwayDir), 0.0), shininess);
vec3 specular = lightColor * spec;
```

و Blinn-Phong چیزی بیشتر از آنچه توضیح دادیم ندارد. تنها تفاوت بین بازتاب specular مدل Blinn-Phong و Phong این است که حالا زاویهٔ بین normal و halfway vector را اندازه می‌گیریم، نه زاویهٔ بین بردار دید و بردار بازتاب را.

با معرفی halfway vector دیگر نباید مشکل بریده شدن specular در سایه‌زنی Phong را داشته باشیم. تصویر زیر ناحیهٔ specular هر دو روش را با توان specular برابر `0.5` نشان می‌دهد:

![مقایسهٔ سایه‌زنی Phong و Blinn-Phong با توان کم](assets/advanced-lighting/advanced_lighting_comparrison.png)

تفاوت ظریف دیگر بین سایه‌زنی Phong و Blinn-Phong این است که زاویهٔ بین halfway vector و normal سطح اغلب از زاویهٔ بین بردار دید و بردار بازتاب کوچک‌تر است. در نتیجه، برای رسیدن به ظاهری مشابه سایه‌زنی Phong باید توان specular shininess را کمی بالاتر بگذاریم. یک قاعدهٔ سرانگشتی این است که آن را بین ۲ تا ۴ برابر توان shininess در Phong بگذارید.

در زیر مقایسه‌ای بین هر دو مدل بازتاب specular آمده که توان Phong روی `8.0` و مؤلفهٔ Blinn-Phong روی `32.0` تنظیم شده است:

![مقایسهٔ سایه‌زنی Phong و Blinn-Phong با توان‌های معمولی](assets/advanced-lighting/advanced_lighting_comparrison2.png)

می‌بینید که توان specular در Blinn-Phong در مقایسه با Phong کمی تیزتر است. معمولاً برای رسیدن به نتایج مشابه آنچه قبلاً با سایه‌زنی Phong داشتید کمی تنظیم لازم است. ارزشش را دارد چون سایه‌زنی Blinn-Phong عموماً در مقایسه با Phong پیش‌فرض واقعی‌تر است.

اینجا از یک fragment shader ساده استفاده کردیم که بین بازتاب‌های Phong معمولی و Blinn-Phong جابه‌جا می‌شود:

```glsl
void main()
{
    [...]
    float spec = 0.0;
    if(blinn)
    {
        vec3 halfwayDir = normalize(lightDir + viewDir);  
        spec = pow(max(dot(normal, halfwayDir), 0.0), 16.0);
    }
    else
    {
        vec3 reflectDir = reflect(-lightDir, normal);
        spec = pow(max(dot(viewDir, reflectDir), 0.0), 8.0);
    }
```

کد منبع این دموی ساده را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/1.advanced_lighting/advanced_lighting.cpp) می‌توانید پیدا کنید. با فشردن کلید `b` دمو از نورپردازی Phong به Blinn-Phong و برعکس جابه‌جا می‌شود.

:::translator-note
**نمونهٔ C# این فصل:** `samples/32-advanced-lighting`. یک کف چوبی (`wood.png`) با یک نور نقطه‌ای در مبدأ؛ کلید `B` بین Phong و Blinn-Phong جابه‌جا می‌شود. نام روش فعلی در عنوان پنجره نوشته می‌شود (به‌جای `std::cout` در برنامهٔ اصلی). `WASD` و ماوس برای دوربین؛ دوربین را نزدیک سطح ببرید تا تفاوت specular در لبهٔ ناحیه را ببینید.

- **کد قطعه‌قطعهٔ صفحه:** قطعهٔ سوم (`void main() { [...] }`) در متن اصلی بدون آکولاد بستهٔ `main` تمام می‌شود؛ همان‌طور که هست آورده شد. shader کامل (با توان `32.0` برای Blinn-Phong، `8.0` برای Phong و `vec3(0.3)` برای رنگ specular) در `shaders/advanced_lighting.fs` است؛ عددهای قطعهٔ صفحه (`16.0`) فقط مثال‌اند و با مخزن اصلی فرق دارند.
- **texture:** `wood.png` در این نمونه از `https://learnopengl.com/img/textures/wood.png` دریافت و در `samples/resources/textures/` گذاشته شد.
- **ماتریس‌ها:** این shader مثل مخزن اصلی model matrix ندارد؛ `FragPos = aPos` است و فقط `projection * view` در GLSL استفاده می‌شود.
- کد نمونه روی ماشین ما کامپایل یا اجرا نشده است.
:::

:::tabs
```csharp include=samples/32-advanced-lighting/MainWindow.xaml.cs title="32-advanced-lighting / MainWindow.xaml.cs"
```

```glsl include=samples/32-advanced-lighting/shaders/advanced_lighting.vs title="shaders/advanced_lighting.vs"
```

```glsl include=samples/32-advanced-lighting/shaders/advanced_lighting.fs title="shaders/advanced_lighting.fs"
```
:::
