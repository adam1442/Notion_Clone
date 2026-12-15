---
id: In-Practice/2D-Game/Collisions/Ball
title: Ball
titleFa: Ball (توپ)
---

تا اینجا مرحله‌ای پر از آجر و یک پدال متحرک برای بازیکن داریم. تنها چیزی که از دستور پخت کلاسیک Breakout کم است، توپ است. هدف این است که اجازه دهیم توپ با همهٔ آجرها برخورد کند تا وقتی که همهٔ آجرهای قابل‌نابودی نابود شوند، اما همهٔ این‌ها به این شرط که توپ اجازه ندارد به لبهٔ پایینی صفحه برسد.

علاوه بر مؤلفه‌های عمومی یک <bdi>game object</bdi>، توپ یک شعاع (radius) دارد، و یک مقدار boolean اضافه که نشان می‌دهد توپ به پدال بازیکن **چسبیده (stuck)** است یا اجازهٔ حرکت آزاد دارد. وقتی بازی شروع می‌شود، توپ ابتدا به پدال بازیکن چسبیده است تا وقتی که بازیکن با فشردن یک کلید دلخواه بازی را شروع کند.

چون توپ در عمل یک `GameObject` با چند ویژگی اضافه است، منطقی است که یک کلاس `BallObject` را به‌عنوان زیرکلاس `GameObject` بسازیم:

```csharp
public sealed class BallObject : GameObject
{
    // ball state
    public float Radius = 12.5f;
    public bool Stuck = true;

    public BallObject();
    public BallObject(Vector2 pos, float radius, Vector2 velocity, Texture2D sprite);

    public Vector2 Move(float dt, int windowWidth);
    public void Reset(Vector2 position, Vector2 velocity);
}
```

سازندهٔ `BallObject` مقدارهای خودش را مقداردهی اولیه می‌کند، اما `GameObject` زیرین را هم مقداردهی اولیه می‌کند. کلاس `BallObject` تابعی به نام `Move` دارد که توپ را بر اساس سرعتش حرکت می‌دهد. همچنین بررسی می‌کند که آیا توپ به یکی از لبه‌های صحنه رسیده است یا نه، و اگر رسیده باشد سرعت توپ را معکوس می‌کند:

```csharp
public Vector2 Move(float dt, int windowWidth)
{
    // if not stuck to player board
    if (!Stuck)
    {
        // move the ball
        Position += Velocity * dt;
        // check if outside window bounds; if so, reverse velocity and restore at correct position
        if (Position.X <= 0.0f)
        {
            Velocity.X = -Velocity.X;
            Position.X = 0.0f;
        }
        else if (Position.X + Size.X >= windowWidth)
        {
            Velocity.X = -Velocity.X;
            Position.X = windowWidth - Size.X;
        }
        if (Position.Y <= 0.0f)
        {
            Velocity.Y = -Velocity.Y;
            Position.Y = 0.0f;
        }
    }
    return Position;
}
```

علاوه بر معکوس کردن سرعت توپ، می‌خواهیم توپ را به‌درستی در امتداد لبه هم جابه‌جا کنیم؛ توپ فقط وقتی می‌تواند حرکت کند که چسبیده نباشد.

:::note
چون اگر توپ به لبهٔ پایینی برسد، بازیکن بازی را می‌بازد (یا یک جان از دست می‌دهد)، هیچ کدی برای برگشتن توپ از لبهٔ پایینی وجود ندارد. با این حال باید این منطق را بعداً در جایی از کد بازی پیاده‌سازی کنیم.
:::

کد شیء توپ را در زیر می‌یابید:

- **BallObject**: [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/5.1.ball_object_collisions.h)، [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/5.1.ball_object_collisions.cpp)

اول توپ را به بازی اضافه می‌کنیم. درست مثل پدال بازیکن، یک `BallObject` می‌سازیم و دو مقدار ثابت برای مقداردهی اولیهٔ آن تعریف می‌کنیم. برای texture توپ از تصویری استفاده می‌کنیم که در یک بازی Breakout از LearnOpenGL کاملاً منطقی است: [texture توپ](https://learnopengl.com/img/textures/awesomeface.png).

```csharp
// Initial velocity of the Ball
private static readonly Vector2 InitialBallVelocity = new(100.0f, -350.0f);
// Radius of the ball object
private const float BallRadius = 12.5f;

private BallObject _ball = null!;

public void Init()
{
    // [...]
    Vector2 ballPos = playerPos + new Vector2(PlayerSize.X / 2.0f - BallRadius, -BallRadius * 2.0f);
    _ball = new BallObject(ballPos, BallRadius, InitialBallVelocity, ResourceManager.GetTexture("face"));
}
```

سپس باید موقعیت توپ را در هر فریم به‌روز کنیم؛ این کار را با فراخوانی تابع `Move` آن در تابع `Update` کد بازی انجام می‌دهیم:

```csharp
public void Update(float dt)
{
    _ball.Move(dt, Width);
}
```

علاوه بر این، چون توپ در ابتدا به پدال چسبیده است، باید به بازیکن امکان بدهیم آن را از حالت چسبیده خارج کند. کلید space را برای رها کردن توپ از پدال انتخاب می‌کنیم. این یعنی باید تابع `processInput` را کمی تغییر دهیم:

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
            {
                _player.Position.X -= velocity;
                if (_ball.Stuck)
                    _ball.Position.X -= velocity;
            }
        }
        if (Keys[(int)System.Windows.Input.Key.D])
        {
            if (_player.Position.X <= Width - _player.Size.X)
            {
                _player.Position.X += velocity;
                if (_ball.Stuck)
                    _ball.Position.X += velocity;
            }
        }
        if (Keys[(int)System.Windows.Input.Key.Space])
            _ball.Stuck = false;
    }
}
```

اینجا اگر کاربر کلید space را بزند، متغیر `Stuck` توپ برابر `false` می‌شود. توجه کنید که هر وقت توپ چسبیده باشد، موقعیت توپ را هم همراه با موقعیت پدال حرکت می‌دهیم.

در نهایت باید توپ را رندر کنیم که حالا باید کاملاً واضح باشد:

```csharp
public void Render()
{
    if (State == GameState.Active)
    {
        // [...]
        _ball.Draw(_renderer);
    }
}
```

نتیجه توپی است که پدال را دنبال می‌کند و هر وقت کلید space را بزنیم آزادانه به گردش درمی‌آید. توپ همچنین به‌درستی از لبه‌های چپ، راست و بالا برمی‌گردد، اما همان‌طور که می‌بینیم هنوز به نظر نمی‌رسد با هیچ‌یک از آجرها برخورد کند:

:::video assets/in-practice/no_collisions.mp4
![توپ بدون هیچ برخوردی از میان آجرها عبور می‌کند](assets/in-practice/no_collisions.png "هنوز هیچ تشخیص برخوردی با آجرها وجود ندارد")
:::

چیزی که می‌خواهیم این است که یک یا چند تابع بسازیم که بررسی کنند آیا شیء توپ با هر یک از آجرهای مرحله برخورد کرده است یا نه، و اگر کرده بود، آجر را نابود کنند. تمرکز ما در فصل [بعدی](https://learnopengl.com/In-Practice/2D-Game/Collisions/Collision-detection) روی همین توابع به‌اصطلاح **تشخیص برخورد (<bdi>collision detection</bdi>)** است.

:::translator-note
**نمونهٔ C# این فصل:** `samples/50-breakout-ball` (ادامهٔ `49-breakout-levels`؛ از `ball_object.*` و `progress/4.game.cpp`/`5.game.cpp` مخزن رسمی LearnOpenGL، بدون بخش برخورد). نکته‌ها:

- **`BallObject`** از `GameObject` ارث می‌برد؛ `Radius` و `Stuck` فیلد عمومی‌اند (مثل `Position`، تا بتوان `_ball.Position.X -= velocity` نوشت). متد `Reset` همان تابع اصلی است که فصل بعد از آن استفاده می‌کند.
- **ثابت‌ها:** `INITIAL_BALL_VELOCITY` در C# یک فیلد `static readonly` است (struct نمی‌تواند `const` باشد) و `BALL_RADIUS` یک `const float`.
- **کلید space:** `System.Windows.Input.Key.Space` به‌جای `GLFW_KEY_SPACE`. بازی با هر بار فشردن کلید (و رویداد `KeyDown`) فقط پرچم آرایهٔ `Keys` را تنظیم می‌کند و تابع `ProcessInput` آن را در `Render` می‌خواند.
- **وضعیت اجرا:** نمونه روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ کامپایل شده است (۰ خطا، ۰ هشدار) و اجرا نشده است.
:::

:::tabs
```csharp include=samples/50-breakout-ball/BallObject.cs title="BallObject.cs"
```

```csharp include=samples/50-breakout-ball/Game.cs title="Game.cs"
```

```csharp include=samples/50-breakout-ball/GameObject.cs title="GameObject.cs (unchanged from 49)"
```

```csharp include=samples/50-breakout-ball/GameLevel.cs title="GameLevel.cs (unchanged from 49)"
```
:::
