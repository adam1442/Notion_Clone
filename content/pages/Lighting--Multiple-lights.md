---
id: Lighting/Multiple-lights
title: Multiple lights
titleFa: چند نور (Multiple lights)
---

در فصل‌های قبل چیزهای زیادی درباره نورپردازی در <bdi>OpenGL</bdi> یاد گرفتیم. با <bdi>Phong shading</bdi>، <bdi>material</bdi>ها، lighting mapها و انواع مختلف <bdi>light caster</bdi> آشنا شدیم. در این فصل می‌خواهیم همهٔ دانشی را که تا اینجا به دست آورده‌ایم با هم ترکیب کنیم و صحنه‌ای کاملاً نورپردازی‌شده با ۶ منبع نور فعال بسازیم. یک نور شبیه خورشید را به‌صورت یک منبع نور جهت‌دار (<bdi>directional light</bdi>) شبیه‌سازی می‌کنیم، ۴ <bdi>point light</bdi> در سراسر صحنه پخش می‌کنیم و یک چراغ‌قوه (<bdi>flashlight</bdi>) هم اضافه خواهیم کرد.

برای استفاده از بیش از یک منبع نور در صحنه، می‌خواهیم محاسبات نورپردازی را داخل **توابع (functions)** در <bdi>GLSL</bdi> کپسوله کنیم. دلیلش این است که وقتی محاسبات نورپردازی را برای چند نوع نور انجام می‌دهیم و هر نوع محاسبات متفاوتی لازم دارد، کد خیلی سریع شلوغ و بدریخت می‌شود. اگر همهٔ این محاسبات را فقط در تابع `main` انجام بدهیم، کد خیلی زود فهمیدنش سخت می‌شود.

توابع در <bdi>GLSL</bdi> درست مثل توابع زبان C هستند. یک نام تابع داریم، یک نوع بازگشتی، و اگر تابع پیش از تابع main تعریف نشده باشد، باید در بالای فایل کد یک prototype برایش اعلام کنیم. برای هر نوع نور یک تابع جداگانه می‌سازیم: برای نورهای جهت‌دار، نورهای نقطه‌ای و spotlightها.

وقتی در یک صحنه از چند نور استفاده می‌کنیم، رویکرد معمولاً این است: یک بردار رنگ واحد داریم که رنگ خروجی fragment را نشان می‌دهد. برای هر نور، سهمِ آن نور در fragment به این بردار رنگ خروجی اضافه می‌شود. بنابراین هر نور در صحنه اثر مستقل خودش را محاسبه می‌کند و آن را به رنگ نهایی اضافه می‌کند. یک ساختار کلی چیزی شبیه این است:

```glsl
out vec4 FragColor;
  
void main()
{
  // define an output color value
  vec3 output = vec3(0.0);
  // add the directional light's contribution to the output
  output += someFunctionToCalculateDirectionalLight();
  // do the same for all point lights
  for(int i = 0; i < nr_of_point_lights; i++)
  	output += someFunctionToCalculatePointLight();
  // and add others lights as well (like spotlights)
  output += someFunctionToCalculateSpotLight();
  
  FragColor = vec4(output, 1.0);
}
```

کد واقعی احتمالاً در هر پیاده‌سازی فرق می‌کند، اما ساختار کلی همان می‌ماند. چند تابع تعریف می‌کنیم که اثر هر منبع نور را محاسبه می‌کنند و رنگ حاصل را به یک بردار رنگ خروجی اضافه می‌کنند. برای مثال، اگر دو منبع نور نزدیک fragment باشند، سهم ترکیبی‌شان باعث می‌شود fragment روشن‌تر از حالتی دیده شود که فقط یک منبع نور آن را روشن می‌کند.

## نور جهت‌دار (Directional light)

می‌خواهیم در fragment shader تابعی تعریف کنیم که سهم یک نور جهت‌دار را بر fragment مربوطه محاسبه می‌کند: تابعی که چند پارامتر می‌گیرد و رنگ نورپردازی جهت‌دار محاسبه‌شده را برمی‌گرداند.

ابتدا باید متغیرهایی را تعیین کنیم که حداقل برای یک منبع نور جهت‌دار لازم داریم. می‌توانیم این متغیرها را در یک struct به نام `DirLight` نگه داریم و آن را به‌صورت <bdi>uniform</bdi> تعریف کنیم. متغیرهای این struct باید از فصل [قبل](https://learnopengl.com/Lighting/Light-casters) آشنا باشند:

```glsl
struct DirLight {
    vec3 direction;
  
    vec3 ambient;
    vec3 diffuse;
    vec3 specular;
};  
uniform DirLight dirLight;
```

سپس می‌توانیم uniform با نام `dirLight` را به تابعی با prototype زیر بدهیم:

```glsl
vec3 CalcDirLight(DirLight light, vec3 normal, vec3 viewDir);
```

:::note
درست مثل C و C++، وقتی می‌خواهیم تابعی را صدا بزنیم (در اینجا داخل تابع `main`)، تابع باید جایی قبل از شمارهٔ خطِ فراخواننده تعریف شده باشد. در اینجا ترجیح می‌دهیم توابع را زیر تابع `main` تعریف کنیم، پس این شرط برقرار نیست. بنابراین prototype توابع را جایی بالاتر از تابع `main` اعلام می‌کنیم، دقیقاً همان‌طور که در C انجام می‌دهیم.
:::

می‌بینید که این تابع به یک struct از نوع `DirLight` و دو بردار دیگر برای محاسباتش نیاز دارد. اگر فصل قبل را با موفقیت پشت سر گذاشته باشید، محتوای این تابع نباید غافلگیرتان کند:

```glsl
vec3 CalcDirLight(DirLight light, vec3 normal, vec3 viewDir)
{
    vec3 lightDir = normalize(-light.direction);
    // diffuse shading
    float diff = max(dot(normal, lightDir), 0.0);
    // specular shading
    vec3 reflectDir = reflect(-lightDir, normal);
    float spec = pow(max(dot(viewDir, reflectDir), 0.0), material.shininess);
    // combine results
    vec3 ambient  = light.ambient  * vec3(texture(material.diffuse, TexCoords));
    vec3 diffuse  = light.diffuse  * diff * vec3(texture(material.diffuse, TexCoords));
    vec3 specular = light.specular * spec * vec3(texture(material.specular, TexCoords));
    return (ambient + diffuse + specular);
}
```

در اصل کد فصل قبل را کپی کردیم و از بردارهایی که به‌عنوان آرگومان تابع داده شده‌اند برای محاسبهٔ بردار سهم نور جهت‌دار استفاده کردیم. سهم‌های حاصل از <bdi>ambient</bdi>، <bdi>diffuse</bdi> و <bdi>specular</bdi> سپس به‌صورت یک بردار رنگ واحد برگردانده می‌شوند.

## نور نقطه‌ای (Point light)

مشابه نورهای جهت‌دار، می‌خواهیم تابعی هم تعریف کنیم که سهم یک نور نقطه‌ای را بر fragment داده‌شده، همراه با attenuation آن، محاسبه کند. درست مثل نورهای جهت‌دار، می‌خواهیم structی تعریف کنیم که همهٔ متغیرهای لازم برای یک نور نقطه‌ای را مشخص می‌کند:

```glsl
struct PointLight {    
    vec3 position;
    
    float constant;
    float linear;
    float quadratic;  

    vec3 ambient;
    vec3 diffuse;
    vec3 specular;
};  
#define NR_POINT_LIGHTS 4  
uniform PointLight pointLights[NR_POINT_LIGHTS];
```

همان‌طور که می‌بینید، از یک دستور پیش‌پردازنده (pre-processor directive) در <bdi>GLSL</bdi> استفاده کردیم تا تعداد نورهای نقطه‌ای مدنظرمان در صحنه را تعریف کنیم. سپس از این ثابت `NR_POINT_LIGHTS` برای ساختن آرایه‌ای از structهای `PointLight` استفاده می‌کنیم. آرایه‌ها در <bdi>GLSL</bdi> درست مثل آرایه‌های C هستند و با دو کروشه ساخته می‌شوند. فعلاً ۴ struct از نوع `PointLight` داریم که باید با داده پر شوند.

prototype تابع نور نقطه‌ای به این صورت است:

```glsl
vec3 CalcPointLight(PointLight light, vec3 normal, vec3 fragPos, vec3 viewDir);
```

این تابع همهٔ داده‌های لازمش را به‌صورت آرگومان می‌گیرد و یک `vec3` برمی‌گرداند که نشان‌دهندهٔ سهم رنگیِ این نور نقطه‌ای خاص بر fragment است. باز هم با کمی copy-paste هوشمندانه به تابع زیر می‌رسیم:

```glsl
vec3 CalcPointLight(PointLight light, vec3 normal, vec3 fragPos, vec3 viewDir)
{
    vec3 lightDir = normalize(light.position - fragPos);
    // diffuse shading
    float diff = max(dot(normal, lightDir), 0.0);
    // specular shading
    vec3 reflectDir = reflect(-lightDir, normal);
    float spec = pow(max(dot(viewDir, reflectDir), 0.0), material.shininess);
    // attenuation
    float distance    = length(light.position - fragPos);
    float attenuation = 1.0 / (light.constant + light.linear * distance + 
  			     light.quadratic * (distance * distance));    
    // combine results
    vec3 ambient  = light.ambient  * vec3(texture(material.diffuse, TexCoords));
    vec3 diffuse  = light.diffuse  * diff * vec3(texture(material.diffuse, TexCoords));
    vec3 specular = light.specular * spec * vec3(texture(material.specular, TexCoords));
    ambient  *= attenuation;
    diffuse  *= attenuation;
    specular *= attenuation;
    return (ambient + diffuse + specular);
}
```

جدا کردن این منطق در یک تابع این مزیت را دارد که می‌توانیم نورپردازی چند نور نقطه‌ای را بدون نیاز به کد تکراری به‌راحتی محاسبه کنیم. در تابع `main` فقط یک حلقه می‌سازیم که روی آرایهٔ نورهای نقطه‌ای پیمایش می‌کند و برای هر نور نقطه‌ای `CalcPointLight` را صدا می‌زند.

## کنار هم گذاشتن همه‌چیز (Putting it all together)

حالا که هم برای نورهای جهت‌دار و هم برای نورهای نقطه‌ای یک تابع تعریف کرده‌ایم، می‌توانیم همه را در تابع `main` کنار هم بگذاریم.

```glsl
void main()
{
    // properties
    vec3 norm = normalize(Normal);
    vec3 viewDir = normalize(viewPos - FragPos);

    // phase 1: Directional lighting
    vec3 result = CalcDirLight(dirLight, norm, viewDir);
    // phase 2: Point lights
    for(int i = 0; i < NR_POINT_LIGHTS; i++)
        result += CalcPointLight(pointLights[i], norm, FragPos, viewDir);    
    // phase 3: Spot light
    //result += CalcSpotLight(spotLight, norm, FragPos, viewDir);    
    
    FragColor = vec4(result, 1.0);
}
```

هر نوع نور سهم خودش را به رنگ خروجی حاصل اضافه می‌کند تا همهٔ منابع نور پردازش شوند. رنگ حاصل شامل اثر رنگیِ ترکیبی همهٔ منابع نور صحنه است. تابع `CalcSpotLight` را به‌عنوان تمرین به خواننده واگذار می‌کنیم.

:::note
در این رویکرد، در توابع مربوط به انواع نور، محاسبات تکراری زیادی پخش شده است (مثلاً محاسبهٔ بردار reflect، جمله‌های diffuse و specular، و نمونه‌برداری از textureهای material)، پس جا برای بهینه‌سازی وجود دارد.
:::

مقداردهی uniformهای struct مربوط به نور جهت‌دار نباید چندان ناآشنا باشد، اما شاید برایتان سؤال باشد که مقادیر uniform نورهای نقطه‌ای را چطور تنظیم کنیم، چون uniform نورهای نقطه‌ای در واقع آرایه‌ای از structهای `PointLight` است. این موضوعی است که قبلاً درباره‌اش صحبت نکرده‌ایم.

خوشبختانه چندان پیچیده نیست. تنظیم مقادیر uniform یک آرایه از structها دقیقاً مثل تنظیم uniformهای یک struct منفرد کار می‌کند، با این تفاوت که این بار هنگام پرس‌وجوی location مربوط به uniform باید index مناسب را هم مشخص کنیم:

```csharp
_lightingShader.SetFloat("pointLights[0].constant", 1.0f);
```

در اینجا struct اول آرایهٔ `pointLights` را index می‌کنیم و در پشت صحنه location متغیر `constant` آن را می‌گیریم و مقدارش را `1.0` قرار می‌دهیم.

یادمان نرود که برای هر کدام از ۴ نور نقطه‌ای هم باید یک بردار موقعیت تعریف کنیم؛ پس آن‌ها را کمی در صحنه پخش می‌کنیم. آرایهٔ دیگری از `Vector3` تعریف می‌کنیم که موقعیت نورهای نقطه‌ای را نگه می‌دارد:

```csharp
private readonly Vector3[] _pointLightPositions =
[
    new( 0.7f,  0.2f,   2.0f),
    new( 2.3f, -3.3f,  -4.0f),
    new(-4.0f,  2.0f, -12.0f),
    new( 0.0f,  0.0f,  -3.0f),
];
```

سپس struct متناظر `PointLight` را از آرایهٔ `pointLights` index می‌کنیم و ویژگی `position` آن را برابر یکی از موقعیت‌هایی که همین حالا تعریف کردیم قرار می‌دهیم. همچنین حتماً حالا ۴ مکعب نور (light cube) رسم کنید، نه فقط ۱ مکعب. کافی است برای هر شیء نور یک model matrix متفاوت بسازید، درست مثل کاری که برای containerها کردیم.

اگر از یک چراغ‌قوه هم استفاده کنید، نتیجهٔ ترکیب همهٔ نورها چیزی شبیه این می‌شود:

![ترکیب همهٔ نورها: خورشید، چهار نور نقطه‌ای و چراغ‌قوه](assets/lighting/multiple_lights_combined.png "نور جهت‌دار + ۴ نور نقطه‌ای + چراغ‌قوه")

همان‌طور که می‌بینید، به نظر می‌رسد نوعی نور سراسری (مثل خورشید) جایی در آسمان وجود دارد، ۴ نور در سراسر صحنه پخش شده‌اند و یک چراغ‌قوه از دید بازیکن دیده می‌شود. خیلی قشنگ شد، مگر نه؟

کد منبع کامل برنامهٔ نهایی را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/2.lighting/6.multiple_lights/multiple_lights.cpp) پیدا کنید.

تصویر بالا همهٔ منابع نور را با ویژگی‌های پیش‌فرض نور که در فصل‌های قبل استفاده کردیم نشان می‌دهد، اما اگر با این مقادیر بازی کنید می‌توانید نتایج بسیار جالبی بگیرید. هنرمندان و طراحان محیط (level designer) معمولاً همهٔ این متغیرهای نورپردازی را در یک editor بزرگ تنظیم می‌کنند تا مطمئن شوند نورپردازی با محیط هماهنگ است. حتی با همین محیط ساده می‌توانید فقط با دستکاری ویژگی‌های نورها جلوه‌های بصری بسیار جالبی بسازید:

![چند فضای (atmosphere) متفاوت با دستکاری ویژگی‌های نور](assets/lighting/multiple_lights_atmospheres.png "اتمسفرهای مختلف با تغییر پارامترهای نورپردازی")

ما رنگ clear را هم تغییر دادیم تا بهتر با نورپردازی هماهنگ شود. می‌بینید که فقط با تنظیم چند پارامتر نورپردازی می‌توان اتمسفرهای کاملاً متفاوتی ساخت.

تا اینجا باید درک خوبی از نورپردازی در <bdi>OpenGL</bdi> داشته باشید. با دانشی که تاکنون به دست آورده‌ایم، می‌توانیم محیط‌ها و اتمسفرهای جالب و غنی از نظر بصری بسازیم. با مقادیر مختلف بازی کنید و اتمسفرهای خودتان را بسازید.

:::translator-note
نمونهٔ کامل C# این فصل در `samples/18-multiple-lights` است و مثل صفحهٔ اصلی همهٔ ۶ نور را دارد: نور جهت‌دار، ۴ نور نقطه‌ای، و چراغ‌قوه‌ای که به دوربین چسبیده است. چند نکته دربارهٔ تفاوت‌ها با متن بالا:

- متن اصلی `CalcSpotLight` را تمرین می‌داند و در `main` کامنتش کرده است. در نمونهٔ C# این تابع پیاده‌سازی شده تا چراغ‌قوه دیده شود؛ همان spotlight نرم‌لبهٔ فصل قبل (`cutOff` = ‎12.5°، `outerCutOff` = ‎15°) با attenuation است، یعنی `intensity` و `attenuation` هر دو در سه جملهٔ ambient/diffuse/specular ضرب می‌شوند. این تابع جزو متن این صفحه نیست و همان تمرین است.
- uniform آرایه‌ای از structها یک‌جا به OpenGL داده نمی‌شود؛ هر عضو جداگانه با نام `pointLights[i].member` ست می‌شود. در نمونه، تابع کمکی `SetPointLight(int, Vector3)` نام را با string interpolation می‌سازد (`$"pointLights[{i}].constant"`).
- نورها و ماتریس‌ها مثل قبل هر بار در `Render` ست می‌شوند؛ ترتیب ماتریس‌ها در C# برای مکعب نور `Matrix4.CreateScale(0.2f) * Matrix4.CreateTranslation(position)` است (ابتدا scale، سپس translate، چون OpenTK از بردار سطری استفاده می‌کند و `transpose: false` است).
- مکعب‌های نور از همان VBO مکعب container استفاده می‌کنند و VAO جداگانه با فقط attribute موقعیت دارند. چون ورودی و زمان از WPF می‌آیند، کنترل دوربین مثل نمونهٔ ۱۲ تا ۱۷ است (کلیک: capture، `Esc`: رها کردن).
- این نمونه روی ماشین ما کامپایل یا اجرا نشده است (SDK دات‌نت در محیط نوشتن در دسترس نبود)؛ آن را روی ویندوز با .NET 11 بسازید.
:::

:::tabs
```csharp include=samples/18-multiple-lights/MainWindow.xaml.cs title="18-multiple-lights / MainWindow.xaml.cs"
```

```glsl include=samples/18-multiple-lights/shaders/multiple_lights.vs title="shaders/multiple_lights.vs"
```

```glsl include=samples/18-multiple-lights/shaders/multiple_lights.fs title="shaders/multiple_lights.fs"
```

```glsl include=samples/18-multiple-lights/shaders/light_cube.vs title="shaders/light_cube.vs"
```

```glsl include=samples/18-multiple-lights/shaders/light_cube.fs title="shaders/light_cube.fs"
```
:::

## تمرین‌ها (Exercises)

- آیا می‌توانید اتمسفرهای مختلف تصویر آخر را (تقریباً) با تنظیم مقادیر ویژگی‌های نور بازسازی کنید؟ [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/2.lighting/6.multiple_lights_exercise1/multiple_lights_exercise1.cpp).
