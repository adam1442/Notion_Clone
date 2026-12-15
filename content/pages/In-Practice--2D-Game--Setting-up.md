---
id: In-Practice/2D-Game/Setting-up
title: Setting up
titleFa: Setting up (آماده‌سازی)
---

پیش از اینکه سراغ مکانیک‌های بازی برویم، اول باید یک framework ساده برای قرار گرفتن بازی در آن راه بیندازیم. بازی از چند کتابخانهٔ شخص ثالث استفاده می‌کند که بیشترشان در فصل‌های قبل معرفی شده‌اند. هر جا کتابخانهٔ جدیدی لازم باشد، به‌درستی معرفی می‌شود.

اول، یک کلاس بازی به‌اصطلاح **uber** تعریف می‌کنیم که همهٔ کد مرتبط با رندر و گیم‌پلی را در خود دارد. ایدهٔ چنین کلاس بازی‌ای این است که کد بازی شما را (تا حدی) سازمان‌دهی می‌کند و در عین حال همهٔ کد مربوط به پنجره‌سازی (windowing) را از بازی جدا می‌کند. به این ترتیب می‌توانید بدون زحمت زیادی همین کلاس را در یک کتابخانهٔ پنجره‌سازی کاملاً متفاوت (مثلاً SDL یا SFML) به کار ببرید.

:::note
هزاران راه برای تلاش در جهت انتزاعی‌سازی و تعمیم کد بازی/گرافیک در قالب کلاس‌ها و اشیا وجود دارد. آنچه در این فصل‌ها می‌بینید فقط یک رویکرد (نسبتاً ساده) برای حل این مسئله است. اگر فکر می‌کنید رویکرد بهتری وجود دارد، سعی کنید خودتان بهبودی برای این پیاده‌سازی پیدا کنید.
:::

کلاس بازی یک تابع راه‌اندازی، یک تابع به‌روزرسانی، یک تابع برای پردازش ورودی و یک تابع رندر دارد:

```csharp
public class Game(int width, int height)
{
    // game state
    public GameState State { get; set; } = GameState.Active;
    public bool[] Keys { get; } = new bool[1024];
    public int Width { get; } = width;
    public int Height { get; } = height;

    // initialize game state (load all shaders/textures/levels)
    public void Init() { }

    // game loop
    public void ProcessInput(float dt) { }
    public void Update(float dt) { }
    public void Render() { }
}
```

این کلاس همان چیزی را در خود دارد که از یک کلاس بازی انتظار دارید. بازی را با یک عرض و ارتفاع (وضوحی که می‌خواهید بازی را در آن اجرا کنید) راه‌اندازی می‌کنیم و از تابع `Init` برای بارگذاری <bdi>shader</bdi>ها، <bdi>texture</bdi>ها و مقداردهی اولیهٔ همهٔ وضعیت گیم‌پلی استفاده می‌کنیم. می‌توانیم ورودی ذخیره‌شده در آرایهٔ `Keys` را با صدا زدن `ProcessInput` پردازش کنیم، و همهٔ رویدادهای گیم‌پلی (مثل حرکت بازیکن/توپ) را در تابع `Update` به‌روز کنیم. در نهایت می‌توانیم با صدا زدن `Render` بازی را رندر کنیم. توجه کنید که منطق حرکت را از منطق رندر جدا کرده‌ایم.

کلاس `Game` همچنین متغیری به نام `State` دارد که از نوع **GameState** است و در زیر تعریف شده است:

```csharp
// Represents the current state of the game
public enum GameState
{
    Active, // GAME_ACTIVE
    Menu,   // GAME_MENU
    Win,    // GAME_WIN
}
```

این به ما اجازه می‌دهد پیگیری کنیم بازی در حال حاضر در چه وضعیتی است. به این ترتیب می‌توانیم بر اساس وضعیت فعلی بازی تصمیم بگیریم رندر و/یا پردازش را تنظیم کنیم (مثلاً وقتی در منوی بازی هستیم احتمالاً آیتم‌های متفاوتی را رندر و پردازش می‌کنیم).

در حال حاضر توابع کلاس بازی کاملاً خالی‌اند، چون هنوز کد واقعی بازی را ننوشته‌ایم، اما اینجا فایل‌های [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/2.game.h) و [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/2.game.cpp) کلاس Game را می‌بینید.

## Utility

چون یک برنامهٔ بزرگ می‌سازیم، مرتب باید چند مفهوم <bdi>OpenGL</bdi> را دوباره به کار ببریم، مثل textureها و shaderها. بنابراین منطقی است برای این دو مورد یک رابط ساده‌تر بسازیم، همان‌طور که در یکی از فصل‌های قبل کلاس shader را ساختیم.

یک کلاس shader تعریف می‌کنیم که از دو یا سه رشته (اگر <bdi>geometry shader</bdi> وجود داشته باشد) یک shader کامپایل‌شده تولید می‌کند (یا اگر شکست بخورد پیام‌های خطا تولید می‌کند). کلاس shader همچنین توابع کمکی مفید زیادی برای تنظیم سریع مقادیر <bdi>uniform</bdi> دارد. همچنین یک کلاس texture تعریف می‌کنیم که از یک آرایهٔ بایت و یک عرض و ارتفاع مشخص یک تصویر texture دوبعدی (بر اساس ویژگی‌هایش) تولید می‌کند. باز هم کلاس texture توابع کمکی خودش را دارد.

وارد جزئیات این کلاس‌ها نمی‌شویم، چون حالا باید به‌راحتی بفهمید چگونه کار می‌کنند. به همین دلیل می‌توانید فایل‌های header و code آن‌ها را، با توضیحات کامل، در زیر پیدا کنید:

- **Shader**: [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/shader.h)، [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/shader.cpp).
- **Texture**: [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/texture.h)، [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/texture.cpp).

توجه کنید که کلاس texture فعلی فقط برای textureهای دوبعدی طراحی شده است، اما می‌توان آن را به‌راحتی برای انواع دیگر texture گسترش داد.

## مدیریت منابع (Resource management)

اگرچه کلاس‌های shader و texture به‌تنهایی عالی کار می‌کنند، برای مقداردهی اولیه به یک آرایهٔ بایت یا فهرستی از رشته‌ها نیاز دارند. می‌توانستیم به‌راحتی کد بارگذاری فایل را درون خود کلاس‌ها بگذاریم، اما این کار کمی **اصل تک‌مسئولیتی (single responsibility principle)** را نقض می‌کند. ترجیح می‌دهیم این کلاس‌ها فقط به‌ترتیب روی textureها یا shaderها تمرکز کنند، نه لزوماً روی سازوکار بارگذاری فایلشان.

به همین دلیل اغلب رویکرد منظم‌تری به حساب می‌آید که یک موجودیت واحد برای بارگذاری منابع مرتبط با بازی بسازیم که **<bdi>resource manager</bdi>** نام دارد. برای ساختن resource manager چند رویکرد وجود دارد؛ برای این فصل تصمیم گرفتیم از یک resource manager ایستا (static) از نوع singleton استفاده کنیم که (به‌دلیل ماهیت ایستایش) همیشه در سرتاسر پروژه در دسترس است و همهٔ منابع بارگذاری‌شده و قابلیت بارگذاری مربوطه را در خود نگه می‌دارد.

استفاده از یک کلاس singleton با قابلیت‌های ایستا مزایا و معایب متعددی دارد، که معایبش بیشتر از دست دادن چند ویژگی OOP و کنترل کمتر روی ساخت/تخریب است. با این حال، برای پروژه‌های نسبتاً کوچکی مثل این کار با آن آسان است.

مثل فایل‌های کلاس دیگر، resource manager در زیر فهرست شده است:

- **Resource Manager**: [header](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/resource_manager.h)، [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/resource_manager.cpp).

با resource manager می‌توانیم به‌آسانی shaderها را این‌گونه در برنامه بارگذاری کنیم:

```csharp
Shader shader = ResourceManager.LoadShader("vertex.vs", "fragment.vs", null, "test");
// then use it
shader.Use();
// or
ResourceManager.GetShader("test").Use();
```

کلاس `Game` که تعریف کردیم، همراه با resource manager و کلاس‌های به‌راحتی قابل‌مدیریت `Shader` و `Texture2D`، پایهٔ فصل‌های بعدی را تشکیل می‌دهند، چون برای پیاده‌سازی بازی Breakout به‌طور گسترده از این کلاس‌ها استفاده می‌کنیم.

## Program

هنوز به یک پنجره برای بازی نیاز داریم و باید چند حالت اولیهٔ OpenGL را تنظیم کنیم، چون از قابلیت [blending](https://learnopengl.com/Advanced-OpenGL/Blending) در OpenGL استفاده می‌کنیم. <bdi>depth testing</bdi> را فعال نمی‌کنیم، چون بازی کاملاً دوبعدی است. همهٔ رأس‌ها با یک مقدار z یکسان تعریف می‌شوند، بنابراین فعال کردن depth testing فایده‌ای ندارد و احتمالاً باعث <bdi>z-fighting</bdi> می‌شود.

کد راه‌اندازی بازی Breakout نسبتاً ساده است: با <bdi>GLFW</bdi> یک پنجره می‌سازیم، چند تابع callback ثبت می‌کنیم، شیء `Game` را می‌سازیم و همهٔ قابلیت‌های مربوطه را به کلاس بازی منتقل می‌کنیم. کد در زیر آمده است:

- **Program**: [code](https://learnopengl.com/code_viewer_gh.php?code=src/7.in_practice/3.2d_game/0.full_source/progress/2.program.cpp).

اجرای کد باید خروجی زیر را به شما بدهد:

![تصویر خالی شروع بازی Breakout در OpenGL](assets/in-practice/setting-up.png)

تا اینجا یک framework محکم برای فصل‌های پیش رو داریم؛ ما پیوسته کلاس بازی را گسترش می‌دهیم تا قابلیت‌های جدید را در خود جا دهد. وقتی آماده بودید به فصل [بعدی](https://learnopengl.com/In-Practice/2D-Game/Rendering-Sprites) بروید.

:::translator-note
**نمونهٔ C# این فصل:** `samples/47-breakout-setup` (برگرفته از `src/7.in_practice/3.2d_game/0.full_source` و پوشهٔ `progress` در مخزن رسمی LearnOpenGL: `2.game.*`، `2.program.cpp`، `texture.*`، `resource_manager.*`). پیوندهای فایل‌های C++ در متن مثل اصل صفحه نگه داشته شده‌اند؛ معادل C# آن‌ها در زبانه‌های زیر است. نکته‌ها:

- **`Shader` از کتابخانهٔ مشترک:** به‌جای نوشتن دوبارهٔ `shader.h/.cpp`، `ResourceManager` از کلاس `Shader` کتابخانهٔ `LearnOpenGL.Shared` (که در همهٔ نمونه‌های قبلی هم هست؛ سازنده‌اش مسیر <bdi>vertex</bdi>/fragment و در صورت نیاز geometry را می‌گیرد) استفاده می‌کند. بنابراین مرحلهٔ «خواندن فایل و ساخت رشته» (`loadShaderFromFile`) در خود `Shader` انجام می‌شود. همین کلاس متدهای `SetInt/SetFloat/SetVector…/SetMatrix4` را دارد؛ اگر بعداً به متدهای دیگری مثل `SetVector4` نیاز شد، در فصل مربوطه اضافه می‌شوند و ذکر می‌شوند.
- **`Texture2D`** معادل `texture.h/.cpp` است (با `IDisposable` و enumهای <bdi>OpenTK</bdi> به‌جای `unsigned int`). `LoadTexture` با StbImageSharp بارگذاری می‌کند و تعداد کانال‌ها را با پرچم `alpha` (<bdi>RGB</bdi> یا RGBA) تعیین می‌کند؛ نمونهٔ اصلی تعداد کانال‌های فایل را به‌صورت پیش‌فرض می‌خواند و فقط فرمت را بر اساس `alpha` می‌گذارد. تصویر عمداً **flip نمی‌شود** (مثل اصل).
- **`Game`:** سازندهٔ اصلی (primary constructor) C# 12 به‌جای سازندهٔ C++؛ مقادیر `GameState` به‌صورت `Active/Menu/Win` نوشته شده‌اند (معادل `GAME_ACTIVE/GAME_MENU/GAME_WIN`) و در فصل‌های بعدی با همین نام‌ها می‌آیند. `Keys` آرایه‌ای ۱۰۲۴تایی است و با مقدار عددی `System.Windows.Input.Key` ایندکس می‌شود (نه کد کلید GLFW).
- **پنجره و ورودی:** حلقهٔ `while` در <bdi>GLWpfControl</bdi> وجود ندارد؛ `Render` event هر فریم `delta` را می‌دهد که جای `glfwGetTime` را می‌گیرد. `key_callback` با `KeyDown/KeyUp` در <bdi>WPF</bdi> جایگزین شده است و Esc پنجره را می‌بندد. اندازهٔ control برابر 800×600 واحد مستقل از DPI است و <bdi>viewport</bdi> هر فریم به اندازهٔ پیکسلی واقعی کنترل تنظیم می‌شود (مثل `framebuffer_size_callback`).
- **حذف شده:** `glfwSwapBuffers` (GLWpfControl خودش فریم را نشان می‌دهد) و `glfwSetWindowShouldClose`.
- **وضعیت اجرا:** نمونه فقط روی یک کپی با `net10.0-windows` و SDK نسخهٔ ۱۰ کامپایل شده است (۰ خطا، ۰ هشدار) و اجرا نشده است. چون این فصل هنوز shader و texture بارگذاری نمی‌کند، `ResourceManager.LoadShader/LoadTexture` هنوز در عمل صدا زده نمی‌شوند و تست نشده‌اند.
:::

:::tabs
```csharp include=samples/47-breakout-setup/Game.cs title="Game.cs"
```

```csharp include=samples/47-breakout-setup/Texture2D.cs title="Texture2D.cs"
```

```csharp include=samples/47-breakout-setup/ResourceManager.cs title="ResourceManager.cs"
```

```csharp include=samples/47-breakout-setup/MainWindow.xaml.cs title="47-breakout-setup / MainWindow.xaml.cs"
```

```xml include=samples/47-breakout-setup/MainWindow.xaml title="MainWindow.xaml"
```
:::
