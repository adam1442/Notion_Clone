---
id: Lighting/Lighting-maps
title: Lighting maps
titleFa: نقشه‌های نورپردازی
---

در فصل [قبل](https://learnopengl.com/Lighting/Materials) دربارهٔ این امکان صحبت کردیم که هر شیء material منحصربه‌فرد خودش را داشته باشد که واکنش متفاوتی به نور نشان می‌دهد. این برای دادن ظاهری یکتا به هر شیء در مقایسه با اشیای دیگر عالی است، اما هنوز انعطاف‌پذیری چندانی برای خروجی بصری یک شیء فراهم نمی‌کند.

در فصل قبل یک material برای کل شیء به‌عنوان یک مجموعه تعریف کردیم. اما اشیای دنیای واقعی معمولاً از یک material واحد تشکیل نشده‌اند، بلکه از چند material ساخته شده‌اند. یک ماشین را در نظر بگیرید: بدنهٔ بیرونی‌اش از جنسی براق است، پنجره‌هایی دارد که بخشی از محیط اطراف را بازتاب می‌کنند، لاستیک‌هایش اصلاً براق نیستند و هایلایت specular ندارند و رینگ‌هایی دارد که فوق‌العاده براق هستند (البته اگر واقعاً ماشینتان را درست شسته باشید). ماشین همچنین رنگ‌های diffuse و ambient دارد که در کل شیء یکسان نیستند؛ یک ماشین رنگ‌های ambient/diffuse بسیار متفاوتی نشان می‌دهد. روی‌هم‌رفته، چنین شیئی برای هر یک از بخش‌های مختلفش ویژگی‌های material متفاوتی دارد.

پس سیستم material فصل قبل برای هر چیزی جز ساده‌ترین مدل‌ها کافی نیست، بنابراین باید با معرفی نقشه‌های *diffuse* و *specular* سیستم را گسترش بدهیم. این‌ها به ما اجازه می‌دهند مؤلفهٔ diffuse (و به‌طور غیرمستقیم مؤلفهٔ ambient، چون به‌هرحال باید یکسان باشند) و مؤلفهٔ specular یک شیء را با دقت بسیار بیشتری تحت تأثیر قرار بدهیم.

## نقشه‌های Diffuse (Diffuse maps)

آنچه می‌خواهیم راهی است برای تعیین رنگ‌های diffuse یک شیء به‌ازای هر fragment جداگانه. سیستمی که بتوانیم بر پایهٔ موقعیت fragment روی شیء یک مقدار رنگ بازیابی کنیم؟

این همه احتمالاً باید آشنا به نظر برسد و ما مدتی است از چنین سیستمی استفاده می‌کنیم. این دقیقاً شبیه *texture*هایی است که در یکی از فصل‌های [قبلی](https://learnopengl.com/Getting-started/Textures) به‌تفصیل دربارهٔ آن‌ها صحبت کردیم و اساساً همان است: یک texture. ما فقط نام متفاوتی را برای همان اصل بنیادین به کار می‌بریم: استفاده از تصویری که دور یک شیء پیچیده شده و می‌توانیم برای هر fragment مقدار رنگ یکتایی از آن ایندکس کنیم. در صحنه‌های نورپردازی‌شده به این معمولاً <bdi>diffuse map</bdi> گفته می‌شود (هنرمندان سه‌بعدی پیش از PBR عموماً این‌طور صدایشان می‌کردند)، چون یک تصویر texture همهٔ رنگ‌های diffuse شیء را نمایش می‌دهد.

برای نشان‌دادن diffuse mapها از [تصویر زیر](https://learnopengl.com/img/textures/container2.png) استفاده می‌کنیم که یک container چوبی با لبهٔ فولادی است:

![container چوبی با لبهٔ فولادی (diffuse map)](assets/lighting/container2.png "container2.png")

استفاده از diffuse map در shaderها دقیقاً مثل چیزی است که در فصل texture نشان دادیم. اما این بار texture را به‌صورت `sampler2D` داخل struct مربوط به `Material` ذخیره می‌کنیم. <bdi>vector</bdi> رنگ diffuse از نوع `vec3` را که قبلاً تعریف شده بود با diffuse map جایگزین می‌کنیم.

:::warning
به یاد داشته باشید که `sampler2D` چیزی است به نام <bdi>opaque type</bdi> که یعنی نمی‌توانیم از این نوع‌ها نمونه بسازیم و فقط می‌توانیم آن‌ها را به‌صورت uniform تعریف کنیم. اگر struct به‌جز به‌صورت uniform نمونه‌سازی شود (مثلاً به‌عنوان پارامتر تابع)، GLSL ممکن است خطاهای عجیبی بدهد؛ پس همین در مورد هر structای که چنین opaque typeهایی را نگه می‌دارد صدق می‌کند.
:::

همچنین <bdi>vector</bdi> رنگ material مربوط به ambient را حذف می‌کنیم، چون اکنون که ambient را با نور کنترل می‌کنیم رنگ ambient به‌هرحال برابر رنگ diffuse است. پس نیازی نیست جداگانه ذخیره شود:

```glsl
struct Material {
    sampler2D diffuse;
    vec3      specular;
    float     shininess;
}; 
...
in vec2 TexCoords;
```

:::note
اگر کمی لجباز هستید و باز هم می‌خواهید رنگ‌های ambient را روی مقداری متفاوت (غیر از مقدار diffuse) تنظیم کنید، می‌توانید `vec3` مربوط به ambient را نگه دارید، اما در این صورت رنگ‌های ambient برای کل شیء یکسان باقی می‌مانند. برای داشتن مقادیر ambient متفاوت به‌ازای هر fragment باید از texture دیگری فقط برای مقادیر ambient استفاده کنید.
:::

توجه کنید که دوباره در fragment shader به texture coordinate نیاز داریم، پس یک متغیر ورودی اضافه تعریف کردیم. سپس فقط از texture نمونه‌برداری می‌کنیم تا مقدار رنگ diffuse مربوط به fragment را بازیابی کنیم:

```glsl
vec3 diffuse = light.diffuse * diff * vec3(texture(material.diffuse, TexCoords));
```

همچنین فراموش نکنید رنگ material مربوط به ambient را هم برابر رنگ material مربوط به diffuse بگذارید:

```glsl
vec3 ambient = light.ambient * vec3(texture(material.diffuse, TexCoords));
```

و برای استفاده از diffuse map فقط همین لازم است. همان‌طور که می‌بینید چیز تازه‌ای نیست، اما افزایش چشمگیری در کیفیت بصری ایجاد می‌کند. برای اینکه کار کند باید داده‌های vertex را با texture coordinateها به‌روز کنیم، آن‌ها را به‌صورت vertex attribute به fragment shader منتقل کنیم، texture را load کنیم و texture را به texture unit مناسب bind کنیم.

داده‌های vertex به‌روزشده را می‌توانید [اینجا](https://learnopengl.com/code_viewer.php?code=lighting/vertex_data_textures) پیدا کنید. داده‌های vertex اکنون شامل موقعیت vertex، normal vectorها و texture coordinateها برای هر vertex مکعب است. بیایید vertex shader را به‌روز کنیم تا texture coordinateها را به‌صورت vertex attribute بپذیرد و به fragment shader بفرستد:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 1) in vec3 aNormal;
layout (location = 2) in vec2 aTexCoords;
...
out vec2 TexCoords;

void main()
{
    ...
    TexCoords = aTexCoords;
}
```

حتماً vertex attribute pointerهای هر دو VAO را به‌روز کنید تا با داده‌های vertex جدید هماهنگ شوند و تصویر container را به‌عنوان texture بارگذاری کنید. پیش از رندر مکعب می‌خواهیم texture unit درست را به sampler uniform با نام `material.diffuse` اختصاص بدهیم و texture مربوط به container را به این texture unit bind کنیم:

```csharp
_lightingShader.SetInt("material.diffuse", 0);
...
GL.ActiveTexture(TextureUnit.Texture0);
GL.BindTexture(TextureTarget.Texture2D, _diffuseMap);
```

:::translator-note
در نمونهٔ C# (`samples/16-lighting-maps`) داده‌های vertex هر کدام ۸ float دارند (۳ موقعیت، ۳ normal، ۲ texture coordinate) و stride برابر `8 * sizeof(float)` است. تصاویر با StbImageSharp (همان روش فصل Textures و با `stbi_set_flip_vertically_on_load(1)`) خوانده می‌شوند و برای ساده‌ماندن همیشه به RGBA رمزگشایی می‌شوند.
:::

حالا با استفاده از یک diffuse map دوباره جهش بزرگی در جزئیات می‌گیریم و این بار container واقعاً شروع به درخشیدن می‌کند (به معنای واقعی کلمه). container شما اکنون احتمالاً چیزی شبیه این است:

![container با diffuse map](assets/lighting/materials_diffuse_map.png "نتیجهٔ استفاده از diffuse map")

کد منبع کامل برنامه را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/2.lighting/4.1.lighting_maps_diffuse_map/lighting_maps_diffuse.cpp) پیدا کنید.

## نقشه‌های Specular (Specular maps)

احتمالاً متوجه شده‌اید که هایلایت specular کمی عجیب به نظر می‌رسد، چون شیء یک container است که بیشتر از چوب ساخته شده و چوب چنین هایلایت‌های specularی ندارد. می‌توانیم با تنظیم material مربوط به specular شیء روی `vec3(0.0)` این را درست کنیم، اما این یعنی لبه‌های فولادی container هم دیگر هایلایت specular نشان نمی‌دهند و فولاد **باید** هایلایت specular نشان بدهد. می‌خواهیم کنترل کنیم کدام بخش‌های شیء با شدت‌های متفاوت هایلایت specular نشان بدهند. این مسئله‌ای است که آشنا به نظر می‌رسد. تصادف؟ فکر نمی‌کنم.

می‌توانیم یک texture map را فقط برای هایلایت‌های specular هم استفاده کنیم. این یعنی باید یک texture سیاه‌وسفید (یا رنگی اگر دلتان خواست) بسازیم که شدت specular هر بخش از شیء را تعریف می‌کند. نمونه‌ای از یک [specular map](https://learnopengl.com/img/textures/container2_specular.png) تصویر زیر است:

![specular map مربوط به container](assets/lighting/container2_specular.png "container2_specular.png")

شدت هایلایت specular از روشنایی هر پیکسل تصویر می‌آید. هر پیکسل specular map را می‌توان به‌صورت یک <bdi>vector</bdi> رنگ نمایش داد که برای مثال سیاه نمایندهٔ <bdi>vector</bdi> رنگ `vec3(0.0)` و خاکستری نمایندهٔ `vec3(0.5)` است. در fragment shader سپس مقدار رنگ متناظر را نمونه‌برداری می‌کنیم و این مقدار را در شدت specular نور ضرب می‌کنیم. هرچه یک پیکسل «سفیدتر» باشد، حاصل ضرب بیشتر می‌شود و در نتیجه مؤلفهٔ specular شیء روشن‌تر می‌شود.

چون container بیشتر از چوب ساخته شده و چوب به‌عنوان material نباید هایلایت specular داشته باشد، کل بخش چوبی diffuse texture به سیاه تبدیل شده است: بخش‌های سیاه هیچ هایلایت specularی ندارند. لبهٔ فولادی container شدت‌های specular متفاوتی دارد، به‌طوری که خود فولاد نسبتاً مستعد هایلایت specular است ولی ترک‌ها نه.

:::note
از نظر فنی چوب هم هایلایت specular دارد، هرچند با مقدار shininess بسیار کمتر (پراکندگی نور بیشتر) و تأثیر کمتر، اما برای اهداف آموزشی می‌توانیم وانمود کنیم چوب هیچ واکنشی به نور specular ندارد.
:::

با ابزارهایی مثل *Photoshop* یا *Gimp* تبدیل یک diffuse texture به تصویر specular مانند این نسبتاً آسان است: با برش‌دادن بعضی بخش‌ها، تبدیل به سیاه‌وسفید و افزایش روشنایی/کنتراست.

### نمونه‌برداری از Specular mapها (Sampling specular maps)

یک specular map مثل هر texture دیگری است، پس کد شبیه کد diffuse map است. مطمئن شوید تصویر را درست بارگذاری می‌کنید و یک texture object می‌سازید. چون در همان fragment shader از sampler texture دیگری هم استفاده می‌کنیم، باید برای specular map از texture unit متفاوتی استفاده کنیم (به [Textures](https://learnopengl.com/Getting-started/Textures) نگاه کنید)، پس پیش از رندر آن را به texture unit مناسب bind می‌کنیم:

```csharp
_lightingShader.SetInt("material.specular", 1);
...
GL.ActiveTexture(TextureUnit.Texture1);
GL.BindTexture(TextureTarget.Texture2D, _specularMap);
```

سپس ویژگی‌های material را در fragment shader به‌روز می‌کنیم تا به‌جای `vec3` یک `sampler2D` را به‌عنوان مؤلفهٔ specular بپذیرد:

```glsl
struct Material {
    sampler2D diffuse;
    sampler2D specular;
    float     shininess;
};
```

و در نهایت می‌خواهیم از specular map نمونه‌برداری کنیم تا شدت specular متناظر با fragment را بازیابی کنیم:

```glsl
vec3 ambient  = light.ambient  * vec3(texture(material.diffuse, TexCoords));
vec3 diffuse  = light.diffuse  * diff * vec3(texture(material.diffuse, TexCoords));  
vec3 specular = light.specular * spec * vec3(texture(material.specular, TexCoords));
FragColor = vec4(ambient + diffuse + specular, 1.0);
```

با استفاده از specular map می‌توانیم با جزئیات فراوان مشخص کنیم کدام بخش‌های یک شیء ویژگی‌های *براق* دارند و حتی شدت متناظرش را هم کنترل کنیم. specular mapها لایهٔ کنترل اضافه‌ای بر نورپردازی، علاوه بر diffuse map، به ما می‌دهند.

:::note
اگر نمی‌خواهید خیلی مرسوم عمل کنید، می‌توانید در specular map از رنگ‌های واقعی هم استفاده کنید تا نه‌تنها شدت specular هر fragment، بلکه رنگ هایلایت specular را هم تعیین کنید. با این حال از نظر واقع‌گرایانه، رنگ هایلایت specular بیشتر توسط خود منبع نور تعیین می‌شود، پس خروجی بصری واقع‌گرایانه‌ای نمی‌دهد (به همین دلیل تصاویر معمولاً سیاه‌وسفید هستند: ما فقط به شدت اهمیت می‌دهیم).
:::

اگر اکنون برنامه را اجرا کنید به‌وضوح می‌بینید که material مربوط به container حالا شباهت زیادی به یک container چوبی واقعی با قاب‌های فولادی دارد:

![container با diffuse map و specular map](assets/lighting/materials_specular_map.png "نتیجهٔ استفاده از specular map")

کد منبع کامل برنامه را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/2.lighting/4.2.lighting_maps_specular_map/lighting_maps_specular.cpp) پیدا کنید.

با استفاده از diffuse و specular mapها واقعاً می‌توانیم مقدار فوق‌العاده‌ای جزئیات به اشیای نسبتاً ساده اضافه کنیم. حتی می‌توانیم با استفاده از texture mapهای دیگری مثل **normal/bump maps** و/یا **reflection maps** جزئیات بیشتری به اشیا اضافه کنیم، اما این را برای فصل‌های بعدی نگه می‌داریم. container‌تان را به همهٔ دوستان و خانواده‌تان نشان بدهید و با این واقعیت راضی باشید که container ما روزی می‌تواند از آنچه الان هست هم زیباتر شود!

:::translator-note
نمونهٔ کامل C# این فصل در `samples/16-lighting-maps` است و تصاویر `container2.png` و `container2_specular.png` از `samples/resources/textures` به پوشهٔ خروجی کپی می‌شوند. `Render` از `Initialize` استفاده می‌کند، پس همهٔ فراخوانی‌های GL داخل context جاری انجام می‌شوند؛ viewport از `FrameBufferWidth/Height` و ماتریس‌ها با `transpose: false` می‌آیند.
:::

:::tabs
```csharp include=samples/16-lighting-maps/MainWindow.xaml.cs title="16-lighting-maps / MainWindow.xaml.cs"
```

```glsl include=samples/16-lighting-maps/shaders/lighting_maps.vs title="shaders/lighting_maps.vs"
```

```glsl include=samples/16-lighting-maps/shaders/lighting_maps.fs title="shaders/lighting_maps.fs"
```

```glsl include=samples/16-lighting-maps/shaders/light_cube.vs title="shaders/light_cube.vs"
```

```glsl include=samples/16-lighting-maps/shaders/light_cube.fs title="shaders/light_cube.fs"
```
:::

## تمرین‌ها (Exercises)

- با <bdi>vector</bdi>های ambient، diffuse و specular منبع نور آزمایش کنید و ببینید چگونه بر خروجی بصری container اثر می‌گذارند.
- سعی کنید مقادیر رنگ specular map را در fragment shader وارونه کنید تا چوب هایلایت specular نشان بدهد و لبه‌های فولادی نه (توجه کنید که به‌دلیل ترک‌های لبهٔ فولادی، لبه‌ها هنوز مقداری هایلایت specular نشان می‌دهند، هرچند با شدت کمتر): [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/2.lighting/4.3.lighting_maps_exercise2/lighting_maps_exercise2.cpp).
- سعی کنید از diffuse texture یک specular map بسازید که به‌جای سیاه‌وسفید از رنگ‌های واقعی استفاده کند و ببینید نتیجه چندان واقع‌گرایانه به نظر نمی‌رسد. اگر خودتان نمی‌توانید یکی بسازید می‌توانید از این [specular map رنگی](https://learnopengl.com/img/lighting/lighting_maps_specular_color.png) استفاده کنید: [نتیجه](https://learnopengl.com/img/lighting/lighting_maps_exercise3.png).
- همچنین چیزی به نام **emission map** اضافه کنید، که texture‌ای است که مقادیر emission را به‌ازای هر fragment ذخیره می‌کند. مقادیر emission رنگ‌هایی هستند که یک شیء ممکن است *ساطع* کند، انگار خودش منبع نوری دارد؛ به این ترتیب یک شیء صرف‌نظر از شرایط نوری می‌تواند بدرخشد. emission mapها اغلب همان چیزی هستند که وقتی اشیا در یک بازی می‌درخشند می‌بینید (مثل [چشم‌های یک ربات](https://learnopengl.com/img/lighting/lighting_maps_eyes_robot.jpg) یا [نوارهای نور روی یک container](https://learnopengl.com/img/lighting/lighting_maps_strips_container.png)). texture [زیر](https://learnopengl.com/img/textures/matrix.jpg) (از creativesam) را به‌عنوان emission map روی container اضافه کنید، طوری که انگار حروف نور ساطع می‌کنند: [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/2.lighting/4.4.lighting_maps_exercise4/lighting_maps_exercise4.cpp)؛ [نتیجه](https://learnopengl.com/img/lighting/lighting_maps_exercise4.png).
