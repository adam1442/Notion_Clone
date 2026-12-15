---
id: Advanced-OpenGL/Depth-testing
title: Depth testing
titleFa: تست عمق (Depth testing)
---

در فصل [دستگاه‌های مختصات](https://learnopengl.com/Getting-started/Coordinate-Systems) یک container سه‌بعدی رندر کردیم و از یک **depth buffer** استفاده کردیم تا مانع شویم مثلث‌هایی که باید پشت مثلث‌های دیگر باشند جلوتر رندر شوند. در این فصل می‌خواهیم کمی بیشتر دربارهٔ **مقادیر عمق (depth values)** که depth buffer (یا z-buffer) ذخیره می‌کند و اینکه واقعاً چگونه تعیین می‌کند یک fragment جلوتر است یا نه توضیح بدهیم.

depth buffer یک buffer است که درست مثل **color buffer** (که همهٔ رنگ‌های fragmentها را ذخیره می‌کند: خروجی بصری)، به‌ازای هر fragment اطلاعات ذخیره می‌کند و عرض و ارتفاعی برابر color buffer دارد. depth buffer به‌طور خودکار توسط سیستم پنجره‌بندی (windowing system) ساخته می‌شود و مقادیر عمقش را به‌صورت float های `16`، `24` یا `32` بیتی ذخیره می‌کند. در بیشتر سیستم‌ها depth bufferای با دقت `24` بیت می‌بینید.

وقتی depth testing فعال باشد، <bdi>OpenGL</bdi> مقدار عمق یک fragment را با محتوای depth buffer مقایسه می‌کند. <bdi>OpenGL</bdi> یک depth test انجام می‌دهد و اگر این تست پاس شود، fragment رندر می‌شود و depth buffer با مقدار عمق جدید به‌روز می‌شود. اگر depth test شکست بخورد، fragment دور ریخته می‌شود.

depth testing در screen space و پس از اجرای fragment shader انجام می‌شود (و بعد از stencil test که در فصل [بعدی](https://learnopengl.com/Advanced-OpenGL/Stencil-testing) به آن می‌رسیم). مختصات screen space مستقیماً به viewport که با تابع `glViewport` در <bdi>OpenGL</bdi> تعریف شده مربوط است و در fragment shader از طریق متغیر داخلی `gl_FragCoord` در GLSL قابل دسترسی است. مؤلفه‌های x و y در `gl_FragCoord` مختصات screen space مربوط به fragment را نشان می‌دهند ((0,0) گوشهٔ پایین-چپ است). متغیر `gl_FragCoord` یک مؤلفهٔ z هم دارد که مقدار عمق fragment را در بر دارد. این مقدار z همان مقداری است که با محتوای depth buffer مقایسه می‌شود.

:::note
امروزه بیشتر GPUها از قابلیتی سخت‌افزاری به نام **early depth testing** پشتیبانی می‌کنند. early depth testing اجازه می‌دهد depth test پیش از اجرای fragment shader انجام شود. هر زمان که مشخص باشد یک fragment قرار نیست دیده شود (پشت اشیای دیگر است)، می‌توانیم آن را زودهنگام دور بریزیم.\
\
fragment shaderها معمولاً کاملاً پرهزینه‌اند، پس هر جا بتوانیم از اجرای آن‌ها جلوگیری کنیم باید این کار را بکنیم. محدودیتی که برای early depth testing روی fragment shader وجود دارد این است که نباید مقدار عمق fragment را بنویسید. اگر یک fragment shader در مقدار عمقش بنویسد، early depth testing ممکن نیست؛ <bdi>OpenGL</bdi> نمی‌تواند از قبل مقدار عمق را بفهمد.
:::

depth testing به‌صورت پیش‌فرض غیرفعال است، پس برای فعال کردنش باید آن را با گزینهٔ `GL_DEPTH_TEST` فعال کنیم:

```csharp
GL.Enable(EnableCap.DepthTest);
```

وقتی فعال شد، <bdi>OpenGL</bdi> اگر fragmentها depth test را پاس کنند، مقادیر z آن‌ها را به‌طور خودکار در depth buffer ذخیره می‌کند و اگر شکست بخورند، آن‌ها را مطابق آن دور می‌ریزد. اگر depth testing را فعال کرده‌اید، باید depth buffer را هم پیش از هر فریم با `GL_DEPTH_BUFFER_BIT` پاک کنید؛ در غیر این صورت با مقادیر عمق فریم قبل گیر می‌افتید:

```csharp
GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
```

سناریوهایی قابل تصور هستند که در آن‌ها می‌خواهید depth test را روی همهٔ fragmentها انجام دهید و بر اساس آن دور بریزیدشان، اما depth buffer را **به‌روز نکنید**. در اصل، شما (به‌طور موقت) از یک depth buffer **فقط‌خواندنی (read-only)** استفاده می‌کنید. <bdi>OpenGL</bdi> به ما اجازه می‌دهد با تنظیم depth mask روی `GL_FALSE` نوشتن در depth buffer را غیرفعال کنیم:

```csharp
GL.DepthMask(false);
```

توجه کنید که این فقط وقتی اثر دارد که depth testing فعال باشد.

## تابع depth test (Depth test function)

<bdi>OpenGL</bdi> اجازه می‌دهد عملگرهای مقایسه‌ای را که برای depth test استفاده می‌کند تغییر دهیم. این به ما امکان می‌دهد کنترل کنیم <bdi>OpenGL</bdi> چه زمانی باید fragmentها را پاس کند یا دور بریزد و چه زمانی depth buffer را به‌روز کند. می‌توانیم عملگر مقایسه (یا depth function) را با صدا زدن `glDepthFunc` تنظیم کنیم:

```csharp
GL.DepthFunc(DepthFunction.Less);
```

این تابع چند عملگر مقایسه می‌پذیرد که در جدول زیر فهرست شده‌اند:

| Function | Description |
|---|---|
| GL_ALWAYS | depth test همیشه پاس می‌شود. |
| GL_NEVER | depth test هرگز پاس نمی‌شود. |
| GL_LESS | اگر مقدار عمق fragment کمتر از مقدار عمق ذخیره‌شده باشد پاس می‌شود. |
| GL_EQUAL | اگر مقدار عمق fragment برابر مقدار عمق ذخیره‌شده باشد پاس می‌شود. |
| GL_LEQUAL | اگر مقدار عمق fragment کمتر یا مساوی مقدار عمق ذخیره‌شده باشد پاس می‌شود. |
| GL_GREATER | اگر مقدار عمق fragment بیشتر از مقدار عمق ذخیره‌شده باشد پاس می‌شود. |
| GL_NOTEQUAL | اگر مقدار عمق fragment با مقدار عمق ذخیره‌شده برابر نباشد پاس می‌شود. |
| GL_GEQUAL | اگر مقدار عمق fragment بیشتر یا مساوی مقدار عمق ذخیره‌شده باشد پاس می‌شود. |

به‌طور پیش‌فرض از depth function با نام `GL_LESS` استفاده می‌شود که همهٔ fragmentهایی را که مقدار عمقشان بیشتر یا مساوی مقدار فعلی depth buffer است دور می‌ریزد.

بیایید اثر تغییر depth function را بر خروجی بصری نشان دهیم. از یک ساختار کد تازه استفاده می‌کنیم که یک صحنهٔ ساده با دو مکعب texture‌دار روی یک کف texture‌دار و بدون نورپردازی نمایش می‌دهد. کد منبع را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/1.1.depth_testing/depth_testing.cpp) پیدا کنید.

در کد منبع depth function را به `GL_ALWAYS` تغییر دادیم:

```csharp
GL.Enable(EnableCap.DepthTest);
GL.DepthFunc(DepthFunction.Always);
```

این رفتاری مشابه حالتی را شبیه‌سازی می‌کند که اگر depth testing را فعال نکرده بودیم به دست می‌آمد. depth test همیشه پاس می‌شود، پس fragmentهایی که آخر از همه رسم می‌شوند جلوتر از fragmentهایی که قبلاً رسم شده‌اند رندر می‌شوند، حتی اگر باید جلو بودند. چون صفحهٔ کف را آخر از همه رسم کردیم، fragmentهای صفحه روی هر یک از fragmentهای قبلاً نوشته‌شدهٔ containerها می‌نویسند:

![Depth testing در OpenGL با GL_ALWAYS به‌عنوان depth function](assets/advanced-opengl/depth_testing_func_always.png "Depth testing in OpenGL with GL_ALWAYS as depth function")

برگرداندن همه‌چیز به `GL_LESS` صحنه‌ای از همان نوع آشنایمان را به ما می‌دهد:

![Depth testing در OpenGL با GL_LESS به‌عنوان depth function](assets/advanced-opengl/depth_testing_func_less.png "Depth testing in OpenGL with GL_LESS as depth function")

## دقت مقدار عمق (Depth value precision)

depth buffer مقادیر عمق بین `0.0` و `1.0` را در بر دارد و محتوایش را با مقادیر z همهٔ اشیای صحنه، آن‌طور که از دید بیننده دیده می‌شوند، مقایسه می‌کند. این مقادیر z در view space می‌توانند هر مقداری بین صفحه‌های `near` و `far` مربوط به frustum پروجکشن باشند. بنابراین به راهی نیاز داریم تا این مقادیر z در view-space را به بازهٔ `[0,1]` تبدیل کنیم و یکی از راه‌ها تبدیل خطی آن‌هاست. معادلهٔ (خطی) زیر مقدار z را به یک مقدار عمق بین `0.0` و `1.0` تبدیل می‌کند:

$$F_{depth} = \frac{z - near}{far - near}$$

در اینجا $near$ و $far$ مقادیر *near* و *far* هستند که برای تنظیم frustum قابل‌مشاهده به ماتریس projection می‌دادیم (به [دستگاه‌های مختصات](https://learnopengl.com/Getting-started/Coordinate-Systems) نگاه کنید). این معادله مقدار عمق $z$ داخل frustum را می‌گیرد و آن را به بازهٔ `[0,1]` تبدیل می‌کند. رابطهٔ بین مقدار z و مقدار عمق متناظرش در نمودار زیر نشان داده شده است:

![نمودار مقادیر عمق در OpenGL به‌صورت یک تابع خطی](assets/advanced-opengl/depth_linear_graph.png "Graph of depth values in OpenGL as a linear function")

:::note
توجه کنید که همهٔ معادله‌ها وقتی شیء نزدیک است مقدار عمقی نزدیک به `0.0` و وقتی شیء نزدیک صفحهٔ far است مقدار عمقی نزدیک به `1.0` می‌دهند.
:::

با این حال در عمل، یک **depth buffer خطی (linear depth buffer)** مثل این تقریباً هرگز استفاده نمی‌شود. به‌دلیل ویژگی‌های projection، یک معادلهٔ عمق غیرخطی استفاده می‌شود که متناسب با 1/z است. نتیجه این است که وقتی z کوچک است دقت بسیار زیادی داریم و وقتی z دور است دقت بسیار کمتری.

چون تابع غیرخطی متناسب با 1/z است، مقادیر z بین `1.0` و `2.0` مقادیر عمقی بین `1.0` و `0.5` می‌دهند که نصف بازهٔ [0,1] است و در z های کوچک دقت بسیار بزرگی به ما می‌دهد. مقادیر z بین `50.0` و `100.0` فقط ۲٪ از بازهٔ [0,1] را شامل می‌شوند. چنین معادله‌ای که فاصله‌های near و far را هم در نظر می‌گیرد در زیر آمده است:

$$F_{depth} = \frac{1/z - 1/near}{1/far - 1/near}$$

اگر دقیقاً نمی‌دانید در این معادله چه خبر است نگران نباشید. نکتهٔ مهمی که باید به یاد داشته باشید این است که مقادیر depth buffer در clip-space خطی نیستند (در view-space پیش از اعمال ماتریس projection خطی‌اند). مقدار `0.5` در depth buffer به این معنی نیست که مقدار z پیکسل در میانهٔ frustum است؛ مقدار z آن vertex در واقع کاملاً نزدیک صفحهٔ near است! رابطهٔ غیرخطی بین مقدار z و مقدار حاصل در depth buffer را می‌توانید در نمودار زیر ببینید:

![نمودار مقادیر عمق در OpenGL به‌صورت یک تابع غیرخطی](assets/advanced-opengl/depth_non_linear_graph.png "Graph of depth values in OpenGL as a non-linear function")

همان‌طور که می‌بینید، مقادیر عمق به‌شدت توسط مقادیر کوچک z تعیین می‌شوند و به اشیای نزدیک دقت عمق زیادی می‌دهند. معادلهٔ تبدیل مقادیر z (از دید بیننده) درون ماتریس projection گنجانده شده است، پس وقتی مختصات vertexها را از view به clip و سپس به screen-space تبدیل می‌کنیم، معادلهٔ غیرخطی اعمال می‌شود.

اثر این معادلهٔ غیرخطی وقتی سعی می‌کنیم depth buffer را مصور (visualize) کنیم خیلی زود آشکار می‌شود.

## مصورسازی depth buffer (Visualizing the depth buffer)

می‌دانیم مؤلفهٔ z از بردار داخلی `gl_FragCoord` در fragment shader مقدار عمق آن fragment خاص را در بر دارد. اگر این مقدار عمق fragment را به‌عنوان رنگ خروجی بدهیم، می‌توانیم مقادیر عمق همهٔ fragmentهای صحنه را نمایش دهیم:

```glsl
void main()
{             
    FragColor = vec4(vec3(gl_FragCoord.z), 1.0);
}
```

اگر بعد از این برنامه را اجرا کنید، احتمالاً متوجه می‌شوید همه‌چیز سفید است و به نظر می‌رسد همهٔ مقادیر عمق ما حداکثر مقدار عمق یعنی `1.0` هستند. پس چرا هیچ‌کدام از مقادیر عمق به `0.0` نزدیک‌تر و در نتیجه تیره‌تر نیستند؟

در بخش قبل توضیح دادیم که مقادیر عمق در screen space غیرخطی هستند، یعنی برای مقادیر کوچک z دقت بسیار بالا و برای مقادیر بزرگ z دقت پایینی دارند. مقدار عمق fragment با فاصله به‌سرعت افزایش می‌یابد، پس تقریباً همهٔ vertexها مقادیری نزدیک به `1.0` دارند. اگر با دقت واقعاً نزدیک یک شیء برویم، سرانجام ممکن است ببینید رنگ‌ها تیره‌تر می‌شوند و مقادیر z آن‌ها کوچک‌تر:

![depth buffer مصورشده در OpenGL و GLSL](assets/advanced-opengl/depth_testing_visible_depth.png "Depth buffer visualized in OpenGL and GLSL")

این به‌روشنی غیرخطی بودن مقدار عمق را نشان می‌دهد. اشیای نزدیک اثر بسیار بیشتری بر مقدار عمق دارند تا اشیای دور. فقط چند اینچ حرکت می‌تواند رنگ‌ها را از تیره به کاملاً سفید ببرد.

با این حال می‌توانیم مقادیر عمق غیرخطی fragment را به همتای خطی‌اش برگردانیم. برای این کار در اصل باید فرایند projection را فقط برای مقادیر عمق معکوس کنیم. این یعنی ابتدا باید مقادیر عمق را از بازهٔ `[0,1]` دوباره به مختصات دستگاه نرمال‌شده (normalized device coordinates) در بازهٔ `[-1,1]` تبدیل کنیم. سپس می‌خواهیم معادلهٔ غیرخطی (معادلهٔ ۲) را همان‌طور که در ماتریس projection انجام شده معکوس کنیم و این معادلهٔ معکوس را روی مقدار عمق حاصل اعمال کنیم. نتیجه یک مقدار عمق خطی است.

ابتدا مقدار عمق را به NDC تبدیل می‌کنیم که چندان سخت نیست:

```glsl
float ndc = depth * 2.0 - 1.0;
```

سپس مقدار `ndc` حاصل را می‌گیریم و تبدیل معکوس را اعمال می‌کنیم تا مقدار عمق خطی‌اش را به دست آوریم:

```glsl
float linearDepth = (2.0 * near * far) / (far + near - ndc * (far - near));
```

این معادله از ماتریس projection برای غیرخطی کردن مقادیر عمق استخراج شده و مقادیر عمقی بین `near` و `far` برمی‌گرداند. این [مقالهٔ پرمحتوای ریاضی](http://www.songho.ca/opengl/gl_projectionmatrix.html) ماتریس projection را برای خوانندهٔ علاقه‌مند با جزئیات فراوان توضیح می‌دهد؛ همچنین نشان می‌دهد معادله‌ها از کجا می‌آیند.

fragment shader کامل که عمق غیرخطی در screen-space را به یک مقدار عمق خطی تبدیل می‌کند به این شکل است:

```glsl
#version 330 core
out vec4 FragColor;

float near = 0.1; 
float far  = 100.0; 
  
float LinearizeDepth(float depth) 
{
    float z = depth * 2.0 - 1.0; // back to NDC 
    return (2.0 * near * far) / (far + near - z * (far - near));	
}

void main()
{             
    float depth = LinearizeDepth(gl_FragCoord.z) / far; // divide by far for demonstration
    FragColor = vec4(vec3(depth), 1.0);
}
```

چون مقادیر عمق خطی‌شده از `near` تا `far` تغییر می‌کنند، بیشتر مقادیرش بالاتر از `1.0` خواهند بود و کاملاً سفید نمایش داده می‌شوند. با تقسیم مقدار عمق خطی بر `far` در تابع `main`، مقدار عمق خطی را به بازهٔ [`0`، `1`] تبدیل می‌کنیم. به این ترتیب می‌توانیم ببینیم هرچه fragmentها به صفحهٔ far مربوط به frustum پروجکشن نزدیک‌تر می‌شوند، صحنه به‌تدریج روشن‌تر می‌شود، که برای اهداف مصورسازی بهتر کار می‌کند.

اگر حالا برنامه را اجرا کنیم مقادیر عمقی به دست می‌آوریم که نسبت به فاصله خطی هستند. سعی کنید در صحنه حرکت کنید تا ببینید مقادیر عمق به‌صورت خطی تغییر می‌کنند.

![depth buffer مصورشده در OpenGL و GLSL به‌صورت مقادیر خطی](assets/advanced-opengl/depth_testing_visible_linear.png "Depth buffer visualized in OpenGL and GLSL as linear values")

رنگ‌ها بیشتر سیاه هستند چون مقادیر عمق به‌صورت خطی از صفحهٔ `near` (`0.1`) تا صفحهٔ `far` (`100`) تغییر می‌کنند که هنوز نسبتاً از ما دور است. نتیجه این است که ما نسبتاً به صفحهٔ near نزدیکیم و بنابراین مقادیر عمق کمتر (تیره‌تر) می‌گیریم.

## Z-fighting

یک artifact بصری رایج وقتی ممکن است رخ دهد که دو صفحه یا مثلث آن‌قدر به هم نزدیک و هم‌راستا باشند که depth buffer دقت کافی ندارد تا بفهمد کدام یک از دو شکل جلوی دیگری است. نتیجه این است که دو شکل پیوسته به نظر می‌رسد ترتیبشان را عوض می‌کنند که الگوهای عجیب و پراشکال ایجاد می‌کند. به این پدیده **z-fighting** گفته می‌شود، چون به نظر می‌رسد شکل‌ها سر اینکه کدام بالا قرار بگیرد با هم می‌جنگند.

در صحنه‌ای که تا اینجا استفاده کرده‌ایم چند نقطه وجود دارد که z-fighting در آن‌ها قابل مشاهده است. containerها دقیقاً در ارتفاع کف قرار گرفته‌اند، یعنی صفحهٔ پایین container با صفحهٔ کف همصفحه (coplanar) است. در این صورت مقادیر عمق هر دو صفحه یکسان است و depth test حاصل راهی برای تشخیص اینکه کدام یک درست است ندارد.

اگر دوربین را داخل یکی از containerها ببرید، اثر به‌وضوح دیده می‌شود: بخش پایین container پیوسته به‌صورت زیگزاگی بین صفحهٔ container و صفحهٔ کف جابه‌جا می‌شود:

![نمایش z-fighting در OpenGL](assets/advanced-opengl/depth_testing_z_fighting.png "Demonstration of Z-fighting in OpenGL")

z-fighting یک مشکل رایج در depth bufferهاست و معمولاً وقتی اشیا دورتر باشند بیشتر به چشم می‌آید (چون depth buffer در z های بزرگ‌تر دقت کمتری دارد). z-fighting را نمی‌توان به‌طور کامل جلوگیری کرد، اما چند ترفند وجود دارد که به کاهش یا جلوگیری کامل از z-fighting در صحنه‌تان کمک می‌کند.

### جلوگیری از z-fighting (Prevent z-fighting)

اولین و مهم‌ترین ترفند این است که *هرگز اشیا را طوری خیلی نزدیک هم قرار ندهید که بعضی از مثلث‌هایشان تقریباً روی هم بیفتند*. با ایجاد یک offset کوچک بین دو شیء می‌توانید z-fighting بین آن دو شیء را کاملاً از بین ببرید. در مورد containerها و صفحه، می‌توانستیم به‌راحتی containerها را کمی در جهت مثبت y بالا ببریم. این تغییر کوچک در موقعیت containerها احتمالاً اصلاً قابل‌توجه نخواهد بود و z-fighting را کاملاً از بین می‌برد. با این حال، این کار نیازمند مداخلهٔ دستی برای هر شیء و آزمون دقیق است تا مطمئن شویم هیچ شیئی در صحنه z-fighting تولید نمی‌کند.

ترفند دوم این است که *صفحهٔ near را تا حد ممکن دور بگذارید*. در یکی از بخش‌های قبل بحث کردیم که دقت وقتی نزدیک صفحهٔ `near` هستیم فوق‌العاده زیاد است، پس اگر صفحهٔ `near` را از بیننده دور کنیم، دقت بسیار بیشتری روی کل بازهٔ frustum خواهیم داشت. با این حال، دور گذاشتن بیش از حد صفحهٔ `near` ممکن است باعث clip شدن اشیای نزدیک شود، پس معمولاً پیدا کردن بهترین فاصلهٔ `near` برای صحنه‌تان مسئلهٔ تنظیم و آزمایش است.

ترفند عالی دیگر، به قیمت مقداری کارایی، *استفاده از depth buffer با دقت بالاتر* است. بیشتر depth bufferها دقت `24` بیتی دارند، اما بیشتر GPUها امروزه از depth bufferهای `32` بیتی پشتیبانی می‌کنند که دقت را به‌طور قابل‌توجهی افزایش می‌دهد. پس به قیمت مقداری کارایی، دقت بسیار بیشتری در depth testing به دست می‌آورید و z-fighting کاهش می‌یابد.

۳ تکنیکی که بحث کردیم رایج‌ترین و ساده‌ترین تکنیک‌های ضد z-fighting هستند. تکنیک‌های دیگری هم وجود دارند که کار بسیار بیشتری لازم دارند و باز هم z-fighting را کاملاً از بین نمی‌برند. z-fighting مسئله‌ای رایج است، اما اگر از ترکیب مناسبی از تکنیک‌های فهرست‌شده استفاده کنید، احتمالاً مجبور نخواهید بود زیاد با آن سروکله بزنید.

:::translator-note
**نمونهٔ C# این فصل:** `samples/20-depth-testing` (دو مکعب marble روی کف metal، بدون نورپردازی؛ textureهای `marble.jpg` و `metal.png` از مخزن LearnOpenGL به `samples/resources/textures` اضافه شده‌اند). صفحه خودِ کد منبع نمونه را فقط لینک می‌کند و در متن نیاورده؛ داده‌های مکعب را از نمونه‌های قبلی (حذف normal) و کف و جای دو مکعب را (کف در `y = -0.5`، مکعب‌ها در `(-1, 0, -1)` و `(2, 0, 0)`، و texture coordinate تا ۲ با `Repeat`) مطابق توضیح صفحه و ساختار ذکرشده بازسازی کرده‌ایم. برای آزمایش بدون ویرایش کد: کلید `1` = `DepthFunction.Less` (پیش‌فرض)، `2` = `DepthFunction.Always`، و `V` بین سه حالت «صحنه»، «عمق غیرخطی (`gl_FragCoord.z`)» و «عمق خطی‌شده (`LinearizeDepth(...) / far`)» می‌چرخد. مقدار `visualize` یک uniform است که در fragment shader بین سه کد صفحه انتخاب می‌کند؛ این سوئیچ خودِ نمونه است نه متن صفحه. `near = 0.1` و `far = 100` در shader باید با `Matrix4.CreatePerspectiveFieldOfView(..., 0.1f, 100.0f)` یکی باشد.

معادل ثابت‌های OpenGL در OpenTK: `GL_DEPTH_TEST` ← `EnableCap.DepthTest`؛ `GL_DEPTH_BUFFER_BIT` ← `ClearBufferMask.DepthBufferBit`؛ `glDepthMask(GL_FALSE)` ← `GL.DepthMask(false)`؛ `glDepthFunc` ← `GL.DepthFunc(DepthFunction.X)` با `Always`، `Never`، `Less`، `Equal`، `Lequal`، `Greater`، `Notequal`، `Gequal` به‌ترتیب برای `GL_ALWAYS` تا `GL_GEQUAL`. نکتهٔ GLWpfControl: depth buffer مربوط به framebuffer خود کنترل است (نه framebuffer صفر). در سورس رسمی GLWpfControl (شاخهٔ master مخزن opentk/GLWpfControl؛ آخرین نسخهٔ منتشرشده 4.3.6) برای این framebuffer یک renderbuffer با فرمت `Depth24Stencil8` ساخته و به‌صورت `DepthStencilAttachment` وصل می‌شود؛ یعنی depth با دقت 24 بیت و stencil با 8 بیت در دسترس است (بدون MSAA هم همین‌طور). کد نمونه کامپایل یا اجرا نشده است.
:::

:::tabs
```csharp include=samples/20-depth-testing/MainWindow.xaml.cs title="20-depth-testing / MainWindow.xaml.cs"
```

```glsl include=samples/20-depth-testing/shaders/depth_testing.vs title="shaders/depth_testing.vs"
```

```glsl include=samples/20-depth-testing/shaders/depth_testing.fs title="shaders/depth_testing.fs"
```
:::
