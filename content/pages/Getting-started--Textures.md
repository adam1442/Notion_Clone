---
id: Getting-started/Textures
title: Textures
titleFa: Textureها
---

یاد گرفتیم که برای افزودن جزئیات بیشتر به اشیای خود می‌توانیم از رنگ برای هر <bdi>vertex</bdi> استفاده کنیم تا تصاویر جالبی بسازیم. اما برای رسیدن به مقدار مناسبی از واقع‌گرایی باید <bdi>vertex</bdi>های زیادی داشته باشیم تا بتوانیم رنگ‌های زیادی مشخص کنیم. این کار سربار اضافی قابل‌توجهی دارد، چون هر مدل به <bdi>vertex</bdi>های بسیار بیشتری و برای هر <bdi>vertex</bdi> یک <bdi>attribute</bdi> رنگ هم نیاز دارد.

آنچه هنرمندان و برنامه‌نویسان عموماً ترجیح می‌دهند استفاده از یک **texture** است. <bdi>texture</bdi> یک تصویر دوبعدی است (حتی <bdi>texture</bdi>های یک‌بعدی و سه‌بعدی هم وجود دارند) که برای افزودن جزئیات به یک شیء به کار می‌رود؛ <bdi>texture</bdi> را مثل یک تکه کاغذ در نظر بگیرید که تصویر زیبایی از (مثلاً) آجر روی آن چاپ شده و مرتب دور خانهٔ سه‌بعدی شما تا شده است، طوری که به نظر برسد خانهٔ شما نمای سنگی دارد. از آنجا که می‌توانیم جزئیات زیادی را در یک تصویر واحد جا بدهیم، می‌توانیم بدون مشخص کردن <bdi>vertex</bdi>های اضافی این توهم را ایجاد کنیم که شیء بسیار پرجزئیات است.

:::note
علاوه بر تصاویر، <bdi>texture</bdi>ها را می‌توان برای ذخیرهٔ مجموعهٔ بزرگی از داده‌های دلخواه که باید به <bdi>shader</bdi>ها فرستاده شوند هم به کار برد، اما آن را برای موضوعی دیگر کنار می‌گذاریم.
:::

در تصویر زیر یک <bdi>texture</bdi> از [دیوار آجری](https://learnopengl.com/img/textures/wall.jpg) را می‌بینید که روی مثلث فصل قبل نگاشت شده است.

![یک texture دیوار آجری که روی مثلث نگاشت شده است](assets/getting-started/textures.png "texture دیوار آجری نگاشت‌شده روی مثلث")

برای نگاشت یک <bdi>texture</bdi> روی مثلث باید به هر <bdi>vertex</bdi> از مثلث بگوییم با کدام بخش از <bdi>texture</bdi> متناظر است. بنابراین هر <bdi>vertex</bdi> باید یک **texture coordinate** (مختصات texture) همراه خود داشته باشد که مشخص می‌کند از کدام بخش تصویر <bdi>texture</bdi> باید نمونه‌برداری (sample) شود. سپس <bdi>fragment interpolation</bdi> بقیهٔ کار را برای <bdi>fragment</bdi>های دیگر انجام می‌دهد.

مختصات <bdi>texture</bdi> در محورهای `x` و `y` از `0` تا `1` تغییر می‌کنند (به یاد داشته باشید که ما از تصاویر <bdi>texture</bdi> دوبعدی استفاده می‌کنیم). گرفتن رنگ <bdi>texture</bdi> با استفاده از مختصات <bdi>texture</bdi> را **sampling** (نمونه‌برداری) می‌نامند. مختصات <bdi>texture</bdi> از `(0,0)` برای گوشهٔ پایین‌چپ تصویر <bdi>texture</bdi> شروع می‌شود و تا `(1,1)` برای گوشهٔ بالا‌راست تصویر ادامه می‌یابد. تصویر زیر نشان می‌دهد مختصات <bdi>texture</bdi> را چگونه روی مثلث نگاشت می‌کنیم:

![نگاشت مختصات texture به مثلث](assets/getting-started/tex_coords.png "نگاشت مختصات texture روی مثلث")

ما ۳ نقطهٔ مختصات <bdi>texture</bdi> برای مثلث مشخص می‌کنیم. می‌خواهیم سمت پایین‌چپ مثلث با سمت پایین‌چپ <bdi>texture</bdi> متناظر باشد، پس برای <bdi>vertex</bdi> پایین‌چپ مثلث از مختصات `(0,0)` استفاده می‌کنیم. همین موضوع برای سمت پایین‌راست با مختصات `(1,0)` هم صادق است. بالای مثلث باید با مرکزِ بالای تصویر <bdi>texture</bdi> متناظر باشد، پس `(0.5,1.0)` را به‌عنوان مختصات <bdi>texture</bdi> آن برمی‌داریم. فقط لازم است ۳ مختصات <bdi>texture</bdi> را به <bdi>vertex shader</bdi> بدهیم؛ آن هم این‌ها را به <bdi>fragment shader</bdi> می‌فرستد که همهٔ مختصات <bdi>texture</bdi> را برای هر <bdi>fragment</bdi> به‌خوبی درون‌یابی می‌کند.

مختصات <bdi>texture</bdi> حاصل چنین به نظر می‌رسد:

```csharp
float[] texCoords =
[
    0.0f, 0.0f,  // lower-left corner  
    1.0f, 0.0f,  // lower-right corner
    0.5f, 1.0f,  // top-center corner
];
```

نمونه‌برداری از <bdi>texture</bdi> تفسیر آزادی دارد و می‌تواند به روش‌های مختلف انجام شود. بنابراین وظیفهٔ ماست که به <bdi>OpenGL</bdi> بگوییم چگونه باید از <bdi>texture</bdi>هایش *نمونه‌برداری* کند.

### Texture Wrapping

مختصات <bdi>texture</bdi> معمولاً از `(0,0)` تا `(1,1)` است، اما اگر مختصاتی خارج از این بازه مشخص کنیم چه می‌شود؟ رفتار پیش‌فرض <bdi>OpenGL</bdi> تکرار تصاویر <bdi>texture</bdi> است (در اصل بخش صحیح مختصات اعشاری <bdi>texture</bdi> را نادیده می‌گیریم)، اما گزینه‌های بیشتری هم وجود دارد که <bdi>OpenGL</bdi> ارائه می‌دهد:

- `GL_REPEAT`: رفتار پیش‌فرض برای <bdi>texture</bdi>ها. تصویر <bdi>texture</bdi> را تکرار می‌کند.
- `GL_MIRRORED_REPEAT`: مانند `GL_REPEAT` است، اما در هر تکرار تصویر را آینه می‌کند.
- `GL_CLAMP_TO_EDGE`: مختصات را بین `0` و `1` محدود (clamp) می‌کند. نتیجه این است که مختصات بزرگ‌تر به لبه محدود می‌شوند و الگوی لبهٔ کشیده‌شده‌ای پدید می‌آید.
- `GL_CLAMP_TO_BORDER`: به مختصات خارج از بازه یک رنگ حاشیهٔ (border) تعیین‌شده توسط کاربر داده می‌شود.

:::translator-note
معادل این مقادیر در OpenTK، اعضای enum `TextureWrapMode` هستند: `Repeat`، `MirroredRepeat`، `ClampToEdge` و `ClampToBorder`. به‌طور کلی نام‌های `GL_SOME_NAME` در OpenTK به صورت `EnumType.SomeName` نوشته می‌شوند (مثلاً `GL_TEXTURE_WRAP_S` ← `TextureParameterName.TextureWrapS`) و کامپایلر کمک می‌کند enum درست را پیدا کنید.
:::

هر یک از گزینه‌ها وقتی از مختصات <bdi>texture</bdi> خارج از بازهٔ پیش‌فرض استفاده شود خروجی بصری متفاوتی دارد. ببینیم روی یک تصویر <bdi>texture</bdi> نمونه چه شکلی هستند (تصویر اصلی از Hólger Rezende):

![نتیجهٔ چهار حالت texture wrapping روی یک تصویر نمونه](assets/getting-started/texture_wrapping.png "حالت‌های مختلف texture wrapping")

هر یک از گزینه‌های بالا را می‌توان به‌ازای هر محور مختصات (`s`، `t` (و `r` اگر از <bdi>texture</bdi>های سه‌بعدی استفاده می‌کنید) که معادل `x`، `y`، `z` هستند) با تابع `glTexParameter*` تنظیم کرد:

```csharp
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.MirroredRepeat);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.MirroredRepeat);
```

آرگومان اول هدف <bdi>texture</bdi> (texture target) را مشخص می‌کند؛ ما با <bdi>texture</bdi>های دوبعدی کار می‌کنیم، پس هدف `GL_TEXTURE_2D` است. آرگومان دوم از ما می‌خواهد بگوییم کدام گزینه را برای کدام محور <bdi>texture</bdi> تنظیم می‌کنیم؛ می‌خواهیم آن را هم برای محور `S` و هم برای محور `T` پیکربندی کنیم. آرگومان آخر از ما می‌خواهد حالت texture wrapping موردنظرمان را بدهیم و در این مورد، <bdi>OpenGL</bdi> گزینهٔ texture wrapping را روی <bdi>texture</bdi> فعال فعلی با `GL_MIRRORED_REPEAT` تنظیم می‌کند.

اگر گزینهٔ `GL_CLAMP_TO_BORDER` را انتخاب کنیم باید یک رنگ حاشیه هم مشخص کنیم. این کار با معادل `fv` از تابع `glTexParameter` و با `GL_TEXTURE_BORDER_COLOR` به‌عنوان گزینه انجام می‌شود، که در آن آرایه‌ای از `float` برای مقدار رنگ حاشیه می‌دهیم:

```csharp
float[] borderColor = [1.0f, 1.0f, 0.0f, 1.0f];
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureBorderColor, borderColor);
```

### Texture Filtering

مختصات <bdi>texture</bdi> به رزولوشن وابسته نیستند و می‌توانند هر مقدار اعشاری باشند، بنابراین <bdi>OpenGL</bdi> باید بفهمد مختصات <bdi>texture</bdi> را به کدام پیکسل <bdi>texture</bdi> (که **texel** هم نامیده می‌شود) نگاشت کند. این موضوع به‌ویژه وقتی اهمیت پیدا می‌کند که یک شیء بسیار بزرگ و یک <bdi>texture</bdi> با رزولوشن پایین داشته باشید. احتمالاً تا اینجا حدس زده‌اید که <bdi>OpenGL</bdi> برای این **texture filtering** هم گزینه‌هایی دارد. چندین گزینه موجود است، اما فعلاً مهم‌ترین آن‌ها را بررسی می‌کنیم: `GL_NEAREST` و `GL_LINEAR`.

`GL_NEAREST` (که با نام **nearest neighbor** یا فیلتر **point** هم شناخته می‌شود) روش پیش‌فرض texture filtering در <bdi>OpenGL</bdi> است. وقتی روی `GL_NEAREST` تنظیم شود، <bdi>OpenGL</bdi> <bdi>texel</bdi>ای را انتخاب می‌کند که مرکزش به مختصات <bdi>texture</bdi> از همه نزدیک‌تر است. در زیر ۴ پیکسل را می‌بینید که علامت ضربدر نمایندهٔ مختصات دقیق <bdi>texture</bdi> است. <bdi>texel</bdi> بالا‌چپ مرکزش به مختصات <bdi>texture</bdi> نزدیک‌تر است و بنابراین به‌عنوان رنگ نمونه‌برداری‌شده انتخاب می‌شود:

![فیلتر GL_NEAREST](assets/getting-started/filter_nearest.png "texture filtering با GL_NEAREST")

`GL_LINEAR` (که با نام **(bi)linear filtering** هم شناخته می‌شود) مقداری درون‌یابی‌شده از <bdi>texel</bdi>های همسایهٔ مختصات <bdi>texture</bdi> می‌گیرد و رنگی بین <bdi>texel</bdi>ها را تقریب می‌زند. هرچه فاصلهٔ مختصات <bdi>texture</bdi> تا مرکز یک <bdi>texel</bdi> کمتر باشد، رنگ آن <bdi>texel</bdi> سهم بیشتری در رنگ نمونه‌برداری‌شده دارد. در زیر می‌بینیم که رنگی آمیخته از پیکسل‌های همسایه برگردانده می‌شود:

![فیلتر GL_LINEAR](assets/getting-started/filter_linear.png "texture filtering با GL_LINEAR")

اما اثر بصری چنین روش texture filtering ای چیست؟ ببینیم این روش‌ها وقتی از یک <bdi>texture</bdi> با رزولوشن پایین روی یک شیء بزرگ استفاده می‌شود چگونه کار می‌کنند (در نتیجه <bdi>texture</bdi> به سمت بالا مقیاس می‌شود و <bdi>texel</bdi>های منفرد قابل‌تشخیص‌اند):

![مقایسهٔ GL_NEAREST و GL_LINEAR](assets/getting-started/texture_filtering.png "تفاوت بصری فیلتر NEAREST و LINEAR")

`GL_NEAREST` الگوهای بلوکی ایجاد می‌کند که در آن‌ها پیکسل‌های تشکیل‌دهندهٔ <bdi>texture</bdi> را به‌وضوح می‌بینیم، در حالی که `GL_LINEAR` الگویی هموارتر تولید می‌کند که پیکسل‌های منفرد در آن کم‌تر دیده می‌شوند. `GL_LINEAR` خروجی واقع‌گرایانه‌تری می‌دهد، اما بعضی توسعه‌دهندگان ظاهر ۸ بیتی را ترجیح می‌دهند و در نتیجه گزینهٔ `GL_NEAREST` را انتخاب می‌کنند.

texture filtering را می‌توان برای عملیات **magnifying** (بزرگ‌نمایی) و **minifying** (کوچک‌نمایی) (هنگام مقیاس‌دهی به بالا یا پایین) تنظیم کرد؛ مثلاً می‌توانید وقتی <bdi>texture</bdi>ها به سمت پایین مقیاس می‌شوند از فیلتر nearest neighbor و برای <bdi>texture</bdi>های بزرگ‌شده از فیلتر خطی استفاده کنید. بنابراین باید روش فیلتر را برای هر دو گزینه از طریق `glTexParameter*` مشخص کنیم. کد باید شبیه تنظیم روش wrapping باشد:

```csharp
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
```

#### Mipmaps

تصور کنید اتاق بزرگی با هزاران شیء داشته باشیم که به هر کدام یک <bdi>texture</bdi> وصل شده است. اشیای دوری وجود خواهند داشت که همان <bdi>texture</bdi> با رزولوشن بالایی را دارند که اشیای نزدیک به بیننده دارند. چون اشیای دور احتمالاً فقط چند <bdi>fragment</bdi> تولید می‌کنند، <bdi>OpenGL</bdi> در گرفتن مقدار رنگ درست برای <bdi>fragment</bdi> آن‌ها از <bdi>texture</bdi> با رزولوشن بالا دچار مشکل می‌شود، چون باید برای <bdi>fragment</bdi>ای که بخش بزرگی از <bdi>texture</bdi> را در بر می‌گیرد یک رنگ <bdi>texture</bdi> انتخاب کند. این کار روی اشیای کوچک artifactهای قابل‌مشاهده ایجاد می‌کند، تا چه رسد به هدر رفتن پهنای باند حافظه با استفاده از <bdi>texture</bdi>های با رزولوشن بالا روی اشیای کوچک.

برای حل این مشکل، <bdi>OpenGL</bdi> از مفهومی به نام **mipmap** استفاده می‌کند که در اصل مجموعه‌ای از تصاویر <bdi>texture</bdi> است که هر <bdi>texture</bdi> بعدی نسبت به قبلی دو برابر کوچک‌تر است. ایدهٔ پشت <bdi>mipmap</bdi>ها باید آسان باشد: پس از یک آستانهٔ فاصلهٔ مشخص از بیننده، <bdi>OpenGL</bdi> از <bdi>texture</bdi> mipmap متفاوتی استفاده می‌کند که بهترین تناسب را با فاصله تا شیء دارد. چون شیء دور است، رزولوشن کوچک‌تر برای کاربر قابل‌تشخیص نخواهد بود. آن‌وقت <bdi>OpenGL</bdi> می‌تواند <bdi>texel</bdi>های درست را نمونه‌برداری کند و هنگام نمونه‌برداری از آن بخش از <bdi>mipmap</bdi>ها حافظهٔ cache کمتری درگیر می‌شود. ببینیم یک <bdi>texture</bdi> با mipmap از نزدیک چه شکلی است:

![یک texture همراه با سطوح mipmap](assets/getting-started/mipmaps.png "سطوح mipmap یک texture")

ساختن دستی مجموعه‌ای از <bdi>texture</bdi>های mipmap برای هر تصویر <bdi>texture</bdi> کار دست‌وپاگیری است، اما خوشبختانه <bdi>OpenGL</bdi> می‌تواند پس از ساختن یک <bdi>texture</bdi>، تمام کار را با یک فراخوانی `glGenerateMipmap` برای ما انجام دهد.

هنگام جابه‌جایی میان سطوح <bdi>mipmap</bdi> در رندر، ممکن است <bdi>OpenGL</bdi> بعضی artifactها مثل لبه‌های تیز قابل‌مشاهده بین دو لایهٔ <bdi>mipmap</bdi> نشان دهد. درست مانند texture filtering معمولی، می‌توان با فیلترهای `NEAREST` و `LINEAR` بین سطوح <bdi>mipmap</bdi> هم فیلتر کرد. برای مشخص کردن روش فیلتر میان سطوح <bdi>mipmap</bdi> می‌توانیم روش‌های فیلتر اصلی را با یکی از چهار گزینهٔ زیر جایگزین کنیم:

- `GL_NEAREST_MIPMAP_NEAREST`: نزدیک‌ترین <bdi>mipmap</bdi> را که با اندازهٔ پیکسل می‌خواند برمی‌دارد و برای نمونه‌برداری از texture از درون‌یابی nearest neighbor استفاده می‌کند.
- `GL_LINEAR_MIPMAP_NEAREST`: نزدیک‌ترین سطح <bdi>mipmap</bdi> را برمی‌دارد و با درون‌یابی خطی از آن سطح نمونه‌برداری می‌کند.
- `GL_NEAREST_MIPMAP_LINEAR`: میان دو <bdi>mipmap</bdi> که بیشترین تطابق را با اندازهٔ پیکسل دارند به‌صورت خطی درون‌یابی می‌کند و از سطح درون‌یابی‌شده با درون‌یابی nearest neighbor نمونه‌برداری می‌کند.
- `GL_LINEAR_MIPMAP_LINEAR`: میان دو نزدیک‌ترین <bdi>mipmap</bdi> به‌صورت خطی درون‌یابی می‌کند و از سطح درون‌یابی‌شده با درون‌یابی خطی نمونه‌برداری می‌کند.

درست مانند texture filtering، می‌توانیم با `glTexParameteri` روش فیلتر را روی یکی از ۴ روش بالا تنظیم کنیم:

```csharp
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.LinearMipmapLinear);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
```

یک اشتباه رایج این است که یکی از گزینه‌های فیلتر <bdi>mipmap</bdi> را به‌عنوان فیلتر بزرگ‌نمایی (magnification) تنظیم کنند. این هیچ اثری ندارد، چون <bdi>mipmap</bdi>ها عمدتاً برای زمانی به کار می‌روند که <bdi>texture</bdi>ها کوچک‌نمایی می‌شوند: بزرگ‌نمایی <bdi>texture</bdi> از <bdi>mipmap</bdi> استفاده نمی‌کند و دادن یک گزینهٔ فیلتر <bdi>mipmap</bdi> به آن باعث تولید کد خطای `GL_INVALID_ENUM` در <bdi>OpenGL</bdi> می‌شود.

:::translator-note
در OpenTK، `TextureMagFilter` فقط دو مقدار `Nearest` و `Linear` دارد، پس این اشتباه اساساً در کامپایل جلوی شما را می‌گیرد. چهار مقدار mipmap فقط در `TextureMinFilter` هستند (`NearestMipmapNearest`، `LinearMipmapNearest`، `NearestMipmapLinear`، `LinearMipmapLinear`).
:::

## بارگذاری و ساخت texture

اولین کاری که برای استفاده از <bdi>texture</bdi>ها باید انجام دهیم این است که آن‌ها را در برنامه‌مان بارگذاری کنیم. تصاویر <bdi>texture</bdi> را می‌توان در ده‌ها قالب فایل ذخیره کرد که هر کدام ساختار و ترتیب داده‌ای خاص خود را دارند، پس چگونه این تصاویر را به برنامه‌مان بیاوریم؟ یک راه این است که یک قالب فایل مورد علاقه، مثلاً `.PNG`، را انتخاب کنیم و بارگذار تصویر (image loader) خودمان را بنویسیم تا قالب تصویر را به آرایه‌ای بزرگ از بایت‌ها تبدیل کند. نوشتن بارگذار تصویر شخصی چندان سخت نیست، اما باز هم دست‌وپاگیر است و اگر بخواهید قالب‌های بیشتری را پشتیبانی کنید چه؟ آن‌وقت باید برای هر قالب مورد نظر یک بارگذار تصویر بنویسید.

راه‌حل دیگر، که احتمالاً خوب هم هست، استفاده از یک کتابخانهٔ بارگذاری تصویر است که چندین قالب محبوب را پشتیبانی می‌کند و تمام کار سخت را برای ما انجام می‌دهد؛ کتابخانه‌ای مثل `stb_image.h`.

### stb_image.h

`stb_image.h` یک کتابخانهٔ بسیار محبوب تک‌هدری (single header) برای بارگذاری تصویر از [Sean Barrett](https://github.com/nothings) است که قادر به بارگذاری بیشتر قالب‌های فایل محبوب است و ادغامش در پروژه(ها) آسان است. `stb_image.h` را می‌توان از [اینجا](https://github.com/nothings/stb/blob/master/stb_image.h) دانلود کرد. فقط فایل تک‌هدری را دانلود کنید، آن را با نام `stb_image.h` به پروژهٔ خود اضافه کنید و یک فایل C++‎ اضافی با کد زیر بسازید:

```xml
<PackageReference Include="StbImageSharp" Version="2.30.15" />
```

:::translator-note
در C# فایل header و `#define STB_IMAGE_IMPLEMENTATION` وجود ندارد. به‌جای آن از **StbImageSharp** استفاده می‌کنیم، که پورت مدیریت‌شدهٔ (managed) کامل `stb_image.h` به C# است و از NuGet نصب می‌شود (`dotnet add package StbImageSharp`، یا همان خط `PackageReference` بالا در `.csproj`). چون همان الگوریتم‌های stb را پورت کرده، رفتارش (از جمله چرخاندن عمودی هنگام بارگذاری) با نسخهٔ C++‎ هم‌خوان است. نسخهٔ `2.30.15` در نمونه‌ها پین شده است و کامپایل شده، اما هنوز اجرا نشده است.
:::

با تعریف `STB_IMAGE_IMPLEMENTATION`، پیش‌پردازنده (preprocessor) فایل header را طوری تغییر می‌دهد که فقط شامل کد منبع تعریف‌های مرتبط باشد و در عمل فایل header را به یک فایل `.cpp` تبدیل می‌کند، و همین. اکنون کافی است `stb_image.h` را جایی در برنامه include کنید و کامپایل کنید.

برای بخش‌های بعدی texture، از تصویر یک [جعبهٔ چوبی](https://learnopengl.com/img/textures/container.jpg) استفاده می‌کنیم. برای بارگذاری تصویر با `stb_image.h` از تابع `stbi_load` آن استفاده می‌کنیم:

```csharp
using FileStream stream = File.OpenRead("container.jpg");
ImageResult image = ImageResult.FromStream(stream, ColorComponents.RedGreenBlue);
// image.Width, image.Height, image.Data (byte[]); (int)image.SourceComp = number of channels in the file
```

تابع ابتدا مکان یک فایل تصویر را به‌عنوان ورودی می‌گیرد. سپس انتظار دارد سه `int` به‌عنوان آرگومان دوم، سوم و چهارم به آن بدهید که `stb_image.h` آن‌ها را با *عرض* (width)، *ارتفاع* (height) و *تعداد* (number) کانال‌های رنگ تصویر حاصل پر می‌کند. عرض و ارتفاع تصویر را بعداً برای ساختن <bdi>texture</bdi> لازم داریم.

:::translator-note
`ImageResult` در C# عرض و ارتفاع را به‌صورت `image.Width` و `image.Height` و پیکسل‌ها را به‌صورت `byte[]` در `image.Data` برمی‌گرداند؛ پس سه متغیر `out` لازم نیست. در C++‎ آرگومان آخر `0` یعنی «تعداد کانال‌ها را همان‌طور که در فایل است نگه دار». در StbImageSharp این آرگومان `ColorComponents` است و ما صریحاً می‌گوییم چند کانال می‌خواهیم (`RedGreenBlue` برای JPG و `RedGreenBlueAlpha` برای PNG)، چون باید با `PixelFormat` که به `TexImage2D` می‌دهیم یکی باشد. اگر فایل پیدا نشود یا خراب باشد، استثنا (exception) پرتاب می‌شود و نیازی به بررسی `if (data)` نیست.
:::

### ساخت یک texture

مانند هر شیء دیگر در <bdi>OpenGL</bdi>، <bdi>texture</bdi>ها هم با یک ID ارجاع داده می‌شوند؛ بیایید یکی بسازیم:

```csharp
int texture = GL.GenTexture();
```

تابع `glGenTextures` ابتدا به‌عنوان ورودی می‌گیرد چند <bdi>texture</bdi> می‌خواهیم تولید کنیم و آن‌ها را در یک آرایهٔ `unsigned int` که به‌عنوان آرگومان دوم داده می‌شود ذخیره می‌کند (در مورد ما فقط یک `unsigned int`). درست مانند اشیای دیگر باید آن را bind کنیم تا هر دستور <bdi>texture</bdi> بعدی، <bdi>texture</bdi> bind‌شدهٔ فعلی را پیکربندی کند:

```csharp
GL.BindTexture(TextureTarget.Texture2D, texture);
```

اکنون که <bdi>texture</bdi> bind شده، می‌توانیم با استفاده از داده‌های تصویر که قبلاً بارگذاری شد شروع به تولید یک <bdi>texture</bdi> کنیم. <bdi>texture</bdi>ها با `glTexImage2D` تولید می‌شوند:

```csharp
GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgb, image.Width, image.Height, 0,
    PixelFormat.Rgb, PixelType.UnsignedByte, image.Data);
GL.GenerateMipmap(GenerateMipmapTarget.Texture2D);
```

این تابعی بزرگ با پارامترهای نسبتاً زیاد است، پس آن‌ها را گام‌به‌گام مرور می‌کنیم:

- آرگومان اول هدف <bdi>texture</bdi> را مشخص می‌کند؛ تنظیم آن روی `GL_TEXTURE_2D` یعنی این عملیات یک <bdi>texture</bdi> روی شیء <bdi>texture</bdi> فعلاً bind‌شده در همان هدف تولید می‌کند (پس <bdi>texture</bdi>هایی که به هدف‌های `GL_TEXTURE_1D` یا `GL_TEXTURE_3D` bind شده‌اند تحت تأثیر قرار نمی‌گیرند).
- آرگومان دوم سطح <bdi>mipmap</bdi>ای را مشخص می‌کند که می‌خواهیم برایش <bdi>texture</bdi> بسازیم، اگر بخواهید هر سطح <bdi>mipmap</bdi> را دستی تنظیم کنید؛ اما ما آن را روی سطح پایه، یعنی `0`، می‌گذاریم.
- آرگومان سوم به <bdi>OpenGL</bdi> می‌گوید <bdi>texture</bdi> را با چه قالبی ذخیره کند. تصویر ما فقط مقادیر `RGB` دارد، پس <bdi>texture</bdi> را هم با مقادیر `RGB` ذخیره می‌کنیم.
- آرگومان‌های ۴ و ۵ عرض و ارتفاع <bdi>texture</bdi> حاصل را تعیین می‌کنند. آن‌ها را قبلاً هنگام بارگذاری تصویر ذخیره کردیم، پس از متغیرهای متناظر استفاده می‌کنیم.
- آرگومان بعدی همیشه باید `0` باشد (مربوط به چیزهای قدیمی/legacy).
- آرگومان‌های ۷ و ۸ قالب و نوع داده‌ای تصویر منبع را مشخص می‌کنند. ما تصویر را با مقادیر `RGB` بارگذاری کردیم و آن‌ها را به‌صورت `char` (بایت) ذخیره کردیم، پس مقادیر متناظر را می‌دهیم.
- آخرین آرگومان داده‌های واقعی تصویر است.

:::translator-note
ترتیب آرگومان‌های `GL.TexImage2D` در OpenTK همان `glTexImage2D` است؛ فقط به‌جای ثابت‌های عددی از enum استفاده می‌شود (`PixelInternalFormat.Rgb`، `PixelFormat.Rgb`، `PixelType.UnsignedByte`) و `image.Data` از نوع `byte[]` است. نکتهٔ مهم: OpenGL به‌طور پیش‌فرض فرض می‌کند هر سطر داده به مضرب ۴ بایت تراز شده است. تصاویر RGB که عرضشان مضرب ۴ نیست (مثلاً عرض ۵۰۱) بدون `GL.PixelStore(PixelStoreParameter.UnpackAlignment, 1)` قبل از `TexImage2D` کج دیده می‌شوند. تصاویر `container.jpg` و `awesomeface.png` (۵۱۲ در ۵۱۲) این مشکل را ندارند.
:::

وقتی `glTexImage2D` فراخوانی شد، شیء <bdi>texture</bdi> فعلاً bind‌شده اکنون تصویر <bdi>texture</bdi> را به خود متصل دارد. با این حال فعلاً فقط سطح پایهٔ تصویر <bdi>texture</bdi> بارگذاری شده است و اگر بخواهیم از <bdi>mipmap</bdi>ها استفاده کنیم باید همهٔ تصاویر مختلف را دستی مشخص کنیم (با افزایش پیوستهٔ آرگومان دوم) یا می‌توانیم بعد از تولید <bdi>texture</bdi> تابع `glGenerateMipmap` را فراخوانی کنیم. این کار به‌طور خودکار همهٔ <bdi>mipmap</bdi>های لازم را برای <bdi>texture</bdi> bind‌شدهٔ فعلی تولید می‌کند.

بعد از اتمام تولید <bdi>texture</bdi> و <bdi>mipmap</bdi>های متناظرش، عادت خوبی است که حافظهٔ تصویر را آزاد کنیم:

```csharp
// image.Data is a managed byte[]: there is no stbi_image_free(), the garbage collector releases it
// (the `using` on the FileStream above already closed the file)
```

کل فرایند تولید یک <bdi>texture</bdi> بنابراین چیزی شبیه این می‌شود:

```csharp
int texture = GL.GenTexture();
GL.BindTexture(TextureTarget.Texture2D, texture);
// set the texture wrapping/filtering options (on the currently bound texture object)
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.Repeat);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.Repeat);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.LinearMipmapLinear);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
// load and generate the texture
try
{
    using FileStream stream = File.OpenRead("container.jpg");
    ImageResult image = ImageResult.FromStream(stream, ColorComponents.RedGreenBlue);
    GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgb, image.Width, image.Height, 0,
        PixelFormat.Rgb, PixelType.UnsignedByte, image.Data);
    GL.GenerateMipmap(GenerateMipmapTarget.Texture2D);
}
catch (Exception e) when (e is IOException or InvalidOperationException)
{
    Debug.WriteLine("Failed to load texture"); // C++: std::cout << "Failed to load texture"
}
// nothing to free: image.Data is garbage collected
```

### اعمال texture

برای بخش‌های پیش رو از شکل مستطیلی استفاده می‌کنیم که با `glDrawElements` در بخش پایانی فصل [Hello Triangle](#/p/Getting-started/Hello-Triangle) رسم شد. باید به <bdi>OpenGL</bdi> بگوییم چگونه از <bdi>texture</bdi> نمونه‌برداری کند، پس باید داده‌های <bdi>vertex</bdi> را با مختصات <bdi>texture</bdi> به‌روز کنیم:

```csharp
private readonly float[] _vertices =
[
    // positions          // colors           // texture coords
     0.5f,  0.5f, 0.0f,   1.0f, 0.0f, 0.0f,   1.0f, 1.0f,   // top right
     0.5f, -0.5f, 0.0f,   0.0f, 1.0f, 0.0f,   1.0f, 0.0f,   // bottom right
    -0.5f, -0.5f, 0.0f,   0.0f, 0.0f, 1.0f,   0.0f, 0.0f,   // bottom left
    -0.5f,  0.5f, 0.0f,   1.0f, 1.0f, 0.0f,   0.0f, 1.0f,   // top left 
];
```

چون یک <bdi>vertex attribute</bdi> اضافه کرده‌ایم، باید دوباره قالب جدید <bdi>vertex</bdi> را به <bdi>OpenGL</bdi> اطلاع بدهیم:

![VBO با داده‌های interleaved موقعیت، رنگ و texture همراه با stride و offset برای پیکربندی اشاره‌گرهای vertex attribute](assets/getting-started/vertex_attribute_pointer_interleaved_textures.png "VBO با داده‌های موقعیت، رنگ و texture به‌صورت متناوب؛ stride و offset برای پیکربندی vertex attribute pointerها")

```csharp
GL.VertexAttribPointer(2, 2, VertexAttribPointerType.Float, false, 8 * sizeof(float), 6 * sizeof(float));
GL.EnableVertexAttribArray(2);
```

توجه کنید که باید پارامتر stride دو <bdi>vertex attribute</bdi> قبلی را هم به `8 * sizeof(float)` تغییر بدهیم.

سپس باید <bdi>vertex shader</bdi> را تغییر بدهیم تا مختصات <bdi>texture</bdi> را به‌عنوان یک <bdi>vertex attribute</bdi> بپذیرد و بعد این مختصات را به <bdi>fragment shader</bdi> بفرستد:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 1) in vec3 aColor;
layout (location = 2) in vec2 aTexCoord;

out vec3 ourColor;
out vec2 TexCoord;

void main()
{
    gl_Position = vec4(aPos, 1.0);
    ourColor = aColor;
    TexCoord = aTexCoord;
}
```

<bdi>fragment shader</bdi> هم باید متغیر خروجی `TexCoord` را به‌عنوان متغیر ورودی بپذیرد.

<bdi>fragment shader</bdi> همچنین باید به شیء <bdi>texture</bdi> دسترسی داشته باشد، اما چگونه شیء <bdi>texture</bdi> را به <bdi>fragment shader</bdi> بدهیم؟ <bdi>GLSL</bdi> یک نوع داده‌ای داخلی برای اشیای <bdi>texture</bdi> دارد به نام **sampler** که نوع <bdi>texture</bdi> موردنظر را به‌عنوان پسوند می‌گیرد؛ مثلاً `sampler1D`، `sampler3D` یا در مورد ما `sampler2D`. سپس می‌توانیم با اعلان یک `uniform sampler2D` یک <bdi>texture</bdi> به <bdi>fragment shader</bdi> اضافه کنیم و بعداً <bdi>texture</bdi> خود را به آن نسبت دهیم.

```glsl
#version 330 core
out vec4 FragColor;
  
in vec3 ourColor;
in vec2 TexCoord;

uniform sampler2D ourTexture;

void main()
{
    FragColor = texture(ourTexture, TexCoord);
}
```

برای نمونه‌برداری از رنگ یک <bdi>texture</bdi> از تابع داخلی `texture` در <bdi>GLSL</bdi> استفاده می‌کنیم که آرگومان اولش یک texture sampler و آرگومان دومش مختصات <bdi>texture</bdi> متناظر است. تابع `texture` سپس با استفاده از پارامترهای <bdi>texture</bdi> که قبلاً تنظیم کردیم، مقدار رنگ متناظر را نمونه‌برداری می‌کند. خروجی این <bdi>fragment shader</bdi> سپس رنگ (فیلترشدهٔ) <bdi>texture</bdi> در مختصات <bdi>texture</bdi> (درون‌یابی‌شده) است.

تنها کاری که باقی مانده این است که پیش از فراخوانی `glDrawElements`، <bdi>texture</bdi> را bind کنیم؛ آن‌گاه <bdi>texture</bdi> به‌طور خودکار به sampler مربوط به <bdi>fragment shader</bdi> نسبت داده می‌شود:

```csharp
GL.BindTexture(TextureTarget.Texture2D, texture);
GL.BindVertexArray(_vao);
GL.DrawElements(PrimitiveType.Triangles, 6, DrawElementsType.UnsignedInt, 0);
```

اگر همه‌چیز را درست انجام داده باشید باید تصویر زیر را ببینید:

![container چوبی روی مستطیل](assets/getting-started/textures2.png "مستطیلی که texture جعبهٔ چوبی روی آن نگاشت شده است")

اگر مستطیل شما کاملاً سفید یا سیاه است احتمالاً در مسیر اشتباهی کرده‌اید. لاگ‌های shader را بررسی کنید و سعی کنید کد خود را با [کد منبع](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/4.1.textures/textures.cpp) برنامه مقایسه کنید.

:::warning
اگر کد <bdi>texture</bdi> شما کار نمی‌کند یا کاملاً سیاه نمایش داده می‌شود، به خواندن ادامه دهید و خودتان را به آخرین نمونه‌ای که **باید** کار کند برسانید. روی بعضی درایورها **لازم است** به هر sampler uniform یک texture unit نسبت داده شود، که چیزی است که در ادامهٔ همین فصل بیشتر دربارهٔ آن صحبت می‌کنیم.
:::

:::translator-note
معادل C# این بخش پروژهٔ `08-textures` است (کد کامل در انتهای صفحه). فایل‌های `container.jpg` و `awesomeface.png` در `samples/resources/textures/` هستند و `.csproj` آن‌ها را به پوشهٔ `textures` کنار فایل اجرایی کپی می‌کند.
:::

برای اینکه کمی جالب‌تر (funky) شود، می‌توانیم رنگ <bdi>texture</bdi> حاصل را با رنگ‌های <bdi>vertex</bdi> هم ترکیب کنیم. کافی است رنگ <bdi>texture</bdi> حاصل را در <bdi>fragment shader</bdi> در رنگ <bdi>vertex</bdi> ضرب کنیم تا هر دو رنگ با هم ترکیب شوند:

```glsl
FragColor = texture(ourTexture, TexCoord) * vec4(ourColor, 1.0);
```

نتیجه باید ترکیبی از رنگ <bdi>vertex</bdi> و رنگ <bdi>texture</bdi> باشد:

![ترکیب رنگ texture و رنگ‌های vertex](assets/getting-started/textures_funky.png "texture ضرب‌شده در رنگ vertexها")

فکر کنم بشود گفت container ما عاشق دیسکوست.

### Texture Units

احتمالاً از خودتان پرسیده‌اید چرا متغیر `sampler2D` یک <bdi>uniform</bdi> است، در حالی که حتی با `glUniform` مقداری به آن نداده بودیم. با `glUniform1i` در واقع می‌توانیم یک مقدار *location* به texture sampler نسبت بدهیم تا بتوانیم چندین <bdi>texture</bdi> را هم‌زمان در یک <bdi>fragment shader</bdi> تنظیم کنیم. این location از یک <bdi>texture</bdi> بیشتر با نام **texture unit** شناخته می‌شود. <bdi>texture unit</bdi> پیش‌فرض برای یک <bdi>texture</bdi> مقدار `0` است که همان <bdi>texture unit</bdi> فعال پیش‌فرض است، پس در بخش قبل لازم نبود یک location نسبت بدهیم؛ توجه کنید که همهٔ درایورهای گرافیکی یک <bdi>texture unit</bdi> پیش‌فرض نسبت نمی‌دهند، بنابراین ممکن است بخش قبل برای شما رندر نشده باشد.

هدف اصلی <bdi>texture unit</bdi>ها این است که به ما اجازه بدهند در <bdi>shader</bdi>هایمان بیش از ۱ <bdi>texture</bdi> استفاده کنیم. با نسبت دادن <bdi>texture unit</bdi> به samplerها، می‌توانیم چندین <bdi>texture</bdi> را هم‌زمان bind کنیم، به شرط آنکه ابتدا <bdi>texture unit</bdi> متناظر را فعال کنیم. درست مانند `glBindTexture` می‌توانیم با `glActiveTexture` و دادن <bdi>texture unit</bdi> موردنظر، آن را فعال کنیم:

```csharp
GL.ActiveTexture(TextureUnit.Texture0); // activate the texture unit first before binding texture
GL.BindTexture(TextureTarget.Texture2D, texture);
```

پس از فعال کردن یک <bdi>texture unit</bdi>، فراخوانی `glBindTexture` بعدی آن <bdi>texture</bdi> را به <bdi>texture unit</bdi> فعال فعلی bind می‌کند. <bdi>texture unit</bdi> با نام `GL_TEXTURE0` همیشه به‌طور پیش‌فرض فعال است، پس در مثال قبلی که از `glBindTexture` استفاده کردیم لازم نبود هیچ <bdi>texture unit</bdi>ای را فعال کنیم.

:::note
<bdi>OpenGL</bdi> باید دست‌کم ۱۶ <bdi>texture unit</bdi> برای استفادهٔ شما داشته باشد که با `GL_TEXTURE0` تا `GL_TEXTURE15` می‌توانید فعالشان کنید. آن‌ها به‌ترتیب تعریف شده‌اند، پس مثلاً می‌توانیم `GL_TEXTURE8` را با `GL_TEXTURE0 + 8` هم به دست بیاوریم، که زمانی مفید است که لازم باشد روی چند <bdi>texture unit</bdi> حلقه بزنیم.
:::

:::translator-note
در OpenTK مقدار معادل `TextureUnit.Texture0 + 8` است (جمع روی enum مجاز است): `GL.ActiveTexture(TextureUnit.Texture0 + 8);`.
:::

با این حال هنوز باید <bdi>fragment shader</bdi> را ویرایش کنیم تا sampler دیگری را بپذیرد. این حالا باید نسبتاً سرراست باشد:

```glsl
#version 330 core
...

uniform sampler2D texture1;
uniform sampler2D texture2;

void main()
{
    FragColor = mix(texture(texture1, TexCoord), texture(texture2, TexCoord), 0.2);
}
```

رنگ خروجی نهایی اکنون ترکیب دو جستجوی <bdi>texture</bdi> است. تابع داخلی `mix` در <bdi>GLSL</bdi> دو مقدار را به‌عنوان ورودی می‌گیرد و بر اساس آرگومان سومش بین آن‌ها به‌صورت خطی درون‌یابی می‌کند. اگر مقدار سوم `0.0` باشد ورودی اول را برمی‌گرداند؛ اگر `1.0` باشد مقدار ورودی دوم را. مقدار `0.2` معادل `80%` از رنگ ورودی اول و `20%` از رنگ ورودی دوم را برمی‌گرداند که نتیجه ترکیبی از هر دو <bdi>texture</bdi> ماست.

اکنون می‌خواهیم یک <bdi>texture</bdi> دیگر بارگذاری و ایجاد کنیم؛ حالا باید با مراحل آشنا باشید. حتماً یک شیء <bdi>texture</bdi> دیگر بسازید، تصویر را بارگذاری کنید و <bdi>texture</bdi> نهایی را با `glTexImage2D` تولید کنید. برای <bdi>texture</bdi> دوم از تصویر [حالت چهرهٔ شما هنگام یادگیری OpenGL](https://learnopengl.com/img/textures/awesomeface.png) استفاده می‌کنیم:

```csharp
using FileStream stream = File.OpenRead("awesomeface.png");
ImageResult image = ImageResult.FromStream(stream, ColorComponents.RedGreenBlueAlpha);
GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgb, image.Width, image.Height, 0,
    PixelFormat.Rgba, PixelType.UnsignedByte, image.Data);
GL.GenerateMipmap(GenerateMipmapTarget.Texture2D);
```

توجه کنید که اکنون یک تصویر `.png` بارگذاری می‌کنیم که شامل کانال آلفا (شفافیت) است. این یعنی اکنون باید با استفاده از `GL_RGBA` مشخص کنیم که داده‌های تصویر کانال آلفا هم دارند؛ در غیر این صورت <bdi>OpenGL</bdi> داده‌های تصویر را اشتباه تفسیر می‌کند.

برای استفاده از <bdi>texture</bdi> دوم (و اول) باید روال رندر را کمی تغییر بدهیم و هر دو <bdi>texture</bdi> را به <bdi>texture unit</bdi> متناظر bind کنیم:

```csharp
GL.ActiveTexture(TextureUnit.Texture0);
GL.BindTexture(TextureTarget.Texture2D, _texture1);
GL.ActiveTexture(TextureUnit.Texture1);
GL.BindTexture(TextureTarget.Texture2D, _texture2);

GL.BindVertexArray(_vao);
GL.DrawElements(PrimitiveType.Triangles, 6, DrawElementsType.UnsignedInt, 0);
```

همچنین باید به <bdi>OpenGL</bdi> بگوییم هر sampler در shader به کدام <bdi>texture unit</bdi> تعلق دارد، با تنظیم هر sampler توسط `glUniform1i`. این کار فقط یک بار لازم است، پس می‌توانیم قبل از ورود به render loop انجامش بدهیم:

```csharp
_ourShader.Use(); // don't forget to activate the shader before setting uniforms!  
GL.Uniform1(GL.GetUniformLocation(_ourShader.Id, "texture1"), 0); // set it manually
_ourShader.SetInt("texture2", 1); // or with shader class

// [...] (the Render handler runs the render loop body)
```

با تنظیم samplerها از طریق `glUniform1i` مطمئن می‌شویم هر sampler uniform با <bdi>texture unit</bdi> درست متناظر است. باید نتیجهٔ زیر را بگیرید:

![container و چهرهٔ خندان ترکیب‌شده (وارونه)](assets/getting-started/textures_combined.png "ترکیب دو texture؛ تصویر وارونه است")

احتمالاً متوجه شده‌اید که <bdi>texture</bdi> وارونه (از بالا به پایین) شده است! این اتفاق می‌افتد چون <bdi>OpenGL</bdi> انتظار دارد مختصات `0.0` روی محور y در سمت پایین تصویر باشد، اما تصاویر معمولاً `0.0` را در بالای محور y دارند. خوشبختانه `stb_image.h` می‌تواند هنگام بارگذاری تصویر محور y را برعکس کند، به این صورت که قبل از بارگذاری هر تصویر دستور زیر را اضافه کنید:

```csharp
StbImage.stbi_set_flip_vertically_on_load(1);
```

:::translator-note
در StbImageSharp نام تابع دقیقاً همان است، با مقدار `1` به‌جای `true`، و یک تنظیم سراسری (static) است که روی همهٔ بارگذاری‌های بعدی اثر می‌گذارد؛ پس کافی است یک بار، پیش از اولین `ImageResult.FromStream`، فراخوانی شود.
:::

بعد از اینکه به `stb_image.h` گفتید هنگام بارگذاری تصاویر محور y را برعکس کند، باید نتیجهٔ زیر را بگیرید:

![container و چهرهٔ خندان در جهت درست](assets/getting-started/textures_combined2.png "نتیجهٔ نهایی پس از چرخاندن محور y")

اگر یک container شاد می‌بینید، کارها را درست انجام داده‌اید. می‌توانید آن را با [کد منبع](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/4.2.textures_combined/textures_combined.cpp) مقایسه کنید.

:::translator-note
معادل C# این بخش پروژهٔ `09-textures-combined` است. برای جلوگیری از تکرار، بارگذاری هر texture در تابع کمکی `LoadTexture` جمع شده است؛ بدنهٔ آن همان کدی است که در این درس دیدید.
:::

### تمرین‌ها

برای راحت‌تر شدن با <bdi>texture</bdi>ها توصیه می‌شود پیش از ادامه این تمرین‌ها را انجام دهید.

- با تغییر <bdi>fragment shader</bdi> کاری کنید که **فقط** چهرهٔ خندان به جهت دیگر/برعکس نگاه کند: [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/4.3.textures_exercise1/textures_exercise1.cpp).
- با مشخص کردن مختصات <bdi>texture</bdi> در بازهٔ `0.0f` تا `2.0f` به‌جای `0.0f` تا `1.0f`، با روش‌های مختلف texture wrapping آزمایش کنید. ببینید می‌توانید ۴ چهرهٔ خندان را روی یک تصویر container که در لبه‌اش clamp شده نمایش بدهید: [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/4.4.textures_exercise2/textures_exercise2.cpp)، [نتیجه](https://learnopengl.com/img/getting-started/textures_exercise2.png). ببینید می‌توانید با روش‌های wrapping دیگر هم آزمایش کنید.
- با تغییر مختصات <bdi>texture</bdi> سعی کنید فقط پیکسل‌های مرکزی تصویر <bdi>texture</bdi> را روی مستطیل طوری نمایش بدهید که پیکسل‌های منفرد دیده شوند. سعی کنید روش texture filtering را روی `GL_NEAREST` تنظیم کنید تا پیکسل‌ها را واضح‌تر ببینید: [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/4.5.textures_exercise3/textures_exercise3.cpp).
- از یک متغیر uniform به‌عنوان پارامتر سوم تابع `mix` استفاده کنید تا میزان دیده‌شدن دو <bdi>texture</bdi> را تغییر بدهید. از کلیدهای جهت بالا و پایین استفاده کنید تا تعیین کنید container یا چهرهٔ خندان چقدر دیده شود: [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/4.6.textures_exercise4/textures_exercise4.cpp).

:::translator-note
در تمرین چهارم، کلیدهای جهت را مثل `Escape` در `Window_KeyDown` بخوانید (`Key.Up` / `Key.Down`) و فقط یک `float` عضو کلاس را تغییر دهید؛ مقدار آن را در `Render` با `_ourShader.SetFloat("mixValue", _mix)` به shader بفرستید. در WPF هرگز از داخل handler کلید مستقیماً `GL.*` صدا نزنید، چون context در آن لحظه فعال نیست.
:::

:::translator-note
**کد کامل نمونه‌ها (C#)** — `Program.cs`، `MainWindow.xaml` و ساختار `.csproj` مانند نمونه‌های قبلی است؛ فقط پکیج `StbImageSharp` و کپی فایل‌های texture اضافه شده است.
:::

:::tabs
```csharp include=samples/08-textures/MainWindow.xaml.cs title="08-textures / MainWindow.xaml.cs"
```

```glsl include=samples/08-textures/shaders/shader.vs title="08-textures / shaders/shader.vs"
```

```glsl include=samples/08-textures/shaders/shader.fs title="08-textures / shaders/shader.fs"
```

```csharp include=samples/09-textures-combined/MainWindow.xaml.cs title="09-textures-combined / MainWindow.xaml.cs"
```

```glsl include=samples/09-textures-combined/shaders/shader.fs title="09-textures-combined / shaders/shader.fs"
```

```xml include=samples/09-textures-combined/09-textures-combined.csproj title="09-textures-combined.csproj"
```
:::
