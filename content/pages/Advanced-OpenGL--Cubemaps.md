---
id: Advanced-OpenGL/Cubemaps
title: Cubemaps
titleFa: کیوب‌مپ‌ها (Cubemaps)
---

مدتی است از textureهای دوبعدی استفاده می‌کنیم، اما انواع دیگری از texture هم هست که هنوز بررسی نکرده‌ایم، و در این فصل دربارهٔ نوعی texture صحبت می‌کنیم که ترکیبی از چند texture است که در یکی نگاشت شده‌اند: یک **cube map**.

یک cubemap یک texture است که ۶ texture دوبعدی مجزا دارد که هر کدام یک ضلع یک مکعب را می‌سازند: یک مکعب بافت‌دار (textured). ممکن است از خودتان بپرسید فایدهٔ چنین مکعبی چیست؟ چرا باید زحمت ترکیب ۶ texture مجزا در یک موجودیت واحد را کشید، به‌جای اینکه فقط از ۶ texture مجزا استفاده کنیم؟ خب، cube mapها ویژگی مفیدی دارند: می‌توان با یک بردار جهت از آن‌ها index/sample گرفت. تصور کنید یک مکعب ۱×۱×۱ واحدی داریم که مبدأ یک بردار جهت در مرکز آن قرار دارد. sample گرفتن یک مقدار texture از cube map با یک بردار جهت نارنجی چیزی شبیه این است:

![index/sample گرفتن از یک cubemap در OpenGL](assets/advanced-opengl/cubemaps_sampling.png)

:::note
اندازهٔ (magnitude) بردار جهت مهم نیست. تا وقتی یک جهت داده شود، <bdi>OpenGL</bdi> texelهای متناظری را که جهت (در نهایت) به آن‌ها برخورد می‌کند پیدا می‌کند و مقدار texture را که درست sample شده برمی‌گرداند.
:::

اگر تصور کنیم شکل مکعبی داریم که چنین cubemapی به آن وصل شده است، این بردار جهت شبیه موقعیت محلی (local) و (interpolate شدهٔ) vertexهای مکعب خواهد بود. به این ترتیب، تا وقتی مکعب در مبدأ مرکزیت داشته باشد، می‌توانیم با خود بردارهای موقعیت مکعب از cubemap sample بگیریم. پس هنگام sample گرفتن از یک cubemap همهٔ موقعیت‌های vertex مکعب را مختصات texture آن در نظر می‌گیریم. نتیجه یک مختصات texture است که به texture مناسبِ هر **وجه** (face) مجزای cubemap دسترسی پیدا می‌کند.

## ساختن یک cubemap (Creating a cubemap)

یک cubemap هم مثل هر texture دیگری یک texture است، پس برای ساختنش یک texture می‌سازیم و پیش از هر عملیات دیگر روی texture آن را به target مناسب bind می‌کنیم. این بار به `GL_TEXTURE_CUBE_MAP`:

```csharp
int textureID = GL.GenTexture();
GL.BindTexture(TextureTarget.TextureCubeMap, textureID);
```

چون یک cubemap شامل ۶ texture است، برای هر وجه یکی، باید `glTexImage2D` را شش بار با پارامترهایی مشابه فصل‌های قبل صدا بزنیم. اما این بار باید پارامتر *target* مربوط به texture را طوری تنظیم کنیم که با یک وجه مشخص از cubemap بخواند و به <bdi>OpenGL</bdi> بگوید برای کدام طرف cubemap texture می‌سازیم. یعنی باید `glTexImage2D` را یک بار برای هر وجه cubemap صدا بزنیم.

چون ۶ وجه داریم، <bdi>OpenGL</bdi> ۶ texture target ویژه در اختیارمان می‌گذارد تا یک وجه cubemap را هدف بگیریم:

| Texture target | جهت (Orientation) |
|---|---|
| GL_TEXTURE_CUBE_MAP_POSITIVE_X | راست (Right) |
| GL_TEXTURE_CUBE_MAP_NEGATIVE_X | چپ (Left) |
| GL_TEXTURE_CUBE_MAP_POSITIVE_Y | بالا (Top) |
| GL_TEXTURE_CUBE_MAP_NEGATIVE_Y | پایین (Bottom) |
| GL_TEXTURE_CUBE_MAP_POSITIVE_Z | پشت (Back) |
| GL_TEXTURE_CUBE_MAP_NEGATIVE_Z | جلو (Front) |

مثل بسیاری از enumهای <bdi>OpenGL</bdi>، مقدار `int` پشت صحنهٔ آن‌ها به‌صورت خطی افزایش می‌یابد، پس اگر آرایه یا vector‌ای از مسیرهای texture داشته باشیم می‌توانیم با شروع از `GL_TEXTURE_CUBE_MAP_POSITIVE_X` و اضافه کردن ۱ به enum در هر تکرار، روی آن‌ها حلقه بزنیم و در عمل همهٔ texture targetها را بپیماییم:

```csharp
for (int i = 0; i < texturesFaces.Count; i++)
{
    using FileStream stream = File.OpenRead(texturesFaces[i]);
    ImageResult image = ImageResult.FromStream(stream, ColorComponents.RedGreenBlue);
    GL.TexImage2D(
        TextureTarget.TextureCubeMapPositiveX + i,
        0, PixelInternalFormat.Rgb, image.Width, image.Height, 0, PixelFormat.Rgb, PixelType.UnsignedByte, image.Data
    );
}
```

اینجا یک `vector` به نام `textures_faces` داریم که مسیر همهٔ textureهای لازم برای cubemap را به همان ترتیبی که در جدول آمد نگه می‌دارد. این کد برای هر وجه از cubemap فعلاً bind شده یک texture می‌سازد.

چون cubemap مثل هر texture دیگری یک texture است، روش‌های wrapping و filtering آن را هم مشخص می‌کنیم:

```csharp
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapR, (int)TextureWrapMode.ClampToEdge);
```

از `GL_TEXTURE_WRAP_R` نترسید؛ این فقط روش wrapping را برای مختصات `R` texture تنظیم می‌کند که متناظر با بُعد سوم texture است (مثل `z` برای موقعیت‌ها). روش wrapping را روی `GL_CLAMP_TO_EDGE` می‌گذاریم، چون مختصات texture که دقیقاً بین دو وجه قرار دارند ممکن است (به‌دلیل بعضی محدودیت‌های سخت‌افزاری) دقیقاً به یک وجه برخورد نکنند، پس با `GL_CLAMP_TO_EDGE` هر گاه بین وجه‌ها sample بگیریم <bdi>OpenGL</bdi> همیشه مقادیر لبهٔ آن‌ها را برمی‌گرداند.

سپس، پیش از رسم اشیایی که از cubemap استفاده می‌کنند، texture unit متناظر را فعال می‌کنیم و cubemap را پیش از رندر bind می‌کنیم؛ تفاوت چندانی با textureهای دوبعدی معمولی ندارد.

داخل fragment shader هم باید از یک sampler متفاوت از نوع `samplerCube` استفاده کنیم که با تابع `texture` از آن sample می‌گیریم، اما این بار با یک بردار جهت `vec3` به‌جای `vec2`. نمونه‌ای از یک fragment shader که از cubemap استفاده می‌کند این‌طور است:

```glsl
in vec3 textureDir; // direction vector representing a 3D texture coordinate
uniform samplerCube cubemap; // cubemap texture sampler

void main()
{             
    FragColor = texture(cubemap, textureDir);
}
```

همهٔ این‌ها خوب است، اما به چه دردی می‌خورد؟ اتفاقاً چند تکنیک جالب هست که با cubemap خیلی راحت‌تر پیاده می‌شوند. یکی از آن تکنیک‌ها ساختن یک **skybox** است.

## Skybox

یک skybox یک مکعب (بزرگ) است که کل صحنه را در بر می‌گیرد و ۶ تصویر از یک محیط اطراف دارد و به بازیکن این توهم را می‌دهد که محیطی که در آن است در واقع خیلی بزرگ‌تر از چیزی است که هست. بعضی نمونه‌های skybox در بازی‌های ویدیویی تصویرهایی از کوه‌ها، ابرها یا آسمان پرستارهٔ شب هستند. نمونه‌ای از یک skybox با تصاویر آسمان پرستارهٔ شب را در تصویر زیر از سومین بازی Elder Scrolls می‌بینید:

![تصویر Morrowind با یک skybox](assets/advanced-opengl/cubemaps_morrowind.jpg)

احتمالاً تا حالا حدس زده‌اید که skyboxهایی از این دست کاملاً با cubemap جور هستند: مکعبی داریم که ۶ وجه دارد و برای هر وجه باید texture بخورد. در تصویر قبل، آن‌ها از چند تصویر آسمان شب استفاده کرده‌اند تا این توهم را بسازند که بازیکن در یک جهان بزرگ است، در حالی که در واقع داخل یک جعبهٔ کوچک است.

معمولاً منابع آنلاین کافی هست که بتوانید چنین skyboxهایی پیدا کنید. این تصاویر skybox معمولاً الگوی زیر را دارند:

![تصویر یک skybox برای یک cubemap در OpenGL](assets/advanced-opengl/cubemaps_skybox.png)

اگر آن ۶ ضلع را به شکل مکعب تا کنید، مکعب کاملاً بافت‌داری به دست می‌آورید که یک منظرهٔ وسیع را شبیه‌سازی می‌کند. بعضی منابع skybox را با چنین قالبی ارائه می‌دهند که در آن صورت باید ۶ تصویر وجه را دستی استخراج کنید، اما در بیشتر موارد به‌صورت ۶ تصویر texture مجزا ارائه می‌شوند.

همین skybox (باکیفیت) را برای صحنهٔ خودمان به کار می‌بریم و می‌توانید آن را از [اینجا](https://learnopengl.com/img/textures/skybox.zip) دانلود کنید.

### بارگذاری یک skybox (Loading a skybox)

چون یک skybox فقط یک cubemap است، بارگذاری آن چندان با چیزی که ابتدای این فصل دیدیم تفاوت ندارد. برای بارگذاری skybox از تابع زیر استفاده می‌کنیم که یک `vector` از ۶ مسیر texture می‌گیرد:

```csharp
static int LoadCubemap(IReadOnlyList<string> faces)
{
    int textureID = GL.GenTexture();
    GL.BindTexture(TextureTarget.TextureCubeMap, textureID);

    for (int i = 0; i < faces.Count; i++)
    {
        try
        {
            using FileStream stream = File.OpenRead(faces[i]);
            ImageResult image = ImageResult.FromStream(stream, ColorComponents.RedGreenBlue);
            GL.TexImage2D(TextureTarget.TextureCubeMapPositiveX + i,
                          0, PixelInternalFormat.Rgb, image.Width, image.Height, 0, PixelFormat.Rgb, PixelType.UnsignedByte, image.Data
            );
        }
        catch (Exception e) when (e is IOException or InvalidOperationException)
        {
            Debug.WriteLine($"Cubemap tex failed to load at path: {faces[i]}");
        }
    }
    GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
    GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
    GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
    GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
    GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapR, (int)TextureWrapMode.ClampToEdge);

    return textureID;
}
```

خود تابع نباید خیلی غافلگیرکننده باشد. در اصل همان کد cubemapی است که در بخش قبل دیدیم، اما در یک تابع قابل‌مدیریت ترکیب شده است.

حالا، پیش از صدا زدن این تابع، مسیر textureهای مناسب را به همان ترتیبی که enumهای cubemap مشخص کرده‌اند در یک vector بارگذاری می‌کنیم:

```csharp
List<string> faces =
[
    "right.jpg",
    "left.jpg",
    "top.jpg",
    "bottom.jpg",
    "front.jpg",
    "back.jpg",
];
int cubemapTexture = LoadCubemap(faces);
```

skybox را به‌صورت یک cubemap با `cubemapTexture` به‌عنوان id آن بارگذاری کردیم. حالا بالاخره می‌توانیم آن را به یک مکعب bind کنیم تا جای آن رنگ clear بی‌مزه‌ای را بگیرد که این همه مدت استفاده می‌کردیم.

### نمایش یک skybox (Displaying a skybox)

چون یک skybox روی یک مکعب رسم می‌شود، مثل هر شیء سه‌بعدی دیگر به یک VAO و VBO دیگر و مجموعهٔ تازه‌ای از vertexها نیاز داریم. داده‌های vertex آن را می‌توانید از [اینجا](https://learnopengl.com/code_viewer.php?code=advanced/cubemaps_skybox_data) بگیرید.

cubemapی که برای texture دادن به یک مکعب سه‌بعدی استفاده می‌شود را می‌توان با موقعیت‌های محلی مکعب به‌عنوان مختصات texture sample گرفت. وقتی مکعب در مبدأ `(0,0,0)` مرکزیت دارد، هر یک از بردارهای موقعیت آن همزمان یک بردار جهت از مبدأ هم هست. این بردار جهت دقیقاً چیزی است که برای گرفتن مقدار texture متناظر در آن موقعیت مشخص مکعب لازم داریم. به همین دلیل فقط باید بردارهای موقعیت را بدهیم و به مختصات texture نیازی نداریم.

برای رندر کردن skybox به مجموعهٔ جدیدی از shaderها نیاز داریم که چندان پیچیده نیستند. چون فقط یک vertex attribute داریم، vertex shader بسیار ساده است:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;

out vec3 TexCoords;

uniform mat4 projection;
uniform mat4 view;

void main()
{
    TexCoords = aPos;
    gl_Position = projection * view * vec4(aPos, 1.0);
}
```

بخش جالب این vertex shader این است که بردار موقعیت محلیِ ورودی را به‌عنوان مختصات texture خروجی قرار می‌دهیم تا (به‌صورت interpolate شده) در fragment shader به کار رود. fragment shader سپس این‌ها را به‌عنوان ورودی می‌گیرد تا از یک `samplerCube` sample بگیرد:

```glsl
#version 330 core
out vec4 FragColor;

in vec3 TexCoords;

uniform samplerCube skybox;

void main()
{    
    FragColor = texture(skybox, TexCoords);
}
```

fragment shader نسبتاً سرراست است. بردار موقعیت interpolate شدهٔ vertex attribute را به‌عنوان بردار جهت texture می‌گیریم و با آن مقادیر texture را از cubemap sample می‌کنیم.

حالا که یک cubemap texture داریم رندر کردن skybox آسان است؛ فقط cubemap texture را bind می‌کنیم و sampler مربوط به `skybox` به‌صورت خودکار با cubemap مربوط به skybox پر می‌شود. برای رسم skybox آن را به‌عنوان اولین شیء صحنه رسم می‌کنیم و depth writing را غیرفعال می‌کنیم. به این ترتیب skybox همیشه پشت همهٔ اشیای دیگر رسم می‌شود، چون مکعب واحد به احتمال زیاد از بقیهٔ صحنه کوچک‌تر است.

```csharp
GL.DepthMask(false);
skyboxShader.Use();
// ... set view and projection matrix
GL.BindVertexArray(skyboxVAO);
GL.BindTexture(TextureTarget.TextureCubeMap, cubemapTexture);
GL.DrawArrays(PrimitiveType.Triangles, 0, 36);
GL.DepthMask(true);
// ... draw rest of the scene
```

اگر این را اجرا کنید اما به مشکل برمی‌خورید. می‌خواهیم skybox حول بازیکن مرکزیت داشته باشد، تا مهم نباشد بازیکن چقدر حرکت کند، skybox نزدیک‌تر نشود و این تصور ساخته شود که محیط اطراف فوق‌العاده بزرگ است. اما ماتریس view فعلی همهٔ موقعیت‌های skybox را با چرخاندن، scale کردن و جابه‌جا کردن تبدیل می‌کند، پس اگر بازیکن حرکت کند، cubemap هم حرکت می‌کند! می‌خواهیم بخش translation را از ماتریس view حذف کنیم تا فقط rotation روی بردارهای موقعیت skybox اثر بگذارد.

شاید از فصل [basic lighting](https://learnopengl.com/Lighting/Basic-Lighting) به یاد داشته باشید که می‌توانیم با گرفتن ماتریس ۳×۳ بالا-چپ از ماتریس ۴×۴ بخش translation را از ماتریس‌های تبدیل حذف کنیم. این کار را با تبدیل ماتریس view به یک ماتریس ۳×۳ (حذف translation) و تبدیل دوباره آن به ماتریس ۴×۴ انجام می‌دهیم:

```csharp
Matrix4 view = new Matrix4(new Matrix3(camera.GetViewMatrix()));
```

این کار هر نوع translation را حذف می‌کند اما همهٔ تبدیل‌های rotation را نگه می‌دارد تا کاربر همچنان بتواند اطراف صحنه را نگاه کند.

نتیجه صحنه‌ای است که به‌خاطر skybox ما فوراً عظیم به نظر می‌رسد. اگر دور container ساده پرواز کنید بلافاصله حس مقیاس پیدا می‌کنید که واقع‌گرایی صحنه را به‌طرز چشمگیری بالا می‌برد. نتیجه چیزی شبیه این است:

![تصویر یک skybox در یک صحنهٔ OpenGL](assets/advanced-opengl/cubemaps_skybox_result.png)

سعی کنید با skyboxهای مختلف آزمایش کنید و ببینید چطور می‌توانند تأثیر عظیمی بر ظاهر و حس صحنه‌تان بگذارند.

### یک بهینه‌سازی (An optimization)

در حال حاضر skybox را پیش از رندر همهٔ اشیای دیگر صحنه رندر کرده‌ایم. این خوب کار می‌کند، اما چندان کارآمد نیست. اگر skybox را اول رندر کنیم، fragment shader را برای هر پیکسل صفحه اجرا می‌کنیم، با اینکه در نهایت فقط بخش کوچکی از skybox دیده می‌شود؛ fragmentهایی که می‌شد به‌راحتی با **early depth testing** دور ریخته شوند و پهنای باند ارزشمندی را صرفه‌جویی کنند.

پس برای اینکه کمی بهبود کارایی بگیریم، skybox را آخر از همه رندر می‌کنیم. به این ترتیب depth buffer کاملاً با همهٔ مقادیر depth صحنه پر شده است و فقط باید fragmentهای skybox را هر جا early depth test پاس شد رندر کنیم، که تعداد فراخوانی‌های fragment shader را به‌شدت کم می‌کند. مشکل اینجاست که skybox به احتمال زیاد روی همهٔ اشیای دیگر رندر می‌شود، چون فقط یک مکعب ۱×۱×۱ است و بیشتر depth testها را پاس می‌کند. رندر کردنش بدون depth testing هم راه‌حل نیست، چون در آن صورت چون آخر از همه رندر می‌شود، باز هم همهٔ اشیای دیگر صحنه را بازنویسی می‌کند. باید depth buffer را فریب بدهیم تا باور کند skybox بیشینهٔ مقدار depth یعنی `1.0` را دارد، تا هر جا شیء دیگری جلوی آن باشد depth test را رد کند.

در فصل [coordinate systems](https://learnopengl.com/Getting-started/Coordinate-Systems) گفتیم که *perspective division* بعد از اجرای vertex shader انجام می‌شود و مختصات `xyz` مربوط به `gl_Position` را بر مؤلفهٔ `w` آن تقسیم می‌کند. همچنین از فصل [depth testing](https://learnopengl.com/Advanced-OpenGL/Depth-testing) می‌دانیم که مؤلفهٔ `z` حاصل این تقسیم برابر مقدار depth آن vertex است. با استفاده از این اطلاعات می‌توانیم مؤلفهٔ `z` موقعیت خروجی را برابر مؤلفهٔ `w` آن قرار دهیم، که نتیجه‌اش مؤلفهٔ `z` ای است که همیشه برابر `1.0` است، چون هنگام اعمال perspective division مؤلفهٔ `z` آن به `w` / `w` = `1.0` تبدیل می‌شود:

```glsl
void main()
{
    TexCoords = aPos;
    vec4 pos = projection * view * vec4(aPos, 1.0);
    gl_Position = pos.xyww;
}
```

*normalized device coordinates* حاصل همیشه مقدار `z` برابر `1.0` خواهند داشت: بیشینهٔ مقدار depth. در نتیجه skybox فقط هر جا که شیئی دیده نمی‌شود رندر می‌شود (فقط آن‌وقت depth test را پاس می‌کند، بقیه جاها همه‌چیز جلوی skybox است).

باید تابع depth را کمی تغییر دهیم و به‌جای مقدار پیش‌فرض `GL_LESS` آن را روی `GL_LEQUAL` بگذاریم. depth buffer برای skybox با مقادیر `1.0` پر می‌شود، پس باید مطمئن شویم skybox در depth testها با مقادیر *کمتر یا مساوی* مقدار depth buffer پاس می‌شود، نه فقط *کمتر*.

نسخهٔ بهینه‌ترِ کد منبع را می‌توانید از [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/6.1.cubemaps_skybox/cubemaps_skybox.cpp) ببینید.

## نگاشت محیط (Environment mapping)

حالا کل محیط اطراف را در یک شیء texture واحد نگاشت کرده‌ایم و می‌توانیم از این اطلاعات برای چیزی بیش از یک skybox استفاده کنیم. با استفاده از cubemap یک محیط می‌توانیم به اشیا ویژگی‌های بازتابی (reflective) یا شکستی (refractive) بدهیم. تکنیک‌هایی که از یک cubemap محیط به این شکل استفاده می‌کنند **environment mapping** نام دارند و دو مورد از محبوب‌ترین آن‌ها **reflection** و **refraction** هستند.

### بازتاب (Reflection)

Reflection ویژگی‌ای است که یک شیء (یا بخشی از یک شیء) محیط اطراف خود را **بازتاب** می‌دهد، یعنی مثلاً رنگ‌های شیء بسته به زاویهٔ بیننده کم‌وبیش با محیطش یکسان است. مثلاً یک آینه شیء بازتابنده است: بسته به زاویهٔ بیننده محیط اطرافش را بازتاب می‌دهد.

مبانی reflection چندان سخت نیست. تصویر زیر نشان می‌دهد چطور می‌توانیم یک **بردار بازتاب** (reflection vector) حساب کنیم و از آن بردار برای sample گرفتن از cubemap استفاده کنیم:

![تصویر نحوهٔ محاسبهٔ بازتاب](assets/advanced-opengl/cubemaps_reflection_theory.png)

یک بردار بازتاب $\color{green}{\bar{R}}$ را حول بردار normal شیء $\color{red}{\bar{N}}$ بر اساس بردار جهت دید $\color{gray}{\bar{I}}$ حساب می‌کنیم. می‌توانیم این بردار بازتاب را با تابع داخلی `reflect` در GLSL محاسبه کنیم. بردار حاصل $\color{green}{\bar{R}}$ سپس به‌عنوان بردار جهت برای index/sample گرفتن از cubemap به کار می‌رود و یک مقدار رنگ از محیط برمی‌گرداند. اثر حاصل این است که شیء انگار skybox را بازتاب می‌دهد.

چون از قبل یک skybox در صحنه‌مان تنظیم کرده‌ایم، ساختن بازتاب‌ها چندان سخت نیست. fragment shaderی را که container استفاده می‌کند تغییر می‌دهیم تا به container ویژگی‌های بازتابی بدهد:

```glsl
#version 330 core
out vec4 FragColor;

in vec3 Normal;
in vec3 Position;

uniform vec3 cameraPos;
uniform samplerCube skybox;

void main()
{             
    vec3 I = normalize(Position - cameraPos);
    vec3 R = reflect(I, normalize(Normal));
    FragColor = vec4(texture(skybox, R).rgb, 1.0);
}
```

ابتدا بردار جهت دید/دوربین `I` را حساب می‌کنیم و با آن بردار بازتاب `R` را محاسبه می‌کنیم که سپس با آن از cubemap مربوط به skybox sample می‌گیریم. توجه کنید که باز هم متغیرهای `Normal` و `Position` interpolate شدهٔ fragment را داریم، پس باید vertex shader را هم تنظیم کنیم:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 1) in vec3 aNormal;

out vec3 Normal;
out vec3 Position;

uniform mat4 model;
uniform mat4 view;
uniform mat4 projection;

void main()
{
    Normal = mat3(transpose(inverse(model))) * aNormal;
    Position = vec3(model * vec4(aPos, 1.0));
    gl_Position = projection * view * vec4(Position, 1.0);
}
```

از بردارهای normal استفاده می‌کنیم، پس باز هم می‌خواهیم آن‌ها را با یک normal matrix تبدیل کنیم. بردار خروجی `Position` یک بردار موقعیت در فضای world است. این خروجی `Position` در vertex shader برای محاسبهٔ بردار جهت دید در fragment shader به کار می‌رود.

چون از normalها استفاده می‌کنیم باید [داده‌های vertex](https://learnopengl.com/code_viewer.php?code=lighting/basic_lighting_vertex_data) را هم به‌روز کنید و attribute pointerها را هم به‌روز کنید. همچنین مطمئن شوید uniform ـِ `cameraPos` را تنظیم می‌کنید.

سپس می‌خواهیم پیش از رندر container، cubemap texture را هم bind کنیم:

```csharp
GL.BindVertexArray(cubeVAO);
GL.BindTexture(TextureTarget.TextureCubeMap, skyboxTexture);
GL.DrawArrays(PrimitiveType.Triangles, 0, 36);
```

با کامپایل و اجرای کدتان یک container به دست می‌آورید که مثل یک آینهٔ کامل عمل می‌کند. skybox اطراف به‌طور کامل روی container بازتاب می‌شود:

![تصویر مکعبی که یک skybox را از طریق cubemap و environment mapping بازتاب می‌دهد](assets/advanced-opengl/cubemaps_reflection.png)

کد منبع کامل را می‌توانید از [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/6.2.cubemaps_environment_mapping/cubemaps_environment_mapping.cpp) ببینید.

وقتی reflection روی کل یک شیء (مثل container) اعمال شود، شیء طوری به نظر می‌رسد که انگار ماده‌ای بسیار بازتابنده مثل فولاد یا کروم دارد. اگر شیء جالب‌تری (مثل مدل backpack از فصل‌های [model loading](https://learnopengl.com/Model-Loading/Model)) بارگذاری کنیم اثری می‌گیریم که شیء انگار کاملاً از کروم ساخته شده است:

![تصویر مدل Backpack که یک skybox را از طریق cubemap و environment mapping بازتاب می‌دهد](assets/advanced-opengl/cubemaps_reflection_nanosuit.png)

این خیلی عالی به نظر می‌رسد، اما در واقعیت بیشتر مدل‌ها کاملاً بازتابنده نیستند. مثلاً می‌توانیم **reflection map** معرفی کنیم که به مدل‌ها یک سطح جزئیات اضافی می‌دهد. درست مثل diffuse map و specular map، reflection mapها تصاویر texture هستند که می‌توانیم از آن‌ها sample بگیریم تا میزان بازتابندگی یک fragment را تعیین کنیم. با استفاده از این reflection mapها می‌توانیم مشخص کنیم کدام بخش‌های مدل بازتاب نشان می‌دهند و با چه شدتی.

### شکست نور (Refraction)

شکل دیگر environment mapping **refraction** نام دارد و شبیه reflection است. Refraction تغییر جهت نور به‌دلیل تغییر ماده‌ای است که نور از آن می‌گذرد. refraction چیزی است که معمولاً در سطوح شبیه آب می‌بینیم که نور مستقیم وارد نمی‌شود، بلکه کمی خم می‌شود. مثل نگاه کردن به بازوی خودتان وقتی نیمه‌کاره در آب است.

Refraction با [قانون اسنل](http://en.wikipedia.org/wiki/Snell%27s_law) توصیف می‌شود که با environment mapها چیزی شبیه این است:

![تصویری که شکست نور را برای استفاده با cubemapها توضیح می‌دهد](assets/advanced-opengl/cubemaps_refraction_theory.png)

باز هم یک بردار دید $\color{gray}{\bar{I}}$، یک بردار normal $\color{red}{\bar{N}}$ و این بار یک بردار refraction حاصل $\color{green}{\bar{R}}$ داریم. همان‌طور که می‌بینید، جهت بردار دید کمی خم شده است. این بردار خمیدهٔ حاصل $\color{green}{\bar{R}}$ سپس برای sample گرفتن از cubemap به کار می‌رود.

پیاده‌سازی refraction با تابع داخلی `refract` در GLSL نسبتاً آسان است که یک بردار normal، یک جهت دید و نسبت بین **ضرایب شکست** (refractive indices) هر دو ماده را می‌گیرد.

ضریب شکست مقدار انحراف/خم شدن نور در یک ماده را تعیین می‌کند و هر ماده ضریب شکست مخصوص خودش را دارد. فهرستی از رایج‌ترین ضرایب شکست در جدول زیر آمده است:

| Material | ضریب شکست (Refractive index) |
|---|---|
| هوا (Air) | 1.00 |
| آب (Water) | 1.33 |
| یخ (Ice) | 1.309 |
| شیشه (Glass) | 1.52 |
| الماس (Diamond) | 2.42 |

از این ضرایب شکست برای محاسبهٔ نسبت بین دو مادهٔ مورد عبور نور استفاده می‌کنیم. در مورد ما، پرتو نور/دید از *هوا* به *شیشه* می‌رود (اگر فرض کنیم شیء از شیشه ساخته شده) پس نسبت می‌شود $\frac{1.00}{1.52} = 0.658$.

cubemap را از قبل bind کرده‌ایم، داده‌های vertex را همراه با normalها داده‌ایم و موقعیت دوربین را به‌صورت uniform تنظیم کرده‌ایم. تنها چیزی که باید عوض کنیم fragment shader است:

```glsl
void main()
{             
    float ratio = 1.00 / 1.52;
    vec3 I = normalize(Position - cameraPos);
    vec3 R = refract(I, normalize(Normal), ratio);
    FragColor = vec4(texture(skybox, R).rgb, 1.0);
}
```

با تغییر ضرایب شکست می‌توانید نتایج دیداری کاملاً متفاوتی بسازید. با این حال، کامپایل برنامه و اجرای نتایج روی شیء container چندان جالب نیست، چون اثر refraction را واقعاً نشان نمی‌دهد جز اینکه فعلاً مثل یک ذره‌بین عمل می‌کند. اما استفاده از همین shaderها روی مدل سه‌بعدی بارگذاری‌شده اثری را که دنبالش هستیم نشان می‌دهد: یک شیء شیشه‌ای.

![تصویر environment mapها با استفاده از refraction در OpenGL](assets/advanced-opengl/cubemaps_refraction.png)

می‌توانید تصور کنید که با ترکیب درست نورپردازی، reflection، refraction و حرکت vertex می‌توانید گرافیک آب بسیار شیکی بسازید. توجه کنید که برای نتایج دقیق از نظر فیزیکی باید نور را وقتی از شیء خارج می‌شود **دوباره** بشکنیم؛ ما فعلاً فقط از refraction یک‌طرفه استفاده کرده‌ایم که برای بیشتر مقاصد خوب است.

### Environment mapهای پویا (Dynamic environment maps)

در حال حاضر از ترکیب ثابتی از تصاویر به‌عنوان skybox استفاده کرده‌ایم که عالی به نظر می‌رسد، اما صحنهٔ سه‌بعدی واقعی را که ممکن است اشیای متحرک داشته باشد شامل نمی‌شود. تا اینجا متوجه این موضوع نشده بودیم، چون فقط یک شیء به کار می‌بردیم. اگر اشیای آینه‌مانندی با چند شیء اطراف داشتیم، فقط skybox در آینه دیده می‌شد، انگار تنها شیء صحنه است.

با استفاده از framebufferها می‌شود برای هر ۶ زاویهٔ مختلف از شیء مورد نظر یک texture از صحنه ساخت و این‌ها را در هر فریم در یک cubemap ذخیره کرد. بعد می‌توانیم از این cubemap (که به‌صورت پویا تولید شده) برای ساختن سطوح بازتابنده و شکستی واقع‌گرایانه که همهٔ اشیای دیگر را هم شامل می‌شوند استفاده کنیم. به این **dynamic environment mapping** می‌گویند، چون به‌صورت پویا یک cubemap از محیط اطراف یک شیء می‌سازیم و آن را به‌عنوان environment map آن به کار می‌بریم.

با اینکه عالی به نظر می‌رسد، یک عیب بسیار بزرگ دارد: باید صحنه را برای هر شیئی که از environment map استفاده می‌کند ۶ بار رندر کنیم، که جریمهٔ کارایی عظیمی برای برنامه‌تان است. برنامه‌های مدرن تا جای ممکن سعی می‌کنند از skybox استفاده کنند و هر جا بتوانند cubemapها را از پیش رندر کنند تا باز هم به‌نوعی environment mapهای پویا بسازند. هرچند dynamic environment mapping تکنیک عالی‌ای است، برای اینکه در یک برنامهٔ رندر واقعی بدون افت زیاد کارایی کار کند به ترفندها و هک‌های هوشمندانهٔ زیادی نیاز دارد.

:::translator-note
**نمونهٔ C# این فصل:** `samples/25-cubemaps`. این نمونه هر دو برنامهٔ C++ صفحه (`6.1.cubemaps_skybox` و `6.2.cubemaps_environment_mapping`) را در یک پروژه می‌آورد: کلید `1` = container با texture معمولی + skybox، `2` = reflection، `3` = refraction (با `ratio = 1.00 / 1.52`). داده‌های vertex و shaderها از همان برنامه‌های رسمی مخزن GitHub متن‌باز LearnOpenGL گرفته شده‌اند و skybox نهایی با روش بهینه (رندر در آخر + `pos.xyww` + `GL_LEQUAL`) رسم می‌شود. شش تصویر skybox همان فایل `skybox.zip` پیوند صفحه است و در `samples/resources/textures/skybox/` قرار دارد.

- **معادل‌های OpenTK:** `GL_TEXTURE_CUBE_MAP` ← `TextureTarget.TextureCubeMap`؛ `GL_TEXTURE_CUBE_MAP_POSITIVE_X + i` ← `TextureTarget.TextureCubeMapPositiveX + i` (در C# جمع enum با `int` مجاز است و مقدار enum برمی‌گرداند؛ مقدار عددی وجه‌ها پشت‌سرهم است)؛ `GL_TEXTURE_WRAP_R` ← `TextureParameterName.TextureWrapR`؛ `GL_LEQUAL` ← `DepthFunction.Lequal`؛ `glDepthMask` ← `GL.DepthMask(bool)`. این اعضا در مستندات XML بستهٔ OpenTK.Graphics 4.9.4 دیده شدند.
- **`glm::mat4(glm::mat3(view))`:** در OpenTK معادلش `new Matrix4(new Matrix3(view))` است (هر دو constructor در `OpenTK.Mathematics` 4.9.4 وجود دارند). چون OpenTK بردار سطری است، translation در سطر چهارم است و گرفتن بالا-چپ ۳×۳ آن را دقیقاً حذف می‌کند.
- **ترتیب تصاویر:** ترتیب `right, left, top, bottom, front, back` باید عیناً با ترتیب enumها بخواند. تصاویر cubemap برعکس textureهای عادی نباید با `stbi_set_flip_vertically_on_load` وارونه شوند؛ در نمونه قبل از بارگذاری cubemap این گزینه خاموش (`0`) و برای textureهای عادی روشن (`1`) است.
- **قالب تصویر:** در قطعه‌کدهای صفحه RGB بارگذاری می‌شود؛ نمونه برای جلوگیری از مشکل `UNPACK_ALIGNMENT` هر تصویر را به RGBA رمزگشایی می‌کند (که همیشه معتبر است).
- **خطای بارگذاری:** `std::cout` در برنامهٔ WPF جایی برای نمایش ندارد؛ در قطعه‌کد `Debug.WriteLine` گذاشته شده است (خروجی در پنجرهٔ Output ویژوال استودیو).
- **پیوند «داده‌های vertex» در بخش reflection:** نمونه برای حالت‌های 2 و 3 داده‌های normal دار (۶ float برای هر vertex) جدا از cube حالت 1 (۵ float) دارد.
- کد نمونه روی ماشین ما کامپایل یا اجرا نشده است.
:::

:::tabs
```csharp include=samples/25-cubemaps/MainWindow.xaml.cs title="25-cubemaps / MainWindow.xaml.cs"
```

```glsl include=samples/25-cubemaps/shaders/cubemaps.vs title="shaders/cubemaps.vs"
```

```glsl include=samples/25-cubemaps/shaders/cubemaps.fs title="shaders/cubemaps.fs"
```

```glsl include=samples/25-cubemaps/shaders/environment.vs title="shaders/environment.vs"
```

```glsl include=samples/25-cubemaps/shaders/environment.fs title="shaders/environment.fs"
```

```glsl include=samples/25-cubemaps/shaders/skybox.vs title="shaders/skybox.vs"
```

```glsl include=samples/25-cubemaps/shaders/skybox.fs title="shaders/skybox.fs"
```
:::
