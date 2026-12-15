---
id: In-Practice/2D-Game/Collisions/Collision-detection
title: Collision detection
titleFa: Collision detection (تشخیص برخورد)
---

وقتی می‌خواهیم تشخیص دهیم بین دو شیء برخورد رخ داده است یا نه، معمولاً از خود دادهٔ رأس‌های اشیا استفاده نمی‌کنیم، چون این اشیا اغلب شکل‌های پیچیده‌ای دارند؛ و این به نوبهٔ خود تشخیص برخورد را پیچیده می‌کند. به همین دلیل، روش رایج این است که برای تشخیص برخورد از شکل‌های ساده‌تری (که معمولاً تعریف ریاضی خوبی دارند) استفاده کنیم که روی شیء اصلی *می‌اندازیم (overlay)*. سپس برخوردها را بر اساس همین شکل‌های ساده بررسی می‌کنیم؛ این کار کد را ساده‌تر می‌کند و کلی در کارایی صرفه‌جویی می‌کند. چند نمونه از این **شکل‌های برخورد (collision shapes)** دایره، کره، مستطیل و جعبه هستند؛ کار کردن با این‌ها در مقایسه با meshهای دلخواه با صدها مثلث بسیار ساده‌تر است.

شکل‌های ساده اگرچه الگوریتم‌های تشخیص برخورد ساده‌تر و کارآمدتری به ما می‌دهند، یک عیب مشترک دارند: این شکل‌ها معمولاً شیء را کاملاً در بر نمی‌گیرند. نتیجه این است که ممکن است برخوردی تشخیص داده شود که در واقع با خود شیء رخ نداده است؛ همیشه باید به یاد داشت که این شکل‌ها فقط تقریبی از شکل‌های واقعی‌اند.

## برخورد AABB - AABB (AABB - AABB collisions)

**<bdi>AABB</bdi>** مخفف **axis-aligned bounding box** (جعبهٔ محصورکنندهٔ هم‌تراز با محورها) است؛ یک شکل برخورد مستطیلی که با محورهای پایهٔ صحنه هم‌تراز است، که در دو بعد یعنی هم‌تراز با محورهای x و y. هم‌تراز با محورها بودن یعنی جعبهٔ مستطیلی هیچ چرخشی ندارد و لبه‌هایش با محورهای پایهٔ صحنه موازی‌اند (مثلاً لبه‌های چپ و راست با محور y موازی‌اند). اینکه این جعبه‌ها همیشه با محورهای صحنه هم‌تراز هستند، محاسبات را ساده‌تر می‌کند. اینجا شیء توپ را با یک AABB احاطه می‌کنیم:

![AABB روی توپ در OpenGL](assets/in-practice/collisions_ball_aabb.png)

تقریباً همهٔ اشیای Breakout مستطیلی‌اند، پس استفاده از axis aligned bounding boxها برای تشخیص برخورد کاملاً منطقی است. دقیقاً همین کار را انجام می‌دهیم.

axis aligned bounding boxها را می‌توان به چند روش تعریف کرد. یکی از آن‌ها این است که یک AABB را با موقعیت بالا-چپ و موقعیت پایین-راست تعریف کنیم. کلاس `GameObject` که قبلاً تعریف کردیم از پیش یک موقعیت بالا-چپ دارد (بردار `Position` آن)، و می‌توانیم موقعیت پایین-راستش را به‌سادگی با اضافه کردن اندازه‌اش به بردار موقعیت بالا-چپ (`Position + Size`) حساب کنیم. در عمل، هر `GameObject` یک AABB دارد که می‌توانیم برای برخوردها استفاده کنیم.

پس چگونه برخوردها را بررسی کنیم؟ برخورد زمانی رخ می‌دهد که دو شکل برخورد وارد ناحیهٔ یکدیگر شوند، مثلاً شکلی که شیء اول را مشخص می‌کند به نحوی درون شکل شیء دوم باشد. برای AABBها تشخیص این موضوع چون با محورهای صحنه هم‌تراز هستند بسیار آسان است: برای هر محور بررسی می‌کنیم که آیا لبه‌های دو شیء روی آن محور هم‌پوشانی دارند یا نه. یعنی بررسی می‌کنیم که آیا لبه‌های افقی هر دو شیء هم‌پوشانی دارند و آیا لبه‌های عمودی آن‌ها هم‌پوشانی دارند. اگر لبه‌های افقی **و** عمودی هر دو هم‌پوشانی داشته باشند، برخورد داریم.

![تصویر هم‌پوشانی لبه‌های AABB](assets/in-practice/collisions_overlap.png)

ترجمهٔ این مفهوم به کد نسبتاً سرراست است. هم‌پوشانی را روی هر دو محور بررسی می‌کنیم و اگر وجود داشت، برخورد را برمی‌گردانیم:

```csharp
static bool CheckCollision(GameObject one, GameObject two) // AABB - AABB collision
{
    // collision x-axis?
    bool collisionX = one.Position.X + one.Size.X >= two.Position.X &&
        two.Position.X + two.Size.X >= one.Position.X;
    // collision y-axis?
    bool collisionY = one.Position.Y + one.Size.Y >= two.Position.Y &&
        two.Position.Y + two.Size.Y >= one.Position.Y;
    // collision only if on both axes
    return collisionX && collisionY;
}
```

بررسی می‌کنیم که آیا سمت راست شیء اول از سمت چپ شیء دوم بزرگ‌تر است **و** آیا سمت راست شیء دوم از سمت چپ شیء اول بزرگ‌تر است؛ برای محور عمودی هم به همین ترتیب. اگر تجسم این موضوع برایتان سخت است، سعی کنید لبه‌ها/مستطیل‌ها را روی کاغذ بکشید و خودتان این را تعیین کنید.

برای اینکه کد برخورد کمی منظم‌تر بماند، یک تابع اضافه به کلاس `Game` اضافه می‌کنیم:

```csharp
public sealed class Game
{
    // [...]
    private void DoCollisions();
}
```

درون `DoCollisions`، برخورد بین شیء توپ و هر آجر مرحله را بررسی می‌کنیم. اگر برخوردی تشخیص دهیم، ویژگی `Destroyed` آجر را برابر `true` قرار می‌دهیم، که بلافاصله باعث می‌شود مرحله دیگر این آجر را رندر نکند:

```csharp
private void DoCollisions()
{
    foreach (GameObject box in Levels[Level].Bricks)
    {
        if (!box.Destroyed)
        {
            if (CheckCollision(_ball, box))
            {
                if (!box.IsSolid)
                    box.Destroyed = true;
            }
        }
    }
}
```

سپس باید تابع `Update` بازی را هم به‌روز کنیم:

```csharp
public void Update(float dt)
{
    // update objects
    _ball.Move(dt, Width);
    // check for collisions
    DoCollisions();
}
```

اگر الان کد را اجرا کنیم، توپ باید برخورد با هر آجر را تشخیص دهد و اگر آجر solid نباشد، آجر نابود شود. اگر الان بازی را اجرا کنید چیزی شبیه این خواهد بود:

:::video assets/in-practice/collisions.mp4
![توپ با AABB با آجرها برخورد می‌کند و آجرهای غیر solid نابود می‌شوند](assets/in-practice/collisions.png "تشخیص برخورد AABB - AABB")
:::

تشخیص برخورد اگرچه کار می‌کند، چندان دقیق نیست، چون شکل برخورد مستطیلی توپ با بیشتر آجرها برخورد می‌کند بی‌آنکه توپ مستقیماً آن‌ها را لمس کرده باشد. ببینیم می‌توانیم تکنیک تشخیص برخورد دقیق‌تری پیدا کنیم یا نه.

## تشخیص برخورد AABB - دایره (AABB - Circle collision detection)

چون توپ یک شیء دایره‌مانند است، AABB احتمالاً بهترین انتخاب برای شکل برخورد توپ نیست. کد برخورد فکر می‌کند توپ یک جعبهٔ مستطیلی است، پس توپ اغلب با آجر برخورد می‌کند در حالی که خود <bdi>sprite</bdi> توپ هنوز آجر را لمس نکرده است.

![برخورد توپ با آجر به‌عنوان یک AABB](assets/in-practice/collisions_ball_aabb_touch.png)

منطقی‌تر است که به‌جای AABB، توپ را با یک شکل برخورد دایره‌ای نمایش دهیم. به همین دلیل یک متغیر `Radius` در شیء توپ گذاشتیم. برای تعریف یک شکل برخورد دایره‌ای فقط به یک بردار موقعیت و یک شعاع نیاز داریم.

![شکل برخورد دایره‌ای توپ](assets/in-practice/collisions_circle.png)

این یعنی باید الگوریتم تشخیص را به‌روز کنیم، چون فعلاً فقط بین دو AABB کار می‌کند. تشخیص برخورد بین یک دایره و یک مستطیل کمی پیچیده‌تر است، اما ترفندش این است: نقطه‌ای روی AABB را پیدا می‌کنیم که به دایره نزدیک‌ترین است، و اگر فاصلهٔ دایره تا این نقطه کمتر از شعاعش باشد، برخورد داریم.

بخش دشوار، به‌دست آوردن این نزدیک‌ترین نقطهٔ $\color{red}{\bar{P}}$ روی AABB است. تصویر زیر نشان می‌دهد چگونه می‌توانیم این نقطه را برای هر AABB و دایرهٔ دلخواه محاسبه کنیم:

![تشخیص برخورد AABB - دایره](assets/in-practice/collisions_aabb_circle.png)

اول باید بردار تفاوت بین مرکز توپ $\color{blue}{\bar{C}}$ و مرکز AABB یعنی $\color{green}{\bar{B}}$ را بگیریم تا $\color{purple}{\bar{D}}$ را به‌دست آوریم. سپس باید این بردار $\color{purple}{\bar{D}}$ را به half-extentهای AABB یعنی $\color{orange}{{w}}$ و $\color{teal}{\bar{h}}$ **<bdi>clamp</bdi>** کنیم و آن را به $\color{green}{\bar{B}}$ اضافه کنیم. half-extentهای یک مستطیل فاصله‌های بین مرکز مستطیل و لبه‌هایش هستند: اندازه‌اش تقسیم بر دو. این کار یک بردار موقعیت برمی‌گرداند که همیشه جایی روی لبهٔ AABB قرار دارد (مگر اینکه مرکز دایره درون AABB باشد).

:::note
عمل clamp یک مقدار را به مقداری درون یک بازهٔ مشخص **محدود (clamp)** می‌کند. این عمل اغلب به این شکل بیان می‌شود:

```csharp
float Clamp(float value, float min, float max)
{
    return MathF.Max(min, MathF.Min(max, value));
}
```

برای مثال، مقدار `42.0f` با بازهٔ `3.0f` تا `6.0f` به `6.0f` clamp می‌شود، و مقدار `4.20f` همان `4.20f` می‌ماند.\
clamp کردن یک بردار دوبعدی یعنی هر دو مؤلفهٔ `x` و `y` آن را درون بازهٔ داده‌شده clamp کنیم.
:::

این بردار clamp‌شدهٔ $\color{red}{\bar{P}}$ در این صورت نزدیک‌ترین نقطه از AABB به دایره است. کاری که بعد از آن باید بکنیم، محاسبهٔ یک بردار تفاوت جدید $\color{purple}{\bar{D'}}$ است که تفاوت بین مرکز دایره $\color{blue}{\bar{C}}$ و بردار $\color{red}{\bar{P}}$ است.

![محاسبهٔ بردار تفاوت D' برای به‌دست آوردن فاصلهٔ بین دایره و نزدیک‌ترین نقطهٔ AABB](assets/in-practice/collisions_aabb_circle_radius_compare.png)

حالا که بردار $\color{purple}{\bar{D'}}$ را داریم، می‌توانیم طولش را با شعاع دایره مقایسه کنیم. اگر طول $\color{purple}{\bar{D'}}$ کمتر از شعاع دایره باشد، برخورد داریم.

همهٔ این‌ها در کد به این شکل بیان می‌شود:

```csharp
static bool CheckCollision(BallObject one, GameObject two) // AABB - Circle collision
{
    // get center point circle first
    Vector2 center = one.Position + new Vector2(one.Radius);
    // calculate AABB info (center, half-extents)
    Vector2 aabbHalfExtents = new(two.Size.X / 2.0f, two.Size.Y / 2.0f);
    Vector2 aabbCenter = new(
        two.Position.X + aabbHalfExtents.X,
        two.Position.Y + aabbHalfExtents.Y
    );
    // get difference vector between both centers
    Vector2 difference = center - aabbCenter;
    Vector2 clamped = Vector2.Clamp(difference, -aabbHalfExtents, aabbHalfExtents);
    // add clamped value to AABB_center and we get the value of box closest to circle
    Vector2 closest = aabbCenter + clamped;
    // retrieve vector between center circle and closest point AABB and check if length <= radius
    difference = closest - center;
    return difference.Length < one.Radius;
}
```

یک نسخهٔ overload شده از `CheckCollision` می‌سازیم که مخصوصاً حالت بین یک `BallObject` و یک `GameObject` را مدیریت می‌کند. چون اطلاعات شکل برخورد را در خود اشیا ذخیره نکرده‌ایم، باید آن‌ها را محاسبه کنیم: اول مرکز توپ، سپس half-extentهای AABB و مرکز آن.

با استفاده از این ویژگی‌های شکل برخورد، بردار $\color{purple}{\bar{D}}$ را به‌صورت `difference` حساب می‌کنیم که به `clamped` clamp می‌شود و به مرکز AABB اضافه می‌شود تا نقطهٔ $\color{red}{\bar{P}}$ را به‌صورت `closest` بدهد. سپس بردار تفاوت $\color{purple}{\bar{D'}}$ را بین `center` و `closest` محاسبه می‌کنیم و برمی‌گردانیم که آیا دو شکل با هم برخورد کرده‌اند یا نه.

چون قبلاً `CheckCollision` را با شیء توپ به‌عنوان آرگومان اولش صدا زده بودیم، لازم نیست هیچ کدی را تغییر دهیم، چون نسخهٔ overload شده از `CheckCollision` حالا به‌طور خودکار اعمال می‌شود. نتیجه، الگوریتم تشخیص برخوردی بسیار دقیق‌تر است:

:::video assets/in-practice/collisions_circle.mp4
![تشخیص برخورد دقیق AABB - دایره بین توپ و آجرها](assets/in-practice/collisions_precise.png "برخورد توپ دایره‌ای با آجرها")
:::

به نظر می‌رسد کار می‌کند، ولی هنوز چیزی درست نیست. همهٔ تشخیص‌های برخورد را به‌درستی انجام می‌دهیم، اما توپ به هیچ شکلی به برخوردها **واکنش** نشان نمی‌دهد. باید هر وقت برخوردی رخ داد، موقعیت و/یا سرعت توپ را به‌روز کنیم. این موضوع فصل [بعدی](https://learnopengl.com/In-Practice/2D-Game/Collisions/Collision-resolution) است.

:::translator-note
**نمونهٔ C# این فصل:** نمونهٔ این فصل و فصل بعد یکی است: `samples/51-breakout-collisions` (وضعیت نهایی فصل‌های «تشخیص برخورد» و «حل برخورد»، از `progress/5.game.cpp` مخزن رسمی LearnOpenGL). نکته‌ها:

- **نسخهٔ نهایی به‌جای نسخهٔ مرحله‌ای:** قطعه‌کدهای این صفحه حالت میانی فصل‌اند (مثلاً `CheckCollision(BallObject, GameObject)` اینجا فقط `bool` برمی‌گرداند). در نمونهٔ `51` همین تابع طبق فصل بعد یک تاپل `(Hit, Dir, Difference)` برمی‌گرداند و شرط آن `<=` است. تابع AABB - AABB هم (که توپ از آن استفاده نمی‌کند) برای کامل بودن در نمونه هست.
- **`Vector2.Clamp`:** معادل `glm::clamp` برای بردارها در OpenTK است و جای تابع کمکی `Clamp` متن را می‌گیرد؛ تابع اسکالر بالا فقط برای توضیح مفهوم است. `difference.Length` معادل `glm::length` است.
- **دسترسی:** `CheckCollision` و `DoCollisions` در کلاس `Game` تابع‌های `private` هستند (در C++ توابع آزاد در `game.cpp` بودند).
- **وضعیت اجرا:** نمونه روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ کامپایل شده است (۰ خطا، ۰ هشدار) و اجرا نشده است.
:::
