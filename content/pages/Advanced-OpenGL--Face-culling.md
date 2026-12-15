---
id: Advanced-OpenGL/Face-culling
title: Face culling
titleFa: حذف وجه‌ها (Face culling)
---

سعی کنید یک مکعب سه‌بعدی را در ذهن‌تان تصور کنید و بیشترین تعداد وجهی را که از هر جهت می‌توانید ببینید بشمارید. اگر تخیلتان زیاد خلاق نباشد احتمالاً به حداکثر ۳ رسیده‌اید. می‌توانید مکعب را از هر موقعیت و/یا جهتی ببینید، اما هرگز نمی‌توانید بیش از ۳ وجه را ببینید. پس چرا باید زحمت رسم آن ۳ وجه دیگر را بکشیم که حتی دیده هم نمی‌شوند؟ اگر بتوانیم به‌نحوی آن‌ها را دور بریزیم، بیش از ۵۰٪ از کل اجرای‌های fragment shader این مکعب را صرفه‌جویی می‌کنیم!

:::note
می‌گوییم *بیش از ۵۰٪* و نه ۵۰٪، چون از بعضی زاویه‌ها فقط ۲ وجه یا حتی ۱ وجه قابل‌دیدن است. در آن صورت **بیش** از ۵۰٪ صرفه‌جویی می‌کنیم.
:::

این ایدهٔ واقعاً خوبی است، اما یک مشکل وجود دارد که باید حلش کنیم: از کجا بفهمیم یک وجه از یک شیء از دید بیننده دیده نمی‌شود؟ اگر هر شکل بسته‌ای را تصور کنیم، هر وجه آن دو طرف دارد. هر طرف یا به سمت کاربر *رو* دارد یا پشتش را به کاربر کرده است. چه می‌شد اگر فقط وجه‌هایی را رندر می‌کردیم که به سمت بیننده *رو دارند*؟

دقیقاً کاری که **face culling** انجام می‌دهد همین است. <bdi>OpenGL</bdi> همهٔ وجه‌هایی را که **front facing** (رو به بیننده) هستند بررسی می‌کند و آن‌ها را رندر می‌کند و همهٔ وجه‌هایی را که **back facing** (پشت‌به‌بیننده) هستند دور می‌ریزد و تعداد زیادی فراخوانی fragment shader را برایمان صرفه‌جویی می‌کند. فقط باید به <bdi>OpenGL</bdi> بگوییم کدام وجه‌هایی که استفاده می‌کنیم واقعاً front face و کدام back face هستند. <bdi>OpenGL</bdi> برای این کار از یک ترفند هوشمندانه استفاده می‌کند: تحلیل **winding order** داده‌های vertex.

## ترتیب پیمایش (Winding order)

وقتی مجموعه‌ای از vertexهای یک مثلث را تعریف می‌کنیم، آن‌ها را با یک winding order مشخص تعریف می‌کنیم که یا **ساعت‌گرد** (clockwise) است یا **پادساعت‌گرد** (counter-clockwise). هر مثلث ۳ vertex دارد و ما این ۳ vertex را با یک winding order، از دید مرکز مثلث، مشخص می‌کنیم.

![ترتیب پیمایش (winding order) مثلث‌ها در OpenGL](assets/advanced-opengl/faceculling_windingorder.png)

همان‌طور که در تصویر می‌بینید، ابتدا vertex شمارهٔ `1` را تعریف می‌کنیم و از آنجا می‌توانیم انتخاب کنیم vertex بعدی `2` باشد یا `3`. همین انتخاب winding order این مثلث را تعیین می‌کند. کد زیر این موضوع را نشان می‌دهد:

```csharp
// شبه‌کد: هر vertices[i] کل داده‌های یک vertex است
Vertex[] vertices = [ /* ... */ ];
Vertex[] ordered =
[
    // clockwise
    vertices[0], // vertex 1
    vertices[1], // vertex 2
    vertices[2], // vertex 3
    // counter-clockwise
    vertices[0], // vertex 1
    vertices[2], // vertex 3
    vertices[1], // vertex 2
];
```

پس هر مجموعهٔ ۳ تایی از vertexها که یک primitive مثلثی می‌سازند یک winding order دارد. <bdi>OpenGL</bdi> هنگام رندر primitiveهای شما از این اطلاعات استفاده می‌کند تا تشخیص دهد یک مثلث **front-facing** است یا **back-facing**. به‌طور پیش‌فرض، مثلث‌هایی که با vertexهای پادساعت‌گرد تعریف شده‌اند به‌عنوان مثلث front-facing پردازش می‌شوند.

وقتی ترتیب vertexها را تعریف می‌کنید، مثلث متناظر را طوری مجسم می‌کنید که انگار رو به شماست؛ پس هر مثلثی که مشخص می‌کنید باید طوری پادساعت‌گرد باشد که انگار مستقیماً به آن مثلث نگاه می‌کنید. نکتهٔ جالب این شیوهٔ تعریف vertexها این است که winding order واقعی در مرحلهٔ rasterization محاسبه می‌شود، یعنی بعد از اینکه vertex shader اجرا شده است. بنابراین vertexها از **دید بیننده** دیده می‌شوند.

همهٔ vertexهای مثلث‌هایی که بیننده به آن‌ها رو دارد دقیقاً با همان winding order صحیحی هستند که مشخص کرده بودیم، اما vertexهای مثلث‌های آن طرف مکعب حالا طوری رندر می‌شوند که winding order‌شان برعکس می‌شود. نتیجه این است که مثلث‌هایی که به آن‌ها رو داریم به‌عنوان مثلث front-facing و مثلث‌های پشت به‌عنوان مثلث back-facing دیده می‌شوند. تصویر زیر این اثر را نشان می‌دهد:

![تصویر بیننده‌ای که مثلث‌های front-facing یا back-facing را می‌بیند](assets/advanced-opengl/faceculling_frontback.png)

در داده‌های vertex هر دو مثلث را با ترتیب پادساعت‌گرد تعریف کردیم (مثلث جلو و مثلث پشت، هر دو به‌صورت ۱، ۲، ۳). اما از جهت بیننده، مثلث پشتی اگر به ترتیب ۱، ۲ و ۳ از دید فعلی بیننده رسم شود ساعت‌گرد رندر می‌شود. با اینکه مثلث پشتی را پادساعت‌گرد مشخص کرده بودیم، حالا ساعت‌گرد رندر می‌شود. این دقیقاً همان چیزی است که می‌خواهیم **cull** (دور ریخته) شود، یعنی وجه‌های نامرئی!

## Face culling

در ابتدای فصل گفتیم که <bdi>OpenGL</bdi> می‌تواند primitiveهای مثلثی را اگر به‌صورت مثلث back-facing رندر شوند دور بریزد. حالا که می‌دانیم winding order vertexها چگونه تنظیم می‌شود، می‌توانیم از گزینهٔ **face culling** در <bdi>OpenGL</bdi> استفاده کنیم که به‌طور پیش‌فرض غیرفعال است.

داده‌های vertex مکعبی که در فصل‌های قبل استفاده کردیم با در نظر گرفتن winding order پادساعت‌گرد تعریف نشده بود؛ برای همین داده‌های vertex را طوری به‌روز کردم که winding order پادساعت‌گرد را رعایت کند و می‌توانید آن را از [اینجا](https://learnopengl.com/code_viewer.php?code=advanced/faceculling_vertexdata) کپی کنید. تمرین خوبی است که سعی کنید مجسم کنید این vertexها واقعاً برای هر مثلث پادساعت‌گرد تعریف شده‌اند.

برای فعال کردن face culling فقط باید گزینهٔ `GL_CULL_FACE` در <bdi>OpenGL</bdi> را فعال کنیم:

```csharp
GL.Enable(EnableCap.CullFace);
```

از این لحظه به بعد همهٔ وجه‌هایی که front-face نیستند دور ریخته می‌شوند (سعی کنید داخل مکعب پرواز کنید تا ببینید همهٔ وجه‌های داخلی واقعاً دور ریخته شده‌اند). در حال حاضر، اگر <bdi>OpenGL</bdi> تصمیم بگیرد ابتدا back faceها را رندر کند (وگرنه depth testing آن‌ها را از قبل دور می‌ریخت)، بیش از ۵۰٪ از کارایی رندر fragmentها را صرفه‌جویی می‌کنیم. توجه کنید که این روش فقط برای شکل‌های بسته مثل مکعب واقعاً کار می‌کند. هنگام رسم برگ‌های علف در فصل [قبل](https://learnopengl.com/Advanced-OpenGL/Blending) باید face culling را دوباره غیرفعال کنیم، چون هم وجه جلو **و** هم وجه پشت آن‌ها باید دیده شود.

<bdi>OpenGL</bdi> به ما اجازه می‌دهد نوع وجهی را که می‌خواهیم cull کنیم هم عوض کنیم. اگر بخواهیم front faceها را cull کنیم و نه back faceها چه؟ این رفتار را با `glCullFace` تعریف می‌کنیم:

```csharp
GL.CullFace(CullFaceMode.Front);
```

تابع `glCullFace` سه گزینهٔ ممکن دارد:

- `GL_BACK`: فقط back faceها را cull می‌کند.
- `GL_FRONT`: فقط front faceها را cull می‌کند.
- `GL_FRONT_AND_BACK`: هم front faceها و هم back faceها را cull می‌کند.

مقدار اولیهٔ `glCullFace` برابر `GL_BACK` است. همچنین می‌توانیم با `glFrontFace` به <bdi>OpenGL</bdi> بگوییم ترجیح می‌دهیم وجه‌های ساعت‌گرد به‌جای وجه‌های پادساعت‌گرد، front face باشند:

```csharp
GL.FrontFace(FrontFaceDirection.Ccw);
```

مقدار پیش‌فرض `GL_CCW` است که مخفف ترتیب پادساعت‌گرد (counter-clockwise) است و گزینهٔ دیگر `GL_CW` است که (واضح است) مخفف ترتیب ساعت‌گرد (clockwise) است.

به‌عنوان یک آزمایش ساده می‌توانیم winding order را معکوس کنیم؛ یعنی به <bdi>OpenGL</bdi> بگوییم front faceها اکنون با ترتیب ساعت‌گرد تعیین می‌شوند، نه پادساعت‌گرد:

```csharp
GL.Enable(EnableCap.CullFace);
GL.CullFace(CullFaceMode.Back);
GL.FrontFace(FrontFaceDirection.Cw);
```

نتیجه این است که فقط back faceها رندر می‌شوند:

![تصویر face culling با ترتیب ساعت‌گرد، که فقط front faceها را cull می‌کند](assets/advanced-opengl/faceculling_reverse.png)

توجه کنید که همین اثر را می‌توانید با cull کردن front faceها با winding order پادساعت‌گردِ پیش‌فرض هم بسازید:

```csharp
GL.Enable(EnableCap.CullFace);
GL.CullFace(CullFaceMode.Front);
```

همان‌طور که می‌بینید، face culling ابزار فوق‌العاده‌ای برای افزایش کارایی برنامه‌های <bdi>OpenGL</bdi> شما با کمترین تلاش است؛ مخصوصاً چون همهٔ برنامه‌های سه‌بعدی مدل‌ها را با winding order سازگار (به‌طور پیش‌فرض CCW) خروجی می‌دهند. فقط باید حواستان باشد کدام اشیا واقعاً از face culling سود می‌برند و کدام اشیا اصلاً نباید cull شوند.

## تمرین‌ها (Exercises)

- آیا می‌توانید داده‌های vertex را طوری دوباره تعریف کنید که هر مثلث را با ترتیب ساعت‌گرد مشخص کنید، و سپس صحنه را با مثلث‌های ساعت‌گرد به‌عنوان front face رندر کنید: [راه‌حل](https://learnopengl.com/code_viewer.php?code=advanced/faceculling-exercise1)

:::translator-note
**نمونهٔ C# این فصل:** `samples/23-face-culling`. یک مکعب با همان داده‌های vertex پادساعت‌گردی که صفحهٔ اصلی در پیوند «اینجا» گذاشته (از همان پیوند دریافت و به C# منتقل شده) رسم می‌شود. کلیدها: `C` روشن/خاموش کردن `GL_CULL_FACE`؛ `1` / `2` / `3` برای `GL_BACK` / `GL_FRONT` / `GL_FRONT_AND_BACK`؛ `F` تغییر `glFrontFace` بین `CCW` و `CW`؛ `WASD` و ماوس برای حرکت دوربین (برای دیدن داخل مکعب، دوربین را به درونش ببرید).

- **معادل‌های OpenTK:** `GL_CULL_FACE` ← `EnableCap.CullFace`؛ `glCullFace` ← `GL.CullFace(CullFaceMode.Back | Front | FrontAndBack)`؛ `glFrontFace` ← `GL.FrontFace(FrontFaceDirection.Ccw | Cw)`. وجود این اعضا در مستندات XML بستهٔ OpenTK.Graphics 4.9.4 بررسی شد (برای `GL.CullFace` یک overload دیگر با `TriangleFace` هم هست).
- **کد دوم صفحه** (مقایسهٔ دو winding order) در متن اصلی شبه‌کد است و به همین شکل کامپایل نمی‌شود؛ در C# هم صرفاً به‌صورت شبه‌کد با یک نوع فرضی `Vertex` نگه داشته شده است.
- مثل نمونه‌های قبل، ترتیب ضرب ماتریس‌ها در C# برابر `model * view * projection` است و GLSL بدون تغییر `projection * view * model` می‌ماند. تعیین front/back بعد از vertex shader و روی مختصات صفحه انجام می‌شود، پس عوض شدن ماتریس‌ها (مثلاً آینه‌ای شدن با scale منفی) هم winding order را برمی‌گرداند؛ در این نمونه چنین چیزی نداریم.
- کد نمونه روی ماشین ما کامپایل یا اجرا نشده است.
:::

:::tabs
```csharp include=samples/23-face-culling/MainWindow.xaml.cs title="23-face-culling / MainWindow.xaml.cs"
```

```glsl include=samples/23-face-culling/shaders/face_culling.vs title="shaders/face_culling.vs"
```

```glsl include=samples/23-face-culling/shaders/face_culling.fs title="shaders/face_culling.fs"
```
:::
