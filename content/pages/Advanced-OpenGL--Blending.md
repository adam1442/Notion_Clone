---
id: Advanced-OpenGL/Blending
title: Blending
titleFa: ترکیب رنگ (Blending)
---

**Blending** در <bdi>OpenGL</bdi> معمولاً به‌عنوان تکنیک پیاده‌سازی **شفافیت (transparency)** در اشیا شناخته می‌شود. شفافیت یعنی اشیا (یا بخش‌هایی از آن‌ها) رنگ یکدست نداشته باشند و در عوض ترکیبی از رنگ‌های خود شیء و هر شیء دیگری که پشت آن است، با شدت‌های متفاوت داشته باشند. یک پنجرهٔ شیشه‌ای رنگی یک شیء شفاف است؛ شیشه رنگ خودش را دارد، اما رنگ حاصل شامل رنگ همهٔ اشیای پشت شیشه هم هست. نام blending هم از همین‌جا می‌آید، چون چند رنگ پیکسل (از اشیای مختلف) را به یک رنگ واحد **ترکیب (blend)** می‌کنیم. بنابراین شفافیت به ما اجازه می‌دهد از میان اشیا ببینیم.

![تصویر یک پنجرهٔ کاملاً شفاف و یک پنجرهٔ نیمه‌شفاف](assets/advanced-opengl/blending_transparency.png "Image of full transparent window and partially transparent window")

اشیای شفاف می‌توانند کاملاً شفاف باشند (همهٔ رنگ‌ها را عبور می‌دهند) یا نیمه‌شفاف (رنگ‌ها را عبور می‌دهند، اما مقداری از رنگ خودشان را هم دارند). میزان شفافیت یک شیء با مقدار **alpha** رنگ آن تعریف می‌شود. مقدار رنگ alpha مؤلفهٔ چهارم یک بردار رنگ است که احتمالاً تا حالا بارها دیده‌اید. تا این فصل همیشه این مؤلفهٔ چهارم را روی مقدار `1.0` نگه داشتیم که به شیء شفافیت `0.0` می‌دهد. مقدار alpha برابر `0.0` باعث می‌شود شیء کاملاً شفاف باشد. مقدار alpha برابر `0.5` به ما می‌گوید رنگ شیء از ۵۰٪ رنگ خودش و ۵۰٪ رنگ‌های پشت شیء تشکیل شده است.

textureهایی که تا اینجا استفاده کرده‌ایم همگی `3` مؤلفهٔ رنگ داشتند: قرمز، سبز و آبی، اما بعضی textureها یک کانال alpha هم دارند که برای هر texel یک مقدار **alpha** در خود دارد. این مقدار alpha دقیقاً به ما می‌گوید کدام بخش‌های texture شفافیت دارند و به چه میزان. برای مثال، [texture پنجرهٔ](https://learnopengl.com/img/advanced/blending_transparent_window.png) زیر در بخش شیشه‌اش مقدار alpha برابر `0.25` و در گوشه‌هایش مقدار alpha برابر `0.0` دارد. بخش شیشه معمولاً باید کاملاً قرمز باشد، اما چون ۷۵٪ شفافیت دارد، بیشتر پس‌زمینهٔ صفحه از آن دیده می‌شود و باعث می‌شود خیلی کمتر قرمز به نظر برسد:

![texture پنجره با شفافیت](assets/advanced-opengl/blending_transparent_window.png "Texture image of window with transparency")

به‌زودی این texture پنجره را به صحنهٔ فصل depth testing اضافه می‌کنیم، اما ابتدا دربارهٔ تکنیک ساده‌تری برای پیاده‌سازی شفافیت برای پیکسل‌هایی که یا کاملاً شفافند یا کاملاً مات (opaque) بحث می‌کنیم.

## دور ریختن fragmentها (Discarding fragments)

بعضی جلوه‌ها به شفافیت جزئی اهمیت نمی‌دهند، بلکه می‌خواهند بر اساس مقدار رنگ یک texture یا چیزی را نشان بدهند یا اصلاً چیزی نشان ندهند. علف را در نظر بگیرید؛ برای ساختن چیزی مثل علف با کمترین تلاش، معمولاً یک texture علف را روی یک quad دوبعدی می‌چسبانید و آن quad را در صحنه قرار می‌دهید. اما علف دقیقاً شکل یک مربع دوبعدی ندارد، پس فقط می‌خواهید بعضی بخش‌های texture علف را نشان بدهید و بقیه را نادیده بگیرید.

[texture](https://learnopengl.com/img/textures/grass.png) زیر دقیقاً چنین textureای است که یا کاملاً مات است (مقدار alpha برابر `1.0`) یا کاملاً شفاف (مقدار alpha برابر `0.0`) و چیزی بین این دو ندارد. می‌بینید که هر جا علف وجود ندارد، تصویر به‌جای رنگ خودش رنگ پس‌زمینهٔ صفحه را نشان می‌دهد.

![texture علف با شفافیت](assets/advanced-opengl/grass.png "Texture image of grass with transparency")

بنابراین هنگام افزودن پوشش گیاهی به یک صحنه، نمی‌خواهیم یک تصویر مربعی از علف ببینیم، بلکه می‌خواهیم فقط خود علف را نشان بدهیم و از بقیهٔ تصویر عبور کنیم. می‌خواهیم fragmentهایی را که بخش‌های شفاف texture را نشان می‌دهند **دور بریزیم (discard)** و آن fragment را در color buffer ذخیره نکنیم.

پیش از آن، ابتدا باید یاد بگیریم یک texture شفاف را چطور بارگذاری کنیم. برای بارگذاری textureهایی با مقادیر alpha چیز زیادی لازم نیست تغییر کند. `stb_image` در صورت وجود، کانال alpha تصویر را خودکار بارگذاری می‌کند، اما باید در روال تولید texture به <bdi>OpenGL</bdi> بگوییم texture ما حالا از یک کانال alpha استفاده می‌کند:

```csharp
GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba, image.Width, image.Height, 0,
    PixelFormat.Rgba, PixelType.UnsignedByte, image.Data);
```

همچنین مطمئن شوید در fragment shader هر `4` مؤلفهٔ رنگ texture را می‌گیرید، نه فقط مؤلفه‌های RGB:

```glsl
void main()
{
    // FragColor = vec4(vec3(texture(texture1, TexCoords)), 1.0);
    FragColor = texture(texture1, TexCoords);
}
```

حالا که می‌دانیم چگونه textureهای شفاف را بارگذاری کنیم، وقت آن است که آن را با افزودن چند برگ علف به صحنهٔ پایه‌ای که در فصل [depth testing](https://learnopengl.com/Advanced-OpenGL/Depth-testing) معرفی شد، امتحان کنیم.

یک آرایهٔ کوچک از نوع `vector` می‌سازیم که در آن چند بردار `glm::vec3` برای نمایش موقعیت برگ‌های علف اضافه می‌کنیم:

```csharp
List<Vector3> vegetation =
[
    new(-1.5f, 0.0f, -0.48f),
    new( 1.5f, 0.0f,  0.51f),
    new( 0.0f, 0.0f,  0.7f),
    new(-0.3f, 0.0f, -2.3f),
    new( 0.5f, 0.0f, -0.6f),
];
```

هر یک از اشیای علف به‌صورت یک quad واحد رندر می‌شود که texture علف به آن چسبیده است. این یک نمایش سه‌بعدی کامل از علف نیست، اما بسیار کارآمدتر از بارگذاری و رندر تعداد زیادی مدل پیچیده است. با چند ترفند مثل افزودن چرخش‌ها و مقیاس‌های تصادفی می‌توانید با quadها نتایج بسیار قانع‌کننده‌ای بگیرید.

چون texture علف روی یک شیء quad نمایش داده می‌شود، باید دوباره یک VAO دیگر بسازیم، VBO را پر کنیم و vertex attribute pointerهای مناسب را تنظیم کنیم. سپس پس از رندر کف و دو مکعب، برگ‌های علف را رندر می‌کنیم:

```csharp
GL.BindVertexArray(_transparentVao);
GL.BindTexture(TextureTarget.Texture2D, _grassTexture);
for (int i = 0; i < vegetation.Count; i++)
{
    Matrix4 model = Matrix4.CreateTranslation(vegetation[i]);
    _shader.SetMatrix4("model", model);
    GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
}
```

اجرای برنامه حالا کمی شبیه این خواهد بود:

![دور نریختن بخش‌های شفاف texture در OpenGL باعث artifactهای عجیب می‌شود](assets/advanced-opengl/blending_no_discard.png "Not discarding transparent parts of texture results in weird artifacts in OpenGL")

این اتفاق می‌افتد چون <bdi>OpenGL</bdi> به‌طور پیش‌فرض نمی‌داند با مقادیر alpha چه کند و نه اینکه چه زمانی باید آن‌ها را دور بریزد. باید خودمان این کار را دستی انجام دهیم. خوشبختانه به لطف shaderها این کار کاملاً آسان است. GLSL دستور `discard` را به ما می‌دهد که (به‌محض صدا زده شدن) تضمین می‌کند fragment دیگر پردازش نشود و در نتیجه به color buffer نرسد. به لطف این دستور می‌توانیم بررسی کنیم آیا یک fragment مقدار alphaای کمتر از یک آستانهٔ مشخص دارد و اگر دارد، fragment را دور بریزیم، انگار هرگز پردازش نشده است:

```glsl
#version 330 core
out vec4 FragColor;

in vec2 TexCoords;

uniform sampler2D texture1;

void main()
{             
    vec4 texColor = texture(texture1, TexCoords);
    if(texColor.a < 0.1)
        discard;
    FragColor = texColor;
}
```

در اینجا بررسی می‌کنیم رنگ texture نمونه‌برداری‌شده مقدار alphaای کمتر از آستانهٔ `0.1` دارد یا نه و اگر داشت، fragment را دور می‌ریزیم. این fragment shader تضمین می‌کند فقط fragmentهایی را رندر می‌کند که (تقریباً) کاملاً شفاف نیستند. حالا همان‌طور که باید به نظر می‌رسد:

![تصویر برگ‌های علف رندرشده با دور ریختن fragmentها در OpenGL](assets/advanced-opengl/blending_discard.png "Image of grass leaves rendered with fragment discarding in OpenGL")

:::note
توجه کنید که هنگام نمونه‌برداری از textureها در مرزهایشان، <bdi>OpenGL</bdi> مقادیر مرزی را با مقدار تکرارشدهٔ بعدی texture درون‌یابی می‌کند (چون به‌طور پیش‌فرض پارامترهای wrapping را روی `GL_REPEAT` گذاشته‌ایم). این معمولاً مشکلی ندارد، اما چون از مقادیر شفاف استفاده می‌کنیم، بالای تصویر texture مقدار شفافش را با رنگ یکدست مرز پایین درون‌یابی می‌کند. نتیجه یک حاشیهٔ رنگیِ کمی نیمه‌شفاف است که ممکن است دور quad دارای texture ببینید. برای جلوگیری از این، هر زمان از alpha textureهایی استفاده می‌کنید که نمی‌خواهید تکرار شوند، روش wrapping را روی `GL_CLAMP_TO_EDGE` بگذارید:

```csharp
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
```
:::

کد منبع را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/3.1.blending_discard/blending_discard.cpp) پیدا کنید.

## ترکیب رنگ (Blending)

دور ریختن fragmentها خوب و عالی است، اما انعطاف رندر تصاویر نیمه‌شفاف را به ما نمی‌دهد؛ یا fragment را رندر می‌کنیم یا کاملاً دورش می‌ریزیم. برای رندر تصاویری با سطوح مختلف شفافیت باید **blending** را فعال کنیم. مثل بیشتر قابلیت‌های <bdi>OpenGL</bdi>، می‌توانیم blending را با فعال کردن `GL_BLEND` فعال کنیم:

```csharp
GL.Enable(EnableCap.Blend);
```

حالا که blending را فعال کردیم، باید به <bdi>OpenGL</bdi> بگوییم **چگونه** باید واقعاً ترکیب کند.

blending در <bdi>OpenGL</bdi> با معادلهٔ زیر انجام می‌شود:

$$\bar{C}_{result} = \bar{\color{green}C}_{source} * \color{green}F_{source} + \bar{\color{red}C}_{destination} * \color{red}F_{destination}$$

- $\bar{\color{green}C}_{source}$: بردار رنگ مبدأ (source). این رنگ خروجی fragment shader است.
- $\bar{\color{red}C}_{destination}$: بردار رنگ مقصد (destination). این بردار رنگی است که فعلاً در color buffer ذخیره شده است.
- $\color{green}F_{source}$: مقدار ضریب مبدأ (source factor). اثر مقدار alpha را بر رنگ مبدأ تعیین می‌کند.
- $\color{red}F_{destination}$: مقدار ضریب مقصد (destination factor). اثر مقدار alpha را بر رنگ مقصد تعیین می‌کند.

پس از اجرای fragment shader و پاس شدن همهٔ تست‌ها، این **معادلهٔ blend** روی خروجی رنگ fragment و آنچه فعلاً در color buffer است اعمال می‌شود. رنگ‌های مبدأ و مقصد به‌طور خودکار توسط <bdi>OpenGL</bdi> تنظیم می‌شوند، اما ضریب مبدأ و مقصد را می‌توان روی مقداری دلخواه تنظیم کرد. با یک مثال ساده شروع می‌کنیم:

![دو مربع که یکی مقدار alpha کمتر از 1 دارد](assets/advanced-opengl/blending_equation.png "Two squares where one has alpha value lower than 1")

دو مربع داریم و می‌خواهیم مربع سبز نیمه‌شفاف را روی مربع قرمز رسم کنیم. مربع قرمز رنگ مقصد خواهد بود (و بنابراین باید اول در color buffer باشد) و حالا می‌خواهیم مربع سبز را روی مربع قرمز رسم کنیم.

سؤال این است: ضریب‌ها را روی چه مقادیری بگذاریم؟ دست‌کم می‌خواهیم مربع سبز را در مقدار alpha خودش ضرب کنیم، پس می‌خواهیم $F_{src}$ را برابر مقدار alpha بردار رنگ مبدأ، یعنی `0.6` بگذاریم. سپس منطقی است که اجازه بدهیم مربع مقصد سهمی برابر باقی‌ماندهٔ مقدار alpha داشته باشد. اگر مربع سبز ۶۰٪ در رنگ نهایی سهم دارد، می‌خواهیم مربع قرمز ۴۰٪ از رنگ نهایی را بسازد، یعنی `1.0 - 0.6`. پس $F_{destination}$ را برابر یک منهای مقدار alpha بردار رنگ مبدأ می‌گذاریم. بنابراین معادله به این صورت درمی‌آید:

$$\bar{C}_{result} = \begin{pmatrix} \color{red}{0.0} \\ \color{green}{1.0} \\ \color{blue}{0.0} \\ \color{purple}{0.6} \end{pmatrix} * \color{green}{0.6} + \begin{pmatrix} \color{red}{1.0} \\ \color{green}{0.0} \\ \color{blue}{0.0} \\ \color{purple}{1.0} \end{pmatrix} * (\color{red}{1 - 0.6})$$

نتیجه این است که fragmentهای مربع ترکیبی رنگی دارند که ۶۰٪ سبز و ۴۰٪ قرمز است:

![دو container که یکی مقدار alpha کمتر از 1 دارد](assets/advanced-opengl/blending_equation_mixed.png "Two containers where one has alpha value lower than 1")

رنگ حاصل سپس در color buffer ذخیره می‌شود و جایگزین رنگ قبلی می‌شود.

پس این‌ها خوب و عالی است، اما واقعاً چطور به <bdi>OpenGL</bdi> بگوییم از چنین ضریب‌هایی استفاده کند؟ اتفاقاً تابعی برای این کار وجود دارد به نام `glBlendFunc`.

تابع `glBlendFunc(GLenum sfactor, GLenum dfactor)` دو پارامتر می‌خواهد که گزینهٔ **ضریب مبدأ** و **ضریب مقصد** را تنظیم می‌کنند. <bdi>OpenGL</bdi> گزینه‌های زیادی برای تنظیم تعریف کرده که رایج‌ترین آن‌ها را در زیر فهرست می‌کنیم. توجه کنید که بردار رنگ ثابت $\bar{\color{blue}C}_{constant}$ را می‌توان جداگانه با تابع `glBlendColor` تنظیم کرد.

| Option | Value |
|---|---|
| GL_ZERO | ضریب برابر $0$ است. |
| GL_ONE | ضریب برابر $1$ است. |
| GL_SRC_COLOR | ضریب برابر بردار رنگ مبدأ $\bar{\color{green}C}_{source}$ است. |
| GL_ONE_MINUS_SRC_COLOR | ضریب برابر $1$ منهای بردار رنگ مبدأ است: $1 - \bar{\color{green}C}_{source}$. |
| GL_DST_COLOR | ضریب برابر بردار رنگ مقصد $\bar{\color{red}C}_{destination}$ است |
| GL_ONE_MINUS_DST_COLOR | ضریب برابر $1$ منهای بردار رنگ مقصد است: $1 - \bar{\color{red}C}_{destination}$. |
| GL_SRC_ALPHA | ضریب برابر مؤلفهٔ $alpha$ بردار رنگ مبدأ $\bar{\color{green}C}_{source}$ است. |
| GL_ONE_MINUS_SRC_ALPHA | ضریب برابر $1 - alpha$ بردار رنگ مبدأ $\bar{\color{green}C}_{source}$ است. |
| GL_DST_ALPHA | ضریب برابر مؤلفهٔ $alpha$ بردار رنگ مقصد $\bar{\color{red}C}_{destination}$ است. |
| GL_ONE_MINUS_DST_ALPHA | ضریب برابر $1 - alpha$ بردار رنگ مقصد $\bar{\color{red}C}_{destination}$ است. |
| GL_CONSTANT_COLOR | ضریب برابر بردار رنگ ثابت $\bar{\color{blue}C}_{constant}$ است. |
| GL_ONE_MINUS_CONSTANT_COLOR | ضریب برابر $1$ منهای بردار رنگ ثابت $\bar{\color{blue}C}_{constant}$ است. |
| GL_CONSTANT_ALPHA | ضریب برابر مؤلفهٔ $alpha$ بردار رنگ ثابت $\bar{\color{blue}C}_{constant}$ است. |
| GL_ONE_MINUS_CONSTANT_ALPHA | ضریب برابر $1 - alpha$ بردار رنگ ثابت $\bar{\color{blue}C}_{constant}$ است. |

برای به دست آوردن نتیجهٔ blending مثال دو مربع‌مان، می‌خواهیم برای ضریب مبدأ مقدار $alpha$ بردار رنگ مبدأ و برای ضریب مقصد مقدار $1 - alpha$ همان بردار رنگ را بگیریم. این در `glBlendFunc` به این صورت ترجمه می‌شود:

```csharp
GL.BlendFunc(BlendingFactor.SrcAlpha, BlendingFactor.OneMinusSrcAlpha);
```

همچنین می‌توان با `glBlendFuncSeparate` گزینه‌های متفاوتی را برای کانال‌های RGB و alpha به‌طور جداگانه تنظیم کرد:

```csharp
GL.BlendFuncSeparate(BlendingFactorSrc.SrcAlpha, BlendingFactorDest.OneMinusSrcAlpha,
                     BlendingFactorSrc.One, BlendingFactorDest.Zero);
```

این تابع مؤلفه‌های RGB را همان‌طور که قبلاً تنظیم کردیم تنظیم می‌کند، اما اجازه می‌دهد مؤلفهٔ alpha حاصل فقط تحت تأثیر مقدار alpha مبدأ قرار بگیرد.

<bdi>OpenGL</bdi> حتی انعطاف بیشتری هم به ما می‌دهد و اجازه می‌دهد عملگر بین بخش مبدأ و مقصد معادله را تغییر دهیم. در حال حاضر، مؤلفه‌های مبدأ و مقصد با هم جمع می‌شوند، اما اگر بخواهیم می‌توانیم آن‌ها را از هم کم هم بکنیم. تابع `glBlendEquation(GLenum mode)` اجازه می‌دهد این عملیات را تنظیم کنیم و ۵ گزینهٔ ممکن دارد:

- `GL_FUNC_ADD`: پیش‌فرض است و هر دو رنگ را با هم جمع می‌کند: $\bar{C}_{result} = \color{green}{Src} + \color{red}{Dst}$.
- `GL_FUNC_SUBTRACT`: هر دو رنگ را از هم کم می‌کند: $\bar{C}_{result} = \color{green}{Src} - \color{red}{Dst}$.
- `GL_FUNC_REVERSE_SUBTRACT`: هر دو رنگ را از هم کم می‌کند اما ترتیب را برعکس می‌کند: $\bar{C}_{result} = \color{red}{Dst} - \color{green}{Src}$.
- `GL_MIN`: کمینهٔ مؤلفه‌به‌مؤلفهٔ دو رنگ را می‌گیرد: $\bar{C}_{result} = min(\color{red}{Dst}, \color{green}{Src})$.
- `GL_MAX`: بیشینهٔ مؤلفه‌به‌مؤلفهٔ دو رنگ را می‌گیرد: $\bar{C}_{result} = max(\color{red}{Dst}, \color{green}{Src})$.

معمولاً می‌توانیم به‌سادگی فراخوانی `glBlendEquation` را حذف کنیم، چون `GL_FUNC_ADD` معادلهٔ blending ترجیحی برای بیشتر عملیات است، اما اگر واقعاً سعی می‌کنید از مدار جریان اصلی (mainstream) خارج شوید، هر یک از معادله‌های دیگر ممکن است نیازتان را برآورده کند.

## رندر textureهای نیمه‌شفاف (Rendering semi-transparent textures)

حالا که می‌دانیم <bdi>OpenGL</bdi> در رابطه با blending چگونه کار می‌کند، وقت آن است که با افزودن چند پنجرهٔ نیمه‌شفاف دانشمان را آزمایش کنیم. از همان صحنهٔ ابتدای این فصل استفاده می‌کنیم، اما به‌جای رندر texture علف، حالا از texture [پنجرهٔ شفاف](https://learnopengl.com/img/advanced/blending_transparent_window.png) ابتدای این فصل استفاده می‌کنیم.

اول، هنگام مقداردهی اولیه blending را فعال می‌کنیم و تابع blending مناسب را تنظیم می‌کنیم:

```csharp
GL.Enable(EnableCap.Blend);
GL.BlendFunc(BlendingFactor.SrcAlpha, BlendingFactor.OneMinusSrcAlpha);
```

چون blending را فعال کرده‌ایم، دیگر لازم نیست fragmentها را دور بریزیم، پس fragment shader را به نسخهٔ اصلی‌اش برمی‌گردانیم:

```glsl
#version 330 core
out vec4 FragColor;

in vec2 TexCoords;

uniform sampler2D texture1;

void main()
{             
    FragColor = texture(texture1, TexCoords);
}
```

این بار (هر زمان <bdi>OpenGL</bdi> یک fragment را رندر می‌کند) رنگ fragment فعلی را بر اساس مقدار alpha مربوط به `FragColor` با رنگ fragmentی که فعلاً در color buffer است ترکیب می‌کند. چون بخش شیشهٔ texture پنجره نیمه‌شفاف است، باید بتوانیم با نگاه کردن از میان این پنجره بقیهٔ صحنه را ببینیم.

![صحنهٔ blend‌شده در OpenGL که در آن ترتیب نادرست است](assets/advanced-opengl/blending_incorrect_order.png "A blended scene in OpenGL where order is incorrect.")

اما اگر دقیق‌تر نگاه کنید، ممکن است متوجه شوید چیزی درست نیست. بخش‌های شفاف پنجرهٔ جلویی پنجره‌های پس‌زمینه را می‌پوشانند. چرا این اتفاق می‌افتد؟

دلیلش این است که depth testing همراه با blending کمی حساس کار می‌کند. هنگام نوشتن در depth buffer، depth test اهمیت نمی‌دهد fragment شفافیت دارد یا نه، پس بخش‌های شفاف مثل هر مقدار دیگر در depth buffer نوشته می‌شوند. نتیجه این است که پنجره‌های پس‌زمینه مثل هر شیء مات دیگری از نظر عمق تست می‌شوند و شفافیت نادیده گرفته می‌شود. با اینکه بخش شفاف باید پنجره‌های پشتش را نشان بدهد، depth test آن‌ها را دور می‌ریزد.

بنابراین نمی‌توانیم پنجره‌ها را به هر ترتیبی که می‌خواهیم رندر کنیم و انتظار داشته باشیم depth buffer همهٔ مشکلاتمان را حل کند؛ blending اینجاست که کمی دردسرساز می‌شود. برای اینکه مطمئن شویم پنجره‌ها پنجره‌های پشت خود را نشان می‌دهند، باید ابتدا پنجره‌های پس‌زمینه را رسم کنیم. یعنی باید پنجره‌ها را دستی از دورترین به نزدیک‌ترین مرتب کنیم و خودمان بر آن اساس رسم کنیم.

:::note
توجه کنید که برای اشیای کاملاً شفاف مثل برگ‌های علف، این امکان را داریم که به‌جای blend کردن fragmentهای شفاف، آن‌ها را دور بریزیم، که چند تا از این دردسرها را از ما برمی‌دارد (بدون مشکل عمق).
:::

## ترتیب را به‌هم نزنید (Don't break the order)

برای اینکه blending برای چند شیء کار کند، باید دورترین شیء را اول و نزدیک‌ترین شیء را آخر رسم کنیم. اشیای معمولیِ غیر blend‌شده را همچنان می‌توان با depth buffer به‌صورت عادی رسم کرد، پس لازم نیست مرتب شوند. فقط باید مطمئن شویم پیش از رسم اشیای شفاف (مرتب‌شده) رسم شده باشند. هنگام رسم صحنه‌ای با اشیای غیرشفاف و شفاف، طرح کلی معمولاً به این صورت است:

1. ابتدا همهٔ اشیای مات را رسم کنید.
2. همهٔ اشیای شفاف را مرتب کنید.
3. همهٔ اشیای شفاف را به ترتیب مرتب‌شده رسم کنید.

یک روش مرتب‌سازی اشیای شفاف، گرفتن فاصلهٔ شیء از دید بیننده است. این را می‌توان با گرفتن فاصله بین بردار موقعیت دوربین و بردار موقعیت شیء به دست آورد. سپس این فاصله را همراه با بردار موقعیت متناظر در یک ساختار داده از نوع `map` از کتابخانهٔ STL ذخیره می‌کنیم. `map` مقادیرش را به‌طور خودکار بر اساس کلیدها مرتب می‌کند، پس وقتی همهٔ موقعیت‌ها را با فاصله‌شان به‌عنوان کلید اضافه کنیم، به‌طور خودکار بر اساس مقدار فاصله مرتب می‌شوند:

```csharp
SortedDictionary<float, Vector3> sorted = [];
for (int i = 0; i < windows.Count; i++)
{
    float distance = (_camera.Position - windows[i]).Length;
    sorted[distance] = windows[i];
}
```

نتیجه یک شیء ظرف مرتب‌شده است که هر یک از موقعیت‌های پنجره را بر اساس مقدار کلید `distance` آن‌ها از کمترین تا بیشترین فاصله ذخیره می‌کند.

سپس این بار هنگام رندر، هر یک از مقادیر map را به ترتیب معکوس (از دورترین به نزدیک‌ترین) می‌گیریم و پنجره‌های متناظر را به ترتیب درست رسم می‌کنیم:

```csharp
foreach (KeyValuePair<float, Vector3> entry in sorted.Reverse())
{
    Matrix4 model = Matrix4.CreateTranslation(entry.Value);
    _shader.SetMatrix4("model", model);
    GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
}
```

یک reverse iterator از `map` می‌گیریم تا همهٔ آیتم‌ها را به ترتیب معکوس پیمایش کنیم و سپس هر quad پنجره را به موقعیت پنجرهٔ متناظر انتقال (translate) می‌دهیم. این رویکرد نسبتاً ساده برای مرتب‌سازی اشیای شفاف مشکل قبلی را حل می‌کند و حالا صحنه این‌طور به نظر می‌رسد:

![تصویر یک صحنهٔ OpenGL با blending فعال، اشیا از دور به نزدیک مرتب شده‌اند](assets/advanced-opengl/blending_sorted.png "Image of an OpenGL scene with blending enabled, objects are sorted from far to near")

کد منبع کامل همراه با مرتب‌سازی را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/3.2.blending_sort/blending_sorted.cpp) پیدا کنید.

با اینکه این رویکرد مرتب‌سازی اشیا بر اساس فاصله‌شان برای این سناریوی خاص خوب کار می‌کند، چرخش‌ها، مقیاس‌دهی یا هر تبدیل دیگری را در نظر نمی‌گیرد و اشیایی با شکل‌های عجیب به معیاری متفاوت از یک بردار موقعیت ساده نیاز دارند.

مرتب‌سازی اشیا در صحنه کاری دشوار است که به‌شدت به نوع صحنه‌ای که دارید بستگی دارد، تا چه رسد به توان پردازشی اضافه‌ای که هزینه می‌برد. رندر کامل یک صحنه با اشیای جامد و شفاف اصلاً کار آسانی نیست. تکنیک‌های پیشرفته‌تری مثل **order independent transparency** هم وجود دارد، اما این‌ها خارج از حوصلهٔ این فصل هستند. فعلاً باید با blending معمولی اشیایتان سر کنید، اما اگر دقت کنید و محدودیت‌ها را بدانید، می‌توانید پیاده‌سازی‌های blending کاملاً قابل‌قبولی به دست آورید.

:::translator-note
**نمونهٔ C# این فصل:** `samples/22-blending` (همان صحنهٔ depth testing، با texture‌های `grass.png` و `blending_transparent_window.png` که از رسانه‌های همین صفحه در `samples/resources/textures` کپی شده‌اند). صفحه دو برنامهٔ جدا (`3.1` علف با discard و `3.2` پنجره با blending) را فقط لینک می‌کند؛ در نمونهٔ ما هر دو در یک پروژه‌اند: کلید `1` = علف با `discard`، کلید `2` = پنجره‌ها با blending (پیش‌فرض)، و کلید `S` مرتب‌سازی پنجره‌ها را روشن/خاموش می‌کند تا اثر ترتیب غلط را ببینید. `useDiscard` یک uniform است که بین دو fragment shader متن انتخاب می‌کند. هر دو فهرست علف و پنجره در نمونه همان فهرست `_vegetation` هستند. چون تصویر با `stbi_set_flip_vertically_on_load(1)` برعکس بارگذاری می‌شود، texture coordinate quad استاندارد است (بالا `v = 1`) و textureهای دارای alpha با `ClampToEdge` بارگذاری می‌شوند. برای رسم مرتب‌شده، `sorted.Reverse()` همان reverse iterator است؛ کلید `SortedDictionary` مثل `std::map` یکتاست، پس دو پنجره با فاصلهٔ دقیقاً برابر یکدیگر را بازنویسی می‌کنند.

امضاهای OpenTK 4.9.4 را از فایل XML مستندات بستهٔ `OpenTK.Graphics` بررسی کردیم: `GL.BlendFunc(BlendingFactor, BlendingFactor)`، `GL.BlendFuncSeparate(BlendingFactorSrc, BlendingFactorDest, BlendingFactorSrc, BlendingFactorDest)`، `GL.BlendEquation(BlendEquationMode)`، `GL.DepthMask(bool)` (و برای فصل قبل `GL.StencilFunc/StencilOp/StencilMask`) وجود دارند. معادل‌ها: `GL_BLEND` ← `EnableCap.Blend`؛ `GL_SRC_ALPHA` ← `BlendingFactor.SrcAlpha` (یا `BlendingFactorSrc.SrcAlpha`)؛ `GL_ONE_MINUS_SRC_ALPHA` ← `OneMinusSrcAlpha`؛ `GL_FUNC_ADD` ← `BlendEquationMode.FuncAdd` و همین‌طور `FuncSubtract`، `FuncReverseSubtract`، `Min`، `Max`. نمونه روی ماشین ما کامپایل یا اجرا نشده است.
:::

:::tabs
```csharp include=samples/22-blending/MainWindow.xaml.cs title="22-blending / MainWindow.xaml.cs"
```

```glsl include=samples/22-blending/shaders/blending.vs title="shaders/blending.vs"
```

```glsl include=samples/22-blending/shaders/blending.fs title="shaders/blending.fs"
```
:::
