---
id: Model-Loading/Model
title: Model
titleFa: Model
---

حالا وقت آن است که با Assimp دست‌به‌کار شویم و کد واقعی بارگذاری و ترجمهٔ داده‌ها را بنویسیم. هدف این فصل ساختن کلاس دیگری است که یک مدل را به‌طور کامل نمایش می‌دهد؛ یعنی مدلی که شامل چند mesh است و احتمالاً چند texture دارد. خانه‌ای که یک بالکن چوبی، یک برج و شاید یک استخر شنا دارد، باز هم می‌تواند به‌صورت یک مدل واحد بارگذاری شود. مدل را با Assimp بارگذاری می‌کنیم و آن را به چند شیء `Mesh` که در فصل [قبل](https://learnopengl.com/Model-Loading/Mesh) ساختیم ترجمه می‌کنیم.

بی‌مقدمهٔ بیشتر، ساختار کلاس `Model` را تقدیم می‌کنم:

```csharp
// outline of the class: the member bodies follow below
public sealed class Model : IDisposable
{
    public Model(string path)
    {
        LoadModel(path);
    }
    public void Draw(Shader shader);

    // model data
    private readonly List<Mesh> _meshes = [];
    private string _directory = string.Empty;

    private unsafe void LoadModel(string path);
    private unsafe void ProcessNode(Node* node, Scene* scene);
    private unsafe Mesh ProcessMesh(AssimpMesh* mesh, Scene* scene);
    private unsafe List<Texture> LoadMaterialTextures(Material* mat, TextureType type, string typeName);
}
```

کلاس `Model` شامل فهرستی از اشیای `Mesh` است و از ما می‌خواهد در constructor آن مسیر یک فایل را بدهیم. سپس فایل را بلافاصله از طریق تابع `LoadModel` که در constructor صدا زده می‌شود بارگذاری می‌کند. توابع private همگی طوری طراحی شده‌اند که بخشی از روال import در Assimp را پردازش کنند و به‌زودی دربارهٔ آن‌ها صحبت می‌کنیم. همچنین دایرکتوری مسیر فایل را هم ذخیره می‌کنیم که بعداً هنگام بارگذاری textureها به آن نیاز داریم.

تابع `Draw` چیز خاصی ندارد و اساساً روی هر یک از meshها حلقه می‌زند تا تابع `Draw` مربوط به هر کدام را صدا بزند:

```csharp
public void Draw(Shader shader)
{
    for (int i = 0; i < _meshes.Count; i++)
        _meshes[i].Draw(shader);
}
```

## import کردن یک مدل سه‌بعدی در OpenGL (Importing a 3D model into OpenGL)

برای import کردن یک مدل و ترجمهٔ آن به ساختار خودمان، ابتدا باید headerهای مناسب Assimp را include کنیم:

```csharp
using Silk.NET.Assimp;
using AssimpMesh = Silk.NET.Assimp.Mesh; // our own Mesh class has the same name
```

اولین تابعی که صدا می‌زنیم `LoadModel` است که مستقیماً از constructor فراخوانی می‌شود. داخل `LoadModel` از Assimp استفاده می‌کنیم تا مدل را در یک ساختار داده از Assimp به نام scene object بارگذاری کنیم. شاید از [فصل اول](https://learnopengl.com/Model-Loading/Assimp) این سری فصل‌های بارگذاری مدل به یاد داشته باشید که این، شیء ریشهٔ رابط داده‌ای Assimp است. به‌محض اینکه scene object را داشته باشیم، می‌توانیم به همهٔ داده‌های لازم از مدل بارگذاری‌شده دسترسی پیدا کنیم.

نکتهٔ عالی دربارهٔ Assimp این است که همهٔ جزئیات فنی بارگذاری فرمت‌های فایل مختلف را به‌خوبی از ما پنهان می‌کند و همهٔ این کارها را با یک خط انجام می‌دهد:

```csharp
Scene* scene = _assimp.ImportFile(path, (uint)(PostProcessSteps.Triangulate | PostProcessSteps.FlipUVs));
```

ابتدا یک شیء `Importer` را از namespace مربوط به Assimp تعریف می‌کنیم و بعد تابع `ReadFile` آن را صدا می‌زنیم. این تابع یک مسیر فایل و چند گزینهٔ **post-processing** را به‌عنوان آرگومان دومش انتظار دارد. Assimp اجازه می‌دهد چند گزینه مشخص کنیم که Assimp را مجبور می‌کنند روی داده‌های import‌شده محاسبات/عملیات اضافه انجام دهد. با تنظیم `aiProcess_Triangulate` به Assimp می‌گوییم اگر مدل (به‌طور کامل) از مثلث تشکیل نشده است، ابتدا همهٔ شکل‌های primitive مدل را به مثلث تبدیل کند. گزینهٔ `aiProcess_FlipUVs` هنگام پردازش، در صورت لزوم texture coordinateها را روی محور y قرینه می‌کند (شاید از فصل [Textures](https://learnopengl.com/Getting-started/Textures) یادتان باشد که بیشتر تصاویر در <bdi>OpenGL</bdi> حول محور y وارونه بودند؛ این گزینهٔ پس‌پردازش کوچک آن را برایمان درست می‌کند). چند گزینهٔ مفید دیگر عبارت‌اند از:

- `aiProcess_GenNormals`: اگر مدل بردار normal نداشته باشد، برای هر vertex بردار normal می‌سازد.
- `aiProcess_SplitLargeMeshes`: meshهای بزرگ را به زیرmeshهای کوچک‌تر تقسیم می‌کند، که اگر رندر شما حداکثر تعداد vertex مجاز دارد و فقط می‌تواند meshهای کوچک‌تر را پردازش کند، مفید است.
- `aiProcess_OptimizeMeshes`: برعکس عمل می‌کند و سعی می‌کند چند mesh را در یک mesh بزرگ‌تر ادغام کند و برای بهینه‌سازی تعداد draw callها را کاهش دهد.

Assimp مجموعهٔ بزرگی از گزینه‌های post-processing ارائه می‌دهد که همهٔ آن‌ها را می‌توانید [اینجا](http://assimp.sourceforge.net/lib_html/postprocess_8h.html) پیدا کنید. بارگذاری یک مدل با Assimp (همان‌طور که می‌بینید) به‌طرز شگفت‌آوری آسان است. کار سخت در استفاده از scene object بازگشتی برای ترجمهٔ داده‌های بارگذاری‌شده به آرایه‌ای از اشیای `Mesh` است.

تابع کامل `LoadModel` در اینجا فهرست شده است:

```csharp
private unsafe void LoadModel(string path)
{
    Scene* scene = _assimp.ImportFile(path, (uint)(PostProcessSteps.Triangulate | PostProcessSteps.FlipUVs));

    if (scene == null || (scene->MFlags & (uint)SceneFlags.Incomplete) != 0 || scene->MRootNode == null)
        throw new InvalidOperationException("ERROR::ASSIMP::" + _assimp.GetErrorStringS());

    try
    {
        _directory = Path.GetDirectoryName(path) ?? string.Empty;

        ProcessNode(scene->MRootNode, scene);
    }
    finally
    {
        _assimp.ReleaseImport(scene);
    }
}
```

پس از بارگذاری مدل، بررسی می‌کنیم که scene و node ریشهٔ scene تهی (null) نباشند و یکی از flagهای آن را بررسی می‌کنیم تا ببینیم داده‌های بازگردانده‌شده ناقص هستند یا نه. اگر هر یک از این شرایط خطا برقرار باشد، خطای دریافتی از تابع `GetErrorString` مربوط به importer را گزارش می‌کنیم و برمی‌گردیم. همچنین مسیر دایرکتوری را از مسیر فایل داده‌شده می‌گیریم.

اگر مشکلی پیش نیامده باشد، می‌خواهیم همهٔ nodeهای scene را پردازش کنیم. اولین node (node ریشه) را به تابع بازگشتی `processNode` می‌دهیم. چون هر node (احتمالاً) مجموعه‌ای از فرزندان دارد، می‌خواهیم ابتدا node موردنظر را پردازش کنیم و سپس پردازش همهٔ فرزندان آن node را ادامه دهیم و همین‌طور تا آخر. این با یک ساختار بازگشتی جور است، پس یک تابع بازگشتی تعریف می‌کنیم. تابع بازگشتی تابعی است که مقداری پردازش انجام می‌دهد و **به‌صورت بازگشتی** همان تابع را با پارامترهای متفاوت صدا می‌زند تا شرط مشخصی برقرار شود. در مورد ما **شرط خروج (exit condition)** وقتی برقرار می‌شود که همهٔ nodeها پردازش شده باشند.

همان‌طور که از ساختار Assimp به یاد دارید، هر node شامل مجموعه‌ای از indexهای mesh است که هر index به یک mesh مشخص در scene object اشاره می‌کند. بنابراین می‌خواهیم این indexهای mesh را بگیریم، هر mesh را بگیریم، هر mesh را پردازش کنیم و بعد همهٔ این کارها را برای هر یک از nodeهای فرزند دوباره انجام بدهیم. محتوای تابع `processNode` در زیر نشان داده شده است:

```csharp
private unsafe void ProcessNode(Node* node, Scene* scene)
{
    // process all the node's meshes (if any)
    for (uint i = 0; i < node->MNumMeshes; i++)
    {
        AssimpMesh* mesh = scene->MMeshes[node->MMeshes[i]];
        _meshes.Add(ProcessMesh(mesh, scene));
    }
    // then do the same for each of its children
    for (uint i = 0; i < node->MNumChildren; i++)
    {
        ProcessNode(node->MChildren[i], scene);
    }
}
```

ابتدا هر یک از indexهای mesh مربوط به node را بررسی می‌کنیم و mesh متناظر را با index کردن آرایهٔ `mMeshes` مربوط به scene می‌گیریم. سپس mesh بازگردانده‌شده را به تابع `processMesh` می‌دهیم که یک شیء `Mesh` برمی‌گرداند و می‌توانیم آن را در فهرست/vector به نام `meshes` ذخیره کنیم.

وقتی همهٔ meshها پردازش شدند، روی همهٔ فرزندان node پیمایش می‌کنیم و برای هر فرزند همان تابع `processNode` را صدا می‌زنیم. وقتی یک node دیگر فرزندی نداشته باشد، بازگشت متوقف می‌شود.

:::note
یک خوانندهٔ دقیق ممکن است متوجه شده باشد که می‌توانستیم پردازش nodeها را کلاً فراموش کنیم و ساده‌تر مستقیماً روی همهٔ meshهای scene حلقه بزنیم، بدون این همه کار پیچیده با indexها. دلیل اینکه این کار را انجام می‌دهیم این است که ایدهٔ اولیهٔ استفاده از nodeها به این شکل، تعریف یک رابطهٔ پدر-فرزندی میان meshهاست. با پیمایش بازگشتی این رابطه‌ها می‌توانیم مشخص کنیم بعضی meshها پدر meshهای دیگر باشند.\
\
یک نمونهٔ کاربرد چنین سیستمی وقتی است که می‌خواهید یک mesh ماشین را جابه‌جا (translate) کنید و مطمئن شوید همهٔ فرزندانش (مثل mesh موتور، mesh فرمان و meshهای لاستیک‌ها) هم جابه‌جا می‌شوند؛ چنین سیستمی با رابطه‌های پدر-فرزندی به‌راحتی ساخته می‌شود.\
\
فعلاً از چنین سیستمی استفاده نمی‌کنیم، اما معمولاً توصیه می‌شود هر زمان خواستید کنترل بیشتری روی داده‌های mesh داشته باشید، به همین رویکرد پایبند بمانید. این رابطه‌های node-مانند در نهایت توسط هنرمندانی که مدل‌ها را ساخته‌اند تعریف می‌شوند.
:::

مرحلهٔ بعد پردازش داده‌های Assimp به کلاس `Mesh` فصل قبل است.

### از Assimp به Mesh (Assimp to Mesh)

ترجمهٔ یک شیء `aiMesh` به یک شیء mesh خودمان چندان دشوار نیست. تنها کاری که باید بکنیم این است که به هر یک از ویژگی‌های مرتبط mesh دسترسی پیدا کنیم و آن‌ها را در شیء خودمان ذخیره کنیم. ساختار کلی تابع `processMesh` به این شکل می‌شود:

```csharp
private unsafe Mesh ProcessMesh(AssimpMesh* mesh, Scene* scene)
{
    List<Vertex> vertices = [];
    List<uint> indices = [];
    List<Texture> textures = [];

    for (uint i = 0; i < mesh->MNumVertices; i++)
    {
        Vertex vertex = default;
        // process vertex positions, normals and texture coordinates
        [...]
        vertices.Add(vertex);
    }
    // process indices
    [...]
    // process material
    if (mesh->MMaterialIndex < scene->MNumMaterials)
    {
        [...]
    }

    return new Mesh(vertices.ToArray(), indices.ToArray(), textures);
}
```

پردازش یک mesh یک فرایند ۳ بخشی است: گرفتن همهٔ داده‌های vertex، گرفتن indexهای mesh و در نهایت گرفتن داده‌های مرتبط material. داده‌های پردازش‌شده در یکی از `3` vector ذخیره می‌شوند و از روی آن‌ها یک `Mesh` ساخته و به فراخواننده برگردانده می‌شود.

گرفتن داده‌های vertex ساده است: یک struct از نوع `Vertex` تعریف می‌کنیم که بعد از هر تکرار حلقه آن را به آرایهٔ `vertices` اضافه می‌کنیم. به‌تعداد vertexهایی که در mesh وجود دارد (که از طریق `mesh->mNumVertices` گرفته می‌شود) حلقه می‌زنیم. در هر تکرار می‌خواهیم این struct را با همهٔ داده‌های مرتبط پر کنیم. برای موقعیت vertexها این کار به این شکل انجام می‌شود:

```csharp
Vector3 vector; // OpenTK's Vector3 (Assimp's is System.Numerics.Vector3)
vector.X = mesh->MVertices[i].X;
vector.Y = mesh->MVertices[i].Y;
vector.Z = mesh->MVertices[i].Z;
vertex.Position = vector;
```

توجه کنید که یک `vec3` موقت برای انتقال داده‌های Assimp تعریف می‌کنیم. این لازم است چون Assimp انواع داده‌ای مخصوص خودش را برای vector، ماتریس، رشته و غیره نگه می‌دارد و این‌ها به‌خوبی به انواع داده‌ای glm تبدیل نمی‌شوند.

:::note
Assimp آرایهٔ موقعیت vertexهایش را `mVertices` می‌نامد که بدیهی‌ترین نام نیست.
:::

روال کار برای normalها حالا نباید غافلگیرکننده باشد:

```csharp
vector.X = mesh->MNormals[i].X;
vector.Y = mesh->MNormals[i].Y;
vector.Z = mesh->MNormals[i].Z;
vertex.Normal = vector;
```

texture coordinateها تقریباً مشابه‌اند، اما Assimp اجازه می‌دهد یک مدل تا ۸ texture coordinate متفاوت برای هر vertex داشته باشد. ما از ۸ تا استفاده نمی‌کنیم و فقط به مجموعهٔ اول texture coordinateها اهمیت می‌دهیم. همچنین می‌خواهیم بررسی کنیم که mesh واقعاً texture coordinate دارد یا نه (که ممکن است همیشه چنین نباشد):

```csharp
if (mesh->MTextureCoords[0] != null) // does the mesh contain texture coordinates?
{
    Vector2 vec;
    vec.X = mesh->MTextureCoords[0][i].X;
    vec.Y = mesh->MTextureCoords[0][i].Y;
    vertex.TexCoords = vec;
}
else
    vertex.TexCoords = new Vector2(0.0f, 0.0f);
```

struct مربوط به `vertex` اکنون کاملاً با vertex attributeهای موردنیاز پر شده است و می‌توانیم آن را در پایان تکرار به انتهای vector مربوط به `vertices` اضافه کنیم. این فرایند برای هر یک از vertexهای mesh تکرار می‌شود.

### Indexها (Indices)

رابط Assimp هر mesh را دارای آرایه‌ای از faceها تعریف می‌کند که هر face نمایندهٔ یک primitive منفرد است، که در مورد ما (به‌دلیل گزینهٔ `aiProcess_Triangulate`) همیشه مثلث است. یک face شامل indexهای vertexهایی است که باید برای primitive آن و به چه ترتیبی رسم شوند. بنابراین اگر روی همهٔ faceها پیمایش کنیم و indexهای همهٔ faceها را در vector مربوط به `indices` ذخیره کنیم، کارمان تمام است:

```csharp
for (uint i = 0; i < mesh->MNumFaces; i++)
{
    Face face = mesh->MFaces[i];
    for (uint j = 0; j < face.MNumIndices; j++)
        indices.Add(face.MIndices[j]);
}
```

پس از پایان حلقهٔ بیرونی، اکنون مجموعهٔ کاملی از vertexها و داده‌های index برای رسم mesh از طریق `glDrawElements` داریم. با این حال، برای تکمیل بحث و افزودن کمی جزئیات به mesh، می‌خواهیم material مربوط به mesh را هم پردازش کنیم.

### Material

مشابه nodeها، یک mesh فقط یک index به یک شیء material دارد. برای گرفتن material یک mesh باید آرایهٔ `mMaterials` مربوط به scene را index کنیم. index material مربوط به mesh در ویژگی `mMaterialIndex` آن تنظیم شده است که می‌توانیم از آن برای بررسی اینکه mesh اصلاً material دارد یا نه هم استفاده کنیم:

```csharp
if (mesh->MMaterialIndex < scene->MNumMaterials)
{
    Material* material = scene->MMaterials[mesh->MMaterialIndex];
    List<Texture> diffuseMaps = LoadMaterialTextures(material, TextureType.Diffuse, "texture_diffuse");
    textures.AddRange(diffuseMaps);
    List<Texture> specularMaps = LoadMaterialTextures(material, TextureType.Specular, "texture_specular");
    textures.AddRange(specularMaps);
}
```

ابتدا شیء `aiMaterial` را از آرایهٔ `mMaterials` مربوط به scene می‌گیریم. سپس می‌خواهیم textureهای diffuse و/یا specular مربوط به mesh را بارگذاری کنیم. یک شیء material در درون خود آرایه‌ای از مکان textureها را برای هر نوع texture نگه می‌دارد. نوع‌های مختلف texture همگی با پیشوند `aiTextureType_` شروع می‌شوند. از یک تابع کمکی به نام `loadMaterialTextures` برای گرفتن، بارگذاری و مقداردهی اولیهٔ textureهای material استفاده می‌کنیم. این تابع یک vector از structهای `Texture` برمی‌گرداند که آن را در انتهای vector مربوط به `textures` مدل ذخیره می‌کنیم.

تابع `loadMaterialTextures` روی همهٔ مکان‌های texture از نوع داده‌شده پیمایش می‌کند، مکان فایل texture را می‌گیرد و بعد texture را بارگذاری و تولید می‌کند و اطلاعات را در یک struct از نوع `Vertex` ذخیره می‌کند. به این شکل است:

```csharp
private unsafe List<Texture> LoadMaterialTextures(Material* mat, TextureType type, string typeName)
{
    List<Texture> textures = [];
    uint textureCount = _assimp.GetMaterialTextureCount(mat, type);
    for (uint i = 0; i < textureCount; i++)
    {
        AssimpString str;
        _assimp.GetMaterialTexture(mat, type, i, &str, null, null, null, null, null, null);
        Texture texture = new()
        {
            Id = TextureFromFile(str.AsString, _directory),
            Type = typeName,
            Path = str.AsString,
        };
        textures.Add(texture);
    }
    return textures;
}
```

ابتدا تعداد textureهای ذخیره‌شده در material را از طریق تابع `GetTextureCount` آن بررسی می‌کنیم که یکی از انواع texture داده‌شده را انتظار دارد. مکان فایل هر texture را از طریق تابع `GetTexture` می‌گیریم که نتیجه را در یک `aiString` ذخیره می‌کند. سپس از یک تابع کمکی دیگر به نام `TextureFromFile` استفاده می‌کنیم که (با `stb_image.h`) یک texture را برایمان بارگذاری می‌کند و ID آن texture را برمی‌گرداند. اگر مطمئن نیستید چنین تابعی چطور نوشته می‌شود، می‌توانید فهرست کامل کد را در انتها برای محتوای آن ببینید.

:::note
توجه کنید که فرض می‌کنیم مسیر فایل textureها در فایل‌های مدل نسبت به خود شیء مدل محلی است، مثلاً در همان دایرکتوری مکان خود مدل. در این صورت می‌توانیم به‌سادگی رشتهٔ مکان texture را با رشتهٔ دایرکتوری‌ای که قبلاً (در تابع `loadModel`) گرفتیم الحاق کنیم تا مسیر کامل texture به دست آید (به همین دلیل است که تابع `GetTexture` هم به رشتهٔ دایرکتوری نیاز دارد).  \
\
بعضی مدل‌هایی که در اینترنت پیدا می‌شوند برای مکان textureهایشان از مسیرهای مطلق (absolute) استفاده می‌کنند که روی هر ماشینی کار نمی‌کند. در آن صورت احتمالاً باید فایل را دستی ویرایش کنید تا (در صورت امکان) برای textureها مسیرهای محلی به کار برود.
:::

و این تمام چیزی است که برای import کردن یک مدل با Assimp لازم است.

## یک بهینه‌سازی (An optimization)

هنوز کاملاً تمام نکرده‌ایم، چون هنوز یک بهینه‌سازی بزرگ (اما نه کاملاً ضروری) وجود دارد که می‌خواهیم انجام بدهیم. بیشتر صحنه‌ها چند texture خود را روی چند mesh دوباره استفاده می‌کنند؛ دوباره به یک خانه فکر کنید که برای دیوارهایش یک texture گرانیت دارد. همین texture می‌تواند روی کف، سقف‌ها، پلکان، شاید یک میز و حتی یک چاه کوچک نزدیک خانه هم اعمال شود. بارگذاری textureها عملیات ارزانی نیست و در پیاده‌سازی فعلی ما برای هر mesh یک texture جدید بارگذاری و تولید می‌شود، حتی اگر دقیقاً همان texture چندین بار قبلاً بارگذاری شده باشد. این خیلی سریع به گلوگاه (bottleneck) پیاده‌سازی بارگذاری مدل شما تبدیل می‌شود.

بنابراین یک تغییر کوچک در کد مدل می‌دهیم: همهٔ textureهای بارگذاری‌شده را به‌صورت سراسری ذخیره می‌کنیم. هر جا بخواهیم یک texture بارگذاری کنیم، ابتدا بررسی می‌کنیم قبلاً بارگذاری نشده باشد. اگر شده بود، همان texture را برمی‌داریم و کل روال بارگذاری را رد می‌کنیم و قدرت پردازشی زیادی صرفه‌جویی می‌شود. برای اینکه بتوانیم textureها را مقایسه کنیم، باید مسیرشان را هم ذخیره کنیم:

```csharp
public struct Texture
{
    public int Id;
    public string Type;
    public string Path; // we store the path of the texture to compare with other textures
}
```

سپس همهٔ textureهای بارگذاری‌شده را در یک vector دیگر ذخیره می‌کنیم که به‌عنوان یک متغیر private در بالای فایل کلاس مدل تعریف شده است:

```csharp
private readonly List<Texture> _texturesLoaded = [];
```

در تابع `loadMaterialTextures` می‌خواهیم مسیر texture را با همهٔ textureهای موجود در vector مربوط به `textures_loaded` مقایسه کنیم تا ببینیم مسیر texture فعلی با هیچ‌کدام از آن‌ها برابر است یا نه. اگر برابر بود، بخش بارگذاری/تولید texture را رد می‌کنیم و به‌سادگی از struct texture پیدا‌شده به‌عنوان texture مربوط به mesh استفاده می‌کنیم. تابع (به‌روزشده) در زیر نشان داده شده است:

```csharp
private unsafe List<Texture> LoadMaterialTextures(Material* mat, TextureType type, string typeName)
{
    List<Texture> textures = [];
    uint textureCount = _assimp.GetMaterialTextureCount(mat, type);
    for (uint i = 0; i < textureCount; i++)
    {
        AssimpString str;
        _assimp.GetMaterialTexture(mat, type, i, &str, null, null, null, null, null, null);
        string texturePath = str.AsString;

        bool skip = false;
        for (int j = 0; j < _texturesLoaded.Count; j++)
        {
            if (_texturesLoaded[j].Path == texturePath)
            {
                textures.Add(_texturesLoaded[j]);
                skip = true;
                break;
            }
        }
        if (!skip)
        {   // if texture hasn't been loaded already, load it
            Texture texture = new()
            {
                Id = TextureFromFile(texturePath, _directory),
                Type = typeName,
                Path = texturePath,
            };
            textures.Add(texture);
            _texturesLoaded.Add(texture); // add to loaded textures
        }
    }
    return textures;
}
```

:::warning
بعضی نسخه‌های Assimp وقتی از نسخهٔ debug و/یا حالت debug محیط توسعهٔ شما استفاده می‌شود، مدل‌ها را خیلی کند بارگذاری می‌کنند؛ پس اگر به زمان‌های بارگذاری کند برخوردید، حتماً با نسخه‌های release هم امتحان کنید.
:::

کد منبع کامل کلاس `Model` را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=includes/learnopengl/model.h) پیدا کنید.

## دیگر خبری از container نیست! (No more containers!)

پس بیایید پیاده‌سازی‌مان را امتحان کنیم و واقعاً مدلی را import کنیم که هنرمندان واقعی ساخته‌اند، نه چیزی که نبوغ خلاق من ساخته است. چون نمی‌خواهم بیش از حد به خودم اعتبار بدهم، گاهی اجازه می‌دهم هنرمندان دیگری هم به صف بپیوندند و این بار می‌خواهیم این [Survival Guitar Backpack](https://sketchfab.com/3d-models/survival-guitar-backpack-low-poly-799f8c4511f84fab8c3f12887f7e6b36) شگفت‌انگیز از Berk Gedik را بارگذاری کنیم. material و مسیرها را کمی تغییر داده‌ام تا مستقیماً با شیوه‌ای که بارگذاری مدل را برپا کرده‌ایم کار کند. مدل به‌صورت یک فایل `.obj` همراه با یک فایل `.mtl` export شده که به diffuse، specular و normal mapهای مدل لینک می‌دهد (به آن‌ها بعداً می‌رسیم). می‌توانید مدل تنظیم‌شدهٔ این فصل را از [اینجا](https://learnopengl.com/data/models/backpack.zip) دانلود کنید. توجه کنید که چند نوع texture اضافه وجود دارد که هنوز استفاده نمی‌کنیم، و برای اینکه textureها بارگذاری شوند، همهٔ textureها و فایل(های) مدل باید در یک دایرکتوری باشند.

:::note
نسخهٔ تغییریافتهٔ backpack از مسیرهای نسبیِ محلی برای textureها استفاده می‌کند، و textureهای albedo و metallic را به‌ترتیب به diffuse و specular تغییر نام داده است.
:::

حالا یک شیء `Model` تعریف کنید و مکان فایل مدل را به آن بدهید. سپس مدل باید خودکار بارگذاری شود و (اگر خطایی نبود) شیء را در حلقهٔ رندر با تابع `Draw` آن رندر کند، و همین. دیگر خبری از تخصیص bufferها، attribute pointerها و دستورهای رندر نیست؛ فقط یک تک‌خطی ساده. اگر مجموعهٔ ساده‌ای از shaderها بسازید که fragment shader فقط diffuse texture شیء را خروجی بدهد، نتیجه چیزی شبیه این می‌شود:

![backpack با فقط diffuse texture](assets/model-loading/model_diffuse.png "مدل بارگذاری‌شده با diffuse texture")

کد منبع کامل را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/3.model_loading/1.model_loading/model_loading.cpp) پیدا کنید. توجه کنید که اگر قبلاً این کار را نکرده‌اید، قبل از بارگذاری مدل به `stb_image.h` می‌گوییم textureها را به‌صورت عمودی قرینه کند؛ در غیر این صورت textureها کاملاً به‌هم‌ریخته به نظر می‌رسند.

می‌توانیم خلاق‌تر هم باشیم و همان‌طور که در فصل‌های [نورپردازی](https://learnopengl.com/Lighting/Light-casters) یاد گرفتیم، نورهای نقطه‌ای را به معادلهٔ رندر وارد کنیم و همراه با specular mapها به نتایج شگفت‌انگیزی برسیم:

![backpack با نورپردازی و specular map](assets/model-loading/model_lighting.png "مدل با نورهای نقطه‌ای و specular map")

حتی خودم هم باید اعتراف کنم که این شاید کمی جذاب‌تر از containerهایی است که تا اینجا استفاده کرده‌ایم.  \
با Assimp می‌توانید تعداد زیادی مدل را که در اینترنت پیدا می‌شوند بارگذاری کنید. وب‌سایت‌های منبع زیادی هستند که مدل‌های سه‌بعدی رایگان را در چند فرمت فایل برای دانلود ارائه می‌دهند. توجه کنید که بعضی مدل‌ها هنوز درست بارگذاری نمی‌شوند، مسیر textureهایی دارند که کار نمی‌کند، یا فقط در فرمتی export شده‌اند که حتی Assimp هم نمی‌تواند بخواند.

## مطالعهٔ بیشتر (Further reading)

- [How-To Texture Wavefront (.obj) Models for OpenGL](https://www.youtube.com/watch?v=4DQquG_o-Ac): یک راهنمای ویدیویی عالی از Matthew Early دربارهٔ اینکه چطور مدل‌های سه‌بعدی را در Blender تنظیم کنیم تا مستقیماً با model loader فعلی کار کنند (چون تنظیمات texture که انتخاب کرده‌ایم همیشه بی‌دردسر کار نمی‌کند).

:::translator-note
**نمونهٔ C# این فصل:** `samples/19-model-loading` (فایل‌های `Mesh.cs`، `Model.cs`، `MainWindow.xaml.cs` و shaderها). نکته‌های مهم:

- **binding:** در C# به‌جای `Assimp::Importer` از `Silk.NET.Assimp` نسخهٔ `2.23.0` استفاده کرده‌ایم (در فصل قبل توضیح داده شد). نام‌ها به PascalCase تغییر می‌کنند: `aiScene->mMeshes` ← `scene->MMeshes`، `aiProcess_Triangulate` ← `PostProcessSteps.Triangulate`، `aiTextureType_DIFFUSE` ← `TextureType.Diffuse`، `ReadFile` ← `ImportFile(path, (uint)flags)`، `GetErrorString` ← `GetErrorStringS()`، `mat->GetTexture(...)` ← `GetMaterialTexture(mat, type, i, &str, null×6)` و `GetTextureCount` ← `GetMaterialTextureCount(mat, type)`. این‌ها را با سورس Silk.NET (`Assimp.gen.cs` و structها) و مثال رسمی `Tutorial 4.1 - Model Loading` تطبیق دادیم؛ ولی خود کد روی ماشین ما کامپایل یا اجرا نشده است.
- **pointer و `unsafe`:** structهای Assimp (`Scene`, `Node`, `Mesh`, `Material`) اشاره‌گر خام هستند، پس توابع `unsafe` هستند و در csproj گزینهٔ `AllowUnsafeBlocks` روشن است. اسم `Mesh` خودمان با `Silk.NET.Assimp.Mesh` یکی است، پس برای نوع Assimp از alias `AssimpMesh` استفاده می‌کنیم؛ `Texture` و `Mesh` ما چون در namespace خود فایل هستند بر نوع‌های هم‌نام وارد‌شده با `using` اولویت دارند.
- **Vector:** Silk.NET.Assimp از `System.Numerics.Vector3` استفاده می‌کند و OpenTK از `OpenTK.Mathematics.Vector3`؛ به همین دلیل مثل متن (که `aiVector3D` را به `glm::vec3` منتقل می‌کند) مؤلفه‌ها را به یک Vector3 موقت منتقل می‌کنیم.
- **تفاوت‌های کوچک نسبت به متن:** (۱) `Assimp::Importer` در C++ هنگام destruct شدن scene را آزاد می‌کند؛ در C# صریحاً `ReleaseImport(scene)` در `finally` صدا زده می‌شود. (۲) چون `mMaterialIndex` بدون علامت است و شرط `>= 0` همیشه درست است، در C# بازه (`< MNumMaterials`) بررسی می‌شود. (۳) اگر `MNormals` تهی باشد (مثلاً بدون `GenNormals`) از نوشتن normal صرف‌نظر می‌شود، چون خواندن اشاره‌گر تهی در C# با crash همراه است. (۴) `Texture.Path` یک `string` است و مقایسه با `==` انجام می‌شود (به‌جای `strcmp`). (۵) `Model` و `Mesh` هر دو `IDisposable` هستند. (۶) `TextureFromFile` که در متن فقط ذکر شده، با `StbImageSharp` نوشته شده و همیشه به RGBA رمزگشایی می‌کند.
- **خطای متن اصلی:** در جملهٔ «اطلاعات را در یک struct از نوع `Vertex` ذخیره می‌کند» متن اصلی اشتباهاً `Vertex` نوشته؛ منظور struct مربوط به `Texture` است (ترجمه همان متن را حفظ کرده است).
- **مدل backpack:** فایل zip حدود ۳۶ مگابایت است و در پروژه همراه نشده. آن را از [همین لینک](https://learnopengl.com/data/models/backpack.zip) دانلود کنید و طوری استخراج کنید که `backpack.obj` در `samples/resources/models/backpack/` قرار بگیرد؛ csproj پوشهٔ `models` را کنار فایل اجرایی کپی می‌کند. اگر فایل نباشد برنامه پیامی نشان می‌دهد و فقط صفحهٔ خالی رسم می‌کند. (مجوز مدل را در صفحهٔ Sketchfab بررسی کنید.)
- **shader:** چون `Mesh.Draw` نام sampler را `material.texture_diffuseN` می‌سازد (قرارداد فصل قبل)، fragment shader نمونه sampler را داخل struct به نام `material` دارد. `stbi_set_flip_vertically_on_load(1)` و `PostProcessSteps.FlipUVs` هر دو مثل متن اصلی روشن‌اند. ورودی و زمان مثل نمونه‌های قبل از WPF می‌آیند، `transpose: false` و `model * view * projection` رعایت شده و چیزی به framebuffer صفر وابسته نیست (viewport از `PixelSize`).
:::

:::tabs
```csharp include=samples/19-model-loading/Model.cs title="19-model-loading / Model.cs"
```

```csharp include=samples/19-model-loading/Mesh.cs title="19-model-loading / Mesh.cs"
```

```csharp include=samples/19-model-loading/MainWindow.xaml.cs title="19-model-loading / MainWindow.xaml.cs"
```

```glsl include=samples/19-model-loading/shaders/model_loading.vs title="shaders/model_loading.vs"
```

```glsl include=samples/19-model-loading/shaders/model_loading.fs title="shaders/model_loading.fs"
```
:::
