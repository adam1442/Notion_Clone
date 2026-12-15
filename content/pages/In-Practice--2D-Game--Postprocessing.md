---
id: In-Practice/2D-Game/Postprocessing
title: Postprocessing
titleFa: Postprocessing (پس‌پردازش)
---

آیا جالب نمی‌بود اگر می‌توانستیم ظاهر بازی Breakout را فقط با چند افکت پس‌پردازش (<bdi>postprocessing</bdi>) کاملاً پرزرق‌وبرق کنیم؟ به لطف framebufferهای OpenGL می‌توانیم با نسبتاً کم‌زحمتی یک افکت لرزش تار (blurry shake) بسازیم، همهٔ رنگ‌های صحنه را وارونه کنیم، حرکت‌های دیوانه‌وار رأس‌ها ایجاد کنیم، و/یا از افکت‌های جالب دیگر استفاده کنیم.

:::note
این فصل به‌طور گسترده از مفاهیم فصل‌های [framebuffers](https://learnopengl.com/Advanced-OpenGL/Framebuffers) و [anti-aliasing](https://learnopengl.com/Advanced-OpenGL/Anti-Aliasing) استفاده می‌کند.
:::

در فصل framebuffers نشان دادیم که چگونه می‌توانیم با استفاده از postprocessing و فقط یک texture به افکت‌های جالبی برسیم. در Breakout هم کار مشابهی می‌کنیم: یک framebuffer object می‌سازیم که یک renderbuffer object چندنمونه‌ای (multisampled) به‌عنوان color attachment به آن متصل است. همهٔ کد رندر بازی باید در این framebuffer چندنمونه‌ای رندر کند، که سپس محتوایش را به framebuffer دیگری blit می‌کند که یک texture attachment به‌عنوان color buffer دارد. این texture شامل تصویر رندرشدهٔ anti-aliasشدهٔ بازی است که آن را روی یک quad دوبعدیِ تمام‌صفحه رندر می‌کنیم، همراه با صفر یا چند افکت postprocessing.

پس به‌طور خلاصه، مراحل رندر این‌ها هستند:

1. framebuffer چندنمونه‌ای را bind کن.
2. بازی را مثل همیشه رندر کن.
3. framebuffer چندنمونه‌ای را به framebuffer معمولی که texture attachment دارد blit کن.
4. framebuffer را unbind کن (از framebuffer پیش‌فرض استفاده کن).
5. از texture مربوط به color buffer در framebuffer معمولی، در shader مربوط به postprocessing استفاده کن.
6. یک quad هم‌اندازهٔ صفحه را به‌عنوان خروجی shader مربوط به postprocessing رندر کن.

shader مربوط به postprocessing سه نوع افکت را ممکن می‌کند: shake، confuse و chaos.

- **shake**: صحنه را کمی با یک blur کوچک می‌لرزاند.
- **confuse**: رنگ‌های صحنه و همچنین محورهای `x` و `y` را وارونه می‌کند.
- **chaos**: از یک kernel تشخیص لبه (edge detection) استفاده می‌کند تا تصویری جالب بسازد و همچنین تصویر texture‌دار را به‌صورت دایره‌ای حرکت می‌دهد تا افکتی *آشوب‌ناک (chaotic)* و جالب بسازد.

در زیر نگاهی گذرا به ظاهر این افکت‌ها می‌بینید:

![افکت‌های postprocessing در بازی Breakout با OpenGL](assets/in-practice/postprocessing_effects.png)

vertex shader که روی یک quad دوبعدی کار می‌کند به این شکل است:

```glsl
#version 330 core
layout (location = 0) in vec4 vertex; // <vec2 position, vec2 texCoords>

out vec2 TexCoords;

uniform bool  chaos;
uniform bool  confuse;
uniform bool  shake;
uniform float time;

void main()
{
    gl_Position = vec4(vertex.xy, 0.0f, 1.0f); 
    vec2 texture = vertex.zw;
    if (chaos)
    {
        float strength = 0.3;
        vec2 pos = vec2(texture.x + sin(time) * strength, texture.y + cos(time) * strength);        
        TexCoords = pos;
    }
    else if (confuse)
    {
        TexCoords = vec2(1.0 - texture.x, 1.0 - texture.y);
    }
    else
    {
        TexCoords = texture;
    }
    if (shake)
    {
        float strength = 0.01;
        gl_Position.x += cos(time * 10) * strength;        
        gl_Position.y += cos(time * 15) * strength;        
    }
}
```

بسته به اینکه کدام uniform برابر `true` تنظیم شده باشد، vertex shader مسیرهای متفاوتی را طی می‌کند. اگر `chaos` یا `confuse` برابر `true` باشد، vertex shader texture coordinateها را دستکاری می‌کند تا صحنه را جابه‌جا کند (یا texture coordinateها را به‌صورت دایره‌وار جابه‌جا می‌کند، یا آن‌ها را وارونه می‌کند). چون حالت‌های wrapping مربوط به texture را `GL_REPEAT` گذاشته‌ایم، افکت chaos باعث می‌شود صحنه در بخش‌های مختلف quad تکرار شود. علاوه بر این، اگر `shake` برابر `true` باشد، موقعیت رأس‌ها را به اندازهٔ کمی جابه‌جا می‌کند، انگار صفحه می‌لرزد. توجه کنید که `chaos` و `confuse` نباید هم‌زمان `true` باشند، اما `shake` می‌تواند با هر یک از افکت‌های دیگر هم کار کند.

علاوه بر جابه‌جا کردن موقعیت رأس‌ها یا texture coordinateها، می‌خواهیم به محض فعال شدن هر یک از افکت‌ها یک تغییر بصری هم ایجاد کنیم. این کار را می‌توانیم در fragment shader انجام دهیم:

```glsl
#version 330 core
in  vec2  TexCoords;
out vec4  color;
  
uniform sampler2D scene;
uniform vec2      offsets[9];
uniform int       edge_kernel[9];
uniform float     blur_kernel[9];

uniform bool chaos;
uniform bool confuse;
uniform bool shake;

void main()
{
    color = vec4(0.0f);
    vec3 sample[9];
    // sample from texture offsets if using convolution matrix
    if(chaos || shake)
        for(int i = 0; i < 9; i++)
            sample[i] = vec3(texture(scene, TexCoords.st + offsets[i]));

    // process effects
    if (chaos)
    {           
        for(int i = 0; i < 9; i++)
            color += vec4(sample[i] * edge_kernel[i], 0.0f);
        color.a = 1.0f;
    }
    else if (confuse)
    {
        color = vec4(1.0 - texture(scene, TexCoords).rgb, 1.0);
    }
    else if (shake)
    {
        for(int i = 0; i < 9; i++)
            color += vec4(sample[i] * blur_kernel[i], 0.0f);
        color.a = 1.0f;
    }
    else
    {
        color =  texture(scene, TexCoords);
    }
}
```

این shader طولانی تقریباً مستقیماً بر پایهٔ fragment shader فصل framebuffers ساخته شده و چند افکت postprocessing را بر اساس نوع افکت فعال‌شده پردازش می‌کند. با این تفاوت که این بار ماتریس offset و kernelهای convolution را به‌صورت uniform تعریف کرده‌ایم که از کد OpenGL مقدارشان را می‌دهیم. مزیتش این است که فقط یک‌بار باید آن‌ها را تنظیم کنیم، به‌جای اینکه در هر اجرای fragment shader این ماتریس‌ها را دوباره حساب کنیم. برای مثال، ماتریس `offsets` به این شکل پیکربندی می‌شود:

```csharp
float offset = 1.0f / 300.0f;
float[] offsets =
[
    -offset,  offset,  // top-left
     0.0f,    offset,  // top-center
     offset,  offset,  // top-right
    -offset,  0.0f,    // center-left
     0.0f,    0.0f,    // center-center
     offset,  0.0f,    // center - right
    -offset, -offset,  // bottom-left
     0.0f,   -offset,  // bottom-center
     offset, -offset,  // bottom-right
];
GL.Uniform2(GL.GetUniformLocation(PostProcessingShader.Id, "offsets"), 9, offsets);
```

چون همهٔ مفاهیم مدیریت framebufferهای (چندنمونه‌ای) قبلاً در فصل‌های پیشین به‌طور مفصل بحث شده‌اند، این بار وارد جزئیات نمی‌شوم. در زیر کد کلاس `PostProcessor` را می‌یابید که مقداردهی اولیه، نوشتن/خواندن framebufferها و رندر یک quad به اندازهٔ صفحه را مدیریت می‌کند. اگر فصل‌های framebuffers و anti-aliasing را فهمیده باشید، باید بتوانید این کد را درک کنید:

- **PostProcessor**: [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/post_processor.h)، [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/post_processor.cpp).

نکتهٔ جالب اینجا توابع `BeginRender` و `EndRender` هستند. چون باید کل صحنهٔ بازی را در framebuffer رندر کنیم، می‌توانیم به‌راحتی `BeginRender()` و `EndRender()` را به‌ترتیب قبل و بعد از کد رندر صحنه صدا بزنیم. کلاس سپس عملیات framebuffer را پشت‌صحنه مدیریت می‌کند. برای مثال، استفاده از کلاس `PostProcessor` درون تابع `Render` بازی به این شکل خواهد بود:

```csharp
private PostProcessor _effects = null!;

public void Render()
{
    if (State == GameState.Active)
    {
        _effects.BeginRender();
            // draw background
            // draw level
            // draw player
            // draw particles
            // draw ball
        _effects.EndRender();
        _effects.Render(_time);
    }
}
```

هر جا که بخواهیم، حالا می‌توانیم به‌راحتی ویژگی افکت موردنیاز کلاس postprocessing را `true` کنیم و افکت آن بلافاصله فعال می‌شود.

### بلرزانش! (Shake it)

به‌عنوان یک نمایش (عملی) از این افکت‌ها، تأثیر بصری برخورد توپ با یک بلوک بتنی solid را شبیه‌سازی می‌کنیم. اگر هر جا که برخوردی با بلوک solid رخ داد افکت shake را برای یک بازهٔ زمانی کوتاه فعال کنیم، طوری به نظر می‌رسد که برخورد تأثیر قوی‌تری داشته است.

می‌خواهیم افکت لرزش صفحه فقط در یک بازهٔ زمانی کوتاه فعال باشد. می‌توانیم این را با ساختن متغیری به نام `ShakeTime` انجام دهیم که مدت زمان فعال بودن افکت shake را مدیریت می‌کند. هر جا برخورد با بلوک solid رخ داد، این متغیر را به مدت مشخصی ریست می‌کنیم:

```csharp
private float _shakeTime = 0.0f;

private void DoCollisions()
{
    foreach (GameObject box in Levels[Level].Bricks)
    {
        if (!box.Destroyed)
        {
            Collision collision = CheckCollision(_ball, box);
            if (collision.Hit) // if collision is true
            {
                // destroy block if not solid
                if (!box.IsSolid)
                    box.Destroyed = true;
                else
                { // if block is solid, enable shake effect
                    _shakeTime = 0.05f;
                    _effects.Shake = true;
                }
                // [...]
            }
        }
    }
    // [...]
}
```

سپس در تابع `Update` بازی، متغیر `ShakeTime` را کم می‌کنیم تا به `0.0` برسد و بعد از آن افکت shake را غیرفعال می‌کنیم:

```csharp
public void Update(float dt)
{
    // [...]
    if (_shakeTime > 0.0f)
    {
        _shakeTime -= dt;
        if (_shakeTime <= 0.0f)
            _effects.Shake = false;
    }
}
```

بعد از آن هر بار که به یک بلوک solid بخوریم، صفحه برای مدت کوتاهی شروع به لرزیدن و تار شدن می‌کند و به بازیکن بازخورد بصری می‌دهد که توپ با یک شیء solid برخورد کرده است.

:::video assets/in-practice/postprocessing_shake.mp4
![لرزش صفحه هنگام برخورد توپ با بلوک solid](assets/in-practice/postprocessing_shake.png "افکت shake هنگام برخورد با بلوک solid")
:::

کد منبع به‌روزشدهٔ کلاس game را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/7.game.cpp) پیدا کنید.

در فصل [بعدی](https://learnopengl.com/In-Practice/2D-Game/Powerups) دربارهٔ powerupها، از دو افکت postprocessing دیگر استفاده‌ی مناسب می‌کنیم.

:::translator-note
**نمونهٔ C# این فصل:** `samples/53-breakout-postprocessing` (ادامهٔ `52-breakout-particles`؛ از `post_processor.*` و `progress/7.game.cpp` مخزن رسمی LearnOpenGL). نکته‌ها:

- **فریم‌بافر «صفحه» برابر `0` نیست:** در C++ بعد از `EndRender` فریم‌بافر `0` bind می‌شود. در WPF کنترل `GLWpfControl` در فریم‌بافر مخصوص خودش رندر می‌کند، پس `PostProcessor` یک property به نام `ScreenFramebuffer` دارد که `EndRender` به آن برمی‌گردد؛ `MainWindow` در هر فریم `GlControl.Framebuffer` را به `Game.ScreenFramebuffer` می‌دهد و `Game.Render` آن را به `PostProcessor` می‌رساند. اگر `0` bind شود، تصویر در کنترل نمایش داده نمی‌شود.
- **اندازه:** `PostProcessor` با اندازهٔ **پیکسلی** کنترل (`GlControl.PixelSize`) ساخته می‌شود، نه با 800×600 واحد مستقل از DPI؛ برای همین `Game.Init` حالا `Init(framebufferWidth, framebufferHeight)` است. پنجرهٔ نمونه `NoResize` است، پس FBOها هنگام اجرا تغییر اندازه نمی‌دهند (با تغییر DPI پنجره دوباره ساخته نمی‌شوند).
- **زمان:** `glfwGetTime()` با متغیر `_time` جایگزین شده که در `Update` با `dt` رویداد `Render` جمع می‌شود. `Effects->Render(...)` همان `_effects.Render(_time)` است.
- **فرمت‌ها:** renderbuffer چندنمونه‌ای (۴ نمونه) و texture هر دو `Rgb8` هستند (در C++ `GL_RGB`)؛ blit از بافر چندنمونه‌ای انتظار فرمت یکسان دارد. نبودن بافر depth/stencil مثل نسخهٔ اصلی است.
- **uniformها:** در C++ فراخوانی `SetInteger("scene", 0, true)` آرگومان `true` دارد، یعنی خودش shader را هم `Use()` می‌کند؛ در C# `Use()` صریحاً صدا زده می‌شود. آرایه‌های uniform (`offsets`، `edge_kernel` و `blur_kernel`) با `GL.Uniform2/Uniform1(location, count, array)` تنظیم می‌شوند و `SetInteger("confuse", bool)` با `SetBool` انجام شده است.
- **پیوند:** لینک anti-aliasing در متن اصلی `https://learnopengl.com!Advanced-OpenGL/Anti-Aliasing` است (علامت `!` اشتباه تایپی است)؛ در ترجمه به آدرس درست `https://learnopengl.com/Advanced-OpenGL/Anti-Aliasing` اصلاح شد.
- **وضعیت اجرا:** نمونه روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ کامپایل شده است (۰ خطا، ۰ هشدار) و اجرا نشده است. **اجرا نشده و بررسی نشده:** اینکه framebuffer چندنمونه‌ای `Rgb8` روی همهٔ درایورها کامل (complete) است، blit به texture، بازگشت درست به فریم‌بافر `GLWpfControl` و ظاهر افکت shake.
:::

:::tabs
```csharp include=samples/53-breakout-postprocessing/PostProcessor.cs title="PostProcessor.cs"
```

```csharp include=samples/53-breakout-postprocessing/Game.cs title="Game.cs"
```

```csharp include=samples/53-breakout-postprocessing/MainWindow.xaml.cs title="53-breakout-postprocessing / MainWindow.xaml.cs"
```

```glsl include=samples/53-breakout-postprocessing/shaders/post_processing.vs title="shaders/post_processing.vs"
```

```glsl include=samples/53-breakout-postprocessing/shaders/post_processing.fs title="shaders/post_processing.fs"
```
:::
