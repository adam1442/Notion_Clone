---
id: Advanced-OpenGL/Stencil-testing
title: Stencil testing
titleFa: تست استنسیل (Stencil testing)
---

پس از اینکه fragment shader یک fragment را پردازش کرد، یک **stencil test** اجرا می‌شود که درست مثل depth test امکان دور ریختن fragmentها را دارد. بعد از آن، fragmentهای باقی‌مانده به depth test داده می‌شوند که در آن <bdi>OpenGL</bdi> ممکن است باز هم fragmentهای بیشتری را دور بریزد. stencil test بر اساس محتوای buffer دیگری به نام **stencil buffer** انجام می‌شود که اجازه داریم هنگام رندر آن را به‌روز کنیم تا به جلوه‌های جالبی برسیم.

یک stencil buffer (معمولاً) به‌ازای هر **مقدار stencil** `8` بیت دارد که در مجموع `256` مقدار مختلف stencil برای هر پیکسل می‌شود. می‌توانیم این مقادیر stencil را روی مقادیر دلخواهمان تنظیم کنیم و هر زمان یک fragment مقدار stencil مشخصی داشت، آن را دور بریزیم یا نگه داریم.

:::note
هر کتابخانهٔ پنجره‌بندی باید یک stencil buffer برایتان راه‌اندازی کند. GLFW این کار را خودکار انجام می‌دهد، پس لازم نیست به GLFW بگوییم یکی بسازد، اما ممکن است کتابخانه‌های پنجره‌بندی دیگر به‌طور پیش‌فرض stencil buffer نسازند، پس حتماً مستندات کتابخانهٔ خودتان را بررسی کنید.
:::

یک مثال ساده از stencil buffer در زیر نشان داده شده است (پیکسل‌ها بدون رعایت مقیاس):

![یک نمایش ساده از stencil buffer](assets/advanced-opengl/stencil_buffer.png "A simple demonstration of a stencil buffer")

stencil buffer ابتدا با صفر پاک می‌شود و سپس یک مستطیل توخالی از `1`ها در stencil buffer ذخیره می‌شود. بعد fragmentهای صحنه فقط در جاهایی رندر می‌شوند (بقیه دور ریخته می‌شوند) که مقدار stencil آن fragment برابر `1` باشد.

عملیات stencil buffer به ما اجازه می‌دهد هر جا fragment رندر می‌کنیم، stencil buffer را روی مقادیر مشخصی تنظیم کنیم. با تغییر محتوای stencil buffer هنگام رندر، در stencil buffer *می‌نویسیم*. در همان فریم (یا فریم‌های بعدی) می‌توانیم این مقادیر را *بخوانیم* تا fragmentهای مشخصی را دور بریزیم یا پاس کنیم. هنگام استفاده از stencil bufferها می‌توانید هر قدر دلتان بخواهد جنون‌آمیز عمل کنید، اما طرح کلی معمولاً به این صورت است:

- نوشتن در stencil buffer را فعال کنید.
- اشیا را رندر کنید و محتوای stencil buffer را به‌روز کنید.
- نوشتن در stencil buffer را غیرفعال کنید.
- (سایر) اشیا را رندر کنید، این بار با دور ریختن fragmentهای مشخص بر اساس محتوای stencil buffer.

پس با استفاده از stencil buffer می‌توانیم fragmentهای مشخصی را بر اساس fragmentهای اشیای دیگرِ رسم‌شده در صحنه دور بریزیم.

می‌توانید stencil testing را با فعال کردن `GL_STENCIL_TEST` فعال کنید. از آن لحظه به بعد، همهٔ فراخوانی‌های رندر به شکلی بر stencil buffer اثر می‌گذارند.

```csharp
GL.Enable(EnableCap.StencilTest);
```

توجه کنید که باید stencil buffer را هم در هر تکرار پاک کنید، درست مثل color buffer و depth buffer:

```csharp
GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit | ClearBufferMask.StencilBufferBit);
```

همچنین، درست مثل تابع `glDepthMask` در depth testing، یک تابع معادل برای stencil buffer هم وجود دارد. تابع `glStencilMask` به ما اجازه می‌دهد یک bitmask تنظیم کنیم که با مقدار stencilی که قرار است در buffer نوشته شود `AND` می‌شود. به‌طور پیش‌فرض این مقدار روی bitmaskای از همهٔ `1`ها تنظیم است که روی خروجی اثری ندارد، اما اگر آن را روی `0x00` بگذاریم، همهٔ مقادیر stencil نوشته‌شده در buffer در نهایت `0` می‌شوند. این معادل `glDepthMask(GL_FALSE)` در depth testing است:

```csharp
GL.StencilMask(0xFF); // each bit is written to the stencil buffer as is
GL.StencilMask(0x00); // each bit ends up as 0 in the stencil buffer (disabling writes)
```

در بیشتر موارد فقط از `0x00` یا `0xFF` به‌عنوان stencil mask استفاده می‌کنید، اما خوب است بدانید گزینه‌هایی برای تنظیم bit-maskهای سفارشی وجود دارد.

## توابع stencil (Stencil functions)

مشابه depth testing، درجه‌ای از کنترل داریم که stencil test چه زمانی باید پاس یا شکست بخورد و چطور باید بر stencil buffer اثر بگذارد. در مجموع دو تابع داریم که می‌توانیم برای پیکربندی stencil testing استفاده کنیم: `glStencilFunc` و `glStencilOp`.

تابع `glStencilFunc(GLenum func, GLint ref, GLuint mask)` سه پارامتر دارد:

- `func`: تابع stencil test را تنظیم می‌کند که تعیین می‌کند یک fragment پاس می‌شود یا دور ریخته می‌شود. این تابع تست روی مقدار stencil ذخیره‌شده و مقدار `ref` در `glStencilFunc` اعمال می‌شود. گزینه‌های ممکن عبارت‌اند از: `GL_NEVER`، `GL_LESS`، `GL_LEQUAL`، `GL_GREATER`، `GL_GEQUAL`، `GL_EQUAL`، `GL_NOTEQUAL` و `GL_ALWAYS`. معنای این‌ها مشابه توابع depth buffer است.
- `ref`: مقدار مرجع stencil test را مشخص می‌کند. محتوای stencil buffer با این مقدار مقایسه می‌شود.
- `mask`: ماسکی را مشخص می‌کند که پیش از مقایسه‌شدن، هم با مقدار مرجع و هم با مقدار stencil ذخیره‌شده `AND` می‌شود. در ابتدا روی همهٔ `1`ها تنظیم است.

پس در مورد مثال ساده‌ای که ابتدا نشان دادیم، تابع روی این مقدار تنظیم می‌شد:

```csharp
GL.StencilFunc(StencilFunction.Equal, 1, 0xFF);
```

این به <bdi>OpenGL</bdi> می‌گوید هر زمان مقدار stencil یک fragment برابر (`GL_EQUAL`) مقدار مرجع `1` بود، fragment تست را پاس می‌کند و رسم می‌شود، در غیر این صورت دور ریخته می‌شود.

اما `glStencilFunc` فقط توصیف می‌کند که <bdi>OpenGL</bdi> بر اساس محتوای stencil buffer باید fragmentها را پاس کند یا دور بریزد، نه اینکه چطور واقعاً buffer را به‌روز کنیم. اینجاست که `glStencilOp` وارد می‌شود.

تابع `glStencilOp(GLenum sfail, GLenum dpfail, GLenum dppass)` شامل سه گزینه است که برای هر کدام می‌توانیم مشخص کنیم چه عملی انجام شود:

- `sfail`: عملی که اگر stencil test شکست بخورد انجام می‌شود.
- `dpfail`: عملی که اگر stencil test پاس شود اما depth test شکست بخورد انجام می‌شود.
- `dppass`: عملی که اگر هم stencil test و هم depth test پاس شوند انجام می‌شود.

سپس برای هر یک از گزینه‌ها می‌توانید هر یک از عمل‌های زیر را انجام دهید:

| Action | Description |
|---|---|
| GL_KEEP | مقدار stencil ذخیره‌شدهٔ فعلی نگه داشته می‌شود. |
| GL_ZERO | مقدار stencil روی 0 تنظیم می‌شود. |
| GL_REPLACE | مقدار stencil با مقدار مرجعی که با glStencilFunc تنظیم شده جایگزین می‌شود. |
| GL_INCR | اگر مقدار stencil کمتر از حداکثر مقدار باشد، یک واحد افزایش می‌یابد. |
| GL_INCR_WRAP | مثل GL_INCR است، اما به‌محض اینکه از حداکثر مقدار فراتر رود آن را دوباره به 0 برمی‌گرداند. |
| GL_DECR | اگر مقدار stencil بیشتر از حداقل مقدار باشد، یک واحد کاهش می‌یابد. |
| GL_DECR_WRAP | مثل GL_DECR است، اما اگر مقدار به کمتر از 0 برسد آن را به حداکثر مقدار می‌برد. |
| GL_INVERT | مقدار فعلی stencil buffer را بیت‌به‌بیت معکوس می‌کند. |

به‌طور پیش‌فرض تابع `glStencilOp` روی `(GL_KEEP, GL_KEEP, GL_KEEP)` تنظیم است، پس نتیجهٔ هر یک از تست‌ها هرچه باشد، stencil buffer مقادیرش را نگه می‌دارد. رفتار پیش‌فرض stencil buffer را به‌روز نمی‌کند، پس اگر بخواهید در stencil buffer بنویسید، باید برای دست‌کم یکی از گزینه‌ها یک عمل متفاوت مشخص کنید.

بنابراین با استفاده از `glStencilFunc` و `glStencilOp` می‌توانیم دقیقاً مشخص کنیم چه زمانی و چگونه stencil buffer را به‌روز کنیم و چه زمانی بر اساس محتوایش fragmentها را پاس کنیم یا دور بریزیم.

## کانتورگیری از اشیا (Object outlining)

بعید است فقط از بخش‌های قبلی کاملاً بفهمید stencil testing چگونه کار می‌کند، پس می‌خواهیم یک ویژگی خاص و مفید را نشان بدهیم که فقط با stencil testing قابل پیاده‌سازی است و **object outlining** نام دارد.

![یک شیء که با stencil testing/buffer کانتورگیری شده است](assets/advanced-opengl/stencil_object_outlining.png "An object outlined using stencil testing/buffer")

object outlining دقیقاً همان کاری را می‌کند که اسمش می‌گوید. برای هر شیء (یا فقط یکی)، یک حاشیهٔ رنگی کوچک دور اشیای (ترکیب‌شده) می‌سازیم. این جلوه مثلاً وقتی خیلی مفید است که بخواهید در یک بازی استراتژی واحدها را انتخاب کنید و باید به کاربر نشان بدهید کدام واحدها انتخاب شده‌اند. روال کانتورگیری از اشیا به این صورت است:

1. نوشتن در stencil را فعال کنید.
2. پیش از رسم اشیا (که قرار است کانتورگیری شوند)، stencil op را روی `GL_ALWAYS` بگذارید تا هر جا fragmentهای اشیا رندر می‌شوند، stencil buffer با `1` به‌روز شود.
3. اشیا را رندر کنید.
4. نوشتن در stencil و depth testing را غیرفعال کنید.
5. هر یک از اشیا را به مقدار کمی scale کنید.
6. از یک fragment shader متفاوت استفاده کنید که یک رنگ واحد (رنگ حاشیه) را خروجی می‌دهد.
7. اشیا را دوباره رسم کنید، اما فقط اگر مقدار stencil مربوط به fragmentهایشان برابر `1` نباشد.
8. depth testing را دوباره فعال کنید و stencil func را به `GL_KEEP` برگردانید.

این فرایند محتوای stencil buffer را برای هر یک از fragmentهای شیء روی `1` می‌گذارد و وقتی زمان رسم حاشیه‌ها می‌رسد، نسخه‌های بزرگ‌شدهٔ اشیا را فقط در جاهایی رسم می‌کنیم که stencil test پاس می‌شود. در عمل با استفاده از stencil buffer همهٔ fragmentهای نسخه‌های بزرگ‌شده را که بخشی از fragmentهای اشیای اصلی‌اند دور می‌ریزیم.

بنابراین ابتدا یک fragment shader بسیار ساده می‌سازیم که یک رنگ حاشیه را خروجی می‌دهد. فقط یک مقدار رنگ ثابت (hardcoded) تنظیم می‌کنیم و این shader را `shaderSingleColor` می‌نامیم:

```glsl
void main()
{
    FragColor = vec4(0.04, 0.28, 0.26, 1.0);
}
```

با استفاده از صحنهٔ فصل [قبل](https://learnopengl.com/Advanced-OpenGL/Depth-testing) می‌خواهیم object outlining را به دو container اضافه کنیم، پس کف را کنار می‌گذاریم. می‌خواهیم ابتدا کف را رسم کنیم، سپس دو container را (هنگام نوشتن در stencil buffer)، و بعد containerهای بزرگ‌شده را رسم کنیم (در حالی که fragmentهایی را که روی fragmentهای containerهای قبلاً رسم‌شده می‌نویسند دور می‌ریزیم).

ابتدا باید stencil testing را فعال کنیم:

```csharp
GL.Enable(EnableCap.StencilTest);
```

و سپس در هر فریم می‌خواهیم مشخص کنیم هر زمان هر یک از stencil testها موفق یا ناموفق شد چه عملی انجام شود:

```csharp
GL.StencilOp(StencilOp.Keep, StencilOp.Keep, StencilOp.Replace);
```

اگر هر یک از تست‌ها شکست بخورد کاری نمی‌کنیم؛ فقط مقدار فعلی ذخیره‌شده در stencil buffer را نگه می‌داریم. اما اگر هم stencil test و هم depth test موفق شوند، می‌خواهیم مقدار stencil ذخیره‌شده را با مقدار مرجعی که از طریق `glStencilFunc` تنظیم می‌شود (و بعداً روی `1` می‌گذاریم) جایگزین کنیم.

stencil buffer را در ابتدای فریم با `0` پاک می‌کنیم و برای containerها، stencil buffer را برای هر fragment رسم‌شده روی `1` به‌روز می‌کنیم:

```csharp
GL.StencilOp(StencilOp.Keep, StencilOp.Keep, StencilOp.Replace);
GL.StencilFunc(StencilFunction.Always, 1, 0xFF); // all fragments should pass the stencil test
GL.StencilMask(0xFF); // enable writing to the stencil buffer
_shader.Use();
DrawTwoContainers(_shader, 1.0f);
```

با استفاده از `GL_REPLACE` به‌عنوان تابع stencil op مطمئن می‌شویم هر یک از fragmentهای containerها stencil buffer را با مقدار stencil `1` به‌روز می‌کنند. چون fragmentها همیشه stencil test را پاس می‌کنند، stencil buffer در هر جا که آن‌ها را رسم کرده‌ایم با مقدار مرجع به‌روز می‌شود.

حالا که stencil buffer در جاهایی که containerها رسم شده‌اند با `1` به‌روز شده است، containerهای بزرگ‌شده را رسم می‌کنیم، اما این بار با تابع تست مناسب و غیرفعال کردن نوشتن در stencil buffer:

```csharp
GL.StencilFunc(StencilFunction.Notequal, 1, 0xFF);
GL.StencilMask(0x00); // disable writing to the stencil buffer
GL.Disable(EnableCap.DepthTest);
_shaderSingleColor.Use();
DrawTwoContainers(_shaderSingleColor, 1.1f); // the scaled-up containers
```

تابع stencil را روی `GL_NOTEQUAL` تنظیم می‌کنیم تا مطمئن شویم فقط بخش‌هایی از containerها را رسم می‌کنیم که برابر `1` نیستند. به این ترتیب فقط بخشی از containerها را رسم می‌کنیم که بیرون از containerهای قبلاً رسم‌شده قرار دارد. توجه کنید که depth testing را هم غیرفعال می‌کنیم تا containerهای بزرگ‌شده (یعنی حاشیه‌ها) توسط کف بازنویسی نشوند. وقتی کارتان تمام شد، حتماً depth buffer را دوباره فعال کنید.

روال کامل object outlining برای صحنهٔ ما چیزی شبیه این است:

```csharp
GL.Enable(EnableCap.DepthTest);
GL.StencilOp(StencilOp.Keep, StencilOp.Keep, StencilOp.Replace);

GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit | ClearBufferMask.StencilBufferBit);

GL.StencilMask(0x00); // make sure we don't update the stencil buffer while drawing the floor
_shader.Use();
DrawFloor();

GL.StencilFunc(StencilFunction.Always, 1, 0xFF);
GL.StencilMask(0xFF);
DrawTwoContainers(_shader, 1.0f);

GL.StencilFunc(StencilFunction.Notequal, 1, 0xFF);
GL.StencilMask(0x00);
GL.Disable(EnableCap.DepthTest);
_shaderSingleColor.Use();
DrawTwoContainers(_shaderSingleColor, 1.1f); // the scaled-up containers
GL.StencilMask(0xFF);
GL.StencilFunc(StencilFunction.Always, 1, 0xFF);
GL.Enable(EnableCap.DepthTest);
```

تا وقتی ایدهٔ کلی پشت stencil testing را بفهمید، درک این کد نباید چندان سخت باشد. در غیر این صورت سعی کنید بخش‌های قبلی را دوباره با دقت بخوانید و حالا که مثالی از کاربردش دیده‌اید سعی کنید کاملاً بفهمید هر تابع چه می‌کند.

نتیجهٔ الگوریتم کانتورگیری این شکلی است:

![صحنهٔ سه‌بعدی با کانتورگیری از اشیا با استفاده از stencil buffer](assets/advanced-opengl/stencil_scene_outlined.png "3D scene with object outlining using a stencil buffer")

برای دیدن کد کامل الگوریتم کانتورگیری از اشیا، کد منبع را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/2.stencil_testing/stencil_testing.cpp) ببینید.

:::note
می‌بینید که حاشیه‌ها بین دو container هم‌پوشانی دارند که معمولاً همان جلوه‌ای است که می‌خواهیم (به بازی‌های استراتژی فکر کنید که می‌خواهیم ۱۰ واحد را انتخاب کنیم؛ معمولاً ادغام حاشیه‌ها ترجیح داده می‌شود). اگر برای هر شیء یک حاشیهٔ کامل بخواهید، باید stencil buffer را برای هر شیء پاک کنید و با depth buffer کمی خلاقیت به خرج دهید.
:::

الگوریتم object outlining که دیدید معمولاً در بازی‌ها برای مصورسازی اشیای انتخاب‌شده (به بازی‌های استراتژی فکر کنید) استفاده می‌شود و الگوریتمی مثل این را می‌توان به‌راحتی داخل یک کلاس model پیاده کرد. می‌توانید یک flag بولی در کلاس model تنظیم کنید تا شیء با حاشیه یا بدون حاشیه رسم شود. اگر بخواهید خلاق باشید، حتی می‌توانید با کمک فیلترهای post-processing مثل Gaussian Blur ظاهر طبیعی‌تری به حاشیه‌ها بدهید.

stencil testing کاربردهای بسیار دیگری هم دارد (علاوه بر کانتورگیری از اشیا)، مثل رسم textureها داخل یک آینهٔ دید عقب طوری که به‌خوبی در شکل آینه جا بگیرند، یا رندر سایه‌های بی‌درنگ (real-time) با تکنیکی از stencil buffer به نام **shadow volumes**. stencil bufferها ابزار خوب دیگری به جعبه‌ابزار از قبل گستردهٔ <bdi>OpenGL</bdi> ما اضافه می‌کنند.

:::translator-note
**نمونهٔ C# این فصل:** `samples/21-stencil-testing` (همان صحنهٔ فصل قبل با کف و دو container، ولی با object outlining). نکته‌ها:

- **framebuffer کنترل stencil دارد:** در سورس `GLWpfControlRenderer.cs` (شاخهٔ master مخزن opentk/GLWpfControl) framebuffer کنترل یک renderbuffer با فرمت `Depth24Stencil8` دارد که به‌صورت `DepthStencilAttachment` وصل می‌شود؛ پس stencil 8 بیتی بدون کار اضافه در دسترس است (برخلاف نکتهٔ GLFW در متن). مثل همیشه به framebuffer صفر وابسته نیستیم.
- **معادل‌های OpenTK:** `GL_STENCIL_TEST` ← `EnableCap.StencilTest`؛ `GL_STENCIL_BUFFER_BIT` ← `ClearBufferMask.StencilBufferBit`؛ `glStencilMask` ← `GL.StencilMask(uint)`؛ `glStencilFunc` ← `GL.StencilFunc(StencilFunction.X, ref, mask)` با `Never`، `Less`، `Lequal`، `Greater`، `Gequal`، `Equal`، `Notequal`، `Always`؛ `glStencilOp` ← `GL.StencilOp(StencilOp.X, ...)` با `Keep`، `Zero`، `Replace`، `Incr`، `IncrWrap`، `Decr`، `DecrWrap`، `Invert`.
- **توابع کمکی:** متن از `DrawFloor()`، `DrawTwoContainers()` و `DrawTwoScaledUpContainers()` به‌عنوان شبه‌کد استفاده می‌کند. در نمونه `DrawFloor()` و `DrawTwoContainers(Shader shader, float scale)` هستند؛ نسخهٔ بزرگ‌شده همان تابع با `scale = 1.1` است. ماتریس مدل در C# (بردار سطری) `Matrix4.CreateScale(scale) * Matrix4.CreateTranslation(...)` است: اول scale، بعد translate.
- **جزئیات انتهای فریم:** در پایان هر فریم نمونه `GL.StencilFunc(StencilFunction.Always, 0, 0xFF)` را می‌گذارد، در حالی که «روال کامل» بالا (که از متن صفحه است) `1` دارد. تفاوتی در نتیجه ندارد، چون ابتدای فریم بعد stencil buffer پاک می‌شود و هر بار قبل از رسم، `GL.StencilFunc` دوباره تنظیم می‌شود.
- کد نمونه روی ماشین ما کامپایل یا اجرا نشده است.
:::

:::tabs
```csharp include=samples/21-stencil-testing/MainWindow.xaml.cs title="21-stencil-testing / MainWindow.xaml.cs"
```

```glsl include=samples/21-stencil-testing/shaders/stencil_testing.vs title="shaders/stencil_testing.vs"
```

```glsl include=samples/21-stencil-testing/shaders/stencil_testing.fs title="shaders/stencil_testing.fs"
```

```glsl include=samples/21-stencil-testing/shaders/stencil_single_color.fs title="shaders/stencil_single_color.fs"
```
:::
