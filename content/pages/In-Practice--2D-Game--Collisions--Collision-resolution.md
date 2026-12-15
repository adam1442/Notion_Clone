---
id: In-Practice/2D-Game/Collisions/Collision-resolution
title: Collision resolution
titleFa: Collision resolution (حل برخورد)
---

در پایان فصل قبل یک سیستم تشخیص برخورد کارا داشتیم. با این حال، توپ به هیچ شکلی به برخوردهای تشخیص‌داده‌شده واکنش نشان نمی‌دهد؛ مستقیم از میان همهٔ آجرها عبور می‌کند. می‌خواهیم توپ از آجرهایی که با آن‌ها برخورد کرده *برگردد (bounce)*. این فصل بحث می‌کند که چگونه می‌توانیم این به‌اصطلاح **حل برخورد (<bdi>collision resolution</bdi>)** را درون منطق تشخیص برخورد <bdi>AABB</bdi> - دایره انجام دهیم.

هر وقت برخوردی رخ می‌دهد دو اتفاق می‌خواهیم بیفتد: اول اینکه می‌خواهیم توپ را جابه‌جا کنیم تا دیگر درون شیء دیگر نباشد، و دوم اینکه می‌خواهیم جهت سرعت توپ را تغییر دهیم تا طوری به نظر برسد که از شیء برمی‌گردد.

### جابه‌جایی پس از برخورد (Collision repositioning)

برای اینکه شیء توپ را بیرون از AABBِ برخوردکرده قرار دهیم، باید بفهمیم توپ چقدر درون جعبهٔ محصورکننده نفوذ کرده است. برای این کار دیاگرام فصل قبل را دوباره مرور می‌کنیم:

![حل برخورد بین دایره و AABB](assets/in-practice/collisions_aabb_circle_resolution.png)

اینجا توپ کمی وارد AABB شده و برخورد تشخیص داده شده است. حالا می‌خواهیم توپ را از شکل بیرون ببریم تا فقط AABB را لمس کند، گویی هیچ برخوردی رخ نداده است. برای اینکه بفهمیم توپ را چقدر باید از AABB بیرون ببریم، باید بردار $\color{brown}{\bar{R}}$ را به‌دست آوریم، که سطح نفوذ به AABB است. برای به‌دست آوردن این بردار $\color{brown}{\bar{R}}$، $\color{green}{\bar{V}}$ را از شعاع توپ کم می‌کنیم. بردار $\color{green}{\bar{V}}$ تفاوت بین نزدیک‌ترین نقطهٔ $\color{red}{\bar{P}}$ و مرکز توپ $\color{blue}{\bar{C}}$ است.

با دانستن $\color{brown}{\bar{R}}$، موقعیت توپ را به اندازهٔ $\color{brown}{\bar{R}}$ جابه‌جا می‌کنیم و آن را مستقیماً کنار AABB قرار می‌دهیم؛ حالا توپ درست جای‌گذاری شده است.

### جهت برخورد (Collision direction)

سپس باید بفهمیم چگونه سرعت توپ را پس از برخورد به‌روز کنیم. برای Breakout از قوانین زیر برای تغییر سرعت توپ استفاده می‌کنیم:

1. اگر توپ با سمت راست یا چپ یک AABB برخورد کند، سرعت افقی آن (`x`) معکوس می‌شود.
2. اگر توپ با سمت پایین یا بالای یک AABB برخورد کند، سرعت عمودی آن (`y`) معکوس می‌شود.

اما چگونه بفهمیم توپ از چه جهتی به AABB خورده است؟ چند رویکرد برای این مسئله وجود دارد. یکی از آن‌ها این است که به‌جای ۱ AABB برای هر آجر از ۴ AABB استفاده کنیم که هر کدام را روی یکی از لبه‌های آجر قرار می‌دهیم. به این ترتیب می‌توانیم تشخیص دهیم کدام AABB و در نتیجه کدام لبه خورده است. با این حال، رویکرد ساده‌تری با کمک ضرب داخلی (dot product) وجود دارد.

احتمالاً هنوز از فصل [transformations](https://learnopengl.com/Getting-started/Transformations) یادتان هست که ضرب داخلی زاویهٔ بین دو بردار نرمال‌شده را به ما می‌دهد. چه می‌شود اگر چهار بردار تعریف کنیم که به شمال، جنوب، غرب و شرق اشاره می‌کنند، و ضرب داخلی بین آن‌ها و یک بردار داده‌شده را محاسبه کنیم؟ در این صورت، آن ضرب داخلی از میان این چهار بردار جهت که بالاترین مقدار را دارد (بیشینهٔ ضرب داخلی `1.0f` است که زاویهٔ `0` درجه را نشان می‌دهد)، جهت آن بردار است.

این رویه در کد به این شکل است:

```csharp
static Direction VectorDirection(Vector2 target)
{
    Vector2[] compass =
    [
        new Vector2(0.0f, 1.0f),  // up
        new Vector2(1.0f, 0.0f),  // right
        new Vector2(0.0f, -1.0f), // down
        new Vector2(-1.0f, 0.0f), // left
    ];
    float max = 0.0f;
    int bestMatch = -1;
    for (int i = 0; i < 4; i++)
    {
        float dotProduct = Vector2.Dot(target.Normalized(), compass[i]);
        if (dotProduct > max)
        {
            max = dotProduct;
            bestMatch = i;
        }
    }
    return (Direction)bestMatch;
}
```

این تابع `target` را با هر یک از بردارهای جهت در آرایهٔ `compass` مقایسه می‌کند. بردار قطب‌نمایی که `target` از نظر زاویه به آن نزدیک‌تر است، جهتی است که به فراخواننده برگردانده می‌شود. اینجا `Direction` بخشی از یک enum است که در فایل header کلاس game تعریف شده است:

```csharp
public enum Direction
{
    Up,
    Right,
    Down,
    Left,
}
```

حالا که می‌دانیم چگونه بردار $\color{brown}{\bar{R}}$ را به‌دست آوریم و چگونه جهتی را که توپ به AABB خورده تعیین کنیم، می‌توانیم شروع به نوشتن کد حل برخورد کنیم.

### حل برخورد AABB - دایره (AABB - Circle collision resolution)

برای محاسبهٔ مقادیر لازم برای حل برخورد، از تابع‌(های) برخورد کمی اطلاعات بیشتر از فقط `true` یا `false` لازم داریم. حالا می‌خواهیم یک **تاپل (<bdi>tuple</bdi>)** از اطلاعات برگردانیم که به ما می‌گوید آیا برخوردی رخ داده است، از چه جهتی رخ داده است، و بردار تفاوت $\color{brown}{\bar{R}}$ چیست. container مربوط به `tuple` را در هدر `<tuple>` می‌یابید.

برای اینکه کد کمی منظم‌تر بماند، داده‌های مرتبط با برخورد را با typedef به‌صورت `Collision` تعریف می‌کنیم:

```csharp
using Collision = (bool Hit, Direction Dir, Vector2 Difference);
```

سپس کد تابع `CheckCollision` را تغییر می‌دهیم تا فقط `true` یا `false` برنگرداند، بلکه جهت و بردار تفاوت را هم برگرداند:

```csharp
static Collision CheckCollision(BallObject one, GameObject two) // AABB - Circle collision
{
    // [...]
    if (difference.Length <= one.Radius)
        return (true, VectorDirection(difference), difference);
    else
        return (false, Direction.Up, Vector2.Zero);
}
```

تابع `DoCollision` بازی حالا فقط بررسی نمی‌کند که برخوردی رخ داده است یا نه، بلکه هر وقت برخوردی رخ داد، به‌درستی عمل هم می‌کند. این تابع حالا سطح نفوذ را (همان‌طور که در دیاگرام ابتدای این آموزش نشان داده شد) محاسبه می‌کند و بر اساس جهت برخورد، آن را به موقعیت توپ اضافه یا از آن کم می‌کند.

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
                    box.Destroyed = true;
                // collision resolution
                Direction dir = collision.Dir;
                Vector2 diffVector = collision.Difference;
                if (dir == Direction.Left || dir == Direction.Right) // horizontal collision
                {
                    _ball.Velocity.X = -_ball.Velocity.X; // reverse horizontal velocity
                    // relocate
                    float penetration = _ball.Radius - MathF.Abs(diffVector.X);
                    if (dir == Direction.Left)
                        _ball.Position.X += penetration; // move ball to right
                    else
                        _ball.Position.X -= penetration; // move ball to left
                }
                else // vertical collision
                {
                    _ball.Velocity.Y = -_ball.Velocity.Y; // reverse vertical velocity
                    // relocate
                    float penetration = _ball.Radius - MathF.Abs(diffVector.Y);
                    if (dir == Direction.Up)
                        _ball.Position.Y -= penetration; // move ball back up
                    else
                        _ball.Position.Y += penetration; // move ball back down
                }
            }
        }
    }
}
```

از پیچیدگی تابع نترسید، چون اساساً ترجمهٔ مستقیم مفاهیمی است که تا اینجا معرفی کرده‌ایم. اول برخورد را بررسی می‌کنیم و اگر رخ داده بود، آجر را در صورت solid نبودن نابود می‌کنیم. سپس جهت برخورد `dir` و بردار $\color{green}{\bar{V}}$ را به‌صورت `diff_vector` از تاپل می‌گیریم و در نهایت حل برخورد را انجام می‌دهیم.

اول بررسی می‌کنیم که جهت برخورد افقی است یا عمودی، و بر همین اساس سرعت را معکوس می‌کنیم. اگر افقی بود، مقدار نفوذ $\color{brown}R$ را از مؤلفهٔ x بردار `diff_vector` محاسبه می‌کنیم و آن را به موقعیت توپ اضافه یا از آن کم می‌کنیم. همین موضوع برای برخوردهای عمودی هم صدق می‌کند، اما این بار روی مؤلفهٔ `y` همهٔ بردارها عمل می‌کنیم.

اجرای برنامه حالا باید حل برخورد کارا به شما بدهد، اما احتمالاً دیدن اثر واقعی آن سخت است، چون به محض اینکه به یک بلوک بزنید توپ به سمت لبهٔ پایینی برمی‌گردد و برای همیشه از دست می‌رود. می‌توانیم این را با مدیریت برخورد با پدال بازیکن هم درست کنیم.

## برخوردهای بازیکن - توپ (Player - ball collisions)

برخورد بین توپ و بازیکن کمی متفاوت از آنچه تاکنون بحث کردیم مدیریت می‌شود، چون این بار سرعت افقی توپ باید بر اساس اینکه توپ چقدر از مرکز پدال دور به آن خورده به‌روز شود. هرچه توپ دورتر از مرکز پدال به آن بخورد، تغییر سرعت افقی باید قوی‌تر باشد.

```csharp
private void DoCollisions()
{
    // [...]
    Collision result = CheckCollision(_ball, _player);
    if (!_ball.Stuck && result.Hit)
    {
        // check where it hit the board, and change velocity based on where it hit the board
        float centerBoard = _player.Position.X + _player.Size.X / 2.0f;
        float distance = (_ball.Position.X + _ball.Radius) - centerBoard;
        float percentage = distance / (_player.Size.X / 2.0f);
        // then move accordingly
        float strength = 2.0f;
        Vector2 oldVelocity = _ball.Velocity;
        _ball.Velocity.X = InitialBallVelocity.X * percentage * strength;
        _ball.Velocity.Y = -_ball.Velocity.Y;
        _ball.Velocity = _ball.Velocity.Normalized() * oldVelocity.Length;
    }
}
```

پس از بررسی برخورد بین توپ و هر آجر، بررسی می‌کنیم که آیا توپ با پدال بازیکن برخورد کرده است یا نه. اگر کرده بود (و توپ به پدال نچسبیده بود)، درصد اینکه مرکز توپ چقدر از مرکز پدال نسبت به half-extent پدال دور شده را محاسبه می‌کنیم. سپس سرعت افقی توپ بر اساس فاصله‌ای که از مرکز پدال به آن خورده به‌روز می‌شود. علاوه بر به‌روزرسانی سرعت افقی، باید سرعت `y` را هم معکوس کنیم.

توجه کنید که سرعت قدیمی را در `oldVelocity` ذخیره کرده‌ایم. دلیل ذخیرهٔ سرعت قدیمی این است که سرعت افقی بردار سرعت توپ را به‌روز می‌کنیم در حالی که سرعت `y` آن را ثابت نگه می‌داریم. این یعنی طول بردار دائماً تغییر می‌کند، که اثرش این است که اگر توپ به لبهٔ پدال بخورد، بردار سرعت توپ خیلی بزرگ‌تر (و در نتیجه قوی‌تر) از وقتی است که توپ به مرکز پدال بخورد. به همین دلیل، بردار سرعت جدید نرمال می‌شود و در طول بردار سرعت قدیمی ضرب می‌شود. به این ترتیب، سرعت توپ همیشه ثابت است، بدون توجه به اینکه به کجای پدال می‌خورد.

### پدال چسبنده (Sticky paddle)

شاید هنگام اجرای کد متوجهش شده باشید یا نشده باشید، اما هنوز یک مشکل بزرگ در حل برخورد بازیکن و توپ وجود دارد. ویدیوی زیر نشان می‌دهد چه چیزی ممکن است رخ دهد:

:::video assets/in-practice/collisions_sticky_paddle.mp4
![مشکل پدال چسبنده؛ توپ هنگام حرکت سریع پدال به آن می‌چسبد](assets/in-practice/collisions_sticky_paddle.png "مشکل پدال چسبنده (sticky paddle)")
:::

این مشکل **پدال چسبنده (sticky paddle)** نام دارد. این اتفاق می‌افتد چون پدال بازیکن با سرعت بالا به سمت توپ حرکت می‌کند و مرکز توپ درون پدال بازیکن قرار می‌گیرد. چون حالتی را که مرکز توپ درون یک AABB باشد در نظر نگرفته‌ایم، بازی سعی می‌کند دائماً به همهٔ برخوردها واکنش نشان دهد. وقتی بالاخره آزاد می‌شود، سرعت `y` خود را آن‌قدر معکوس کرده است که مطمئن نیست بعد از آزاد شدن باید بالا برود یا پایین.

می‌توانیم با یک ترفند کوچک به‌راحتی این رفتار را درست کنیم، ترفندی که از این واقعیت ممکن می‌شود که همیشه می‌توانیم فرض کنیم برخورد در بالای پدال رخ می‌دهد. به‌جای معکوس کردن سرعت `y`، همیشه یک جهت `y` مثبت (رو به بالا) برمی‌گردانیم، پس هر وقت گیر کرد، بلافاصله آزاد می‌شود.

```csharp
// _ball.Velocity.Y = -_ball.Velocity.Y;
_ball.Velocity.Y = -1.0f * MathF.Abs(_ball.Velocity.Y);
```

اگر به‌اندازهٔ کافی تلاش کنید، اثر آن هنوز قابل‌مشاهده است، اما من شخصاً آن را یک مصالحهٔ قابل‌قبول می‌دانم.

### لبهٔ پایینی (The bottom edge)

تنها چیزی که هنوز از دستور پخت کلاسیک Breakout کم است، یک شرط باخت است که مرحله و بازیکن را ریست کند. در تابع `Update` کلاس game می‌خواهیم بررسی کنیم که آیا توپ به لبهٔ پایینی رسیده است یا نه، و اگر رسیده بود، بازی را ریست کنیم.

```csharp
public void Update(float dt)
{
    // [...]
    if (_ball.Position.Y >= Height) // did ball reach bottom edge?
    {
        ResetLevel();
        ResetPlayer();
    }
}
```

توابع `ResetLevel` و `ResetPlayer` مرحله را دوباره بارگذاری می‌کنند و مقدارهای اشیا را به مقدارهای اولیهٔ شروعشان برمی‌گردانند. بازی حالا باید تقریباً به این شکل باشد:

:::video assets/in-practice/collisions_complete.mp4
بازی کامل Breakout با تشخیص و حل برخورد
:::

و بفرمایید، ما همین الان ساخت یک کلون از بازی کلاسیک Breakout را با مکانیک‌های مشابه به پایان رساندیم. کد منبع کلاس game را اینجا می‌یابید: [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/5.game.h)، [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/5.game.cpp).

## چند نکته (A few notes)

تشخیص برخورد موضوعی دشوار در توسعهٔ بازی‌های ویدیویی و احتمالاً چالش‌برانگیزترین آن است. بیشتر طرح‌های تشخیص و حل برخورد با موتورهای فیزیک ترکیب می‌شوند، همان‌طور که در بیشتر بازی‌های مدرن امروزی می‌بینیم. طرح برخوردی که برای بازی Breakout استفاده کردیم طرحی بسیار ساده است و مخصوص همین نوع بازی طراحی شده است.

باید تأکید کرد که این نوع تشخیص و حل برخورد بی‌نقص نیست. این روش برخوردهای ممکن را فقط در هر فریم و فقط برای موقعیت‌هایی که اشیا دقیقاً در آن گام زمانی دارند محاسبه می‌کند؛ این یعنی اگر شیئی سرعتی داشته باشد که در یک فریم از روی شیء دیگری رد شود، به نظر می‌رسد هرگز با آن برخورد نکرده است. پس اگر افت فریم داشته باشیم یا به سرعت‌های به‌اندازهٔ کافی بالا برسیم، این طرح تشخیص برخورد جواب نمی‌دهد.

چند مشکل که هنوز ممکن است رخ دهند:

- اگر توپ بیش از حد سریع باشد، ممکن است در یک فریم کاملاً از روی یک شیء بپرد و هیچ برخوردی تشخیص ندهد.
- اگر توپ در یک فریم به بیش از یک شیء بخورد، دو برخورد تشخیص می‌دهد و سرعتش را دو بار معکوس می‌کند؛ که در عمل روی سرعت اصلی اثری ندارد.
- خوردن به گوشهٔ یک آجر می‌تواند سرعت توپ را در جهت اشتباه معکوس کند، چون فاصله‌ای که توپ در یک فریم می‌پیماید می‌تواند تعیین کند که `VectorDirection` جهت عمودی برگرداند یا افقی.

با این حال، هدف این فصل‌ها آموزش مبانی چند جنبه از گرافیک و توسعهٔ بازی به خوانندگان است. به همین دلیل، این طرح برخورد هدفش را برآورده می‌کند؛ قابل‌فهم است و در سناریوهای عادی خوب کار می‌کند. فقط به یاد داشته باشید که طرح‌های برخورد بهتر (و پیچیده‌تری) هم وجود دارند که تقریباً در همهٔ سناریوها (از جمله اشیای متحرک) خوب کار می‌کنند، مانند **قضیهٔ محور جداکننده (separating axis theorem)**.

خوشبختانه موتورهای فیزیک بزرگ، کاربردی و اغلب بسیار کارآمدی (با طرح‌های برخورد مستقل از گام زمانی) برای استفاده در بازی‌های خودتان وجود دارند. اگر مایلید عمیق‌تر وارد این سیستم‌ها شوید یا فیزیک پیشرفته‌تری لازم دارید و فهمیدن ریاضیاتش برایتان سخت است، [Box2D](http://box2d.org/) کتابخانهٔ فیزیک دوبعدی عالی‌ای برای پیاده‌سازی فیزیک و تشخیص برخورد در برنامه‌هایتان است.

:::translator-note
**نمونهٔ C# این فصل (و فصل قبل):** `samples/51-breakout-collisions` (از `progress/5.game.cpp` مخزن رسمی LearnOpenGL؛ شامل آجر، پدال، توپ، AABB - دایره، حل برخورد، اصلاح پدال چسبنده و ریست در لبهٔ پایین). نکته‌ها:

- **`typedef std::tuple` → alias تاپل:** در C# 12 به بعد می‌توان برای هر نوع، از جمله تاپل با نام اعضا، `using` alias ساخت: `using Collision = (bool Hit, Direction Dir, Vector2 Difference);`. به‌جای `std::get<0>(collision)` از `collision.Hit` استفاده می‌شود. این alias در فایل `Game.cs` بعد از اعلان `namespace` آمده، چون به `Direction` (enum داخل همین namespace) اشاره می‌کند.
- **`VectorDirection`:** در C++ مقدار `unsigned int best_match = -1` و بعد cast به `Direction` است. در C# با `int bestMatch = -1` و cast به enum همان رفتار حفظ شده (اگر هیچ بردار جهتی `dot > 0` نداد، مقدار `(Direction)(-1)` می‌شود که نه `Left`، نه `Right` و نه `Up` است و مثل نسخهٔ اصلی در شاخهٔ «عمودی/پایین» می‌افتد). `Vector2.Normalized()` و `Vector2.Dot` در OpenTK.Mathematics معادل `glm::normalize` و `glm::dot` هستند.
- **توابع برخورد:** `CheckCollision` (هر دو overload)، `VectorDirection` و `DoCollisions` در `Game` به‌صورت `private` پیاده شده‌اند. `ResetLevel` مرحلهٔ فعلی را با همان فایل `*.lvl` دوباره بارگذاری می‌کند (در C++ با زنجیرهٔ `if/else`، در C# با اندیس آرایهٔ نام فایل‌ها).
- **پدال چسبنده:** سطر قدیمی به‌صورت کامنت و سطر جدید (`-1.0f * MathF.Abs(...)`) در `Game.cs` هر دو هست؛ در کد صفحه هم همین‌طور.
- **وضعیت اجرا:** نمونه روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ کامپایل شده است (۰ خطا، ۰ هشدار) و اجرا نشده است. اجرا نشده: رفتار فیزیکی توپ، پدال چسبنده و ریست، و رفتار کلیدهای `A`/`D`/`Space` در WPF.
:::

:::tabs
```csharp include=samples/51-breakout-collisions/Game.cs title="Game.cs"
```

```csharp include=samples/51-breakout-collisions/BallObject.cs title="BallObject.cs (unchanged from 50)"
```

```csharp include=samples/51-breakout-collisions/GameObject.cs title="GameObject.cs (unchanged from 49)"
```

```csharp include=samples/51-breakout-collisions/GameLevel.cs title="GameLevel.cs (unchanged from 49)"
```

```csharp include=samples/51-breakout-collisions/MainWindow.xaml.cs title="51-breakout-collisions / MainWindow.xaml.cs"
```
:::
