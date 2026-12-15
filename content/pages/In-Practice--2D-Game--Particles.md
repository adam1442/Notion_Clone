---
id: In-Practice/2D-Game/Particles
title: Particles
titleFa: Particles (ذره‌ها)
---

یک **ذره (<bdi>particle</bdi>)** نقطه‌ای است که بر اساس چند قانون شبیه‌سازی در فضا حرکت می‌کند. این نقطه‌ها اغلب به‌صورت quadهای دوبعدی کوچکی رندر می‌شوند که همیشه رو به دوربین‌اند (<bdi>billboarding</bdi>) و (معمولاً) یک texture دارند که بخش‌های بزرگی از آن شفاف است. در بازی OpenGL ما، یک particle در عمل چیزی نیست جز یک sprite متحرک، همان‌طور که تا اینجا استفاده کرده‌ایم. با این حال، وقتی صدها یا حتی هزاران تا از این particleها را کنار هم بگذارید می‌توانید افکت‌های شگفت‌انگیزی بسازید.

هنگام کار با particleها معمولاً شیئی به نام **<bdi>particle emitter</bdi>** یا **particle generator** وجود دارد که از موقعیت خودش، به‌طور پیوسته particleهای جدیدی **تولید (spawn)** می‌کند که با گذشت زمان از بین می‌روند. اگر چنین particle emitterای مثلاً particleهای کوچکی با texture شبیه دود تولید کند، هرچه فاصله‌شان از emitter بیشتر شود رنگشان را کم‌نورتر کند و ظاهری درخشان به آن‌ها بدهد، یک افکت آتش‌مانند به‌دست می‌آورید:

![نمونه‌ای از particleها به‌صورت آتش](assets/in-practice/particles_example.jpg)

یک particle منفرد اغلب یک متغیر life دارد که پس از تولید شدن، آرام‌آرام کم می‌شود. وقتی life آن از یک آستانهٔ مشخص (معمولاً `0`) کمتر شد، particle را **می‌کشیم (kill)** تا وقتی particle بعدی تولید می‌شود، بتوان آن را با particle جدید جایگزین کرد. یک particle emitter همهٔ particleهای تولیدشدهٔ خود را کنترل می‌کند و رفتارشان را بر اساس ویژگی‌هایشان تغییر می‌دهد. یک particle عموماً ویژگی‌های زیر را دارد:

```csharp
public struct Particle
{
    public Vector2 Position, Velocity;
    public Vector4 Color;
    public float Life;

    public Particle()
    {
        Position = Vector2.Zero;
        Velocity = Vector2.Zero;
        Color = Vector4.One;
        Life = 0.0f;
    }
}
```

با نگاه به مثال آتش، احتمالاً particle emitter هر particle را با موقعیتی نزدیک به emitter و با سرعتی رو به بالا تولید می‌کند. به نظر می‌رسد ۳ ناحیهٔ مختلف دارد، پس احتمالاً به برخی particleها سرعت بیشتری از بقیه می‌دهد. همچنین می‌بینیم که هرچه موقعیت `y` یک particle بالاتر باشد، رنگش کمتر *زرد* یا *روشن* است. بعد از اینکه particleها به ارتفاع مشخصی رسیدند، life آن‌ها تمام می‌شود و کشته می‌شوند؛ هرگز به ستاره‌ها نمی‌رسند.

می‌توانید تصور کنید با چنین سیستم‌هایی می‌توانیم افکت‌های جالبی مثل آتش، دود، مه، افکت‌های جادویی، بقایای شلیک گلوله و غیره بسازیم. در Breakout می‌خواهیم یک particle generator ساده اضافه کنیم که توپ را دنبال می‌کند تا همه‌چیز کمی جالب‌تر به نظر برسد. چیزی شبیه این خواهد بود:

:::video assets/in-practice/particles.mp4
![particleهایی که توپ را دنبال می‌کنند](assets/in-practice/particles.png "یک particle generator ساده که توپ را دنبال می‌کند")
:::

اینجا particle generator هر particle را در موقعیت توپ تولید می‌کند، سرعتی برابر کسری از سرعت توپ به آن می‌دهد، و رنگ particle را بر اساس مدت زنده بودنش تغییر می‌دهد.

برای رندر particleها از مجموعهٔ دیگری از shaderها استفاده می‌کنیم:

```glsl
#version 330 core
layout (location = 0) in vec4 vertex; // <vec2 position, vec2 texCoords>

out vec2 TexCoords;
out vec4 ParticleColor;

uniform mat4 projection;
uniform vec2 offset;
uniform vec4 color;

void main()
{
    float scale = 10.0f;
    TexCoords = vertex.zw;
    ParticleColor = color;
    gl_Position = projection * vec4((vertex.xy * scale) + offset, 0.0, 1.0);
}
```

و fragment shader:

```glsl
#version 330 core
in vec2 TexCoords;
in vec4 ParticleColor;
out vec4 color;

uniform sampler2D sprite;

void main()
{
    color = (texture(sprite, TexCoords) * ParticleColor);
}
```

برای هر particle، attributeهای استاندارد موقعیت و texture را می‌گیریم و همچنین یک uniform به نام `offset` و یکی به نام `color` را می‌پذیریم تا نتیجه را برای هر particle تغییر دهیم. توجه کنید که در vertex shader quad مربوط به particle را با `10.0f` مقیاس می‌دهیم؛ می‌توانید مقیاس را هم به‌صورت uniform تنظیم کنید و برای هر particle جداگانه کنترلش کنید.

اول به لیستی از particleها نیاز داریم که با structهای پیش‌فرض `Particle` نمونه‌سازی می‌کنیم:

```csharp
int nrParticles = 500;
Particle[] particles = new Particle[nrParticles];

for (int i = 0; i < nrParticles; ++i)
    particles[i] = new Particle();
```

سپس در هر فریم، چند particle جدید با مقدارهای اولیه تولید می‌کنیم. برای هر particleای که (هنوز) زنده است هم مقدارهایش را به‌روز می‌کنیم:

```csharp
int nrNewParticles = 2;
// add new particles
for (int i = 0; i < nrNewParticles; ++i)
{
    int unusedParticle = FirstUnusedParticle();
    RespawnParticle(ref particles[unusedParticle], obj, offset);
}
// update all particles
for (int i = 0; i < nrParticles; ++i)
{
    ref Particle p = ref particles[i];
    p.Life -= dt; // reduce life
    if (p.Life > 0.0f)
    { // particle is alive, thus update
        p.Position -= p.Velocity * dt;
        p.Color.W -= dt * 2.5f;
    }
}
```

حلقهٔ اول ممکن است کمی ترسناک به نظر برسد. چون particleها با گذشت زمان می‌میرند، می‌خواهیم در هر فریم `nr_new_particles` particle تولید کنیم، اما چون نمی‌خواهیم تا بی‌نهایت particle جدید تولید کنیم (این‌طور خیلی زود حافظه تمام می‌شود)، فقط تا حداکثر `nr_particles` تولید می‌کنیم. اگر همهٔ particleهای جدید را به انتهای لیست اضافه کنیم، خیلی زود لیستی پر از هزاران particle خواهیم داشت. این واقعاً کارآمد نیست، چون فقط بخش کوچکی از آن لیست particleهای زنده را دارد.

چیزی که می‌خواهیم این است که اولین particleای را پیدا کنیم که مرده است (life کمتر از `0.0f`) و آن particle را به‌عنوان یک particle دوباره‌تولیدشده (respawned) به‌روز کنیم.

تابع `FirstUnusedParticle` سعی می‌کند اولین particle مرده را پیدا کند و اندیس آن را به فراخواننده برگرداند.

```csharp
int lastUsedParticle = 0;
int FirstUnusedParticle()
{
    // search from last used particle, this will usually return almost instantly
    for (int i = lastUsedParticle; i < nrParticles; ++i)
    {
        if (particles[i].Life <= 0.0f)
        {
            lastUsedParticle = i;
            return i;
        }
    }
    // otherwise, do a linear search
    for (int i = 0; i < lastUsedParticle; ++i)
    {
        if (particles[i].Life <= 0.0f)
        {
            lastUsedParticle = i;
            return i;
        }
    }
    // override first particle if all others are alive
    lastUsedParticle = 0;
    return 0;
}
```

این تابع اندیس آخرین particle مرده‌ای را که پیدا کرده ذخیره می‌کند. چون particle مردهٔ بعدی به احتمال زیاد درست بعد از اندیس آخرین particle خواهد بود، اول از همین اندیس ذخیره‌شده شروع به جست‌وجو می‌کنیم. اگر از این راه هیچ particle مرده‌ای پیدا نکردیم، به‌سادگی یک جست‌وجوی خطی (کندتر) انجام می‌دهیم. اگر هیچ particleای مرده نباشد، اندیس `0` را برمی‌گرداند که باعث می‌شود اولین particle بازنویسی شود. توجه کنید که اگر به این حالت آخر برسد، یعنی particleهای شما بیش از حد زنده می‌مانند؛ باید در هر فریم particle کمتری تولید کنید و/یا تعداد بیشتری particle رزرو کنید.

سپس، وقتی اولین particle مردهٔ لیست پیدا شد، با فراخوانی `RespawnParticle` که یک particle، یک `GameObject` و یک بردار offset می‌گیرد، مقدارهایش را به‌روز می‌کنیم:

```csharp
void RespawnParticle(ref Particle particle, GameObject obj, Vector2 offset)
{
    float random = (Random.Shared.Next(100) - 50) / 10.0f;
    float rColor = 0.5f + (Random.Shared.Next(100) / 100.0f);
    particle.Position = obj.Position + new Vector2(random) + offset;
    particle.Color = new Vector4(rColor, rColor, rColor, 1.0f);
    particle.Life = 1.0f;
    particle.Velocity = obj.Velocity * 0.1f;
}
```

این تابع به‌سادگی life مربوط به particle را به `1.0f` برمی‌گرداند، به‌طور تصادفی روشنایی‌ای (از طریق بردار رنگ) از `0.5` به بالا به آن می‌دهد، و بر اساس داده‌های game object، یک موقعیت و سرعت (کمی تصادفی) به آن اختصاص می‌دهد.

حلقهٔ دوم particle درون تابع update روی همهٔ particleها پیمایش می‌کند و برای هر particle، life آن را با متغیر delta time کم می‌کند؛ به این ترتیب، life هر particle دقیقاً متناظر با ثانیه‌(های)ی است که اجازه دارد زنده بماند، ضرب‌شده در یک مقدار اسکالر. سپس بررسی می‌کنیم که آیا particle زنده است و اگر بود، attributeهای موقعیت و رنگش را به‌روز می‌کنیم. همچنین مؤلفهٔ alpha هر particle را به‌آرامی کم می‌کنیم تا به نظر برسد با گذشت زمان آرام‌آرام ناپدید می‌شوند.

پس آنچه می‌ماند رندر کردن particleهاست:

```csharp
GL.BlendFunc(BlendingFactor.SrcAlpha, BlendingFactor.One);
particleShader.Use();
foreach (Particle particle in particles)
{
    if (particle.Life > 0.0f)
    {
        particleShader.SetVector2("offset", particle.Position);
        particleShader.SetVector4("color", particle.Color);
        particleTexture.Bind();
        GL.BindVertexArray(particleVao);
        GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
        GL.BindVertexArray(0);
    }
}
GL.BlendFunc(BlendingFactor.SrcAlpha, BlendingFactor.OneMinusSrcAlpha);
```

اینجا برای هر particle مقدارهای uniform مربوط به offset و color را تنظیم می‌کنیم، texture را bind می‌کنیم و quad دوبعدی را رندر می‌کنیم. نکتهٔ جالب اینجا دو فراخوانی `glBlendFunc` است. هنگام رندر particleها، به‌جای حالت blend پیش‌فرض مقصد یعنی `GL_ONE_MINUS_SRC_ALPHA`، از حالت blend جمعی (additive) یعنی `GL_ONE` استفاده می‌کنیم که وقتی particleها روی هم قرار می‌گیرند یک **افکت درخشش (glow effect)** بسیار زیبا به آن‌ها می‌دهد. احتمالاً همین حالت blend هنگام رندر آتشِ بالای فصل هم استفاده شده است، چون آتش در مرکز که particleهای بیشتری هستند «درخشان‌تر» است.

چون ما (مثل بیشتر بخش‌های فصل‌های Breakout) دوست داریم همه‌چیز منظم بماند، کلاس دیگری به نام `ParticleGenerator` می‌سازیم که همهٔ قابلیت‌هایی را که همین الان توضیح دادیم در خود دارد. کد منبع را در زیر می‌یابید:

- [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/particle_generator.h)، [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/particle_generator.cpp)

در کد بازی، یک particle generator می‌سازیم و آن را با [این](https://learnopengl.com/img/in-practice/breakout/textures/particle.png) texture مقداردهی اولیه می‌کنیم.

```csharp
private ParticleGenerator _particles = null!;

public void Init(/* ... */)
{
    // [...]
    ResourceManager.LoadShader(AssetPath("shaders", "particle.vs"), AssetPath("shaders", "particle.fs"), null, "particle");
    // [...]
    ResourceManager.LoadTexture(AssetPath("textures", "particle.png"), true, "particle");
    // [...]
    _particles = new ParticleGenerator(
        ResourceManager.GetShader("particle"),
        ResourceManager.GetTexture("particle"),
        500
    );
}
```

سپس تابع `Update` کلاس game را با اضافه کردن یک دستور به‌روزرسانی برای particle generator تغییر می‌دهیم:

```csharp
public void Update(float dt)
{
    // [...]
    // update particles
    _particles.Update(dt, _ball, 2, new Vector2(_ball.Radius / 2.0f));
    // [...]
}
```

هر یک از particleها از ویژگی‌های game object مربوط به شیء توپ استفاده می‌کنند، در هر فریم ۲ particle تولید می‌شود، و موقعیت‌شان به سمت مرکز توپ offset می‌شود. آخرین کار رندر کردن particleهاست:

```csharp
public void Render()
{
    if (State == GameState.Active)
    {
        // [...]
        // draw player
        _player.Draw(_renderer);
        // draw particles
        _particles.Draw();
        // draw ball
        _ball.Draw(_renderer);
    }
}
```

توجه کنید که particleها را قبل از رندر توپ رندر می‌کنیم. به این ترتیب particleها جلوی همهٔ اشیای دیگر اما پشت توپ رندر می‌شوند. کد به‌روزشدهٔ کلاس game را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/6.game.cpp) پیدا کنید.

اگر حالا برنامه را کامپایل و اجرا کنید، باید رد باریکی از particleها را ببینید که توپ را دنبال می‌کنند، درست مثل ابتدای فصل، که ظاهری مدرن‌تر به بازی می‌دهد. این سیستم را می‌توان به‌راحتی برای میزبانی افکت‌های پیشرفته‌تر هم گسترش داد، پس راحت باشید و با تولید particle آزمایش کنید و ببینید می‌توانید افکت‌های خلاقانهٔ خودتان را بسازید یا نه.

:::translator-note
**نمونهٔ C# این فصل:** `samples/52-breakout-particles` (ادامهٔ `51-breakout-collisions`؛ از `particle_generator.*` و `progress/6.game.cpp` مخزن رسمی LearnOpenGL). نکته‌ها:

- **`Particle` یک struct است** (مثل C++) با سازندهٔ بدون پارامتر که `Color = (1,1,1,1)` می‌گذارد (قابلیت C# 10). چون struct است، `Particle &p = particles[i]` در C++ با **ref local** (`ref Particle p = ref particles[i]`) و پارامتر `ref Particle` در `RespawnParticle` ترجمه شده تا تغییرها روی عنصر آرایه اعمال شوند نه روی یک کپی. به همین دلیل از آرایه (`Particle[]`) به‌جای `List<Particle>` استفاده شده است. مؤلفهٔ alpha در `Vector4` همان `W` است.
- **نام پارامتر `object`:** در C# کلمهٔ کلیدی است، پس `obj` نوشته شده. `rand() % 100` با `Random.Shared.Next(100)` جایگزین شده است. `object.Position + random + offset` در GLM یعنی جمع اسکالر با هر دو مؤلفه، که در OpenTK با `new Vector2(random)` نوشته می‌شود.
- **`SetVector4`:** `Shader` مشترک این متد را نداشت؛ یک overload اضافی `SetVector4(string, Vector4)` به `LearnOpenGL.Shared/Shader.cs` اضافه شد (تغییر افزایشی؛ چیز موجودی عوض نشد). `SetVector2f`/`SetVector4f` متن همان `SetVector2`/`SetVector4` هستند.
- **shaderها:** `particle.vs` و `particle.fs` عیناً GLSL متن صفحه‌اند (فایل‌های shader مخزن رسمی در این جلسه پیدا نشدند؛ نام فایل fragment در متن `particle.frag` است و نمونه `particle.fs` استفاده می‌کند). texture ذره (`particle.png`) از لینک صفحه در `samples/resources/textures/breakout/` است و از طریق csproj کپی می‌شود.
- **blend:** فعال بودن `GL_BLEND` و حالت پیش‌فرض آن را `MainWindow` تنظیم می‌کند (مثل فصل‌های قبل)؛ `ParticleGenerator.Draw` فقط موقتاً حالت جمعی را روشن می‌کند و برمی‌گرداند.
- **وضعیت اجرا:** نمونه روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ کامپایل شده است (۰ خطا، ۰ هشدار) و اجرا نشده است. اجرا نشده: ظاهر نهایی درخشش particleها و عملکرد `Random.Shared` در این الگو.
:::

:::tabs
```csharp include=samples/52-breakout-particles/Particle.cs title="Particle.cs"
```

```csharp include=samples/52-breakout-particles/ParticleGenerator.cs title="ParticleGenerator.cs"
```

```csharp include=samples/52-breakout-particles/Game.cs title="Game.cs"
```

```glsl include=samples/52-breakout-particles/shaders/particle.vs title="shaders/particle.vs"
```

```glsl include=samples/52-breakout-particles/shaders/particle.fs title="shaders/particle.fs"
```
:::
