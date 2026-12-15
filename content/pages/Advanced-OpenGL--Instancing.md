---
id: Advanced-OpenGL/Instancing
title: Instancing
titleFa: Instancing (نمونه‌سازی)
---

فرض کنید صحنه‌ای دارید که در آن تعداد زیادی مدل رسم می‌کنید و بیشتر این مدل‌ها مجموعهٔ یکسانی از داده‌های vertex دارند، اما با تبدیل‌های world متفاوت. صحنه‌ای پر از برگ‌های علف را در نظر بگیرید: هر برگ علف یک مدل کوچک است که فقط از چند مثلث ساخته شده است. احتمالاً می‌خواهید تعداد زیادی از آن‌ها را رسم کنید و صحنه‌تان ممکن است در نهایت هزاران یا شاید ده‌ها هزار برگ علف داشته باشد که باید در هر فریم رندر شوند. چون هر برگ فقط چند مثلث است، خودِ برگ تقریباً فوراً رندر می‌شود. اما هزاران فراخوانی رندر که باید انجام دهید، کارایی را به‌شدت پایین می‌آورد.

اگر بخواهیم واقعاً چنین تعداد زیادی شیء را رندر کنیم، در کد چیزی شبیه این می‌شود:

```csharp
for (int i = 0; i < amountOfModelsToDraw; i++)
{
    DoSomePreparations(); // bind VAO, bind textures, set uniforms etc.
    GL.DrawArrays(PrimitiveType.Triangles, 0, amountOfVertices);
}
```

وقتی **instance**های زیادی از مدل‌تان را به این شکل رسم می‌کنید، به‌خاطر تعداد زیاد draw callها خیلی زود به یک گلوگاه کارایی می‌رسید. در مقایسه با رندر خودِ vertexها، گفتن به GPU که داده‌های vertex شما را با تابعی مثل `glDrawArrays` یا `glDrawElements` رندر کند مقدار زیادی از کارایی را می‌خورد، چون <bdi>OpenGL</bdi> پیش از آنکه بتواند داده‌های vertex شما را رسم کند باید مقدمات لازم را انجام دهد (مثل اینکه به GPU بگوید از کدام buffer داده بخواند، vertex attributeها را کجا پیدا کند و این همه از روی گذرگاه نسبتاً کند CPU به GPU). بنابراین حتی اگر رندر خود vertexها فوق‌العاده سریع باشد، دادن فرمان رندر آن‌ها به GPU سریع نیست.

اگر می‌توانستیم داده را فقط یک بار به GPU بفرستیم و سپس با یک draw call به <bdi>OpenGL</bdi> بگوییم با همین داده چند شیء را رسم کند، بسیار راحت‌تر می‌شد. اینجاست که **instancing** وارد می‌شود.

Instancing تکنیکی است که در آن تعداد زیادی شیء (با داده‌های mesh یکسان) را با یک فراخوانی رندر واحد یکجا رسم می‌کنیم و در هر بار رندر یک شیء، از همهٔ ارتباط‌های CPU -> GPU صرفه‌جویی می‌کنیم. برای رندر با instancing فقط باید فراخوانی‌های رندر `glDrawArrays` و `glDrawElements` را به ترتیب به `glDrawArraysInstanced` و `glDrawElementsInstanced` تغییر دهیم. این نسخه‌های *instanced* توابع کلاسیک رندر یک پارامتر اضافه دارند به نام **instance count** که تعداد instanceهایی را که می‌خواهیم رندر کنیم مشخص می‌کند. ما همهٔ داده‌های لازم را یک بار به GPU فرستادیم و سپس با یک فراخوانی به GPU می‌گوییم همهٔ این instanceها را چگونه رسم کند. سپس GPU همهٔ این instanceها را بدون نیاز به ارتباط مداوم با CPU رندر می‌کند.

این تابع به‌تنهایی کمی بی‌فایده است. رندر کردن یک شیء یکسان هزار بار به درد ما نمی‌خورد، چون هر شیء رندرشده دقیقاً یکسان و در نتیجه در همان مکان رندر می‌شود؛ ما فقط یک شیء می‌بینیم! به همین دلیل GLSL یک متغیر built-in دیگر به vertex shader اضافه کرد به نام `gl_InstanceID`.

هنگام رسم با یکی از فراخوانی‌های رندر instanced، `gl_InstanceID` برای هر instanceای که رندر می‌شود از `0` شروع به افزایش می‌کند. مثلاً اگر instance شمارهٔ ۴۳ را رندر کنیم، `gl_InstanceID` در vertex shader مقدار `42` را دارد. داشتن یک مقدار یکتا برای هر instance به این معناست که حالا مثلاً می‌توانیم با اندیس‌گذاری در یک آرایهٔ بزرگ از مقادیر موقعیت، هر instance را در مکانی متفاوت از دنیا قرار دهیم.

برای اینکه با رسم instanced آشنا شوید، یک مثال ساده نشان می‌دهیم که صد quad دوبعدی را در normalized device coordinates تنها با یک فراخوانی رندر می‌کشد. این کار را با قرار دادن یکتای هر quad با اندیس‌گذاری یک آرایهٔ uniform شامل `100` بردار offset انجام می‌دهیم. نتیجه شبکه‌ای مرتب از quadهاست که کل پنجره را پر می‌کند:

![۱۰۰ quad که با instancing در OpenGL رسم شده‌اند](assets/advanced-opengl/instancing_quads.png)

هر quad از ۲ مثلث با مجموعاً ۶ vertex ساخته شده است. هر vertex یک بردار موقعیت NDC دوبعدی و یک بردار رنگ دارد. داده‌های vertex استفاده‌شده در این مثال در زیر آمده است - مثلث‌ها آن‌قدر کوچک‌اند که وقتی ۱۰۰ تا از آن‌ها هستند درست در صفحه جا می‌شوند:

```csharp
float[] quadVertices =
[
    // positions     // colors
    -0.05f,  0.05f,  1.0f, 0.0f, 0.0f,
     0.05f, -0.05f,  0.0f, 1.0f, 0.0f,
    -0.05f, -0.05f,  0.0f, 0.0f, 1.0f,

    -0.05f,  0.05f,  1.0f, 0.0f, 0.0f,
     0.05f, -0.05f,  0.0f, 1.0f, 0.0f,
     0.05f,  0.05f,  0.0f, 1.0f, 1.0f
];
```

quadها در fragment shader رنگ می‌شوند؛ fragment shader یک بردار رنگ از vertex shader دریافت می‌کند و آن را به‌عنوان خروجی خود تنظیم می‌کند:

```glsl
#version 330 core
out vec4 FragColor;
  
in vec3 fColor;

void main()
{
    FragColor = vec4(fColor, 1.0);
}
```

تا اینجا چیز تازه‌ای نبود، اما در vertex shader کار جالب می‌شود:

```glsl
#version 330 core
layout (location = 0) in vec2 aPos;
layout (location = 1) in vec3 aColor;

out vec3 fColor;

uniform vec2 offsets[100];

void main()
{
    vec2 offset = offsets[gl_InstanceID];
    gl_Position = vec4(aPos + offset, 0.0, 1.0);
    fColor = aColor;
}
```

اینجا یک آرایهٔ uniform به نام `offsets` تعریف کردیم که در مجموع `100` بردار offset دارد. در vertex shader با اندیس‌گذاری آرایهٔ `offsets` به‌وسیلهٔ `gl_InstanceID` برای هر instance یک بردار offset می‌گیریم. اگر حالا `100` quad را با رسم instanced رسم کنیم، `100` quad در مکان‌های متفاوت خواهیم داشت.

باید موقعیت‌های offset را که در یک حلقهٔ for تودرتو محاسبه می‌کنیم قبل از ورود به render loop واقعاً مقداردهی کنیم:

```csharp
Vector2[] translations = new Vector2[100];
int index = 0;
float offset = 0.1f;
for (int y = -10; y < 10; y += 2)
{
    for (int x = -10; x < 10; x += 2)
    {
        Vector2 translation;
        translation.X = x / 10.0f + offset;
        translation.Y = y / 10.0f + offset;
        translations[index++] = translation;
    }
}
```

اینجا مجموعه‌ای از `100` بردار translation می‌سازیم که برای همهٔ موقعیت‌های یک شبکهٔ 10x10 یک بردار offset دارد. علاوه بر ساخت آرایهٔ `translations`، باید داده را به آرایهٔ uniform در vertex shader هم منتقل کنیم:

```csharp
shader.Use();
for (int i = 0; i < 100; i++)
{
    shader.SetVector2($"offsets[{i}]", translations[i]);
}
```

در این تکه کد شمارندهٔ حلقهٔ for یعنی `i` را به یک `string` تبدیل می‌کنیم تا به‌صورت پویا یک رشتهٔ location برای پرس‌وجوی موقعیت uniform بسازیم. سپس برای هر عنصر آرایهٔ uniform به نام `offsets`، بردار translation متناظر را تنظیم می‌کنیم.

حالا که همهٔ مقدمات تمام شد، می‌توانیم رسم quadها را شروع کنیم. برای رسم با رندر instanced، `glDrawArraysInstanced` یا `glDrawElementsInstanced` را صدا می‌زنیم. چون از element index buffer استفاده نمی‌کنیم، نسخهٔ `glDrawArrays` را صدا می‌زنیم:

```csharp
GL.BindVertexArray(quadVao);
GL.DrawArraysInstanced(PrimitiveType.Triangles, 0, 6, 100);
```

پارامترهای `glDrawArraysInstanced` دقیقاً مثل `glDrawArrays` هستند، جز پارامتر آخر که تعداد instanceهایی را که می‌خواهیم رسم کنیم تعیین می‌کند. چون می‌خواهیم `100` quad را در یک شبکهٔ 10x10 نمایش دهیم، آن را برابر `100` می‌گذاریم. با اجرای کد باید همان تصویر آشنای `100` quad رنگی را ببینید.

### Instanced arrays

اگرچه پیاده‌سازی قبلی برای این کاربرد خاص خوب کار می‌کند، هرگاه بخواهیم خیلی بیشتر از `100` instance رندر کنیم (که کاملاً رایج است) سرانجام به یک [محدودیت](https://www.khronos.org/opengl/wiki/GLSL_Uniform#Implementation_limits) در مقدار داده‌های uniform که می‌توانیم به shaderها بفرستیم می‌رسیم. یک گزینهٔ جایگزین **instanced arrays** نام دارد. Instanced arrayها به‌صورت یک vertex attribute تعریف می‌شوند (که اجازه می‌دهد داده‌های بسیار بیشتری ذخیره کنیم) و به‌جای هر vertex، به‌ازای هر instance به‌روز می‌شوند.

در vertex attributeهای معمولی، در ابتدای هر اجرای vertex shader، GPU مجموعهٔ بعدی vertex attributeهایی را که به vertex فعلی تعلق دارند برمی‌دارد. اما وقتی یک vertex attribute را به‌صورت instanced array تعریف می‌کنیم، vertex shader محتوای آن vertex attribute را فقط به‌ازای هر instance به‌روز می‌کند. این به ما اجازه می‌دهد از vertex attributeهای استاندارد برای داده‌های هر vertex استفاده کنیم و از instanced array برای ذخیرهٔ داده‌هایی که برای هر instance یکتا هستند.

برای اینکه مثالی از instanced array بدهیم، مثال قبلی را می‌گیریم و آرایهٔ uniform مربوط به offset را به یک instanced array تبدیل می‌کنیم. باید vertex shader را با اضافه کردن یک vertex attribute دیگر به‌روز کنیم:

```glsl
#version 330 core
layout (location = 0) in vec2 aPos;
layout (location = 1) in vec3 aColor;
layout (location = 2) in vec2 aOffset;

out vec3 fColor;

void main()
{
    gl_Position = vec4(aPos + aOffset, 0.0, 1.0);
    fColor = aColor;
}
```

دیگر از `gl_InstanceID` استفاده نمی‌کنیم و می‌توانیم مستقیماً از attribute به نام `offset` استفاده کنیم، بدون اینکه ابتدا در یک آرایهٔ uniform بزرگ اندیس‌گذاری کنیم.

چون یک instanced array هم یک vertex attribute است، درست مثل متغیرهای `position` و `color`، باید محتوایش را در یک vertex buffer object ذخیره کنیم و attribute pointer آن را پیکربندی کنیم. ابتدا آرایهٔ `translations` (از بخش قبل) را در یک buffer object جدید ذخیره می‌کنیم:

```csharp
int instanceVbo = GL.GenBuffer();
GL.BindBuffer(BufferTarget.ArrayBuffer, instanceVbo);
GL.BufferData(BufferTarget.ArrayBuffer, Vector2.SizeInBytes * 100, translations, BufferUsageHint.StaticDraw);
GL.BindBuffer(BufferTarget.ArrayBuffer, 0);
```

سپس باید vertex attribute pointer آن را هم تنظیم کنیم و vertex attribute را فعال کنیم:

```csharp
GL.EnableVertexAttribArray(2);
GL.BindBuffer(BufferTarget.ArrayBuffer, instanceVbo);
GL.VertexAttribPointer(2, 2, VertexAttribPointerType.Float, false, 2 * sizeof(float), 0);
GL.BindBuffer(BufferTarget.ArrayBuffer, 0);
GL.VertexAttribDivisor(2, 1);
```

چیزی که این کد را جالب می‌کند خط آخر است که در آن `glVertexAttribDivisor` را صدا می‌زنیم. این تابع به <bdi>OpenGL</bdi> می‌گوید **چه زمانی** محتوای یک vertex attribute را به عنصر بعدی ببرد. پارامتر اولش vertex attribute موردنظر است و پارامتر دومش **attribute divisor**. به‌طور پیش‌فرض attribute divisor برابر `0` است که به <bdi>OpenGL</bdi> می‌گوید محتوای vertex attribute را در هر تکرار vertex shader به‌روز کند. با تنظیم این مقدار روی `1` به <bdi>OpenGL</bdi> می‌گوییم می‌خواهیم محتوای vertex attribute را وقتی رندر یک instance جدید را شروع می‌کنیم به‌روز کند. با تنظیم آن روی `2`، محتوا را هر ۲ instance به‌روز می‌کنیم و به همین ترتیب. با تنظیم attribute divisor روی `1` در عمل به <bdi>OpenGL</bdi> می‌گوییم vertex attribute واقع در attribute location برابر `2` یک instanced array است.

اگر حالا quadها را دوباره با `glDrawArraysInstanced` رندر کنیم، خروجی زیر را می‌گیریم:

![همان تصویر quadهای instanced در OpenGL، اما این بار با instanced arrays](assets/advanced-opengl/instancing_quads.png)

این دقیقاً مثل مثال قبل است، اما حالا با instanced arrays؛ که به ما اجازه می‌دهد داده‌های بسیار بیشتری (تا هر اندازه که حافظه اجازه دهد) را برای رسم instanced به vertex shader بفرستیم.

برای سرگرمی می‌توانیم دوباره با `gl_InstanceID` هر quad را از بالا-راست به پایین-چپ به‌تدریج کوچک کنیم، چرا که نه؟

```glsl
void main()
{
    vec2 pos = aPos * (gl_InstanceID / 100.0);
    gl_Position = vec4(pos + aOffset, 0.0, 1.0);
    fColor = aColor;
}
```

نتیجه این است که instanceهای اول quadها بسیار کوچک رسم می‌شوند و هرچه در فرایند رسم instanceها جلوتر می‌رویم، `gl_InstanceID` به `100` نزدیک‌تر می‌شود و در نتیجه quadها اندازهٔ اصلی خود را بیشتر بازمی‌یابند. استفادهٔ هم‌زمان از instanced arrays و `gl_InstanceID` به این شکل کاملاً مجاز است.

![تصویر quadهای instanced که در OpenGL با instanced arrays رسم شده‌اند](assets/advanced-opengl/instancing_quads_arrays.png)

اگر هنوز دربارهٔ نحوهٔ کار رندر instanced کمی مطمئن نیستید یا می‌خواهید ببینید همهٔ اجزا چگونه کنار هم قرار می‌گیرند، می‌توانید کد منبع کامل برنامه را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/10.1.instancing_quads/instancing_quads.cpp) پیدا کنید.

این مثال‌ها اگرچه سرگرم‌کننده‌اند، مثال‌های واقعاً خوبی برای instancing نیستند. بله، نمای کلی ساده‌ای از طرز کار instancing می‌دهند، اما instancing بیشترین قدرتش را هنگام رسم تعداد عظیمی از اشیای مشابه نشان می‌دهد. به همین دلیل می‌خواهیم به فضا سفر کنیم.

## یک میدان سیارک

صحنه‌ای را تصور کنید که یک سیارهٔ بزرگ در مرکز یک حلقهٔ بزرگ از سیارک‌ها قرار دارد. چنین حلقهٔ سیارکی می‌تواند هزاران یا ده‌ها هزار سازند صخره‌ای داشته باشد و روی هر کارت گرافیک معمولی خیلی زود غیرقابل رندر می‌شود. این سناریو برای رندر instanced بسیار مفید است، چون همهٔ سیارک‌ها را می‌توان با یک مدل واحد نمایش داد. هر سیارک تنوع خود را از یک ماتریس تبدیل یکتا برای همان سیارک می‌گیرد.

برای نشان دادن تأثیر رندر instanced، ابتدا صحنه‌ای از سیارک‌های معلق دور یک سیاره را *بدون* رندر instanced رندر می‌کنیم. این صحنه شامل یک مدل سیارهٔ بزرگ است که از [اینجا](https://learnopengl.com/data/models/planet.zip) قابل دانلود است و مجموعهٔ بزرگی از صخره‌های سیارکی که آن‌ها را درست دور سیاره قرار می‌دهیم. مدل صخرهٔ سیارکی را از [اینجا](https://learnopengl.com/data/models/rock.zip) می‌توانید دانلود کنید.

در نمونه‌کدها مدل‌ها را با model loaderای که قبلاً در فصل‌های [model loading](https://learnopengl.com/Model-Loading/Assimp) تعریف کردیم بارگذاری می‌کنیم.

برای رسیدن به جلوه‌ای که می‌خواهیم، برای هر سیارک یک ماتریس تبدیل model تولید می‌کنیم. ماتریس تبدیل ابتدا صخره را جایی در حلقهٔ سیارک‌ها جابه‌جا می‌کند - سپس یک مقدار جابه‌جایی تصادفی کوچک به offset اضافه می‌کنیم تا حلقه طبیعی‌تر به نظر برسد. از آنجا یک scale تصادفی و یک rotation تصادفی هم اعمال می‌کنیم. نتیجه یک ماتریس تبدیل است که هر سیارک را جایی دور سیاره جابه‌جا می‌کند و در عین حال در مقایسه با سیارک‌های دیگر ظاهری طبیعی‌تر و یکتا به آن می‌دهد.

```csharp
int amount = 1000;
Matrix4[] modelMatrices = new Matrix4[amount];
var rng = new Random(Environment.TickCount); // initialize random seed (srand(glfwGetTime()) in the original)
float radius = 50.0f;
float offset = 2.5f;
for (int i = 0; i < amount; i++)
{
    // 1. translation: displace along circle with 'radius' in range [-offset, offset]
    float angle = (float)i / amount * 360.0f;
    float displacement = rng.Next((int)(2 * offset * 100)) / 100.0f - offset;
    float x = MathF.Sin(angle) * radius + displacement;
    displacement = rng.Next((int)(2 * offset * 100)) / 100.0f - offset;
    float y = displacement * 0.4f; // keep height of field smaller compared to width of x and z
    displacement = rng.Next((int)(2 * offset * 100)) / 100.0f - offset;
    float z = MathF.Cos(angle) * radius + displacement;

    // 2. scale: scale between 0.05 and 0.25f
    float scale = rng.Next(20) / 100.0f + 0.05f;

    // 3. rotation: add random rotation around a (semi)randomly picked rotation axis vector
    float rotAngle = rng.Next(360);

    // 4. now combine (row vectors: the order in which they are applied) and add to the list of matrices
    modelMatrices[i] = Matrix4.CreateFromAxisAngle(Vector3.Normalize(new Vector3(0.4f, 0.6f, 0.8f)), rotAngle)
                       * Matrix4.CreateScale(scale)
                       * Matrix4.CreateTranslation(x, y, z);
}
```

این تکه کد شاید کمی ترسناک به نظر برسد، اما اساساً مختصات x و z سیارک را روی یک دایره با شعاعی که با `radius` تعریف شده جابه‌جا می‌کنیم و هر سیارک را کمی به‌صورت تصادفی بین `-offset` و `offset` دور دایره جابه‌جا می‌کنیم. تأثیر جابه‌جایی `y` را کمتر می‌گیریم تا حلقهٔ سیارکی تخت‌تری بسازیم. سپس تبدیل‌های scale و rotation را اعمال می‌کنیم و ماتریس تبدیل حاصل را در `modelMatrices` که اندازه‌اش `amount` است ذخیره می‌کنیم. اینجا `1000` ماتریس model تولید می‌کنیم، یکی برای هر سیارک.

پس از بارگذاری مدل‌های سیاره و صخره و compile کردن مجموعه‌ای از shaderها، کد رندر چیزی شبیه این می‌شود:

```csharp
// draw planet
shader.Use();
Matrix4 model = Matrix4.CreateScale(4.0f, 4.0f, 4.0f) * Matrix4.CreateTranslation(0.0f, -3.0f, 0.0f);
shader.SetMatrix4("model", model);
planet.Draw(shader);
  
// draw meteorites
for (int i = 0; i < amount; i++)
{
    shader.SetMatrix4("model", modelMatrices[i]);
    rock.Draw(shader);
}
```

ابتدا مدل سیاره را رسم می‌کنیم که آن را کمی جابه‌جا و scale می‌کنیم تا با صحنه جور شود، و سپس تعدادی مدل صخره برابر با `amount` تبدیل‌هایی که قبلاً تولید کردیم رسم می‌کنیم. با این حال پیش از رسم هر صخره، ابتدا ماتریس تبدیل model متناظر را در shader تنظیم می‌کنیم.

نتیجه یک صحنهٔ فضایی است که در آن یک حلقهٔ سیارکی با ظاهر طبیعی دور یک سیاره می‌بینیم:

![تصویر میدان سیارک که در OpenGL رسم شده است](assets/advanced-opengl/instancing_asteroids.png)

این صحنه در هر فریم در مجموع `1001` فراخوانی رندر دارد که `1000` تای آن‌ها برای مدل صخره است. کد منبع این صحنه را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/10.2.asteroids/asteroids.cpp) می‌توانید پیدا کنید.

به محض اینکه این عدد را زیاد کنیم، خیلی زود متوجه می‌شویم که صحنه دیگر روان اجرا نمی‌شود و تعداد فریم‌هایی که در ثانیه می‌توانیم رندر کنیم به‌شدت کاهش می‌یابد. به محض اینکه `amount` را نزدیک `2000` بگذاریم، صحنه روی GPU ما آن‌قدر کند می‌شود که حرکت در آن دشوار می‌شود.

حالا همین صحنه را این بار با رندر instanced رندر می‌کنیم. ابتدا باید vertex shader را کمی تغییر دهیم:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 2) in vec2 aTexCoords;
layout (location = 3) in mat4 instanceMatrix;

out vec2 TexCoords;

uniform mat4 projection;
uniform mat4 view;

void main()
{
    gl_Position = projection * view * instanceMatrix * vec4(aPos, 1.0); 
    TexCoords = aTexCoords;
}
```

دیگر از متغیر uniform به نام model استفاده نمی‌کنیم و در عوض یک `mat4` را به‌صورت vertex attribute اعلام می‌کنیم تا بتوانیم یک instanced array از ماتریس‌های تبدیل ذخیره کنیم. با این حال وقتی نوع داده‌ای بزرگ‌تر از `vec4` را به‌صورت vertex attribute اعلام می‌کنیم، کار کمی فرق می‌کند. حداکثر مقدار داده‌ای که برای یک vertex attribute مجاز است برابر با یک `vec4` است. چون یک `mat4` اساساً ۴ `vec4` است، باید ۴ vertex attribute را برای این ماتریس خاص رزرو کنیم. چون location برابر `3` را به آن داده‌ایم، ستون‌های ماتریس vertex attribute locationهای `3`، `4`، `5` و `6` را خواهند داشت.

سپس باید attribute pointer هر یک از این `4` vertex attribute را تنظیم کنیم و آن‌ها را به‌صورت instanced array پیکربندی کنیم:

```csharp
// vertex buffer object
int buffer = GL.GenBuffer();
GL.BindBuffer(BufferTarget.ArrayBuffer, buffer);
GL.BufferData(BufferTarget.ArrayBuffer, amount * Unsafe.SizeOf<Matrix4>(), modelMatrices, BufferUsageHint.StaticDraw);
  
for (int i = 0; i < rock.Meshes.Count; i++)
{
    int vao = rock.Meshes[i].Vao;
    GL.BindVertexArray(vao);
    // vertex attributes
    int vec4Size = Unsafe.SizeOf<Vector4>();
    GL.EnableVertexAttribArray(3); 
    GL.VertexAttribPointer(3, 4, VertexAttribPointerType.Float, false, 4 * vec4Size, 0);
    GL.EnableVertexAttribArray(4); 
    GL.VertexAttribPointer(4, 4, VertexAttribPointerType.Float, false, 4 * vec4Size, 1 * vec4Size);
    GL.EnableVertexAttribArray(5); 
    GL.VertexAttribPointer(5, 4, VertexAttribPointerType.Float, false, 4 * vec4Size, 2 * vec4Size);
    GL.EnableVertexAttribArray(6); 
    GL.VertexAttribPointer(6, 4, VertexAttribPointerType.Float, false, 4 * vec4Size, 3 * vec4Size);

    GL.VertexAttribDivisor(3, 1);
    GL.VertexAttribDivisor(4, 1);
    GL.VertexAttribDivisor(5, 1);
    GL.VertexAttribDivisor(6, 1);

    GL.BindVertexArray(0);
}
```

توجه کنید که کمی تقلب کردیم و متغیر `VAO` در `Mesh` را به‌جای private به‌صورت public اعلام کردیم تا به vertex array object آن دسترسی داشته باشیم. این تمیزترین راه نیست، فقط یک تغییر ساده برای این مثال است. جدا از این هک کوچک، این کد باید روشن باشد. ما اساساً اعلام می‌کنیم <bdi>OpenGL</bdi> باید buffer را برای هر یک از vertex attributeهای ماتریس چگونه تفسیر کند و اینکه هر کدام از این vertex attributeها یک instanced array است.

سپس دوباره `VAO` مش(ها) را برمی‌داریم و این بار با `glDrawElementsInstanced` رسم می‌کنیم:

```csharp
// draw meteorites
instanceShader.Use();
for (int i = 0; i < rock.Meshes.Count; i++)
{
    GL.BindVertexArray(rock.Meshes[i].Vao);
    GL.DrawElementsInstanced(
        PrimitiveType.Triangles, rock.Meshes[i].Indices.Length, DrawElementsType.UnsignedInt, IntPtr.Zero, amount
    );
}
```

اینجا همان `amount` سیارک مثال قبلی را رسم می‌کنیم، اما این بار با رندر instanced. نتایج باید دقیقاً یکسان باشند، اما وقتی `amount` را افزایش دهید واقعاً قدرت رندر instanced را خواهید دید. بدون رندر instanced می‌توانستیم حدود `1000` تا `1500` سیارک را روان رندر کنیم. با رندر instanced اکنون می‌توانیم این مقدار را روی `100000` بگذاریم. این عدد، با توجه به اینکه مدل صخره `576` vertex دارد، حدود `57` میلیون vertex رسم‌شده در هر فریم می‌شود، بدون افت کارایی چشمگیر؛ و فقط با ۲ draw call!

![تصویر میدان سیارک در OpenGL که با رندر instanced رسم شده است](assets/advanced-opengl/instancing_asteroids_quantity.png)

این تصویر با `100000` سیارک، شعاع `150.0f` و offset برابر `25.0f` رندر شده است. کد منبع نمونهٔ رندر instanced را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/10.3.asteroids_instanced/asteroids_instanced.cpp) می‌توانید پیدا کنید.

:::note
روی ماشین‌های مختلف شمارش `100000` سیارک ممکن است کمی زیاد باشد، پس مقادیر را تغییر دهید تا به نرخ فریم قابل‌قبولی برسید.
:::

همان‌طور که می‌بینید، در محیط‌های مناسب، رندر instanced می‌تواند تفاوت عظیمی در توان رندر برنامهٔ شما ایجاد کند. به همین دلیل رندر instanced معمولاً برای علف، پوشش گیاهی، particleها و صحنه‌هایی مثل این استفاده می‌شود - اساساً هر صحنه‌ای که شکل‌های تکراری زیادی دارد می‌تواند از رندر instanced بهره ببرد.

:::translator-note
**نمونهٔ C# این فصل:** `samples/29-instancing`. کلیدهای `1` تا `4` چهار دمو را عوض می‌کنند: `1` صد quad با آرایهٔ uniform و `gl_InstanceID`؛ `2` همان quadها با instanced array (`GL.VertexAttribDivisor`)؛ `3` سیاره + ۱۰۰۰ سیارک با ۱۰۰۰ draw call (شعاع ۵۰، دوربین در z=55)؛ `4` سیاره + ۱۰۰۰۰۰ سیارک با `GL.DrawElementsInstanced` (شعاع ۱۵۰، دوربین در z=155). دموهای ۳ و ۴ به مدل‌های `planet` و `rock` نیاز دارند؛ `planet.zip` و `rock.zip` را از پیوندهای همین صفحه دانلود کنید و در `samples/resources/models/planet/` و `samples/resources/models/rock/` بگذارید.

- **ماتریس‌ها:** در `glm` ترتیب کد `translate` ← `scale` ← `rotate` است (بردار ستونی؛ آخری اول اعمال می‌شود). در OpenTK بردارها سطری‌اند، پس همان تبدیل به ترتیب اعمال نوشته می‌شود: `rotate * scale * translate`. چینش حافظهٔ `Matrix4` (Row0..Row3 پشت‌سرهم) دقیقاً همان چهار `vec4` پشت‌سرهمی است که `in mat4` در GLSL (۴ attribute location متوالی) می‌خواند، پس بدون transpose کار می‌کند.
- **محور rotation:** `glm::rotate` محور را خودش normalize می‌کند؛ `CreateFromAxisAngle` در OpenTK یک محور واحد انتظار دارد، پس `Vector3.Normalize(...)` اضافه شده است.
- **زاویه‌ها:** مثل کد اصلی، `angle` و `rotAngle` عددهایی بر حسب «درجه» هستند که به‌عنوان رادیان به `sin`/`cos`/rotate داده می‌شوند. این رفتار عیناً حفظ شد (فقط یک پراکندگی شبه‌تصادفی می‌دهد).
- **تصادفی:** `srand(glfwGetTime())` ← `new Random(Environment.TickCount)`؛ `rand() % n` ← `rng.Next(n)`.
- **`Mesh.VAO` / `textures_loaded`:** مثل متن، در نمونهٔ ما `Mesh.Vao` و `Model.Meshes` / `Model.TexturesLoaded` عمومی (read-only) شده‌اند؛ تنها تغییر در `Mesh.cs` و `Model.cs` همین است.
- **کلاس `Shader`:** متد `SetVector2` (معادل `setVec2`) اضافه شد (بدون تغییر در بقیهٔ API).
- **sampler:** رندر instanced مثل نمونهٔ اصلی خودش texture را روی واحد ۰ bind می‌کند و `uniform sampler2D texture_diffuse1` ساده دارد؛ سیاره و دمو ۳ از `Mesh.Draw` استفاده می‌کنند و `struct Material` دارند (مثل فصل Mesh).
- **API:** `GL.DrawArraysInstanced(PrimitiveType,int,int,int)`، `GL.DrawElementsInstanced(PrimitiveType,int,DrawElementsType,IntPtr,int)` و `GL.VertexAttribDivisor(int,int)` در مستندات XML بستهٔ OpenTK.Graphics 4.9.4 بررسی شدند.
- کد نمونه روی ماشین ما کامپایل یا اجرا نشده است.
:::

:::tabs
```csharp include=samples/29-instancing/MainWindow.xaml.cs title="29-instancing / MainWindow.xaml.cs"
```

```csharp include=samples/29-instancing/Mesh.cs title="29-instancing / Mesh.cs"
```

```glsl include=samples/29-instancing/shaders/quads_uniform.vs title="shaders/quads_uniform.vs"
```

```glsl include=samples/29-instancing/shaders/quads_instanced.vs title="shaders/quads_instanced.vs"
```

```glsl include=samples/29-instancing/shaders/quads.fs title="shaders/quads.fs"
```

```glsl include=samples/29-instancing/shaders/model.vs title="shaders/model.vs"
```

```glsl include=samples/29-instancing/shaders/model.fs title="shaders/model.fs"
```

```glsl include=samples/29-instancing/shaders/asteroids.vs title="shaders/asteroids.vs"
```

```glsl include=samples/29-instancing/shaders/asteroids.fs title="shaders/asteroids.fs"
```
:::
