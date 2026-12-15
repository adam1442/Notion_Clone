---
id: Lighting/Materials
title: Materials
titleFa: مواد (متریال‌ها)
---

در دنیای واقعی هر شیء واکنش متفاوتی به نور دارد. برای مثال، اشیای فولادی اغلب براق‌تر از یک گلدان سفالی هستند و یک جعبهٔ چوبی مثل یک جعبهٔ فولادی به نور واکنش نشان نمی‌دهد. بعضی اشیا نور را بدون پراکندگی چندانی بازتاب می‌کنند که نتیجه‌اش هایلایت‌های specular کوچک است و بعضی دیگر نور را زیاد پراکنده می‌کنند و به هایلایت شعاع بزرگ‌تری می‌دهند. اگر بخواهیم چند نوع شیء را در <bdi>OpenGL</bdi> شبیه‌سازی کنیم، باید ویژگی‌های <bdi>material</bdi> (ماده) مخصوص هر سطح را تعریف کنیم.

در فصل قبل یک رنگ شیء و یک رنگ نور تعریف کردیم تا خروجی بصری شیء را تعیین کنیم، همراه با مؤلفه‌های شدت ambient و specular. هنگام توصیف یک سطح می‌توانیم برای هر یک از ۳ مؤلفهٔ نورپردازی یک رنگ material تعریف کنیم: نورپردازی ambient، diffuse و specular. با تعیین یک رنگ برای هر مؤلفه، کنترل دقیقی بر خروجی رنگی سطح داریم. حالا یک مؤلفهٔ shininess به این ۳ رنگ اضافه کنید و همهٔ ویژگی‌های material را که لازم داریم در اختیار داریم:

```glsl
#version 330 core
struct Material {
    vec3 ambient;
    vec3 diffuse;
    vec3 specular;
    float shininess;
}; 
  
uniform Material material;
```

در fragment shader یک `struct` می‌سازیم تا ویژگی‌های material سطح را در آن ذخیره کنیم. می‌توانیم آن‌ها را به‌صورت مقادیر uniform جداگانه هم ذخیره کنیم، اما ذخیره‌شان به‌صورت struct منظم‌تر است. ابتدا چیدمان struct را تعریف می‌کنیم و سپس فقط یک متغیر uniform با struct تازه‌ساخته‌شده به‌عنوان نوعش اعلام می‌کنیم.

همان‌طور که می‌بینید، برای هر مؤلفهٔ نورپردازی Phong یک <bdi>vector</bdi> رنگ تعریف می‌کنیم. <bdi>vector</bdi> material با نام `ambient` تعریف می‌کند سطح تحت نورپردازی ambient چه رنگی را بازتاب می‌کند؛ این معمولاً همان رنگ سطح است. <bdi>vector</bdi> material با نام `diffuse` رنگ سطح را تحت نورپردازی diffuse تعریف می‌کند. رنگ diffuse (درست مثل نورپردازی ambient) روی رنگ موردنظر سطح تنظیم می‌شود. <bdi>vector</bdi> material با نام `specular` رنگ هایلایت specular روی سطح را تعیین می‌کند (یا حتی ممکن است رنگ مخصوص آن سطح را بازتاب کند). در نهایت `shininess` بر پراکندگی/شعاع هایلایت specular اثر می‌گذارد.

با این ۴ مؤلفه که material یک شیء را تعریف می‌کنند می‌توانیم بسیاری از material‌های دنیای واقعی را شبیه‌سازی کنیم. جدولی که در [devernay.free.fr](http://devernay.free.fr/cours/opengl/materials.html) وجود دارد فهرستی از ویژگی‌های material را نشان می‌دهد که materialهای واقعی موجود در دنیای بیرون را شبیه‌سازی می‌کنند. تصویر زیر تأثیر چند مورد از این مقادیر دنیای واقعی را روی مکعب ما نشان می‌دهد:

![اثر materialهای واقعی مختلف روی مکعب](assets/lighting/materials_real_world.png "شبیه‌سازی materialهای دنیای واقعی روی مکعب")

همان‌طور که می‌بینید، با تعیین درست ویژگی‌های material یک سطح، به نظر می‌رسد درکی که از شیء داریم تغییر می‌کند. اثرها به‌وضوح قابل‌توجه‌اند، اما برای نتایج واقع‌گرایانه‌تر باید مکعب را با چیزی پیچیده‌تر جایگزین کنیم. در فصل‌های [Model Loading](https://learnopengl.com/Model-Loading/Assimp) دربارهٔ شکل‌های پیچیده‌تر صحبت می‌کنیم.

پیداکردن تنظیمات material مناسب برای یک شیء کاری دشوار است که بیشتر به آزمایش و تجربهٔ فراوان نیاز دارد. اینکه کیفیت بصری یک شیء با یک material نامناسب کاملاً خراب شود چندان هم نادر نیست.

بیایید سعی کنیم چنین سیستم materialای را در shaderها پیاده‌سازی کنیم.

## تنظیم Materialها (Setting materials)

یک struct مربوط به material از نوع uniform را در fragment shader ساختیم، پس در ادامه می‌خواهیم محاسبات نورپردازی را تغییر بدهیم تا با ویژگی‌های جدید material سازگار شود. چون همهٔ متغیرهای material در یک struct ذخیره شده‌اند، می‌توانیم از طریق uniform با نام `material` به آن‌ها دسترسی پیدا کنیم:

```glsl
void main()
{    
    // ambient
    vec3 ambient = lightColor * material.ambient;
  	
    // diffuse 
    vec3 norm = normalize(Normal);
    vec3 lightDir = normalize(lightPos - FragPos);
    float diff = max(dot(norm, lightDir), 0.0);
    vec3 diffuse = lightColor * (diff * material.diffuse);
    
    // specular
    vec3 viewDir = normalize(viewPos - FragPos);
    vec3 reflectDir = reflect(-lightDir, norm);  
    float spec = pow(max(dot(viewDir, reflectDir), 0.0), material.shininess);
    vec3 specular = lightColor * (spec * material.specular);  
        
    vec3 result = ambient + diffuse + specular;
    FragColor = vec4(result, 1.0);
}
```

همان‌طور که می‌بینید اکنون به همهٔ ویژگی‌های struct مربوط به material در هر جا که لازم داریم دسترسی داریم و این بار رنگ خروجی حاصل را با کمک رنگ‌های material محاسبه می‌کنیم. هر یک از attributeهای material شیء در مؤلفهٔ نورپردازی متناظرش ضرب می‌شود.

می‌توانیم material شیء را در برنامه با تنظیم uniformهای مناسب تعیین کنیم. با این حال یک struct در GLSL هنگام تنظیم uniformها از هیچ نظر خاص نیست؛ یک struct فقط در واقع مثل namespace برای متغیرهای uniform عمل می‌کند. اگر بخواهیم struct را پر کنیم باید uniformهای جداگانه را تنظیم کنیم، اما با پیشوند نام struct:

```csharp
_lightingShader.SetVector3("material.ambient", 1.0f, 0.5f, 0.31f);
_lightingShader.SetVector3("material.diffuse", 1.0f, 0.5f, 0.31f);
_lightingShader.SetVector3("material.specular", 0.5f, 0.5f, 0.5f);
_lightingShader.SetFloat("material.shininess", 32.0f);
```

مؤلفه‌های ambient و diffuse را روی رنگی که می‌خواهیم شیء داشته باشد تنظیم می‌کنیم و مؤلفهٔ specular شیء را روی یک رنگ با روشنایی متوسط می‌گذاریم؛ نمی‌خواهیم مؤلفهٔ specular خیلی قوی باشد. همچنین shininess را روی `32` نگه می‌داریم.

اکنون می‌توانیم به‌آسانی material شیء را از برنامه تحت تأثیر قرار بدهیم. اجرای برنامه چیزی شبیه این به شما می‌دهد:

![مکعب با material اولیه: بیش از حد روشن](assets/lighting/materials_with_material.png "نتیجهٔ اولیه با struct مربوط به material")

اما واقعاً درست به نظر نمی‌رسد، نه؟

### ویژگی‌های نور (Light properties)

شیء بیش از حد روشن است. دلیل بیش‌ازحد روشن‌بودن شیء این است که رنگ‌های ambient، diffuse و specular با تمام قدرت از هر منبع نوری بازتاب می‌شوند. منابع نور هم برای مؤلفه‌های ambient، diffuse و specular خود شدت‌های متفاوتی دارند. در فصل قبل این مسئله را با تغییر شدت‌های ambient و specular با یک مقدار strength حل کردیم. می‌خواهیم کاری مشابه انجام بدهیم، اما این بار با تعیین <bdi>vector</bdi>های شدت برای هر یک از مؤلفه‌های نورپردازی. اگر `lightColor` را به‌صورت `vec3(1.0)` تجسم کنیم کد این شکلی می‌شود:

```glsl
vec3 ambient  = vec3(1.0) * material.ambient;
vec3 diffuse  = vec3(1.0) * (diff * material.diffuse);
vec3 specular = vec3(1.0) * (spec * material.specular);
```

پس هر ویژگی material شیء با شدت کامل برای هر مؤلفهٔ نور برگردانده می‌شود. این مقادیر `vec3(1.0)` را هم می‌توان به‌طور جداگانه برای هر منبع نور تحت تأثیر قرار داد و این معمولاً همان چیزی است که می‌خواهیم. در حال حاضر مؤلفهٔ ambient شیء کاملاً بر رنگ مکعب اثر می‌گذارد. مؤلفهٔ ambient واقعاً نباید چنین تأثیر بزرگی بر رنگ نهایی داشته باشد، پس می‌توانیم رنگ ambient را با تنظیم شدت ambient نور روی مقدار کمتر محدود کنیم:

```glsl
vec3 ambient = vec3(0.1) * material.ambient;
```

می‌توانیم شدت diffuse و specular منبع نور را هم به همین روش تحت تأثیر قرار بدهیم. این بسیار شبیه کاری است که در فصل [قبل](https://learnopengl.com/Lighting/Basic-Lighting) کردیم؛ می‌توان گفت پیش‌تر چند ویژگی نور ساخته بودیم تا هر مؤلفهٔ نورپردازی را جداگانه تحت تأثیر قرار بدهیم. می‌خواهیم برای ویژگی‌های نور چیزی شبیه struct مربوط به material بسازیم:

```glsl
struct Light {
    vec3 position;
  
    vec3 ambient;
    vec3 diffuse;
    vec3 specular;
};

uniform Light light;
```

یک منبع نور برای مؤلفه‌های `ambient`، `diffuse` و `specular` خود شدت متفاوتی دارد. نور ambient معمولاً روی شدت کم تنظیم می‌شود، چون نمی‌خواهیم رنگ ambient بیش از حد غالب باشد. مؤلفهٔ diffuse یک منبع نور معمولاً دقیقاً روی رنگی تنظیم می‌شود که می‌خواهیم نور داشته باشد؛ اغلب یک رنگ سفید روشن. مؤلفهٔ specular معمولاً روی `vec3(1.0)` نگه داشته می‌شود و با شدت کامل می‌تابد. توجه کنید که بردار موقعیت نور را هم به struct اضافه کرده‌ایم.

درست مثل uniform مربوط به material باید fragment shader را به‌روز کنیم:

```glsl
vec3 ambient  = light.ambient * material.ambient;
vec3 diffuse  = light.diffuse * (diff * material.diffuse);
vec3 specular = light.specular * (spec * material.specular);
```

سپس می‌خواهیم شدت‌های نور را در برنامه تنظیم کنیم:

```csharp
_lightingShader.SetVector3("light.ambient", 0.2f, 0.2f, 0.2f);
_lightingShader.SetVector3("light.diffuse", 0.5f, 0.5f, 0.5f); // darken diffuse light a bit
_lightingShader.SetVector3("light.specular", 1.0f, 1.0f, 1.0f);
```

:::translator-note
چون موقعیت نور اکنون عضو struct است (`light.position`)، در shader از `light.position` به‌جای `lightPos` استفاده می‌کنیم و در C# هم `SetVector3("light.position", _lightPos)` را صدا می‌زنیم؛ در نمونهٔ کامل این کار انجام شده است.
:::

حالا که چگونگی تأثیر نور بر material شیء را مدوله کرده‌ایم، خروجی بصری‌ای می‌گیریم که بسیار شبیه خروجی فصل قبل است. اما این بار کنترل کامل بر نورپردازی و material شیء داریم:

![مکعب با ویژگی‌های نور و material تنظیم‌شده](assets/lighting/materials_light.png "نتیجه با struct مربوط به light")

تغییر جنبه‌های بصری اشیا اکنون نسبتاً آسان است. بیایید کمی جذاب‌ترش کنیم!

### رنگ‌های مختلف نور (Different light colors)

تا اینجا از رنگ‌های نور فقط برای تغییر شدت مؤلفه‌های جداگانه استفاده کردیم، با انتخاب رنگ‌هایی از سفید تا خاکستری تا سیاه، بدون اینکه رنگ‌های واقعی شیء (فقط شدتش) را تحت تأثیر قرار بدهیم. چون اکنون به‌راحتی به ویژگی‌های نور دسترسی داریم، می‌توانیم رنگ‌های آن‌ها را در طول زمان تغییر بدهیم تا جلوه‌های واقعاً جالبی به دست بیاوریم. چون همه‌چیز از قبل در fragment shader آماده است، تغییر رنگ‌های نور آسان است و بلافاصله جلوه‌های بامزه‌ای می‌سازد:

:::video assets/lighting/materials.mp4
![تغییر رنگ نور در طول زمان و اثر آن بر رنگ مکعب](assets/lighting/materials_light_colors.png "رنگ‌های مختلف نور")
:::

همان‌طور که می‌بینید، رنگ نور متفاوت خروجی رنگی شیء را به‌شدت تحت تأثیر قرار می‌دهد. چون رنگ نور مستقیماً بر رنگ‌هایی که شیء می‌تواند بازتاب کند اثر می‌گذارد (همان‌طور که شاید از فصل [Colors](https://learnopengl.com/Lighting/Colors) به یاد داشته باشید)، تأثیر چشمگیری بر خروجی بصری دارد.

می‌توانیم رنگ‌های نور را به‌آسانی در طول زمان تغییر بدهیم، با تغییر رنگ‌های ambient و diffuse نور از طریق `sin` و `glfwGetTime`:

```csharp
float time = (float)_elapsed.TotalSeconds; // the GLFW timer is replaced by time accumulated from Render's delta
Vector3 lightColor = new(MathF.Sin(time * 2.0f), MathF.Sin(time * 0.7f), MathF.Sin(time * 1.3f));

Vector3 diffuseColor = lightColor * new Vector3(0.5f);
Vector3 ambientColor = diffuseColor * new Vector3(0.2f);

_lightingShader.SetVector3("light.ambient", ambientColor);
_lightingShader.SetVector3("light.diffuse", diffuseColor);
```

:::translator-note
در WPF تابع `glfwGetTime` وجود ندارد. در این نمونه `_elapsed` در ابتدای هر `Render` با `TimeSpan delta` که `GLWpfControl` می‌دهد جمع می‌شود و `_elapsed.TotalSeconds` معادل `glfwGetTime()` است. ضرب `Vector3 * Vector3` در OpenTK مؤلفه‌به‌مؤلفه است (در مستندات XML بستهٔ OpenTK.Mathematics 4.9.4 وجود عملگر بررسی شد).
:::

با مقادیر مختلف نورپردازی و material آزمایش کنید و ببینید چگونه بر خروجی بصری اثر می‌گذارند. می‌توانید کد منبع برنامه را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/2.lighting/3.1.materials/materials.cpp) پیدا کنید.

:::translator-note
نمونهٔ کامل C# این فصل در `samples/15-materials` است. بقیهٔ ساختار (دوربین، ورودی WPF، viewport از `FrameBufferWidth/Height` و ارسال ماتریس‌ها با `transpose: false`) مثل فصل قبل است و هنوز به framebuffer شمارهٔ صفر وابسته نیستیم.
:::

:::tabs
```csharp include=samples/15-materials/MainWindow.xaml.cs title="15-materials / MainWindow.xaml.cs"
```

```glsl include=samples/15-materials/shaders/materials.vs title="shaders/materials.vs"
```

```glsl include=samples/15-materials/shaders/materials.fs title="shaders/materials.fs"
```

```glsl include=samples/15-materials/shaders/light_cube.vs title="shaders/light_cube.vs"
```

```glsl include=samples/15-materials/shaders/light_cube.fs title="shaders/light_cube.fs"
```
:::

## تمرین‌ها (Exercises)

- می‌توانید کاری کنید که تغییر رنگ نور، رنگ مکعب شیء نور را هم تغییر بدهد؟
- می‌توانید با تعریف materialهای مربوط، برخی از اشیای دنیای واقعی را همان‌طور که ابتدای این فصل دیدیم شبیه‌سازی کنید؟ توجه کنید که مقادیر ambient در [جدول](http://devernay.free.fr/cours/opengl/materials.html) با مقادیر diffuse یکی نیستند؛ آن‌ها شدت نور را در نظر نگرفته‌اند. برای تنظیم درست مقادیرشان باید همهٔ شدت‌های نور را روی `vec3(1.0)` بگذارید تا همان خروجی را بگیرید: [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/2.lighting/3.2.materials_exercise1/materials_exercise1.cpp) برای container پلاستیک فیروزه‌ای (cyan).
