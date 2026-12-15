---
id: In-Practice/2D-Game/Rendering-Sprites
title: Rendering Sprites
titleFa: Rendering Sprites (رندر اسپرایت‌ها)
---

برای اینکه کمی زندگی به ورطهٔ سیاه فعلی دنیای بازی‌مان ببخشیم، sprite رندر می‌کنیم تا این خلأ را پر کنیم. یک **sprite** تعریف‌های زیادی دارد، اما در عمل چیزی بیشتر از یک تصویر دوبعدی نیست که همراه با چند داده برای موقعیت‌دهی در یک دنیای بزرگ‌تر (مثلاً موقعیت، چرخش و اندازه) به کار می‌رود. در اصل، spriteها اشیای تصویر/texture قابل‌رندری هستند که در یک بازی دوبعدی از آن‌ها استفاده می‌کنیم.

مثل فصل‌های قبل می‌توانیم یک شکل دوبعدی را از دادهٔ رأس‌ها بسازیم، همهٔ داده‌ها را به GPU بفرستیم و همه را با دست تبدیل کنیم. با این حال، در یک برنامهٔ بزرگ‌تر مثل این ترجیح می‌دهیم برای رندر شکل‌های دوبعدی چند انتزاع داشته باشیم. اگر بخواهیم این شکل‌ها و تبدیل‌ها را برای هر شیء دستی تعریف کنیم، خیلی زود شلوغ و بی‌نظم می‌شود.

در این فصل یک کلاس رندر تعریف می‌کنیم که اجازه می‌دهد با حداقل کد، تعداد زیادی sprite یکتا رندر کنیم. به این ترتیب، کد گیم‌پلی را از کد سخت و پرجزئیات رندر <bdi>OpenGL</bdi> جدا می‌کنیم، همان‌طور که در پروژه‌های بزرگ‌تر رایج است. اما اول باید یک ماتریس projection مناسب راه بیندازیم.

## ماتریس projection دوبعدی (2D projection matrix)

از فصل [coordinate systems](https://learnopengl.com/Getting-started/Coordinate-Systems) می‌دانیم که یک ماتریس projection همهٔ مختصات فضای view را به مختصات فضای clip (و سپس به مختصات normalized device) تبدیل می‌کند. با تولید ماتریس projection مناسب می‌توانیم با مختصات متفاوتی کار کنیم که کار کردن با آن‌ها آسان‌تر است، در مقایسه با اینکه همهٔ مختصات را مستقیماً به‌صورت normalized device coordinates مشخص کنیم.

چون بازی کاملاً دوبعدی است، لازم نیست هیچ پرسپکتیوی روی مختصات اعمال شود، بنابراین یک ماتریس projection ارتوگرافیک (orthographic) برای رندر کاملاً مناسب است. از آنجا که یک ماتریس projection ارتوگرافیک همهٔ مختصات را مستقیماً به normalized device coordinates تبدیل می‌کند، می‌توانیم با تعریف ماتریس projection به شکل زیر، مختصات جهان را به‌صورت مختصات صفحه (screen coordinates) مشخص کنیم:

```csharp
Matrix4 projection = Matrix4.CreateOrthographicOffCenter(0.0f, 800.0f, 600.0f, 0.0f, -1.0f, 1.0f);
```

چهار آرگومان اول به‌ترتیب بخش چپ، راست، پایین و بالای <bdi>frustum</bdi> مربوط به projection را مشخص می‌کنند. این ماتریس projection همهٔ مختصات `x` بین `0` و `800` را به `-1` و `1` و همهٔ مختصات `y` بین `0` و `600` را به `-1` و `1` تبدیل می‌کند. اینجا مشخص کردیم که بالای frustum مختصات `y` برابر `0` دارد، در حالی که پایین آن مختصات `y` برابر `600` دارد. نتیجه این است که مختصات بالا-چپ صحنه در (`0,0`) و بخش پایین-راست صفحه در مختصات (`800,600`) خواهد بود، درست مثل مختصات صفحه؛ مختصات فضای جهان مستقیماً با مختصات پیکسلی حاصل متناظرند.

![projection ارتوگرافیک در OpenGL](assets/in-practice/projection.png)

این کار به ما اجازه می‌دهد همهٔ مختصات رأس‌ها را برابر مختصات پیکسلی‌ای که روی صفحه در آن قرار می‌گیرند مشخص کنیم، که برای بازی‌های دوبعدی کاملاً شهودی است.

## رندر spriteها (Rendering sprites)

رندر یک sprite واقعی نباید چندان پیچیده باشد. یک quad دارای <bdi>texture</bdi> می‌سازیم که بتوانیم آن را با یک <bdi>model <bdi>matrix</bdi></bdi> تبدیل کنیم، و بعد آن را با ماتریس projection ارتوگرافیکی که پیش‌تر تعریف شد project می‌کنیم.

:::note
چون Breakout یک بازی تک‌صحنه‌ای است، به ماتریس view/camera نیازی نیست. با ماتریس projection می‌توانیم مختصات فضای جهان را مستقیماً به normalized device coordinates تبدیل کنیم.
:::

برای تبدیل یک sprite از <bdi>vertex <bdi>shader</bdi></bdi> زیر استفاده می‌کنیم:

```glsl
#version 330 core
layout (location = 0) in vec4 vertex; // <vec2 position, vec2 texCoords>

out vec2 TexCoords;

uniform mat4 model;
uniform mat4 projection;

void main()
{
    TexCoords = vertex.zw;
    gl_Position = projection * model * vec4(vertex.xy, 0.0, 1.0);
}
```

توجه کنید که هم داده‌های موقعیت و هم داده‌های <bdi>texture coordinate</bdi> را در یک متغیر `vec4` ذخیره می‌کنیم. چون هم موقعیت و هم texture coordinateها هرکدام دو عدد float دارند، می‌توانیم آن‌ها را در یک <bdi>vertex attribute</bdi> واحد ترکیب کنیم.

<bdi>fragment shader</bdi> هم نسبتاً سر راست است. یک texture و یک بردار رنگ می‌گیریم که هر دو روی رنگ نهایی <bdi>fragment</bdi> اثر می‌گذارند. با داشتن یک بردار رنگ <bdi>uniform</bdi> می‌توانیم رنگ spriteها را به‌راحتی از کد بازی تغییر دهیم:

```glsl
#version 330 core
in vec2 TexCoords;
out vec4 color;

uniform sampler2D image;
uniform vec3 spriteColor;

void main()
{    
    color = vec4(spriteColor, 1.0) * texture(image, TexCoords);
}
```

برای منظم‌تر کردن رندر spriteها، یک کلاس `SpriteRenderer` تعریف می‌کنیم که می‌تواند یک sprite را تنها با یک تابع رندر کند. تعریف آن به این صورت است:

```csharp
public sealed class SpriteRenderer : IDisposable
{
    public SpriteRenderer(Shader shader);
    public void Dispose();

    public void DrawSprite(Texture2D texture, Vector2 position,
        Vector2? size = null, float rotate = 0.0f, Vector3? color = null);

    private readonly Shader _shader;
    private int _quadVao;

    private void InitRenderData();
}
```

کلاس **SpriteRenderer** یک شیء shader، یک <bdi>vertex</bdi> array object منفرد و یک تابع رندر و یک تابع راه‌اندازی را در خود دارد. سازندهٔ آن یک شیء shader می‌گیرد که برای همهٔ رندرهای بعدی از آن استفاده می‌کند.

### راه‌اندازی (Initialization)

اول، بیایید به تابع `initRenderData` که `quadVAO` را پیکربندی می‌کند نگاه کنیم:

```csharp
private void InitRenderData()
{
    // configure VAO/VBO
    float[] vertices =
    [
        // pos      // tex
        0.0f, 1.0f, 0.0f, 1.0f,
        1.0f, 0.0f, 1.0f, 0.0f,
        0.0f, 0.0f, 0.0f, 0.0f,

        0.0f, 1.0f, 0.0f, 1.0f,
        1.0f, 1.0f, 1.0f, 1.0f,
        1.0f, 0.0f, 1.0f, 0.0f,
    ];

    _quadVao = GL.GenVertexArray();
    _vbo = GL.GenBuffer();

    GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
    GL.BufferData(BufferTarget.ArrayBuffer, vertices.Length * sizeof(float), vertices, BufferUsageHint.StaticDraw);

    GL.BindVertexArray(_quadVao);
    GL.EnableVertexAttribArray(0);
    GL.VertexAttribPointer(0, 4, VertexAttribPointerType.Float, false, 4 * sizeof(float), 0);
    GL.BindBuffer(BufferTarget.ArrayBuffer, 0);
    GL.BindVertexArray(0);
}
```

اینجا اول مجموعه‌ای از رأس‌ها را تعریف می‌کنیم که (`0,0`) گوشهٔ بالا-چپ quad است. این یعنی وقتی تبدیل‌های انتقال (<bdi>translation</bdi>) یا مقیاس (scaling) را روی quad اعمال می‌کنیم، از موقعیت بالا-چپ quad تبدیل می‌شود. این در گرافیک دوبعدی و/یا سیستم‌های GUI که در آن‌ها موقعیت عناصر با گوشهٔ بالا-چپ عناصر متناظر است، کاملاً پذیرفته‌شده است.

سپس به‌سادگی رأس‌ها را به GPU می‌فرستیم و vertex attributeها را پیکربندی می‌کنیم، که در این مورد یک vertex attribute منفرد است. فقط لازم است یک <bdi>VAO</bdi> برای sprite renderer تعریف کنیم، چون همهٔ spriteها دادهٔ رأس یکسانی دارند.

### رندر (Rendering)

رندر spriteها چندان سخت نیست؛ از shader مربوط به sprite renderer استفاده می‌کنیم، یک model matrix تنظیم می‌کنیم و uniformهای مربوطه را مقداردهی می‌کنیم. چیزی که اینجا مهم است ترتیب تبدیل‌هاست:

```csharp
public void DrawSprite(Texture2D texture, Vector2 position, Vector2? size = null, float rotate = 0.0f, Vector3? color = null)
{
    Vector2 spriteSize = size ?? new Vector2(10.0f, 10.0f);
    Vector3 spriteColor = color ?? Vector3.One;

    // prepare transformations
    _shader.Use();
    Matrix4 model =
        Matrix4.CreateScale(spriteSize.X, spriteSize.Y, 1.0f)
        * Matrix4.CreateTranslation(-0.5f * spriteSize.X, -0.5f * spriteSize.Y, 0.0f)
        * Matrix4.CreateRotationZ(MathHelper.DegreesToRadians(rotate))
        * Matrix4.CreateTranslation(0.5f * spriteSize.X, 0.5f * spriteSize.Y, 0.0f)
        * Matrix4.CreateTranslation(position.X, position.Y, 0.0f);

    _shader.SetMatrix4("model", model);
    _shader.SetVector3("spriteColor", spriteColor);

    GL.ActiveTexture(TextureUnit.Texture0);
    texture.Bind();

    GL.BindVertexArray(_quadVao);
    GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
    GL.BindVertexArray(0);
}
```

وقتی می‌خواهید اشیا را با تبدیل‌های چرخش و مقیاس جایی در صحنه قرار دهید، توصیه می‌شود اول شیء را مقیاس دهید، بعد بچرخانید و در نهایت منتقل کنید. چون ضرب ماتریس‌ها از راست به چپ انجام می‌شود، ماتریس را به ترتیب معکوس تبدیل می‌کنیم: انتقال، چرخش و بعد مقیاس.

:::translator-note
در C# با <bdi>OpenTK</bdi> (بردار سطری، `v * M`) ماتریس‌ها به همان ترتیبی که اعمال می‌شوند ضرب می‌شوند، یعنی ترتیب نوشتن **برعکس** قطعه‌کد <bdi>GLM</bdi> است: ابتدا scale، سپس انتقال به `-نصف اندازه`، چرخش، انتقال به `+نصف اندازه` و در نهایت انتقال به `position`. نتیجهٔ ریاضی یکسان است. ماتریس بدون transpose به <bdi>GLSL</bdi> داده می‌شود و در GLSL همچنان `projection * model * vec4(...)` نوشته می‌شود.
:::

تبدیل چرخش ممکن است هنوز کمی ترسناک به نظر برسد. از فصل [transformations](https://learnopengl.com/Getting-started/Transformations) می‌دانیم که چرخش‌ها همیشه حول مبدأ (`0,0`) انجام می‌شوند. چون رأس‌های quad را طوری مشخص کردیم که (`0,0`) مختصات بالا-چپ باشد، همهٔ چرخش‌ها حول همین نقطهٔ (`0,0`) انجام می‌شوند. **مبدأ چرخش (origin of rotation)** در بالا-چپ quad است که نتایج نامطلوبی تولید می‌کند. کاری که می‌خواهیم انجام دهیم این است که مبدأ چرخش را به مرکز quad ببریم تا quad به‌جای چرخیدن حول بالا-چپ خودش، به‌خوبی حول این مبدأ بچرخد. این را با انتقال quad به اندازهٔ نصف اندازه‌اش حل می‌کنیم، به‌طوری که پیش از چرخش، مرکزش در مختصات (`0,0`) باشد.

![چرخش درست حول مرکز مبدأ quad](assets/in-practice/rotation-origin.png)

چون اول quad را مقیاس می‌دهیم، هنگام انتقال به مرکز sprite باید اندازهٔ sprite را در نظر بگیریم، و به همین دلیل در بردار `size` ضرب می‌کنیم. وقتی تبدیل چرخش اعمال شد، انتقال قبلی را معکوس می‌کنیم.

با ترکیب همهٔ این تبدیل‌ها می‌توانیم هر sprite را به هر شکلی که می‌خواهیم موقعیت‌دهی، مقیاس‌دهی و بچرخانیم. در زیر کد منبع کامل sprite renderer را می‌یابید:

- **SpriteRenderer**: [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/sprite_renderer.h)، [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/sprite_renderer.cpp)

## سلام sprite (Hello sprite)

با کلاس `SpriteRenderer` بالاخره می‌توانیم تصاویر واقعی را روی صفحه رندر کنیم! بیایید یکی از آن‌ها را در کد بازی راه‌اندازی کنیم و در همین حین [texture](https://learnopengl.com/img/textures/awesomeface.png) محبوبمان را هم بارگذاری کنیم:

```csharp
private SpriteRenderer _renderer = null!;

public void Init()
{
    // load shaders
    ResourceManager.LoadShader("shaders/sprite.vs", "shaders/sprite.fs", null, "sprite");
    // configure shaders
    Matrix4 projection = Matrix4.CreateOrthographicOffCenter(0.0f, Width, Height, 0.0f, -1.0f, 1.0f);
    ResourceManager.GetShader("sprite").Use();
    ResourceManager.GetShader("sprite").SetInt("image", 0);
    ResourceManager.GetShader("sprite").SetMatrix4("projection", projection);
    // set render-specific controls
    _renderer = new SpriteRenderer(ResourceManager.GetShader("sprite"));
    // load textures
    ResourceManager.LoadTexture("textures/awesomeface.png", true, "face");
}
```

سپس در تابع رندر می‌توانیم شخصیت محبوبمان را رندر کنیم تا ببینیم همه‌چیز آن‌طور که باید کار می‌کند یا نه:

```csharp
public void Render()
{
    _renderer.DrawSprite(ResourceManager.GetTexture("face"),
        new Vector2(200.0f, 200.0f), new Vector2(300.0f, 400.0f), 45.0f, new Vector3(0.0f, 1.0f, 0.0f));
}
```

اینجا sprite را تا حدی نزدیک مرکز صفحه قرار می‌دهیم و ارتفاعش کمی بیشتر از عرضش است. همچنین آن را ۴۵ درجه می‌چرخانیم و رنگ سبز به آن می‌دهیم. توجه کنید که موقعیتی که به sprite می‌دهیم برابر رأس بالا-چپ quad مربوط به sprite است.

اگر همه‌چیز را درست انجام داده باشید باید خروجی زیر را بگیرید:

![تصویر یک sprite رندرشده با کلاس SpriteRenderer سفارشی ما در OpenGL](assets/in-practice/rendering-sprites.png)

کد منبع به‌روزشدهٔ کلاس بازی را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/3.game.cpp) پیدا کنید.

حالا که سیستم‌های رندر کار می‌کنند، می‌توانیم از آن‌ها در فصل [بعدی](https://learnopengl.com/In-Practice/2D-Game/Levels) که روی ساخت مرحله‌های بازی کار می‌کنیم به‌خوبی استفاده کنیم.

:::translator-note
**نمونهٔ C# این فصل:** `samples/48-breakout-sprites` (ادامهٔ `47-breakout-setup`؛ از `progress/3.game.cpp` و `sprite_renderer.*` مخزن رسمی LearnOpenGL). نکته‌ها:

- **shaderها:** فایل‌های `sprite.vs`/`sprite.fs` عیناً همان کدهای GLSL متن صفحه‌اند (آدرس فایل‌های shader در مخزن رسمی در این جلسه پیدا نشد و از متن صفحه گرفته شدند). متن صفحه نام فایل fragment shader را `sprite.frag` می‌نویسد؛ نمونه `sprite.fs` استفاده می‌کند.
- **`Use()` زنجیره‌ای نیست:** در C++ `GetShader("sprite").Use().SetInteger(...)` زنجیره می‌شود؛ `Shader` مشترک ما `Use()` را `void` برمی‌گرداند، پس دو دستور جدا نوشته شده‌اند. `SetInteger` همان `SetInt` و `SetVector3f` همان `SetVector3` است.
- **آرگومان‌های پیش‌فرض:** `size = vec2(10, 10)` و `color = vec3(1)` در C# با پارامترهای nullable (`Vector2?`, `Vector3?`) پیاده شده‌اند، چون `Vector2`/`Vector3` ثابت زمان کامپایل نیستند.
- **ترتیب ماتریس‌ها:** در یادداشت بالا توضیح داده شد.
- **تصویر:** `awesomeface.png` از `samples/resources/textures/` در پروژه لینک شده و بارگذاری می‌شود (بدون flip، مثل نسخهٔ اصلی). کنترل 800×600 واحد مستقل از DPI است و projection از `Width/Height` بازی ساخته می‌شود؛ <bdi>viewport</bdi> هر فریم برابر اندازهٔ پیکسلی کنترل است.
- **وضعیت اجرا:** نمونه فقط روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ کامپایل شده است (۰ خطا) و اجرا نشده است. اجرا نشده: بارگذاری PNG با کانال <bdi>alpha</bdi>، `Texture2D.Generate` و ظاهر نهایی sprite (چرخش ۴۵ درجه، رنگ سبز).
:::

:::tabs
```csharp include=samples/48-breakout-sprites/SpriteRenderer.cs title="SpriteRenderer.cs"
```

```csharp include=samples/48-breakout-sprites/Game.cs title="Game.cs"
```

```csharp include=samples/48-breakout-sprites/MainWindow.xaml.cs title="48-breakout-sprites / MainWindow.xaml.cs"
```

```glsl include=samples/48-breakout-sprites/shaders/sprite.vs title="shaders/sprite.vs"
```

```glsl include=samples/48-breakout-sprites/shaders/sprite.fs title="shaders/sprite.fs"
```

```csharp include=samples/48-breakout-sprites/Texture2D.cs title="Texture2D.cs (unchanged from 47)"
```

```csharp include=samples/48-breakout-sprites/ResourceManager.cs title="ResourceManager.cs (unchanged from 47)"
```
:::
