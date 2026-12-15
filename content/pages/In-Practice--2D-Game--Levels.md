---
id: In-Practice/2D-Game/Levels
title: Levels
titleFa: Levels (مرحله‌ها)
---

متأسفانه Breakout فقط دربارهٔ یک چهرهٔ سبز و شاد نیست؛ بازی شامل مرحله‌های کاملی است با تعداد زیادی آجر رنگارنگ و بامزه. می‌خواهیم این مرحله‌ها قابل‌پیکربندی باشند تا هر تعداد سطر و/یا ستون را پشتیبانی کنند، می‌خواهیم مرحله‌ها آجرهای solid (غیرقابل‌نابودی) داشته باشند، چند رنگ آجر را پشتیبانی کنند، و به‌صورت بیرونی در فایل‌های (متنی) ذخیره شوند.

در این فصل به‌طور خلاصه کد یک شیء مرحلهٔ بازی (game level) را مرور می‌کنیم که برای مدیریت تعداد زیادی آجر استفاده می‌شود. اما اول باید تعریف کنیم که یک **آجر (brick)** واقعاً چیست.

مؤلفه‌ای به نام **<bdi>game object</bdi>** می‌سازیم که نمایش پایهٔ یک شیء درون بازی است. چنین game objectای داده‌های وضعیتی مثل موقعیت، اندازه و سرعتش را نگه می‌دارد. یک رنگ، یک مؤلفهٔ چرخش، و اینکه solid و/یا نابودشده هست یا نه را نگه می‌دارد، و همچنین یک متغیر از نوع `Texture2D` را به‌عنوان <bdi>sprite</bdi> خود ذخیره می‌کند.

هر شیء در بازی با یک `GameObject` یا یکی از مشتقات این کلاس نمایش داده می‌شود. کد کلاس `GameObject` را در زیر می‌یابید:

- **GameObject**: [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/game_object.h)، [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/game_object.cpp)

یک مرحله در Breakout کاملاً از آجر تشکیل شده است، پس می‌توانیم یک مرحله را دقیقاً با همین نمایش دهیم: مجموعه‌ای از آجرها. چون یک آجر همان وضعیتی را لازم دارد که یک game object دارد، هر آجر مرحله را با یک `GameObject` نمایش می‌دهیم. تعریف کلاس `GameLevel` در این صورت به شکل زیر است:

```csharp
public sealed class GameLevel
{
    // level state
    public List<GameObject> Bricks { get; } = [];

    // loads level from file
    public void Load(string file, int levelWidth, int levelHeight);
    // render level
    public void Draw(SpriteRenderer renderer);
    // check if the level is completed (all non-solid tiles are destroyed)
    public bool IsCompleted();

    // initialize level from tile data
    private void Init(List<List<uint>> tileData, int levelWidth, int levelHeight);
}
```

چون مرحله از یک فایل (متنی) بیرونی بارگذاری می‌شود، باید ساختاری برای مرحله پیشنهاد کنیم. در اینجا نمونه‌ای از شکل ممکن یک مرحلهٔ بازی در یک فایل متنی را می‌بینید:

```text
1 1 1 1 1 1 
2 2 0 0 2 2
3 3 4 4 3 3
```

یک مرحله در ساختاری ماتریس‌مانند ذخیره می‌شود که در آن هر عدد نمایندهٔ یک نوع آجر است و اعداد با فاصله از هم جدا می‌شوند. سپس در کد مرحله می‌توانیم تعیین کنیم هر عدد چه چیزی را نشان می‌دهد. ما نمایش زیر را انتخاب کرده‌ایم:

- عدد 0: بدون آجر، یک فضای خالی در مرحله.
- عدد 1: یک آجر solid، آجری که نمی‌توان نابودش کرد.
- عدد بزرگ‌تر از 1: یک آجر قابل‌نابودی؛ هر عدد بعدی فقط از نظر رنگ تفاوت دارد.

مرحلهٔ نمونه‌ای که در بالا آمد، پس از پردازش توسط `GameLevel`، به این شکل خواهد بود:

![نمونه‌ای از یک مرحله با استفاده از کلاس GameLevel در Breakout](assets/in-practice/levels-example.png)

کلاس `GameLevel` برای تولید یک مرحله از فایل از دو تابع استفاده می‌کند. اول در تابع `Load` خود همهٔ اعداد را در یک vector دوبعدی بارگذاری می‌کند، و سپس این اعداد را (برای ساخت همهٔ game objectها) در تابع `Init` پردازش می‌کند.

```csharp
public void Load(string file, int levelWidth, int levelHeight)
{
    // clear old data
    Bricks.Clear();
    // load from file
    List<List<uint>> tileData = [];
    if (File.Exists(file))
    {
        foreach (string line in File.ReadLines(file)) // read each line from level file
        {
            List<uint> row = [];
            // read each word separated by spaces (tabs/trailing blanks of the level files are skipped)
            foreach (string word in line.Split(Separators, StringSplitOptions.RemoveEmptyEntries))
                row.Add(uint.Parse(word, CultureInfo.InvariantCulture));
            if (row.Count > 0)
                tileData.Add(row);
        }
        if (tileData.Count > 0)
            Init(tileData, levelWidth, levelHeight);
    }
}
```

سپس `tileData` بارگذاری‌شده به تابع `Init` مرحلهٔ بازی داده می‌شود:

```csharp
private void Init(List<List<uint>> tileData, int levelWidth, int levelHeight)
{
    // calculate dimensions
    int height = tileData.Count;
    int width = tileData[0].Count;
    float unitWidth = levelWidth / (float)width;
    float unitHeight = levelHeight / height; // (integer division, exactly as in the original C++ code)
    // initialize level tiles based on tileData
    for (int y = 0; y < height; ++y)
    {
        for (int x = 0; x < width; ++x)
        {
            // check block type from level data (2D level array)
            if (tileData[y][x] == 1) // solid
            {
                Vector2 pos = new(unitWidth * x, unitHeight * y);
                Vector2 size = new(unitWidth, unitHeight);
                GameObject obj = new(pos, size,
                    ResourceManager.GetTexture("block_solid"),
                    new Vector3(0.8f, 0.8f, 0.7f))
                {
                    IsSolid = true,
                };
                Bricks.Add(obj);
            }
            else if (tileData[y][x] > 1)
            {
                Vector3 color = Vector3.One; // original: white
                if (tileData[y][x] == 2)
                    color = new Vector3(0.2f, 0.6f, 1.0f);
                else if (tileData[y][x] == 3)
                    color = new Vector3(0.0f, 0.7f, 0.0f);
                else if (tileData[y][x] == 4)
                    color = new Vector3(0.8f, 0.8f, 0.4f);
                else if (tileData[y][x] == 5)
                    color = new Vector3(1.0f, 0.5f, 0.0f);

                Vector2 pos = new(unitWidth * x, unitHeight * y);
                Vector2 size = new(unitWidth, unitHeight);
                Bricks.Add(new GameObject(pos, size, ResourceManager.GetTexture("block"), color));
            }
        }
    }
}
```

تابع `Init` روی تک‌تک اعداد بارگذاری‌شده پیمایش می‌کند و بر اساس عدد پردازش‌شده یک `GameObject` به vector با نام `Bricks` مرحله اضافه می‌کند. اندازهٔ هر آجر به‌طور خودکار بر اساس تعداد کل آجرها (`unit_width` و `unit_height`) محاسبه می‌شود تا هر آجر دقیقاً درون مرزهای صفحه جا شود.

:::translator-note
در کد C# نام‌ها به سبک C# نوشته شده‌اند، پس `unit_width` و `unit_height` متن اصلی در کد به‌صورت `unitWidth` و `unitHeight` آمده‌اند. همچنین در کد اصلی `unit_height = lvlHeight / height` یک **تقسیم صحیح** است (هر دو `unsigned int` هستند)؛ برای وفاداری به نسخهٔ اصلی، در C# هم عمداً همین رفتار حفظ شده است (مثلاً `300 / 8` برابر `37` می‌شود نه `37.5`)، پس در مرحله‌های نمونه ردیف‌های آجر کمی کوتاه‌تر از نصف صفحه می‌شوند.
:::

اینجا game objectها را با دو texture جدید بارگذاری می‌کنیم: یک texture [block](https://learnopengl.com/img/in-practice/breakout/textures/block.png) و یک texture [solid block](https://learnopengl.com/img/in-practice/breakout/textures/block_solid.png).

![تصویر دو نوع texture آجر](assets/in-practice/block-textures.png)

یک ترفند کوچک و جالب اینجاست که این textureها کاملاً خاکستری (gray-scale) هستند. نتیجه این است که می‌توانیم رنگ‌هایشان را در کد بازی به‌راحتی دستکاری کنیم: رنگ خاکستری آن‌ها را در یک بردار رنگ تعریف‌شده ضرب می‌کنیم؛ دقیقاً همان کاری که در `SpriteRenderer` انجام دادیم. به این ترتیب، سفارشی‌سازی رنگ‌ها ظاهری عجیب یا نامتعادل ایجاد نمی‌کند.

کلاس `GameLevel` چند تابع دیگر هم در خود دارد، مثل رندر همهٔ آجرهای نابودنشده یا بررسی اینکه آیا همهٔ آجرهای غیر solid نابود شده‌اند یا نه. کد منبع کلاس `GameLevel` را در زیر می‌یابید:

- **GameLevel**: [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/game_level.h)، [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/game_level.cpp)

کلاس game level انعطاف زیادی به ما می‌دهد، چون هر تعداد سطر و ستون را پشتیبانی می‌کند و کاربر می‌تواند به‌سادگی با تغییر فایل‌های مرحله، مرحله‌های خودش را بسازد.

## داخل بازی (Within the game)

می‌خواهیم چندین مرحله را در بازی Breakout پشتیبانی کنیم، پس باید کلاس game را کمی گسترش دهیم و یک vector اضافه کنیم که متغیرهایی از نوع `GameLevel` را نگه می‌دارد. در همین حین، مرحلهٔ فعال فعلی را هم ذخیره می‌کنیم:

```csharp
public List<GameLevel> Levels { get; } = [];
public int Level { get; set; }
```

نسخهٔ این مجموعه‌آموزش از بازی Breakout در مجموع ۴ مرحله دارد:

- [Standard](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/levels/one.lvl)
- [A few small gaps](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/levels/two.lvl)
- [Space invader](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/levels/three.lvl)
- [Bounce galore](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/levels/four.lvl)

سپس هر یک از textureها و مرحله‌ها در تابع `Init` کلاس game مقداردهی اولیه می‌شوند:

```csharp
public void Init()
{
    // [...]
    // load textures
    ResourceManager.LoadTexture(AssetPath("textures", "background.jpg"), false, "background");
    ResourceManager.LoadTexture(AssetPath("textures", "awesomeface.png"), true, "face");
    ResourceManager.LoadTexture(AssetPath("textures", "block.png"), false, "block");
    ResourceManager.LoadTexture(AssetPath("textures", "block_solid.png"), false, "block_solid");
    // load levels
    GameLevel one = new(); one.Load(AssetPath("levels", "one.lvl"), Width, Height / 2);
    GameLevel two = new(); two.Load(AssetPath("levels", "two.lvl"), Width, Height / 2);
    GameLevel three = new(); three.Load(AssetPath("levels", "three.lvl"), Width, Height / 2);
    GameLevel four = new(); four.Load(AssetPath("levels", "four.lvl"), Width, Height / 2);
    Levels.Add(one);
    Levels.Add(two);
    Levels.Add(three);
    Levels.Add(four);
    Level = 0;
}
```

حالا تنها کاری که می‌ماند رندر کردن واقعی مرحله است. این کار را با فراخوانی تابع `Draw` مرحلهٔ فعال انجام می‌دهیم که خود، تابع `Draw` هر `GameObject` را با sprite renderer داده‌شده صدا می‌زند. علاوه بر مرحله، صحنه را با یک [تصویر پس‌زمینهٔ](https://learnopengl.com/img/in-practice/breakout/textures/background.jpg) زیبا هم رندر می‌کنیم (با تشکر از Tenha):

```csharp
public void Render()
{
    if (State == GameState.Active)
    {
        // draw background
        _renderer.DrawSprite(ResourceManager.GetTexture("background"),
            new Vector2(0.0f, 0.0f), new Vector2(Width, Height), 0.0f
        );
        // draw level
        Levels[Level].Draw(_renderer);
    }
}
```

نتیجه، مرحله‌ای زیبا و خوش‌رندر است که واقعاً شروع می‌کند به زنده‌تر کردن حس بازی:

![مرحله‌ای در بازی Breakout با OpenGL](assets/in-practice/levels.png)

### پدال بازیکن (The player paddle)

حالا که سر این کار هستیم، بهتر است در پایین صحنه یک پدال (paddle) هم معرفی کنیم که بازیکن آن را کنترل می‌کند. پدال فقط اجازهٔ حرکت افقی دارد و هرگاه به یکی از لبه‌های صحنه برسد، حرکتش باید متوقف شود. برای پدال بازیکن از texture [زیر](https://learnopengl.com/img/in-practice/breakout/textures/paddle.png) استفاده می‌کنیم:

![تصویر texture یک پدال در بازی Breakout با OpenGL](assets/in-practice/paddle.png)

یک شیء پدال موقعیت، اندازه و یک sprite texture دارد، پس منطقی است که پدال را هم به‌صورت یک `GameObject` تعریف کنیم:

```csharp
// Initial size of the player paddle
private static readonly Vector2 PlayerSize = new(100.0f, 20.0f);
// Initial velocity of the player paddle
private const float PlayerVelocity = 500.0f;

private GameObject _player = null!;

public void Init()
{
    // [...]
    ResourceManager.LoadTexture(AssetPath("textures", "paddle.png"), true, "paddle");
    // [...]
    Vector2 playerPos = new(
        Width / 2.0f - PlayerSize.X / 2.0f,
        Height - PlayerSize.Y
    );
    _player = new GameObject(playerPos, PlayerSize, ResourceManager.GetTexture("paddle"));
}
```

اینجا چند مقدار ثابت تعریف کرده‌ایم که اندازه و سرعت پدال را مشخص می‌کنند. در تابع `Init` کلاس Game موقعیت شروع پدال را در صحنه محاسبه می‌کنیم. مطمئن می‌شویم مرکز پدال بازیکن با مرکز افقی صحنه هم‌تراز باشد.

با مقداردهی اولیهٔ پدال بازیکن، باید یک دستور هم به تابع `Render` کلاس Game اضافه کنیم:

```csharp
_player.Draw(_renderer);
```

اگر الان بازی را اجرا کنید، نه‌تنها مرحله را می‌بینید، بلکه یک پدال شیک را هم می‌بینید که با لبهٔ پایینی صحنه هم‌تراز است. فعلاً کار خاصی نمی‌کند، پس سراغ تابع `ProcessInput` کلاس Game می‌رویم تا هرگاه کاربر کلید `A` یا `D` را فشار داد، پدال را به‌صورت افقی حرکت دهیم:

```csharp
public void ProcessInput(float dt)
{
    if (State == GameState.Active)
    {
        float velocity = PlayerVelocity * dt;
        // move playerboard (WPF Key values index the Keys array)
        if (Keys[(int)System.Windows.Input.Key.A])
        {
            if (_player.Position.X >= 0.0f)
                _player.Position.X -= velocity;
        }
        if (Keys[(int)System.Windows.Input.Key.D])
        {
            if (_player.Position.X <= Width - _player.Size.X)
                _player.Position.X += velocity;
        }
    }
}
```

اینجا پدال بازیکن را بسته به کلیدی که کاربر فشار داده به چپ یا راست حرکت می‌دهیم (دقت کنید چگونه سرعت را در متغیر **deltatime** ضرب می‌کنیم). اگر مقدار `x` پدال کمتر از `0` شود، از لبهٔ چپ بیرون رفته است، پس فقط وقتی پدال را به چپ حرکت می‌دهیم که مقدار `x` آن از موقعیت `x` لبهٔ چپ (`0.0`) بیشتر باشد. همین کار را برای وقتی که پدال از لبهٔ راست رد می‌شود انجام می‌دهیم، اما باید موقعیت لبهٔ راست را با لبهٔ راست پدال مقایسه کنیم (عرض پدال را از موقعیت `x` لبهٔ راست کم می‌کنیم).

حالا اجرای بازی پدالی به ما می‌دهد که می‌توانیم آن را در تمام طول لبهٔ پایینی حرکت دهیم:

![تصویر بازی Breakout با OpenGL که حالا پدال بازیکن را دارد](assets/in-practice/levels-player.png)

کد به‌روزشدهٔ کلاس Game را اینجا می‌یابید:

- **Game**: [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/4.game.h)، [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/4.game.cpp)

:::translator-note
**نمونهٔ C# این فصل:** `samples/49-breakout-levels` (ادامهٔ `48-breakout-sprites`؛ از `game_object.*`، `game_level.*` و `progress/4.game.cpp` مخزن رسمی LearnOpenGL). نکته‌ها:

- **فیلدهای عمومی:** در `GameObject` مقدارهای `Position`، `Size` و `Velocity` عمداً *فیلد* عمومی‌اند، نه property؛ چون `Vector2` یک struct است و در C# نوشتن `_player.Position.X -= velocity` روی یک property خطای کامپایل می‌دهد (فقط روی فیلد مجاز است). این همان ساختار کلاس C++ است.
- **Texture2D مرجعی است:** در C++ هر `GameObject` یک *کپی* از `Texture2D` نگه می‌دارد؛ در C# کلاس `Texture2D` یک reference type است (مالک شناسهٔ texture در GPU و `IDisposable`) و همهٔ آجرها همان یک نمونهٔ ثبت‌شده در `ResourceManager` را به اشتراک می‌گذارند. آزادسازی فقط یک‌بار و در `ResourceManager.Clear()` انجام می‌شود.
- **آرگومان‌های پیش‌فرض:** `color = vec3(1)` و `velocity = vec2(0)` در سازندهٔ `GameObject` با پارامترهای nullable پیاده شده‌اند (مثل `SpriteRenderer.DrawSprite`).
- **کلیدها:** آرایهٔ `Keys` با مقدار عددی `System.Windows.Input.Key` اندیس‌گذاری می‌شود (نه کدهای GLFW)؛ `Key.A` و `Key.D` در همین نمونه استفاده شده‌اند. زمان `dt` از رویداد `Render` کنترل می‌آید.
- **فایل‌های مرحله و texture:** `one.lvl` تا `four.lvl` (از مخزن رسمی)، و `block.png`، `block_solid.png`، `paddle.png` و `background.jpg` در `samples/resources` قرار دارند و csproj آن‌ها را کنار فایل اجرایی کپی می‌کند (`levels/` و `textures/`). فایل‌های مرحله شامل tab و فاصلهٔ انتهایی‌اند؛ `Split` با `RemoveEmptyEntries` آن‌ها را نادیده می‌گیرد (معادل `sstream >> tileCode`).
- **وضعیت اجرا:** نمونه روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ کامپایل شده است (۰ خطا، ۰ هشدار) و اجرا نشده است. اجرا نشده: ظاهر نهایی مرحله، شفافیت پدال، و حرکت پدال با کلیدهای `A`/`D` در WPF.
:::

:::tabs
```csharp include=samples/49-breakout-levels/GameObject.cs title="GameObject.cs"
```

```csharp include=samples/49-breakout-levels/GameLevel.cs title="GameLevel.cs"
```

```csharp include=samples/49-breakout-levels/Game.cs title="Game.cs"
```

```csharp include=samples/49-breakout-levels/MainWindow.xaml.cs title="49-breakout-levels / MainWindow.xaml.cs"
```

```csharp include=samples/49-breakout-levels/SpriteRenderer.cs title="SpriteRenderer.cs (unchanged from 48)"
```

```csharp include=samples/49-breakout-levels/Texture2D.cs title="Texture2D.cs (unchanged from 48)"
```

```csharp include=samples/49-breakout-levels/ResourceManager.cs title="ResourceManager.cs (unchanged from 48)"
```
:::
