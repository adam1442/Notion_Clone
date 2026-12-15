---
id: Model-Loading/Mesh
title: Mesh
titleFa: Mesh
---

با Assimp می‌توانیم مدل‌های مختلف زیادی را در برنامه بارگذاری کنیم، اما وقتی بارگذاری شدند، همه در ساختار داده‌های Assimp ذخیره می‌شوند. چیزی که در نهایت می‌خواهیم این است که آن داده‌ها را به فرمتی تبدیل کنیم که <bdi>OpenGL</bdi> می‌فهمد تا بتوانیم اشیا را رندر کنیم. از فصل قبل یاد گرفتیم که یک <bdi>mesh</bdi> یک موجودیت منفرد قابل‌رسم را نمایش می‌دهد، پس بیایید با تعریف یک کلاس mesh برای خودمان شروع کنیم.

بیایید کمی از آنچه تا اینجا یاد گرفته‌ایم را مرور کنیم تا فکر کنیم یک mesh حداقل باید چه داده‌هایی داشته باشد. یک mesh دست‌کم به مجموعه‌ای از vertexها نیاز دارد که هر vertex شامل یک بردار موقعیت، یک بردار normal و یک بردار texture coordinate باشد. یک mesh باید indexهایی برای رسم indexدار و داده‌های material را هم به شکل textureها (diffuse/specular map) داشته باشد.

حالا که حداقل نیازمندی‌های یک کلاس mesh را تعیین کردیم، می‌توانیم یک vertex را در <bdi>OpenGL</bdi> تعریف کنیم:

```csharp
[StructLayout(LayoutKind.Sequential)]
public struct Vertex
{
    public Vector3 Position;
    public Vector3 Normal;
    public Vector2 TexCoords;
}
```

هر یک از vertex attributeهای موردنیاز را در یک struct به نام `Vertex` ذخیره می‌کنیم. در کنار struct مربوط به `Vertex`، می‌خواهیم داده‌های texture را هم در یک struct به نام `Texture` سازمان‌دهی کنیم:

```csharp
public struct Texture
{
    public int Id;
    public string Type;
}
```

id مربوط به texture و نوع آن را ذخیره می‌کنیم؛ مثلاً diffuse یا specular بودن texture.

با دانستن نمایش واقعی یک vertex و یک texture می‌توانیم شروع به تعریف ساختار کلاس mesh کنیم:

```csharp
// outline of the class: the member bodies follow below
public sealed class Mesh : IDisposable
{
    // mesh data
    public Vertex[] Vertices { get; }
    public uint[] Indices { get; }
    public List<Texture> Textures { get; }

    public Mesh(Vertex[] vertices, uint[] indices, List<Texture> textures);
    public void Draw(Shader shader);

    // render data
    private int _vao, _vbo, _ebo;

    private void SetupMesh();
}
```

همان‌طور که می‌بینید، کلاس چندان پیچیده نیست. در constructor همهٔ داده‌های لازم را به mesh می‌دهیم، bufferها را در تابع `SetupMesh` مقداردهی اولیه می‌کنیم و در نهایت mesh را از طریق تابع `Draw` رسم می‌کنیم. توجه کنید که یک shader به تابع `Draw` می‌دهیم؛ با دادن shader به mesh می‌توانیم پیش از رسم چند uniform تنظیم کنیم (مثل وصل کردن samplerها به texture unitها).

محتوای تابع constructor کاملاً سرراست است. فقط متغیرهای public کلاس را با متغیرهای آرگومان متناظر constructor مقداردهی می‌کنیم. همچنین تابع `SetupMesh` را در constructor صدا می‌زنیم:

```csharp
public Mesh(Vertex[] vertices, uint[] indices, List<Texture> textures)
{
    Vertices = vertices;
    Indices = indices;
    Textures = textures;

    SetupMesh();
}
```

اینجا هیچ چیز خاصی در جریان نیست. حالا مستقیم سراغ تابع `SetupMesh` برویم.

## مقداردهی اولیه (Initialization)

به لطف constructor اکنون فهرست‌های بزرگی از داده‌های mesh داریم که می‌توانیم برای رندر استفاده کنیم. باید bufferهای مناسب را راه‌اندازی کنیم و layout مربوط به vertex shader را از طریق vertex attribute pointerها مشخص کنیم. تا اینجا نباید با این مفاهیم مشکلی داشته باشید، اما این بار با معرفی داده‌های vertex در structها کمی آن را جذاب‌تر کرده‌ایم:

```csharp
private void SetupMesh()
{
    _vao = GL.GenVertexArray();
    _vbo = GL.GenBuffer();
    _ebo = GL.GenBuffer();

    GL.BindVertexArray(_vao);
    GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);

    int stride = Unsafe.SizeOf<Vertex>(); // 32 bytes
    GL.BufferData(BufferTarget.ArrayBuffer, Vertices.Length * stride, Vertices, BufferUsageHint.StaticDraw);

    GL.BindBuffer(BufferTarget.ElementArrayBuffer, _ebo);
    GL.BufferData(BufferTarget.ElementArrayBuffer, Indices.Length * sizeof(uint), Indices, BufferUsageHint.StaticDraw);

    // vertex positions
    GL.EnableVertexAttribArray(0);
    GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, stride, 0);
    // vertex normals
    GL.EnableVertexAttribArray(1);
    GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, stride, (int)Marshal.OffsetOf<Vertex>(nameof(Vertex.Normal)));
    // vertex texture coords
    GL.EnableVertexAttribArray(2);
    GL.VertexAttribPointer(2, 2, VertexAttribPointerType.Float, false, stride, (int)Marshal.OffsetOf<Vertex>(nameof(Vertex.TexCoords)));

    GL.BindVertexArray(0);
}
```

این کد خیلی با آنچه انتظار دارید فرق ندارد، اما با کمک struct مربوط به `Vertex` چند ترفند کوچک به کار رفته است.

structها در C++ ویژگی عالی‌ای دارند: چیدمان حافظه‌شان ترتیبی (sequential) است. یعنی اگر یک struct را به‌صورت آرایه‌ای از داده نمایش بدهیم، فقط متغیرهای struct را به ترتیب پشت سر هم دارد که مستقیماً به یک آرایهٔ float (در واقع byte) تبدیل می‌شود، همان چیزی که برای array buffer می‌خواهیم. برای مثال، اگر یک struct مقداردهی‌شدهٔ `Vertex` داشته باشیم، چیدمان حافظه‌اش برابر خواهد بود با:

```csharp
Vertex vertex;
vertex.Position  = new Vector3(0.2f, 0.4f, 0.6f);
vertex.Normal    = new Vector3(0.0f, 1.0f, 0.0f);
vertex.TexCoords = new Vector2(1.0f, 0.0f);
// = [0.2f, 0.4f, 0.6f, 0.0f, 1.0f, 0.0f, 1.0f, 0.0f];
```

به لطف این ویژگی مفید، می‌توانیم یک اشاره‌گر به فهرست بزرگی از structهای `Vertex` را مستقیماً به‌عنوان داده‌های buffer بدهیم و آن‌ها کاملاً به چیزی تبدیل می‌شوند که `glBufferData` به‌عنوان آرگومانش انتظار دارد:

```csharp
GL.BufferData(BufferTarget.ArrayBuffer, Vertices.Length * Unsafe.SizeOf<Vertex>(), Vertices, BufferUsageHint.StaticDraw);
```

طبیعتاً عملگر `sizeof` را هم می‌توان روی struct به کار برد تا اندازهٔ مناسب به بایت به دست آید. این مقدار باید `32` بایت باشد (`8` عدد float، هر کدام `4` بایت).

کاربرد عالی دیگر structها یک دستور پیش‌پردازنده به نام `offsetof(s,m)` است که struct را به‌عنوان آرگومان اول و نام یکی از متغیرهای struct را به‌عنوان آرگومان دوم می‌گیرد. این ماکرو آفست بایتیِ آن متغیر را از ابتدای struct برمی‌گرداند. این برای تعریف پارامتر offset تابع `glVertexAttribPointer` عالی است:

```csharp
GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, Unsafe.SizeOf<Vertex>(), (int)Marshal.OffsetOf<Vertex>(nameof(Vertex.Normal)));
```

اکنون offset با ماکروی `offsetof` تعریف می‌شود که در این مورد آفست بایتیِ بردار normal را برابر آفست بایتیِ attribute مربوط به normal در struct قرار می‌دهد، یعنی `3` عدد float و در نتیجه `12` بایت.

:::translator-note
در C# ماکروی `offsetof` و `sizeof` به‌شکل C++ وجود ندارد. معادل‌های ما: `Unsafe.SizeOf<Vertex>()` (از `System.Runtime.CompilerServices`) برای اندازهٔ struct و `Marshal.OffsetOf<Vertex>(nameof(Vertex.Normal))` (از `System.Runtime.InteropServices`) برای آفست یک عضو که یک `IntPtr` برمی‌گرداند و آن را به `int` تبدیل می‌کنیم. ضمناً چیدمان ترتیبی را در C# با `[StructLayout(LayoutKind.Sequential)]` صریح کرده‌ایم، و چون `Vector3` و `Vector2` در OpenTK فقط floatهای پشت‌سرهم هستند، اندازهٔ `Vertex` همان ۳۲ بایت می‌شود. به‌جای `vector` از آرایه (`Vertex[]`، `uint[]`) استفاده کرده‌ایم، چون `GL.BufferData` در OpenTK مستقیماً آرایهٔ struct می‌پذیرد.
:::

استفاده از struct به این شکل نه‌تنها کد خواناتری به ما می‌دهد، بلکه امکان گسترش آسان ساختار را هم فراهم می‌کند. اگر vertex attribute دیگری بخواهیم، کافی است آن را به struct اضافه کنیم و به لطف طبیعت انعطاف‌پذیرش، کد رندر خراب نمی‌شود.

## رندر (Rendering)

آخرین تابعی که باید برای تکمیل کلاس `Mesh` تعریف کنیم، تابع `Draw` آن است. پیش از رندر mesh، ابتدا می‌خواهیم textureهای مناسب را قبل از صدا زدن `glDrawElements` bind کنیم. اما این کار تا حدی دشوار است، چون از ابتدا نمی‌دانیم mesh چند texture دارد (اصلاً دارد یا نه) و آن‌ها چه نوعی هستند. پس چطور texture unitها و samplerها را در shaderها تنظیم کنیم؟

برای حل مسئله یک قرارداد نام‌گذاری مشخص را فرض می‌کنیم: هر diffuse texture با نام `texture_diffuseN` و هر specular texture با نام `texture_specularN` نام‌گذاری می‌شود، که در آن `N` هر عددی از `1` تا حداکثر تعداد sampler مجاز texture است. فرض کنید برای یک mesh خاص ۳ diffuse texture و ۲ specular texture داریم؛ در این صورت samplerهای texture آن باید این نام‌ها را داشته باشند:

```glsl
uniform sampler2D texture_diffuse1;
uniform sampler2D texture_diffuse2;
uniform sampler2D texture_diffuse3;
uniform sampler2D texture_specular1;
uniform sampler2D texture_specular2;
```

با این قرارداد می‌توانیم هر تعداد texture sampler که بخواهیم در shaderها تعریف کنیم (تا سقف حداکثر <bdi>OpenGL</bdi>) و اگر mesh واقعاً (این‌همه) texture داشته باشد، می‌دانیم نام آن‌ها چه خواهد بود. با این قرارداد می‌توانیم هر تعداد texture را روی یک mesh واحد پردازش کنیم و توسعه‌دهندهٔ shader آزاد است با تعریف samplerهای مناسب از هر تعداد که می‌خواهد استفاده کند.

:::note
برای مسائلی مثل این راه‌حل‌های زیادی وجود دارد و اگر این راه‌حل خاص را دوست ندارید، به عهدهٔ خودتان است که خلاق باشید و رویکرد خودتان را پیدا کنید.
:::

کد رسم حاصل به این شکل درمی‌آید:

```csharp
public void Draw(Shader shader)
{
    int diffuseNr = 1;
    int specularNr = 1;
    for (int i = 0; i < Textures.Count; i++)
    {
        GL.ActiveTexture(TextureUnit.Texture0 + i); // activate proper texture unit before binding
        // retrieve texture number (the N in diffuse_textureN)
        string number = string.Empty;
        string name = Textures[i].Type;
        if (name == "texture_diffuse")
            number = (diffuseNr++).ToString();
        else if (name == "texture_specular")
            number = (specularNr++).ToString();

        shader.SetInt("material." + name + number, i);
        GL.BindTexture(TextureTarget.Texture2D, Textures[i].Id);
    }
    GL.ActiveTexture(TextureUnit.Texture0);

    // draw mesh
    GL.BindVertexArray(_vao);
    GL.DrawElements(PrimitiveType.Triangles, Indices.Length, DrawElementsType.UnsignedInt, 0);
    GL.BindVertexArray(0);
}
```

ابتدا مؤلفهٔ N را برای هر نوع texture محاسبه می‌کنیم و آن را به رشتهٔ نوع texture می‌چسبانیم تا نام مناسب uniform به دست آید. سپس sampler مناسب را پیدا می‌کنیم، مقدار location آن را طوری می‌دهیم که با texture unit فعال فعلی متناظر باشد و texture را bind می‌کنیم. این همان دلیلی است که ما در تابع `Draw` به shader نیاز داریم.

همچنین `"material."` را به نام uniform حاصل اضافه کرده‌ایم، چون معمولاً textureها را در یک struct مربوط به material ذخیره می‌کنیم (این ممکن است در هر پیاده‌سازی فرق کند).

:::note
توجه کنید که شمارنده‌های diffuse و specular را در لحظهٔ تبدیل به `string` افزایش می‌دهیم. در C++ فراخوانی افزایش `variable++` متغیر را همان‌طور که هست برمی‌گرداند و **سپس** متغیر را افزایش می‌دهد، در حالی که `++variable` ابتدا متغیر را افزایش می‌دهد و **بعد** آن را برمی‌گرداند. در مورد ما، مقداری که به `std::string` داده می‌شود همان مقدار اصلی شمارنده است. بعد از آن مقدار برای دور بعدی افزایش می‌یابد.
:::

کد منبع کامل کلاس `Mesh` را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=includes/learnopengl/mesh.h) پیدا کنید.

کلاس `Mesh` که همین حالا تعریف کردیم، انتزاعی (abstraction) از بسیاری از موضوعاتی است که در فصل‌های ابتدایی بحث کردیم. در فصل [بعدی](https://learnopengl.com/Model-Loading/Model) مدلی می‌سازیم که به‌عنوان ظرفی برای چند شیء mesh عمل می‌کند و رابط بارگذاری Assimp را پیاده‌سازی می‌کند.

:::translator-note
**قرارداد `material.`:** در C# هم مثل متن اصلی، `Mesh.Draw` نام uniform را `"material." + name + number` می‌سازد. بنابراین samplerها باید داخل یک struct به نام `material` در fragment shader باشند (در نمونهٔ `19-model-loading`: `struct Material { sampler2D texture_diffuse1; }; uniform Material material;`). اگر در shader چنین uniformی وجود نداشته باشد، `GL.GetUniformLocation` مقدار `-1` برمی‌گرداند و `GL.Uniform1` با location برابر `-1` بی‌صدا نادیده گرفته می‌شود؛ پس نبود sampler خطا نمی‌دهد. همچنین `Texture` در نسخهٔ نهایی نمونه فیلد سومی به نام `Path` دارد که در فصل بعد معرفی می‌شود. کلاس `Mesh` را هم `IDisposable` کرده‌ایم تا VAO/VBO/EBO را آزاد کند (در C++ این کار در destructor نبود). چون هیچ‌کدام از نمونه‌ها روی ماشین ما کامپایل/اجرا نشده‌اند (SDK دات‌نت در دسترس نبود)، آن را روی ویندوز با .NET 11 بسازید.
:::

:::tabs
```csharp include=samples/19-model-loading/Mesh.cs title="19-model-loading / Mesh.cs"
```
:::
