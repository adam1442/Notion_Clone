---
id: In-Practice/2D-Game/Powerups
title: Powerups
titleFa: Powerups (قدرت‌افزاها)
---

Breakout تقریباً تمام شده است، اما خوب است حداقل یک مکانیک گیم‌پلی دیگر هم اضافه کنیم تا یک کلون معمولی و استاندارد Breakout نباشد؛ powerupها چطورند؟

ایده این است که هرگاه یک آجر نابود شد، آجر شانس کمی برای تولید یک بلوک <bdi>powerup</bdi> داشته باشد. چنین بلوکی آرام‌آرام به پایین می‌افتد و اگر با پدال بازیکن برخورد کند، بسته به نوع powerup افکت جالبی رخ می‌دهد. برای مثال، یک powerup پدال را بزرگ‌تر می‌کند و powerup دیگری به توپ اجازه می‌دهد از میان اشیا عبور کند. ما چند powerup منفی هم قرار می‌دهیم که اثر بدی روی بازیکن می‌گذارند.

می‌توانیم یک powerup را به‌صورت یک `GameObject` با چند ویژگی اضافه مدل‌سازی کنیم. به همین دلیل کلاسی به نام `PowerUp` تعریف می‌کنیم که از `GameObject` ارث می‌برد:

```csharp
public sealed class PowerUp : GameObject
{
    private static readonly Vector2 PowerUpSize = new(60.0f, 20.0f);
    private static readonly Vector2 PowerUpVelocity = new(0.0f, 150.0f);

    // powerup state
    public string Type;
    public float Duration;
    public bool Activated;

    // constructor
    public PowerUp(string type, Vector3 color, float duration, Vector2 position, Texture2D texture)
        : base(position, PowerUpSize, texture, color, PowerUpVelocity)
    {
        Type = type;
        Duration = duration;
        Activated = false;
    }
}
```

یک `PowerUp` فقط یک `GameObject` با وضعیت اضافه است، پس می‌توانیم آن را به‌سادگی در یک فایل header تعریف کنیم که [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/power_up.h) می‌یابید.

هر powerup نوع خود را به‌صورت یک رشته، مدت فعال بودنش را، و اینکه آیا در حال حاضر فعال شده است یا نه تعریف می‌کند. در Breakout در مجموع ۴ powerup مثبت و ۲ powerup منفی خواهیم داشت:

![powerupهای استفاده‌شده در Breakout با OpenGL](assets/in-practice/powerups.png)

- **Speed**: سرعت توپ را ۲۰٪ افزایش می‌دهد.
- **Sticky**: وقتی توپ با پدال برخورد می‌کند، توپ به پدال چسبیده می‌ماند مگر اینکه دوباره کلید space فشار داده شود. این به بازیکن اجازه می‌دهد قبل از رها کردن توپ، آن را بهتر موقعیت‌دهی کند.
- **Pass-Through**: حل برخورد برای بلوک‌های غیر solid غیرفعال می‌شود و به توپ اجازه می‌دهد از چند بلوک عبور کند.
- **Pad-Size-Increase**: عرض پدال را ۵۰ پیکسل افزایش می‌دهد.
- **Confuse**: افکت <bdi>postprocessing</bdi> به نام confuse را برای مدت کوتاهی فعال می‌کند و کاربر را گیج می‌کند.
- **Chaos**: افکت postprocessing به نام chaos را برای مدت کوتاهی فعال می‌کند و کاربر را به‌شدت بی‌جهت می‌کند.

textureها را اینجا می‌یابید:

- **Textures**: [Speed](https://learnopengl.com/img/in-practice/breakout/textures/powerup_speed.png)، [Sticky](https://learnopengl.com/img/in-practice/breakout/textures/powerup_sticky.png)، [Pass-Through](https://learnopengl.com/img/in-practice/breakout/textures/powerup_passthrough.png)، [Pad-Size-Increase](https://learnopengl.com/img/in-practice/breakout/textures/powerup_increase.png)، [Confuse](https://learnopengl.com/img/in-practice/breakout/textures/powerup_confuse.png)، [Chaos](https://learnopengl.com/img/in-practice/breakout/textures/powerup_chaos.png).

مثل textureهای بلوک‌های مرحله، هر یک از textureهای powerup هم کاملاً خاکستری (grayscale) است. این تضمین می‌کند که هر وقت آن‌ها را در یک بردار رنگ ضرب می‌کنیم، رنگ powerupها متعادل بماند.

چون powerupها وضعیت، مدت زمان و افکت‌های مشخصی دارند، می‌خواهیم همهٔ powerupهایی را که در حال حاضر در بازی فعال‌اند ردیابی کنیم؛ آن‌ها را در یک vector ذخیره می‌کنیم:

```csharp
public sealed class Game
{
    // [...]
    public List<PowerUp> PowerUps { get; } = [];
    // [...]
    private void SpawnPowerUps(GameObject block);
    private void UpdatePowerUps(float dt);
}
```

همچنین دو تابع برای مدیریت powerupها تعریف کرده‌ایم. `SpawnPowerUps` یک powerup را در موقعیت یک بلوک داده‌شده تولید می‌کند و `UpdatePowerUps` همهٔ powerupهایی را که در حال حاضر در بازی فعال‌اند مدیریت می‌کند.

### تولید PowerUpها (Spawning PowerUps)

می‌خواهیم هر بار که یک بلوک نابود می‌شود، با احتمالی کم، یک powerup تولید کنیم. این قابلیت درون تابع `SpawnPowerUps` بازی قرار دارد:

```csharp
private static bool ShouldSpawn(int chance)
{
    int random = Random.Shared.Next(chance);
    return random == 0;
}

private void SpawnPowerUps(GameObject block)
{
    if (ShouldSpawn(75)) // 1 in 75 chance
        PowerUps.Add(
            new PowerUp("speed", new Vector3(0.5f, 0.5f, 1.0f), 0.0f, block.Position, texSpeed
        ));
    if (ShouldSpawn(75))
        PowerUps.Add(
            new PowerUp("sticky", new Vector3(1.0f, 0.5f, 1.0f), 20.0f, block.Position, texSticky
        ));
    if (ShouldSpawn(75))
        PowerUps.Add(
            new PowerUp("pass-through", new Vector3(0.5f, 1.0f, 0.5f), 10.0f, block.Position, texPass
        ));
    if (ShouldSpawn(75))
        PowerUps.Add(
            new PowerUp("pad-size-increase", new Vector3(1.0f, 0.6f, 0.4f), 0.0f, block.Position, texSize
        ));
    if (ShouldSpawn(15)) // negative powerups should spawn more often
        PowerUps.Add(
            new PowerUp("confuse", new Vector3(1.0f, 0.3f, 0.3f), 15.0f, block.Position, texConfuse
        ));
    if (ShouldSpawn(15))
        PowerUps.Add(
            new PowerUp("chaos", new Vector3(0.9f, 0.25f, 0.25f), 15.0f, block.Position, texChaos
        ));
}
```

تابع `SpawnPowerUps` بر اساس یک شانس داده‌شده (۱ از ۷۵ برای powerupهای عادی و ۱ از ۱۵ برای powerupهای منفی) یک شیء `PowerUp` جدید می‌سازد و ویژگی‌هایش را تنظیم می‌کند. به هر powerup یک رنگ مشخص داده می‌شود تا برای کاربر قابل‌تشخیص‌تر باشد، و بسته به نوعش یک مدت زمان بر حسب ثانیه؛ اینجا مدت `0.0f` یعنی مدت آن بی‌نهایت است. علاوه بر این، به هر powerup موقعیت بلوک نابودشده و یکی از textureهای ابتدای این فصل داده می‌شود.

### فعال کردن PowerUpها (Activating PowerUps)

سپس باید تابع `DoCollisions` بازی را به‌روز کنیم تا نه‌تنها برخورد آجرها و پدال، بلکه برخورد بین پدال و هر PowerUp نابودنشده را هم بررسی کند. توجه کنید که `SpawnPowerUps` را بلافاصله پس از نابود شدن یک بلوک صدا می‌زنیم.

```csharp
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
                {
                    box.Destroyed = true;
                    SpawnPowerUps(box);
                }
                // [...]
            }
        }
    }
    // [...]
    foreach (PowerUp powerUp in PowerUps)
    {
        if (!powerUp.Destroyed)
        {
            if (powerUp.Position.Y >= Height)
                powerUp.Destroyed = true;
            if (CheckCollision(_player, powerUp))
            { // collided with player, now activate powerup
                ActivatePowerUp(powerUp);
                powerUp.Destroyed = true;
                powerUp.Activated = true;
            }
        }
    }
}
```

برای همهٔ powerupهایی که هنوز نابود نشده‌اند، بررسی می‌کنیم که آیا powerup به لبهٔ پایینی صفحه رسیده یا با پدال برخورد کرده است. در هر دو حالت powerup نابود می‌شود، اما وقتی با پدال برخورد کرده باشد، فعال هم می‌شود.

فعال کردن یک powerup با تنظیم ویژگی `Activated` آن روی `true` و فعال کردن افکت آن powerup با دادن آن به تابع `ActivatePowerUp` انجام می‌شود:

```csharp
private void ActivatePowerUp(PowerUp powerUp)
{
    if (powerUp.Type == "speed")
    {
        _ball.Velocity *= 1.2f;
    }
    else if (powerUp.Type == "sticky")
    {
        _ball.Sticky = true;
        _player.Color = new Vector3(1.0f, 0.5f, 1.0f);
    }
    else if (powerUp.Type == "pass-through")
    {
        _ball.PassThrough = true;
        _ball.Color = new Vector3(1.0f, 0.5f, 0.5f);
    }
    else if (powerUp.Type == "pad-size-increase")
    {
        _player.Size.X += 50;
    }
    else if (powerUp.Type == "confuse")
    {
        if (!_effects.Chaos)
            _effects.Confuse = true; // only activate if chaos wasn't already active
    }
    else if (powerUp.Type == "chaos")
    {
        if (!_effects.Confuse)
            _effects.Chaos = true;
    }
}
```

هدف `ActivatePowerUp` دقیقاً همان است که از نامش برمی‌آید: افکت یک powerup را همان‌طور که ابتدای این فصل توضیح دادیم فعال می‌کند. نوع powerup را بررسی می‌کنیم و وضعیت بازی را بر همین اساس تغییر می‌دهیم. برای افکت‌های `"sticky"` و `"pass-through"` رنگ پدال و توپ را هم به‌ترتیب تغییر می‌دهیم تا به کاربر بازخوردی بدهیم که کدام افکت فعال است.

چون افکت‌های sticky و pass-through تا حدی منطق بازی را تغییر می‌دهند، افکتشان را به‌صورت یک ویژگی از شیء توپ ذخیره می‌کنیم؛ به این ترتیب می‌توانیم منطق بازی را بر اساس هر افکتی که در حال حاضر روی توپ فعال است تغییر دهیم. تنها چیزی که در header مربوط به `BallObject` تغییر داده‌ایم اضافه شدن همین دو ویژگی است، اما برای کامل بودن، کد به‌روزشدهٔ آن در زیر فهرست شده است:

- **BallObject**: [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/ball_object.h)، [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/ball_object.cpp).

سپس می‌توانیم افکت sticky را به‌راحتی با به‌روزرسانی مختصر تابع `DoCollisions` در کد برخورد بین توپ و پدال پیاده‌سازی کنیم:

```csharp
if (!_ball.Stuck && result.Hit)
{
    // [...]
    _ball.Stuck = _ball.Sticky;
}
```

اینجا ویژگی `Stuck` توپ را برابر ویژگی `Sticky` توپ قرار می‌دهیم. اگر افکت sticky فعال باشد، توپ هر بار که برخورد کند به پدال بازیکن می‌چسبد؛ کاربر سپس باید دوباره کلید space را فشار دهد تا توپ را رها کند.

یک تغییر کوچک مشابه برای افکت pass-through در همین تابع `DoCollisions` انجام می‌شود. وقتی ویژگی `PassThrough` توپ برابر `true` باشد، هیچ حل برخوردی روی آجرهای غیر solid انجام نمی‌دهیم.

```csharp
Direction dir = collision.Dir;
Vector2 diffVector = collision.Difference;
if (!(_ball.PassThrough && !box.IsSolid))
{
    if (dir == Direction.Left || dir == Direction.Right) // horizontal collision
    {
        // [...]
    }
    else
    {
        // [...]
    }
}
```

افکت‌های دیگر با تغییر ساده‌ی وضعیت بازی فعال می‌شوند، مثل سرعت توپ، اندازهٔ پدال، یا یک افکت از شیء `PostProcesser`.

### به‌روزرسانی PowerUpها (Updating PowerUps)

حالا تنها کاری که می‌ماند این است که مطمئن شویم powerupها بعد از تولید شدن می‌توانند حرکت کنند و به محض تمام شدن مدتشان غیرفعال می‌شوند؛ وگرنه powerupها برای همیشه فعال می‌مانند.

درون تابع `UpdatePowerUps` بازی، powerupها را بر اساس سرعتشان حرکت می‌دهیم و مدت زمان powerupهای فعال را کم می‌کنیم. هر وقت مدت یک powerup به `0.0f` رسید، افکتش غیرفعال می‌شود و متغیرهای مرتبط به حالت اولیه‌شان برمی‌گردند:

```csharp
private void UpdatePowerUps(float dt)
{
    foreach (PowerUp powerUp in PowerUps)
    {
        powerUp.Position += powerUp.Velocity * dt;
        if (powerUp.Activated)
        {
            powerUp.Duration -= dt;

            if (powerUp.Duration <= 0.0f)
            {
                // remove powerup from list (will later be removed)
                powerUp.Activated = false;
                // deactivate effects
                if (powerUp.Type == "sticky")
                {
                    if (!IsOtherPowerUpActive(PowerUps, "sticky"))
                    { // only reset if no other PowerUp of type sticky is active
                        _ball.Sticky = false;
                        _player.Color = Vector3.One;
                    }
                }
                else if (powerUp.Type == "pass-through")
                {
                    if (!IsOtherPowerUpActive(PowerUps, "pass-through"))
                    { // only reset if no other PowerUp of type pass-through is active
                        _ball.PassThrough = false;
                        _ball.Color = Vector3.One;
                    }
                }
                else if (powerUp.Type == "confuse")
                {
                    if (!IsOtherPowerUpActive(PowerUps, "confuse"))
                    { // only reset if no other PowerUp of type confuse is active
                        _effects.Confuse = false;
                    }
                }
                else if (powerUp.Type == "chaos")
                {
                    if (!IsOtherPowerUpActive(PowerUps, "chaos"))
                    { // only reset if no other PowerUp of type chaos is active
                        _effects.Chaos = false;
                    }
                }
            }
        }
    }
    PowerUps.RemoveAll(powerUp => powerUp.Destroyed && !powerUp.Activated);
}
```

می‌بینید که هر افکت را با برگرداندن موارد مرتبط به حالت اولیه‌شان غیرفعال می‌کنیم. همچنین ویژگی `Activated` مربوط به powerup را `false` می‌کنیم. در انتهای `UpdatePowerUps` سپس روی vector با نام `PowerUps` پیمایش می‌کنیم و هر powerup را که نابود شده **و** غیرفعال شده باشد حذف می‌کنیم. برای حذف این آیتم‌ها با یک predicate از نوع lambda، از تابع `remove_if` در هدر `algorithm` استفاده می‌کنیم.

:::note
تابع `remove_if` همهٔ عناصری را که predicate لامبدا برای آن‌ها true است به انتهای شیء container منتقل می‌کند و یک iterator به ابتدای این بازهٔ *عناصر حذف‌شده* برمی‌گرداند. سپس تابع `erase` در container این iterator و iterator انتهای vector را می‌گیرد تا همهٔ عناصر بین این دو iterator را حذف کند.
:::

ممکن است اتفاق بیفتد که در حالی که یکی از افکت‌های powerup فعال است، powerup دیگری از همان نوع با پدال بازیکن برخورد کند. در آن حالت بیش از ۱ powerup از آن نوع در حال حاضر در vector با نام `PowerUps` بازی فعال است. هر وقت یکی از این powerupها غیرفعال شود، نمی‌خواهیم هنوز افکتش را غیرفعال کنیم، چون ممکن است powerup دیگری از همان نوع هنوز فعال باشد. به همین دلیل از تابع `IsOtherPowerUpActive` استفاده می‌کنیم تا بررسی کنیم آیا هنوز powerup فعال دیگری از همان نوع وجود دارد یا نه. فقط اگر این تابع `false` برگرداند، powerup را غیرفعال می‌کنیم. به این ترتیب، مدت powerup یک نوع مشخص تا مدت آخرین powerup فعال‌شدهٔ همان نوع تمدید می‌شود:

```csharp
private static bool IsOtherPowerUpActive(List<PowerUp> powerUps, string type)
{
    foreach (PowerUp powerUp in powerUps)
    {
        if (powerUp.Activated)
            if (powerUp.Type == type)
                return true;
    }
    return false;
}
```

این تابع برای همهٔ powerupهای فعال‌شده بررسی می‌کند که آیا هنوز powerup فعالی از همان نوع وجود دارد یا نه، و اگر بود، `true` برمی‌گرداند.

آخرین کار باقی‌مانده رندر کردن powerupهاست:

```csharp
public void Render()
{
    if (State == GameState.Active)
    {
        // [...]
        foreach (PowerUp powerUp in PowerUps)
            if (!powerUp.Destroyed)
                powerUp.Draw(_renderer);
        // [...]
    }
}
```

همهٔ این قابلیت‌ها را ترکیب کنید و یک سیستم powerup کارا دارید که نه‌تنها بازی را سرگرم‌کننده‌تر می‌کند، بلکه خیلی هم چالش‌برانگیزترش می‌کند. چیزی شبیه این خواهد بود:

:::video assets/in-practice/powerups.mp4
![powerupها در بازی Breakout](assets/in-practice/powerups_video.png "سیستم powerup در Breakout")
:::

کد به‌روزشدهٔ بازی را اینجا می‌یابید (آنجا همچنین هر وقت مرحله ریست می‌شود همهٔ افکت‌های powerup را هم ریست می‌کنیم):

- **Game**: [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/8.game.h)، [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/8.game.cpp).

:::translator-note
**نمونهٔ C# این فصل:** `samples/54-breakout-powerups` (ادامهٔ `53-breakout-postprocessing`؛ از `power_up.h`، `ball_object.*` و `progress/8.game.cpp` مخزن رسمی LearnOpenGL). نکته‌ها:

- **ثابت‌های `PowerUp`:** در متن صفحه `SIZE` و `VELOCITY` ثابت‌های سراسری C++ هستند؛ در C# به‌صورت `static readonly` درون کلاس آمده‌اند (`Vector2` ثابت زمان کامپایل نیست) و `PowerUpSize`/`PowerUpVelocity` نام گرفته‌اند تا با فیلدهای `Size` و `Velocity` کلاس پایه (`GameObject`) تداخل نکنند.
- **textureها در `SpawnPowerUps`:** متن صفحه نام‌های کوتاه‌شدهٔ `tex_speed` و ... را به‌صورت شبه‌کد می‌نویسد (و پرانتزهایش هم ناقص است). در C# قطعه همان شبه‌کد را دنبال می‌کند، اما در نمونه هر کدام `ResourceManager.GetTexture("powerup_speed")` و مانند آن است. `rand() % chance` با `Random.Shared.Next(chance)` جایگزین شده است.
- **`remove_if` + `erase`:** در C# با یک فراخوانی `List<T>.RemoveAll(predicate)` انجام می‌شود که همین کار را می‌کند. حلقهٔ `foreach` در `UpdatePowerUps` فقط ویژگی‌های عناصر را تغییر می‌دهد، نه خود لیست را (حذف بعد از حلقه است)، پس استثنای «collection was modified» رخ نمی‌دهد. `DoCollisions` هم لیست `PowerUps` را فقط داخل حلقهٔ آجرها (قبل از حلقهٔ powerupها) افزایش می‌دهد.
- **برخورد پدال و powerup:** `CheckCollision(_player, powerUp)` همان overload بین دو `GameObject` (AABB - AABB) است؛ در فصل «تشخیص برخورد» ساخته شده بود.
- **`BallObject`:** دو فیلد `Sticky` و `PassThrough` اضافه شده و `Reset` هر دو را `false` می‌کند. `ResetPlayer` طبق `8.game.cpp` همهٔ افکت‌ها و رنگ‌ها را هم ریست می‌کند.
- **textureها:** شش texture با نام `powerup_*.png` از لینک‌های صفحه در `samples/resources/textures/breakout/` است و csproj آن‌ها را کپی می‌کند.
- **وضعیت اجرا:** نمونه روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ کامپایل شده است (۰ خطا، ۰ هشدار) و اجرا نشده است. اجرا نشده: نمایش و حرکت powerupها، افکت‌های confuse/chaos و اثر sticky/pass-through. نکته‌های `PostProcessor` (framebuffer صفحه، فرمت `Rgb8`) مثل فصل قبل هنوز بررسی‌نشده‌اند.
:::

:::tabs
```csharp include=samples/54-breakout-powerups/PowerUp.cs title="PowerUp.cs"
```

```csharp include=samples/54-breakout-powerups/BallObject.cs title="BallObject.cs"
```

```csharp include=samples/54-breakout-powerups/Game.cs title="Game.cs"
```
:::
