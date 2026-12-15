---
id: Advanced-OpenGL/Advanced-Data
title: Advanced Data
titleFa: مدیریت پیشرفتهٔ داده (Advanced Data)
---

در بیشتر فصل‌ها به‌طور گسترده از bufferها در <bdi>OpenGL</bdi> برای ذخیرهٔ داده روی GPU استفاده کرده‌ایم. در این فصل به‌اختصار چند روش جایگزین برای مدیریت bufferها را بررسی می‌کنیم.

یک buffer در <bdi>OpenGL</bdi> در اصل شیئی است که یک تکه حافظهٔ GPU را مدیریت می‌کند و نه چیزی بیشتر. وقتی buffer را به یک **buffer target** مشخص bind می‌کنیم، به آن معنا می‌دهیم. یک buffer فقط وقتی vertex array buffer است که آن را به `GL_ARRAY_BUFFER` bind کنیم، اما به همین راحتی می‌توانستیم آن را به `GL_ELEMENT_ARRAY_BUFFER` هم bind کنیم. <bdi>OpenGL</bdi> به‌صورت داخلی به‌ازای هر target یک ارجاع به buffer نگه می‌دارد و بر اساس target، buffer را به شکل متفاوتی پردازش می‌کند.

تا اینجا حافظهٔ buffer را با صدا زدن `glBufferData` پر کرده‌ایم، که یک تکه حافظهٔ GPU تخصیص می‌دهد و داده را در این حافظه اضافه می‌کند. اگر `NULL` را به‌عنوان آرگومان داده به آن بدهیم، تابع فقط حافظه را تخصیص می‌دهد و آن را پر نمی‌کند. این وقتی مفید است که بخواهیم ابتدا مقدار مشخصی حافظه را *رزرو* کنیم و بعداً به این buffer برگردیم.

به‌جای اینکه کل buffer را با یک فراخوانی تابع پر کنیم، می‌توانیم با صدا زدن `glBufferSubData` ناحیه‌های مشخصی از buffer را هم پر کنیم. این تابع یک buffer target، یک offset، اندازهٔ داده و خود داده را به‌عنوان آرگومان می‌گیرد. چیز جدید این تابع این است که حالا می‌توانیم یک offset بدهیم که مشخص می‌کند می‌خواهیم buffer را از *کجا* پر کنیم. این به ما اجازه می‌دهد فقط بخش‌های مشخصی از حافظهٔ buffer را درج/به‌روزرسانی کنیم. توجه کنید که buffer باید حافظهٔ کافی تخصیص‌داده‌شده داشته باشد، پس پیش از صدا زدن `glBufferSubData` روی buffer لازم است `glBufferData` صدا زده شود.

```csharp
GL.BufferSubData(BufferTarget.ArrayBuffer, 24, data.Length * sizeof(float), data); // Range: [24, 24 + data.Length * sizeof(float)]
```

روش دیگر برای وارد کردن داده در یک buffer این است که یک اشاره‌گر (pointer) به حافظهٔ buffer بخواهیم و خودمان مستقیماً داده را در حافظه کپی کنیم. با صدا زدن `glMapBuffer`، <bdi>OpenGL</bdi> یک pointer به حافظهٔ buffer در حال حاضر bind شده برمی‌گرداند تا روی آن کار کنیم:

```csharp
float[] data =
[
    0.5f, 1.0f, -0.35f,
    // [...]
];
GL.BindBuffer(BufferTarget.ArrayBuffer, buffer);
// get pointer
IntPtr ptr = GL.MapBuffer(BufferTarget.ArrayBuffer, BufferAccess.WriteOnly);
// now copy data into memory
Marshal.Copy(data, 0, ptr, data.Length);
// make sure to tell OpenGL we're done with the pointer
GL.UnmapBuffer(BufferTarget.ArrayBuffer);
```

وقتی با `glUnmapBuffer` به <bdi>OpenGL</bdi> بگوییم عملیات pointer را تمام کرده‌ایم، <bdi>OpenGL</bdi> می‌فهمد کارتان تمام شده است. با unmap کردن، pointer نامعتبر می‌شود و اگر <bdi>OpenGL</bdi> توانسته باشد داده‌های شما را با موفقیت به buffer نگاشت کند، تابع `GL_TRUE` برمی‌گرداند.

استفاده از `glMapBuffer` برای نگاشت مستقیم داده به buffer، بدون اینکه ابتدا آن را در حافظهٔ موقت ذخیره کنیم مفید است. مثلاً خواندن مستقیم داده از فایل و کپی کردن آن در حافظهٔ buffer.

## دسته‌بندی vertex attributeها (Batching vertex attributes)

با استفاده از `glVertexAttribPointer` توانستیم چیدمان attributeهای محتوای vertex array buffer را مشخص کنیم. داخل vertex array buffer، attributeها را **interleaved** (درهم‌تنیده) قرار دادیم؛ یعنی برای هر vertex، موقعیت، normal و/یا مختصات texture را در حافظه کنار هم گذاشتیم. حالا که کمی بیشتر دربارهٔ bufferها می‌دانیم، می‌توانیم رویکرد متفاوتی داشته باشیم.

کاری که می‌توانیم بکنیم این است که همهٔ داده‌های بردار را به‌جای درهم‌تنیده کردن، به ازای هر نوع attribute در تکه‌های بزرگ دسته‌بندی (batch) کنیم. به‌جای چیدمان درهم‌تنیدهٔ `123123123123` از رویکرد دسته‌ای `111122223333` استفاده می‌کنیم.

وقتی داده‌های vertex را از فایل بارگذاری می‌کنید، معمولاً یک آرایه از موقعیت‌ها، یک آرایه از normalها و/یا یک آرایه از مختصات texture دریافت می‌کنید. ممکن است ترکیب این آرایه‌ها در یک آرایهٔ بزرگ از داده‌های درهم‌تنیده کمی زحمت داشته باشد. در این صورت رویکرد دسته‌ای راه‌حل ساده‌تری است که به‌راحتی با `glBufferSubData` پیاده می‌شود:

```csharp
float[] positions = [ /* ... */ ];
float[] normals = [ /* ... */ ];
float[] tex = [ /* ... */ ];
// fill buffer
GL.BufferSubData(BufferTarget.ArrayBuffer, 0, positions.Length * sizeof(float), positions);
GL.BufferSubData(BufferTarget.ArrayBuffer, positions.Length * sizeof(float), normals.Length * sizeof(float), normals);
GL.BufferSubData(BufferTarget.ArrayBuffer, (positions.Length + normals.Length) * sizeof(float), tex.Length * sizeof(float), tex);
```

به این ترتیب می‌توانیم آرایه‌های attribute را به‌صورت کامل و مستقیم، بدون اینکه اول پردازششان کنیم، به buffer منتقل کنیم. می‌توانستیم آن‌ها را در یک آرایهٔ بزرگ ترکیب کنیم و buffer را بلافاصله با `glBufferData` پر کنیم، اما `glBufferSubData` برای کارهایی از این دست کاملاً مناسب است.

باید vertex attribute pointerها را هم به‌روز کنیم تا این تغییرات را منعکس کنند:

```csharp
GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 3 * sizeof(float), 0);
GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, 3 * sizeof(float), positions.Length * sizeof(float));
GL.VertexAttribPointer(
    2, 2, VertexAttribPointerType.Float, false, 2 * sizeof(float), (positions.Length + normals.Length) * sizeof(float));
```

توجه کنید که پارامتر `stride` برابر اندازهٔ vertex attribute است، چون بردار attribute بعدی بلافاصله بعد از ۳ (یا ۲) مؤلفهٔ آن قرار دارد.

این به ما یک رویکرد دیگر برای تنظیم و مشخص کردن vertex attributeها می‌دهد. استفاده از هر دو رویکرد شدنی است، و بیشتر یک روش منظم‌تر برای تنظیم vertex attributeهاست. با این حال، رویکرد درهم‌تنیده همچنان رویکرد توصیه‌شده است، چون در آن vertex attributeهای هر اجرای vertex shader در حافظه نزدیک هم چیده شده‌اند.

## کپی کردن bufferها (Copying buffers)

وقتی bufferهایتان با داده پر شدند، ممکن است بخواهید آن داده را با bufferهای دیگر به اشتراک بگذارید یا شاید محتوای buffer را در buffer دیگری کپی کنید. تابع `glCopyBufferSubData` به ما اجازه می‌دهد داده را با سهولت نسبی از یک buffer به buffer دیگر کپی کنیم. نمونهٔ تابع (prototype) به این صورت است:

```csharp
void GL.CopyBufferSubData(BufferTarget readTarget, BufferTarget writeTarget, IntPtr readOffset,
                          IntPtr writeOffset, int size);
```

پارامترهای `readtarget` و `writetarget` buffer targetهایی را می‌خواهند که می‌خواهیم از آن‌ها بخوانیم و در آن‌ها بنویسیم. مثلاً می‌توانیم با مشخص کردن این buffer targetها به‌عنوان target خواندن و نوشتن، از یک buffer از نوع `VERTEX_ARRAY_BUFFER` به یک buffer از نوع `VERTEX_ELEMENT_ARRAY_BUFFER` کپی کنیم. bufferهایی که در حال حاضر به آن targetها bind شده‌اند تحت تأثیر قرار می‌گیرند.

اما اگر بخواهیم از دو buffer متفاوت بخوانیم و در آن بنویسیم که هر دو vertex array buffer هستند چه؟ نمی‌توانیم هم‌زمان دو buffer را به یک buffer target bind کنیم. به همین دلیل، و فقط به همین دلیل، <bdi>OpenGL</bdi> دو buffer target دیگر به ما می‌دهد به نام `GL_COPY_READ_BUFFER` و `GL_COPY_WRITE_BUFFER`. سپس bufferهای دلخواهمان را به این buffer targetهای جدید bind می‌کنیم و آن targetها را به‌عنوان آرگومان‌های `readtarget` و `writetarget` تنظیم می‌کنیم.

سپس `glCopyBufferSubData` داده‌هایی به اندازهٔ `size` را از `readoffset` مشخص می‌خواند و در buffer ـِ `writetarget` در `writeoffset` می‌نویسد. مثالی از کپی محتوای دو vertex array buffer در زیر آمده است:

```csharp
GL.BindBuffer(BufferTarget.CopyReadBuffer, vbo1);
GL.BindBuffer(BufferTarget.CopyWriteBuffer, vbo2);
GL.CopyBufferSubData(BufferTarget.CopyReadBuffer, BufferTarget.CopyWriteBuffer, 0, 0, 8 * sizeof(float));
```

می‌توانستیم این کار را فقط با bind کردن buffer ـِ `writetarget` به یکی از انواع buffer target جدید هم انجام دهیم:

```csharp
float[] vertexData = [ /* ... */ ];
GL.BindBuffer(BufferTarget.ArrayBuffer, vbo1);
GL.BindBuffer(BufferTarget.CopyWriteBuffer, vbo2);
GL.CopyBufferSubData(BufferTarget.ArrayBuffer, BufferTarget.CopyWriteBuffer, 0, 0, 8 * sizeof(float));
```

با کمی دانش اضافه دربارهٔ نحوهٔ دستکاری bufferها، همین حالا می‌توانیم از آن‌ها به شیوه‌های جالب‌تری استفاده کنیم. هرچه در <bdi>OpenGL</bdi> جلوتر بروید، این روش‌های جدید buffer مفیدتر می‌شوند. در فصل [بعدی](https://learnopengl.com/Advanced-OpenGL/Advanced-GLSL) که دربارهٔ **uniform buffer objectها** صحبت می‌کنیم، از `glBufferSubData` استفادهٔ خوبی خواهیم کرد.

:::translator-note
**نمونهٔ C# این فصل:** متن اصلی برنامهٔ نمونه ندارد (فقط قطعه‌کد است)؛ برای اینکه سه تکنیک را بتوانید ببینید، `samples/26-advanced-data` را اضافه کردیم که ساختهٔ خود ماست و نه بخشی از متن اصلی: یک مثلث با داده‌های **دسته‌ای** (۹ float موقعیت و پشت‌سرش ۹ float رنگ، یعنی `111122223333`). کلید `1`: پر کردن با `GL.BufferData(..., IntPtr.Zero)` + دو `GL.BufferSubData`؛ کلید `2`: پر کردن با `GL.MapBuffer` + `Marshal.Copy` + `GL.UnmapBuffer`؛ کلید `3`: کپی بلوک رنگ از یک buffer کمکی با `GL.CopyBufferSubData` (`CopyReadBuffer` → `CopyWriteBuffer` با offset نوشتن غیرصفر). هر کلید رنگ‌های مثلث را عوض می‌کند (گرم، سرد، اصلی) تا اثر هر روش دیده شود. ماتریس‌ها و دوربین ندارد.

- **معادل‌های OpenTK** (در مستندات XML بستهٔ OpenTK.Graphics 4.9.4 بررسی شد): `GL.BufferSubData<T>(BufferTarget, IntPtr offset, int size, T[] data)`، `GL.MapBuffer(BufferTarget, BufferAccess) → IntPtr`، `GL.UnmapBuffer(BufferTarget) → bool`، `GL.CopyBufferSubData(BufferTarget, BufferTarget, IntPtr, IntPtr, int)`، `BufferTarget.CopyReadBuffer / CopyWriteBuffer`. `sizeof(positions)` در C++ (اندازهٔ آرایه به بایت) در C# برابر `positions.Length * sizeof(float)` است. `memcpy` ← `Marshal.Copy`.
- **نام‌های `VERTEX_ARRAY_BUFFER` و `VERTEX_ELEMENT_ARRAY_BUFFER`** در متن اصلی چنین‌اند و در واقع enumهای OpenGL نیستند؛ منظور `GL_ARRAY_BUFFER` و `GL_ELEMENT_ARRAY_BUFFER` است. متن را همان‌طور که هست ترجمه کردیم.
- `glMapBuffer` را در `MapBuffer` فقط‌نوشتنی (`WriteOnly`) صدا بزنید و پیش از `UnmapBuffer` از pointer خارج نشوید؛ اگر `UnmapBuffer` مقدار `false` برگرداند (مثلاً بعد از تغییر حالت صفحه‌نمایش یا از دست رفتن context) محتوای buffer باید دوباره بارگذاری شود.
- کد نمونه روی ماشین ما کامپایل یا اجرا نشده است.
:::

:::tabs
```csharp include=samples/26-advanced-data/MainWindow.xaml.cs title="26-advanced-data / MainWindow.xaml.cs"
```

```glsl include=samples/26-advanced-data/shaders/advanced_data.vs title="shaders/advanced_data.vs"
```

```glsl include=samples/26-advanced-data/shaders/advanced_data.fs title="shaders/advanced_data.fs"
```
:::
