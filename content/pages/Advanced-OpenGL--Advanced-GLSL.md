---
id: Advanced-OpenGL/Advanced-GLSL
title: Advanced GLSL
titleFa: GLSL پیشرفته (Advanced GLSL)
---

این فصل قرار نیست ویژگی‌های فوق‌پیشرفته و جذاب جدیدی نشانتان بدهد که کیفیت دیداری صحنه‌تان را به‌شدت بالا ببرد. این فصل کمابیش به چند جنبهٔ جالب GLSL و چند ترفند خوب می‌پردازد که ممکن است در تلاش‌های بعدی‌تان به کارتان بیایند. در واقع چند *نکتهٔ خوب برای دانستن* و *ویژگی‌هایی که می‌توانند زندگی شما را آسان‌تر کنند* هنگام ساختن برنامه‌های <bdi>OpenGL</bdi> همراه با GLSL.

چند **متغیر داخلی** (built-in variable) جالب، راه‌های جدید برای سازماندهی ورودی و خروجی shaderها و یک ابزار بسیار مفید به نام **uniform buffer objectها** را بررسی می‌کنیم.

## متغیرهای داخلی GLSL (GLSL's built-in variables)

shaderها به‌شدت pipeline‌ای هستند؛ اگر به داده‌ای از منبعی خارج از shader فعلی نیاز داشته باشیم باید داده را جابه‌جا کنیم. یاد گرفته‌ایم این کار را از طریق vertex attributeها، uniformها و samplerها انجام دهیم. با این حال چند متغیر اضافه هم توسط GLSL تعریف شده که با پیشوند `gl_` شروع می‌شوند و راه اضافه‌ای برای جمع‌آوری و/یا نوشتن داده به ما می‌دهند. تا اینجا در فصل‌ها دو تا از آن‌ها را دیده‌ایم: `gl_Position` که بردار خروجی vertex shader است و `gl_FragCoord` در fragment shader.

چند متغیر ورودی و خروجی داخلی جالب GLSL را بررسی می‌کنیم و توضیح می‌دهیم چطور ممکن است به کار ما بیایند. توجه کنید که همهٔ متغیرهای داخلی موجود در GLSL را بررسی نمی‌کنیم، پس اگر می‌خواهید همهٔ متغیرهای داخلی را ببینید می‌توانید به [ویکی](https://www.khronos.org/opengl/wiki/Built-in_Variable_(GLSL)) <bdi>OpenGL</bdi> نگاه کنید.

### متغیرهای vertex shader (Vertex shader variables)

قبلاً `gl_Position` را دیده‌ایم که بردار موقعیت خروجی در clip-space مربوط به vertex shader است. تنظیم `gl_Position` در vertex shader یک الزام سخت است اگر بخواهید چیزی روی صفحه رندر کنید. چیزی نیست که قبلاً ندیده باشیم.

#### gl_PointSize

یکی از primitiveهای رندری که می‌توانیم انتخاب کنیم `GL_POINTS` است که در آن هر vertex به‌تنهایی یک primitive است و به‌صورت یک نقطه رندر می‌شود. می‌توان اندازهٔ نقاطی را که رندر می‌شوند با تابع `glPointSize` در <bdi>OpenGL</bdi> تنظیم کرد، اما می‌توانیم این مقدار را در vertex shader هم تحت تأثیر قرار دهیم.

یک متغیر خروجی تعریف‌شده توسط GLSL `gl_PointSize` نام دارد که یک متغیر `float` است و می‌توانید با آن عرض و ارتفاع نقطه را بر حسب پیکسل تنظیم کنید. با تنظیم اندازهٔ نقطه در vertex shader کنترل ابعاد هر نقطه را به‌ازای هر vertex به دست می‌آوریم.

تأثیر گذاشتن بر اندازهٔ نقطه‌ها در vertex shader به‌طور پیش‌فرض غیرفعال است، اما اگر بخواهید آن را فعال کنید باید `GL_PROGRAM_POINT_SIZE` را در <bdi>OpenGL</bdi> فعال کنید:

```csharp
GL.Enable(EnableCap.ProgramPointSize);
```

یک مثال ساده برای تأثیرگذاری بر اندازهٔ نقطه‌ها این است که اندازهٔ نقطه را برابر مقدار z موقعیت clip-space قرار دهیم که برابر فاصلهٔ vertex تا بیننده است. در این صورت هرچه بیننده از vertexها دورتر شود اندازهٔ نقطه باید بزرگ‌تر شود.

```glsl
void main()
{
    gl_Position = projection * view * model * vec4(aPos, 1.0);    
    gl_PointSize = gl_Position.z;    
}
```

نتیجه این است که نقاطی که رسم کرده‌ایم هرچه از آن‌ها دورتر شویم بزرگ‌تر رندر می‌شوند:

![نقاط رسم‌شده در OpenGL که gl_PointSize آن‌ها در vertex shader تعیین شده است](assets/advanced-opengl/advanced_glsl_pointsize.png)

می‌توانید تصور کنید که تغییر اندازهٔ نقطه به‌ازای هر vertex برای تکنیک‌هایی مثل تولید ذرات (particle generation) جالب است.

#### gl_VertexID

`gl_Position` و `gl_PointSize` *متغیرهای خروجی* هستند، چون مقدارشان به‌عنوان خروجی vertex shader خوانده می‌شود؛ می‌توانیم با نوشتن در آن‌ها بر نتیجه تأثیر بگذاریم. vertex shader یک *متغیر ورودی* جالب هم به ما می‌دهد که فقط می‌توانیم از آن بخوانیم و `gl_VertexID` نام دارد.

متغیر صحیح `gl_VertexID` شناسهٔ فعلی vertexی را که در حال رسم آن هستیم نگه می‌دارد. هنگام *indexed rendering* (با `glDrawElements`) این متغیر index فعلی vertexی را که رسم می‌کنیم نگه می‌دارد. هنگام رسم بدون index (با `glDrawArrays`) این متغیر شمارهٔ vertex در حال پردازش از ابتدای فراخوانی رندر را نگه می‌دارد.

### متغیرهای fragment shader (Fragment shader variables)

درون fragment shader هم به چند متغیر جالب دسترسی داریم. GLSL دو متغیر ورودی جالب به نام‌های `gl_FragCoord` و `gl_FrontFacing` به ما می‌دهد.

#### gl_FragCoord

چند بار پیش‌تر هنگام بحث دربارهٔ depth testing `gl_FragCoord` را دیده‌ایم، چون مؤلفهٔ `z` بردار `gl_FragCoord` برابر مقدار depth آن fragment مشخص است. اما می‌توانیم از مؤلفه‌های x و y این بردار هم برای چند جلوهٔ جالب استفاده کنیم.

مؤلفه‌های `x` و `y` مربوط به `gl_FragCoord` مختصات fragment در فضای پنجره یا صفحه (window/screen-space) هستند که مبدأشان گوشهٔ پایین-چپ پنجره است. ما با `glViewport` یک پنجرهٔ رندر ۸۰۰×۶۰۰ مشخص کردیم، پس مختصات screen-space این fragment مقادیر `x` بین ۰ تا ۸۰۰ و مقادیر `y` بین ۰ تا ۶۰۰ خواهند داشت.

با استفاده از fragment shader می‌توانیم بر اساس مختصات صفحهٔ fragment یک مقدار رنگ متفاوت حساب کنیم. کاربرد رایج متغیر `gl_FragCoord` مقایسهٔ خروجی دیداری محاسبه‌های مختلف fragment است، همان‌طور که معمولاً در دموهای فنی دیده می‌شود. مثلاً می‌توانیم صفحه را به دو نیم کنیم، یک خروجی را در سمت چپ پنجره و خروجی دیگر را در سمت راست رندر کنیم. نمونه‌ای از یک fragment shader که بر اساس مختصات صفحهٔ fragment رنگ متفاوتی خروجی می‌دهد در زیر آمده است:

```glsl
void main()
{             
    if(gl_FragCoord.x < 400)
        FragColor = vec4(1.0, 0.0, 0.0, 1.0);
    else
        FragColor = vec4(0.0, 1.0, 0.0, 1.0);        
}
```

چون عرض پنجره برابر ۸۰۰ است، هر زمان مختصات x یک پیکسل کمتر از ۴۰۰ باشد حتماً در سمت چپ پنجره است و به آن fragment رنگ متفاوتی می‌دهیم.

![مکعب رسم‌شده در OpenGL با دو رنگ با استفاده از gl_FragCoord](assets/advanced-opengl/advanced_glsl_fragcoord.png)

حالا می‌توانیم دو نتیجهٔ کاملاً متفاوت از fragment shader حساب کنیم و هر کدام را در یک سمت پنجره نمایش دهیم. این مثلاً برای آزمایش تکنیک‌های مختلف نورپردازی عالی است.

#### gl_FrontFacing

متغیر ورودی جالب دیگر در fragment shader متغیر `gl_FrontFacing` است. در فصل [face culling](https://learnopengl.com/Advanced-OpenGL/Face-culling) گفتیم که <bdi>OpenGL</bdi> می‌تواند با winding order مربوط به vertexها تشخیص بدهد یک وجه، وجه جلو است یا وجه پشت. متغیر `gl_FrontFacing` به ما می‌گوید fragment فعلی بخشی از یک وجه front-facing است یا back-facing. مثلاً می‌توانیم تصمیم بگیریم برای همهٔ back faceها رنگ‌های متفاوتی خروجی بدهیم.

متغیر `gl_FrontFacing` از نوع `bool` است که اگر fragment بخشی از یک front face باشد `true` است و در غیر این صورت `false`. به این ترتیب می‌توانیم یک مکعب بسازیم که texture داخلش با بیرونش فرق دارد:

```glsl
#version 330 core
out vec4 FragColor;
  
in vec2 TexCoords;

uniform sampler2D frontTexture;
uniform sampler2D backTexture;

void main()
{             
    if(gl_FrontFacing)
        FragColor = texture(frontTexture, TexCoords);
    else
        FragColor = texture(backTexture, TexCoords);
}
```

اگر داخل container را نگاه کنیم، حالا می‌بینیم texture متفاوتی استفاده شده است.

![container در OpenGL که با gl_FrontFacing از دو texture متفاوت استفاده می‌کند](assets/advanced-opengl/advanced_glsl_frontfacing.png)

توجه کنید که اگر face culling را فعال کرده باشید نمی‌توانید هیچ وجهی را داخل container ببینید و استفاده از `gl_FrontFacing` در آن صورت بی‌معنی است.

#### gl_FragDepth

متغیر ورودی `gl_FragCoord` متغیری است که به ما اجازه می‌دهد مختصات screen-space را بخوانیم و مقدار depth fragment فعلی را به دست بیاوریم، اما یک متغیر **فقط‌خواندنی** است. نمی‌توانیم بر مختصات screen-space fragment اثر بگذاریم، اما می‌شود مقدار depth fragment را تنظیم کرد. GLSL یک متغیر خروجی به نام `gl_FragDepth` به ما می‌دهد که می‌توانیم با آن مقدار depth fragment را داخل shader به‌صورت دستی تنظیم کنیم.

برای تنظیم مقدار depth در shader، هر مقداری بین `0.0` و `1.0` را در متغیر خروجی می‌نویسیم:

```glsl
gl_FragDepth = 0.0; // this fragment now has a depth value of 0.0
```

اگر shader چیزی در `gl_FragDepth` ننویسد، متغیر به‌طور خودکار مقدارش را از `gl_FragCoord.z` می‌گیرد.

اما تنظیم دستی مقدار depth یک عیب بزرگ دارد. دلیلش این است که به‌محض اینکه در fragment shader در `gl_FragDepth` بنویسیم، <bdi>OpenGL</bdi> **early depth testing** را (که در فصل [depth testing](https://learnopengl.com/Advanced-OpenGL/Depth-testing) بحث شد) غیرفعال می‌کند. دلیل غیرفعال شدنش این است که <bdi>OpenGL</bdi> نمی‌تواند *پیش از* اجرای fragment shader بداند fragment چه مقدار depth خواهد داشت، چون fragment shader ممکن است این مقدار را عوض کند.

با نوشتن در `gl_FragDepth` باید این جریمهٔ کارایی را در نظر بگیرید. اما از <bdi>OpenGL</bdi> 4.2 به بعد، هنوز می‌توانیم تا حدی بین هر دو طرف میانجی‌گری کنیم؛ به این صورت که متغیر `gl_FragDepth` را در بالای fragment shader با یک **depth condition** دوباره اعلان (redeclare) کنیم:

```glsl
layout (depth_<condition>) out float gl_FragDepth;
```

این `condition` می‌تواند مقادیر زیر را بگیرد:

| Condition | توضیح (Description) |
|---|---|
| any | مقدار پیش‌فرض. Early depth testing غیرفعال است. |
| greater | فقط می‌توانید مقدار depth را نسبت به gl_FragCoord.z بزرگ‌تر کنید. |
| less | فقط می‌توانید مقدار depth را نسبت به gl_FragCoord.z کوچک‌تر کنید. |
| unchanged | اگر در gl_FragDepth بنویسید، دقیقاً gl_FragCoord.z را می‌نویسید. |

با مشخص کردن `greater` یا `less` به‌عنوان depth condition، <bdi>OpenGL</bdi> می‌تواند فرض کند که شما فقط مقادیر depthی بزرگ‌تر یا کوچک‌تر از مقدار depth خود fragment می‌نویسید. به این ترتیب <bdi>OpenGL</bdi> هنوز می‌تواند وقتی مقدار depth buffer در جهت دیگرِ `gl_FragCoord.z` قرار دارد، early depth testing انجام دهد.

نمونه‌ای که در آن مقدار depth را در fragment shader افزایش می‌دهیم اما باز هم می‌خواهیم بخشی از early depth testing حفظ شود، در fragment shader زیر نشان داده شده است:

```glsl
#version 420 core // note the GLSL version!
out vec4 FragColor;
layout (depth_greater) out float gl_FragDepth;

void main()
{             
    FragColor = vec4(1.0);
    gl_FragDepth = gl_FragCoord.z + 0.1;
}
```

توجه کنید که این ویژگی فقط از نسخهٔ <bdi>OpenGL</bdi> ۴.۲ یا بالاتر در دسترس است.

## Interface blockها (Interface blocks)

تا اینجا هر بار که داده‌ای را از vertex shader به fragment shader می‌فرستادیم چند متغیر ورودی/خروجی متناظر اعلان می‌کردیم. اعلان یکی‌یکی این متغیرها آسان‌ترین راه برای فرستادن داده از یک shader به shader دیگر است، اما وقتی برنامه‌ها بزرگ‌تر می‌شوند احتمالاً می‌خواهید بیش از چند متغیر بفرستید.

برای کمک به سازماندهی این متغیرها، GLSL چیزی به نام **interface block** به ما می‌دهد که اجازه می‌دهد متغیرها را با هم گروه کنیم. اعلان چنین interface blockی خیلی شبیه اعلان یک `struct` است، با این تفاوت که حالا بسته به اینکه block یک بلوک ورودی باشد یا خروجی، با کلیدواژهٔ `in` یا `out` اعلان می‌شود.

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 1) in vec2 aTexCoords;

uniform mat4 model;
uniform mat4 view;
uniform mat4 projection;

out VS_OUT
{
    vec2 TexCoords;
} vs_out;

void main()
{
    gl_Position = projection * view * model * vec4(aPos, 1.0);    
    vs_out.TexCoords = aTexCoords;
}
```

این بار یک interface block به نام `vs_out` اعلان کردیم که همهٔ متغیرهای خروجی‌ای را که می‌خواهیم به shader بعدی بفرستیم با هم گروه می‌کند. این مثال تا حدی پیش‌پاافتاده است، اما می‌توانید تصور کنید که به سازماندهی ورودی/خروجی shaderهایتان کمک می‌کند. همچنین وقتی بخواهیم ورودی/خروجی shader را در آرایه‌ها گروه کنیم مفید است، همان‌طور که در فصل [بعدی](https://learnopengl.com/Advanced-OpenGL/Geometry-Shader) دربارهٔ geometry shaderها خواهیم دید.

سپس باید یک interface block ورودی را هم در shader بعدی، یعنی fragment shader، اعلان کنیم. **نام block** (`VS_OUT`) باید در fragment shader همان باشد، اما **نام instance** (که در vertex shader `vs_out` بود) می‌تواند هر چیزی باشد که دوست داریم؛ و از نام‌های گیج‌کننده‌ای مثل `vs_out` برای یک struct در fragment shader که مقادیر ورودی دارد پرهیز می‌کنیم.

```glsl
#version 330 core
out vec4 FragColor;

in VS_OUT
{
    vec2 TexCoords;
} fs_in;

uniform sampler2D texture;

void main()
{             
    FragColor = texture(texture, fs_in.TexCoords);   
}
```

تا وقتی نام هر دو interface block یکی باشد، ورودی و خروجی متناظرشان با هم تطبیق داده می‌شوند. این ویژگی مفید دیگری است که به سازماندهی کدتان کمک می‌کند و هنگام عبور بین مرحله‌های مشخصی از shader مثل geometry shader کاربردی است.

## Uniform buffer objectها (Uniform buffer objects)

مدتی است از <bdi>OpenGL</bdi> استفاده می‌کنیم و چند ترفند جالب یاد گرفته‌ایم، اما چند مزاحمت هم دیده‌ایم. مثلاً وقتی بیش از یک shader استفاده می‌کنیم باید مدام متغیرهای uniform را تنظیم کنیم، در حالی که بیشتر آن‌ها برای هر shader دقیقاً یکی‌اند.

<bdi>OpenGL</bdi> ابزاری به نام **uniform buffer objectها** به ما می‌دهد که به ما اجازه می‌دهد مجموعه‌ای از متغیرهای uniform *سراسری* (global) اعلان کنیم که در هر تعداد shader program یکسان باقی می‌مانند. هنگام استفاده از uniform buffer objectها، uniformهای مربوطه را فقط **یک بار** در حافظهٔ ثابت GPU تنظیم می‌کنیم. هنوز باید uniformهایی را که برای هر shader منحصربه‌فردند دستی تنظیم کنیم. با این حال ساختن و پیکربندی یک uniform buffer object کمی کار می‌برد.

چون uniform buffer object یک buffer مثل هر buffer دیگری است، می‌توانیم آن را با `glGenBuffers` بسازیم، به buffer target ـِ `GL_UNIFORM_BUFFER` bind کنیم و همهٔ داده‌های uniform مربوطه را در buffer ذخیره کنیم. قواعد مشخصی دربارهٔ نحوهٔ ذخیرهٔ داده برای uniform buffer objectها وجود دارد که بعداً به آن می‌رسیم. ابتدا یک vertex shader ساده می‌گیریم و ماتریس‌های `projection` و `view` را در چیزی به نام **uniform block** ذخیره می‌کنیم:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;

layout (std140) uniform Matrices
{
    mat4 projection;
    mat4 view;
};

uniform mat4 model;

void main()
{
    gl_Position = projection * view * model * vec4(aPos, 1.0);
}
```

در بیشتر نمونه‌هایمان برای هر shader که استفاده می‌کنیم، در هر فریم یک ماتریس uniform از نوع projection و view تنظیم کرده‌ایم. این نمونهٔ عالی‌ای است از جایی که uniform buffer objectها مفید می‌شوند، چون حالا فقط یک بار باید این ماتریس‌ها را ذخیره کنیم.

اینجا یک uniform block به نام `Matrices` اعلان کردیم که دو ماتریس ۴×۴ را نگه می‌دارد. به متغیرهای داخل یک uniform block می‌توان مستقیماً و بدون پیشوند نام block دسترسی داشت. سپس این مقادیر ماتریس را جایی در کد <bdi>OpenGL</bdi> در یک buffer ذخیره می‌کنیم و هر shader که این uniform block را اعلان کند به ماتریس‌ها دسترسی دارد.

احتمالاً الان می‌پرسید عبارت `layout` `(std140)` یعنی چه. این عبارت می‌گوید uniform block فعلاً تعریف‌شده برای محتوایش از یک چیدمان حافظهٔ مشخص استفاده می‌کند؛ این عبارت **uniform block layout** را تنظیم می‌کند.

### چیدمان uniform block (Uniform block layout)

محتوای یک uniform block در یک شیء buffer ذخیره می‌شود که عملاً چیزی نیست جز یک تکه رزروشدهٔ حافظهٔ سراسری GPU. چون این تکه حافظه هیچ اطلاعاتی دربارهٔ نوع داده‌ای که نگه می‌دارد ندارد، باید به <bdi>OpenGL</bdi> بگوییم کدام بخش‌های حافظه با کدام متغیرهای uniform در shader متناظرند.

uniform block زیر را در یک shader تصور کنید:

```glsl
layout (std140) uniform ExampleBlock
{
    float value;
    vec3  vector;
    mat4  matrix;
    float values[3];
    bool  boolean;
    int   integer;
};
```

چیزی که می‌خواهیم بدانیم اندازه (بر حسب بایت) و offset (از ابتدای block) هر یک از این متغیرهاست تا بتوانیم آن‌ها را به ترتیب مربوطه در buffer قرار دهیم. اندازهٔ هر یک از عناصر در <bdi>OpenGL</bdi> به‌وضوح مشخص شده و مستقیماً با نوع‌های داده در ++C متناظر است؛ بردارها و ماتریس‌ها آرایه‌های (بزرگ) از float هستند. چیزی که <bdi>OpenGL</bdi> به‌وضوح مشخص نمی‌کند **فاصله‌گذاری** (spacing) بین متغیرهاست. این به سخت‌افزار اجازه می‌دهد متغیرها را هر طور که صلاح می‌داند جابه‌جا یا padding کند. مثلاً سخت‌افزار می‌تواند یک `vec3` را کنار یک `float` قرار دهد. همهٔ سخت‌افزارها نمی‌توانند این را مدیریت کنند و `vec3` را پیش از اضافه کردن `float` به آرایه‌ای از ۴ float پد می‌کنند. ویژگی عالی‌ای است، اما برای ما ناخوشایند.

به‌طور پیش‌فرض GLSL از یک چیدمان حافظهٔ uniform به نام چیدمان **shared** استفاده می‌کند؛ به این دلیل shared که وقتی offsetها توسط سخت‌افزار تعریف شدند، به‌طور یکسان بین چند برنامه *به اشتراک گذاشته می‌شوند*. در چیدمان shared، GLSL اجازه دارد برای بهینه‌سازی متغیرهای uniform را جابه‌جا کند، به شرط اینکه ترتیب متغیرها دست‌نخورده بماند. چون نمی‌دانیم هر متغیر uniform در چه offsetی خواهد بود، نمی‌دانیم uniform buffer را دقیقاً چطور پر کنیم. می‌توانیم این اطلاعات را با توابعی مثل `glGetUniformIndices` پرس‌وجو کنیم، اما رویکردی که در این فصل در پیش می‌گیریم این نیست.

با اینکه چیدمان shared چند بهینه‌سازی صرفه‌جویانه در فضا به ما می‌دهد، باید offset هر متغیر uniform را پرس‌وجو کنیم که کار زیادی می‌شود. اما رویه‌ٔ عمومی این است که از چیدمان shared استفاده نکنیم و از چیدمان **std140** استفاده کنیم. چیدمان std140 چیدمان حافظهٔ هر نوع متغیر را با استانداردسازی offsetهای آن‌ها بر اساس مجموعه‌ای از قواعد **به‌صراحت** تعیین می‌کند. چون این استاندارد است، می‌توانیم offsetهای هر متغیر را دستی به دست بیاوریم.

هر متغیر یک **base alignment** دارد که برابر فضایی است که متغیر (با احتساب padding) درون یک uniform block با قواعد چیدمان std140 اشغال می‌کند. برای هر متغیر **aligned offset** را حساب می‌کنیم: offset بایتی متغیر از ابتدای block. aligned offset بایتی یک متغیر **باید** مضربی از base alignment آن باشد. کمی پیچیده به نظر می‌رسد، اما به‌زودی مثال‌هایی می‌بینیم که روشنش می‌کنند.

قواعد دقیق چیدمان را می‌توانید در مشخصات uniform buffer در <bdi>OpenGL</bdi> [اینجا](http://www.opengl.org/registry/specs/ARB/uniform_buffer_object.txt) پیدا کنید، اما رایج‌ترین قواعد را در ادامه فهرست می‌کنیم. هر نوع متغیر در GLSL مثل `int`، `float` و `bool` به‌صورت کمیتی چهاربایتی تعریف شده است و هر موجودیت ۴ بایتی با `N` نمایش داده می‌شود.

| Type | قاعدهٔ چیدمان (Layout rule) |
|---|---|
| اسکالر، مثل int یا bool | هر اسکالر base alignment برابر N دارد. |
| بردار (Vector) | یا 2N یا 4N. یعنی vec3 دارای base alignment برابر 4N است. |
| آرایه‌ای از اسکالرها یا بردارها | هر عنصر base alignment برابر با base alignment یک vec4 دارد. |
| ماتریس‌ها (Matrices) | به‌صورت یک آرایهٔ بزرگ از بردارهای ستونی ذخیره می‌شوند که base alignment هر یک از این بردارها برابر vec4 است. |
| Struct | برابر اندازهٔ محاسبه‌شدهٔ عناصرش طبق قواعد قبلی، اما padding شده تا مضربی از اندازهٔ یک vec4 شود. |

مثل بیشتر مشخصات <bdi>OpenGL</bdi>، با یک مثال راحت‌تر فهمیده می‌شود. همان uniform block به نام `ExampleBlock` را که قبلاً معرفی کردیم می‌گیریم و aligned offset هر یک از اعضایش را با چیدمان std140 حساب می‌کنیم:

```glsl
layout (std140) uniform ExampleBlock
{
                     // base alignment  // aligned offset
    float value;     // 4               // 0 
    vec3 vector;     // 16              // 16  (offset must be multiple of 16 so 4->16)
    mat4 matrix;     // 16              // 32  (column 0)
                     // 16              // 48  (column 1)
                     // 16              // 64  (column 2)
                     // 16              // 80  (column 3)
    float values[3]; // 16              // 96  (values[0])
                     // 16              // 112 (values[1])
                     // 16              // 128 (values[2])
    bool boolean;    // 4               // 144
    int integer;     // 4               // 148
};
```

به‌عنوان تمرین سعی کنید خودتان مقادیر offset را حساب کنید و با این جدول مقایسه کنید. با این مقادیر offset محاسبه‌شده، بر اساس قواعد چیدمان std140، می‌توانیم buffer را با داده در offsetهای مناسب با توابعی مثل `glBufferSubData` پر کنیم. هرچند std140 کارآمدترین نیست، اما تضمین می‌کند چیدمان حافظه در هر برنامه‌ای که این uniform block را اعلان کرده یکسان می‌ماند.

با اضافه کردن عبارت `layout` `(std140)` در تعریف uniform block به <bdi>OpenGL</bdi> می‌گوییم این uniform block از چیدمان std140 استفاده می‌کند. دو چیدمان دیگر هم برای انتخاب وجود دارد که از ما می‌خواهند پیش از پر کردن bufferها هر offset را پرس‌وجو کنیم. چیدمان `shared` را قبلاً دیده‌ایم و چیدمان باقی‌مانده `packed` است. هنگام استفاده از چیدمان `packed` تضمینی نیست که چیدمان بین برنامه‌ها یکسان بماند (shared نیست)، چون به کامپایلر اجازه می‌دهد متغیرهای uniform را از uniform block حذف و بهینه کند که ممکن است برای هر shader فرق کند.

### استفاده از uniform bufferها (Using uniform buffers)

uniform blockها را تعریف کردیم و چیدمان حافظه‌شان را مشخص کردیم، اما هنوز دربارهٔ اینکه واقعاً چطور از آن‌ها استفاده کنیم صحبت نکرده‌ایم.

ابتدا باید یک uniform buffer object بسازیم که با `glGenBuffers` آشنا انجام می‌شود. وقتی یک شیء buffer داریم آن را به target ـِ `GL_UNIFORM_BUFFER` bind می‌کنیم و با صدا زدن `glBufferData` حافظهٔ کافی تخصیص می‌دهیم.

```csharp
int uboExampleBlock = GL.GenBuffer();
GL.BindBuffer(BufferTarget.UniformBuffer, uboExampleBlock);
GL.BufferData(BufferTarget.UniformBuffer, 152, IntPtr.Zero, BufferUsageHint.StaticDraw); // allocate 152 bytes of memory
GL.BindBuffer(BufferTarget.UniformBuffer, 0);
```

حالا هر زمان بخواهیم داده‌ای را در buffer به‌روز یا درج کنیم، به `uboExampleBlock` bind می‌کنیم و با `glBufferSubData` حافظه‌اش را به‌روز می‌کنیم. فقط یک بار باید این uniform buffer را به‌روز کنیم و همهٔ shaderهایی که از این buffer استفاده می‌کنند حالا از داده‌های به‌روزشدهٔ آن استفاده می‌کنند. اما <bdi>OpenGL</bdi> از کجا می‌داند کدام uniform bufferها با کدام uniform blockها متناظرند؟

در context ـِ <bdi>OpenGL</bdi> تعدادی **binding point** تعریف شده که می‌توانیم uniform buffer را به آن‌ها لینک کنیم. وقتی یک uniform buffer ساختیم آن را به یکی از این binding pointها لینک می‌کنیم و uniform block داخل shader را هم به همان binding point لینک می‌کنیم و به این ترتیب آن‌ها را به هم وصل می‌کنیم. نمودار زیر این را نشان می‌دهد:

![نمودار binding pointهای uniform در OpenGL](assets/advanced-opengl/advanced_glsl_binding_points.png)

همان‌طور که می‌بینید می‌توانیم چند uniform buffer را به binding pointهای مختلف bind کنیم. چون shader A و shader B هر دو یک uniform block لینک‌شده به binding point ـِ `0` یکسان دارند، uniform blockهایشان داده‌های uniform یکسانی را که در `uboMatrices` است به اشتراک می‌گذارند؛ شرطش این است که هر دو shader همان uniform block ـِ `Matrices` را تعریف کرده باشند.

برای تنظیم یک uniform block در shader روی یک binding point مشخص، `glUniformBlockBinding` را صدا می‌زنیم که یک شیء program، یک اندیس uniform block و binding point مورد نظر برای لینک را می‌گیرد. **اندیس uniform block** (uniform block index) اندیس موقعیت uniform block تعریف‌شده در shader است. می‌توان آن را با صدا زدن `glGetUniformBlockIndex` به دست آورد که یک شیء program و نام uniform block را می‌پذیرد. می‌توانیم uniform block ـِ `Lights` موجود در نمودار را به این صورت روی binding point شمارهٔ `2` تنظیم کنیم:

```csharp
int lightsIndex = GL.GetUniformBlockIndex(shaderA.Id, "Lights");
GL.UniformBlockBinding(shaderA.Id, lightsIndex, 2);
```

توجه کنید که باید این فرایند را برای **هر** shader تکرار کنیم.

:::note
از نسخهٔ ۴.۲ <bdi>OpenGL</bdi> به بعد می‌توان binding point یک uniform block را با افزودن یک layout specifier دیگر به‌صراحت در خود shader ذخیره کرد و از صدا زدن `glGetUniformBlockIndex` و `glUniformBlockBinding` بی‌نیاز شد. کد زیر binding point مربوط به uniform block ـِ `Lights` را به‌صراحت تنظیم می‌کند:

```glsl
layout(std140, binding = 2) uniform Lights { ... };
```
:::

سپس باید uniform buffer object را به همان binding point هم bind کنیم، و این کار با `glBindBufferBase` یا `glBindBufferRange` انجام می‌شود.

```csharp
GL.BindBufferBase(BufferRangeTarget.UniformBuffer, 2, uboExampleBlock);
// or
GL.BindBufferRange(BufferRangeTarget.UniformBuffer, 2, uboExampleBlock, 0, 152);
```

تابع `glBindbufferBase` یک target، یک اندیس binding point و یک uniform buffer object می‌خواهد. این تابع `uboExampleBlock` را به binding point ـِ `2` لینک می‌کند؛ از این لحظه، هر دو سمت binding point به هم لینک شده‌اند. همچنین می‌توانید از `glBindBufferRange` استفاده کنید که پارامترهای اضافهٔ offset و size می‌خواهد؛ به این ترتیب می‌توانید فقط یک محدودهٔ مشخص از uniform buffer را به یک binding point bind کنید. با `glBindBufferRange` می‌توانید چند uniform block مختلف را به یک uniform buffer object واحد لینک کنید.

حالا که همه‌چیز تنظیم شده، می‌توانیم شروع به افزودن داده به uniform buffer کنیم. می‌توانیم همهٔ داده را به‌صورت یک آرایهٔ بایت اضافه کنیم، یا هر زمان دلمان خواست با `glBufferSubData` بخش‌هایی از buffer را به‌روز کنیم. برای به‌روز کردن متغیر uniform ـِ `boolean` می‌توانیم uniform buffer object را به این صورت به‌روز کنیم:

```csharp
GL.BindBuffer(BufferTarget.UniformBuffer, uboExampleBlock);
int b = 1; // bools in GLSL are represented as 4 bytes, so we store it in an integer
GL.BufferSubData(BufferTarget.UniformBuffer, 144, 4, ref b);
GL.BindBuffer(BufferTarget.UniformBuffer, 0);
```

و همین رویه برای همهٔ متغیرهای uniform دیگر داخل uniform block هم صدق می‌کند، اما با آرگومان‌های محدودهٔ متفاوت.

### یک مثال ساده (A simple example)

پس بیایید یک مثال واقعی از uniform buffer objectها نشان دهیم. اگر به همهٔ نمونه‌کدهای قبلی نگاه کنیم، مدام از ۳ ماتریس استفاده کرده‌ایم: ماتریس‌های projection، view و model. از میان همهٔ این ماتریس‌ها فقط ماتریس model مرتب عوض می‌شود. اگر چند shader داشته باشیم که از همین مجموعهٔ ماتریس‌ها استفاده می‌کنند، احتمالاً بهتر است از uniform buffer objectها استفاده کنیم.

ماتریس‌های projection و view را در یک uniform block به نام `Matrices` ذخیره می‌کنیم. ماتریس model را در آن ذخیره نمی‌کنیم، چون ماتریس model معمولاً بین shaderها مرتب عوض می‌شود، پس واقعاً از uniform buffer objectها سود نمی‌بریم.

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;

layout (std140) uniform Matrices
{
    mat4 projection;
    mat4 view;
};
uniform mat4 model;

void main()
{
    gl_Position = projection * view * model * vec4(aPos, 1.0);
}
```

چیز زیادی اینجا نیست، جز اینکه حالا از یک uniform block با چیدمان std140 استفاده می‌کنیم. کاری که در برنامهٔ نمونه‌مان می‌کنیم نمایش ۴ مکعب است که هر مکعب با یک shader program متفاوت نمایش داده می‌شود. هر یک از ۴ shader program از یک vertex shader یکسان استفاده می‌کنند، اما هر کدام یک fragment shader منحصربه‌فرد دارند که فقط یک رنگ را خروجی می‌دهد که برای هر shader فرق دارد.

ابتدا uniform block مربوط به vertex shaderها را روی binding point ـِ `0` تنظیم می‌کنیم. توجه کنید که باید این کار را برای هر shader انجام دهیم:

```csharp
int uniformBlockIndexRed    = GL.GetUniformBlockIndex(shaderRed.Id, "Matrices");
int uniformBlockIndexGreen  = GL.GetUniformBlockIndex(shaderGreen.Id, "Matrices");
int uniformBlockIndexBlue   = GL.GetUniformBlockIndex(shaderBlue.Id, "Matrices");
int uniformBlockIndexYellow = GL.GetUniformBlockIndex(shaderYellow.Id, "Matrices");

GL.UniformBlockBinding(shaderRed.Id,    uniformBlockIndexRed, 0);
GL.UniformBlockBinding(shaderGreen.Id,  uniformBlockIndexGreen, 0);
GL.UniformBlockBinding(shaderBlue.Id,   uniformBlockIndexBlue, 0);
GL.UniformBlockBinding(shaderYellow.Id, uniformBlockIndexYellow, 0);
```

سپس خود uniform buffer object را می‌سازیم و آن buffer را به binding point ـِ `0` bind می‌کنیم:

```csharp
int uboMatrices = GL.GenBuffer();

GL.BindBuffer(BufferTarget.UniformBuffer, uboMatrices);
GL.BufferData(BufferTarget.UniformBuffer, 2 * Unsafe.SizeOf<Matrix4>(), IntPtr.Zero, BufferUsageHint.StaticDraw);
GL.BindBuffer(BufferTarget.UniformBuffer, 0);

GL.BindBufferRange(BufferRangeTarget.UniformBuffer, 0, uboMatrices, 0, 2 * Unsafe.SizeOf<Matrix4>());
```

ابتدا حافظهٔ کافی برای buffer تخصیص می‌دهیم که برابر ۲ برابر اندازهٔ `glm::mat4` است. اندازهٔ انواع ماتریس در GLM مستقیماً با `mat4` در GLSL متناظر است. سپس یک محدودهٔ مشخص از buffer را، که در اینجا کل buffer است، به binding point ـِ `0` لینک می‌کنیم.

حالا تنها کاری که مانده پر کردن buffer است. اگر مقدار *field of view* در ماتریس projection را ثابت نگه داریم (پس دیگر zoom دوربین نداشته باشیم)، فقط یک بار باید آن را در برنامه‌مان به‌روز کنیم؛ یعنی فقط یک بار هم باید آن را در buffer درج کنیم. چون از قبل حافظهٔ کافی در شیء buffer تخصیص داده‌ایم، می‌توانیم قبل از ورود به حلقهٔ رندر از `glBufferSubData` برای ذخیرهٔ ماتریس projection استفاده کنیم:

```csharp
Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(MathHelper.DegreesToRadians(45.0f), (float)width / height, 0.1f, 100.0f);
GL.BindBuffer(BufferTarget.UniformBuffer, uboMatrices);
GL.BufferSubData(BufferTarget.UniformBuffer, 0, Unsafe.SizeOf<Matrix4>(), ref projection);
GL.BindBuffer(BufferTarget.UniformBuffer, 0);
```

اینجا نیمهٔ اول uniform buffer را با ماتریس projection پر می‌کنیم. سپس پیش از رندر اشیا در هر فریم، نیمهٔ دوم buffer را با ماتریس view به‌روز می‌کنیم:

```csharp
Matrix4 view = camera.GetViewMatrix();
GL.BindBuffer(BufferTarget.UniformBuffer, uboMatrices);
GL.BufferSubData(BufferTarget.UniformBuffer, Unsafe.SizeOf<Matrix4>(), Unsafe.SizeOf<Matrix4>(), ref view);
GL.BindBuffer(BufferTarget.UniformBuffer, 0);
```

و تمام. uniform buffer objectها همین بود. هر vertex shader که یک uniform block ـِ `Matrices` داشته باشد اکنون داده‌های ذخیره‌شده در `uboMatrices` را در خود دارد. پس اگر اکنون ۴ مکعب را با ۴ shader مختلف رسم کنیم، ماتریس‌های projection و view آن‌ها یکسان خواهد بود:

```csharp
GL.BindVertexArray(cubeVAO);
shaderRed.Use();
Matrix4 model = Matrix4.CreateTranslation(-0.75f, 0.75f, 0.0f); // move top-left
shaderRed.SetMatrix4("model", model);
GL.DrawArrays(PrimitiveType.Triangles, 0, 36);
// ... draw Green Cube
// ... draw Blue Cube
// ... draw Yellow Cube
```

تنها uniformی که هنوز باید تنظیم کنیم uniform ـِ `model` است. استفاده از uniform buffer objectها در سناریویی مثل این، تعداد زیادی فراخوانی uniform را برای هر shader کم می‌کند. نتیجه چیزی شبیه این است:

![تصویر ۴ مکعب که uniformهایشان با uniform buffer objectهای OpenGL تنظیم شده است](assets/advanced-opengl/advanced_glsl_uniform_buffer_objects.png)

هر یک از مکعب‌ها با translate کردن ماتریس model به یک سمت پنجره منتقل شده‌اند و به لطف fragment shaderهای متفاوت، رنگشان برای هر شیء فرق دارد. این یک سناریوی نسبتاً ساده است که در آن می‌توانیم از uniform buffer objectها استفاده کنیم، اما هر برنامهٔ رندر بزرگی ممکن است صدها shader program فعال داشته باشد، و آنجاست که uniform buffer objectها واقعاً می‌درخشند.

کد منبع کامل برنامهٔ نمونهٔ uniform را می‌توانید از [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/8.advanced_glsl_ubo/advanced_glsl_ubo.cpp) ببینید.

uniform buffer objectها چند مزیت نسبت به uniformهای تکی دارند. اول اینکه تنظیم تعداد زیادی uniform به‌صورت یک‌جا سریع‌تر از تنظیم چند uniform به‌صورت یکی‌یکی است. دوم اینکه اگر بخواهید یک uniform یکسان را در چند shader تغییر دهید، تغییر دادن آن یک بار در یک uniform buffer بسیار آسان‌تر است. مزیت آخری که فوراً آشکار نیست این است که می‌توانید در shaderهایی که از uniform buffer object استفاده می‌کنند uniformهای بسیار بیشتری به کار ببرید. <bdi>OpenGL</bdi> محدودیتی برای مقدار داده‌های uniform دارد که می‌تواند مدیریت کند و با `GL_MAX_VERTEX_UNIFORM_COMPONENTS` می‌توان آن را پرس‌وجو کرد. هنگام استفاده از uniform buffer objectها این محدودیت بسیار بالاتر است. بنابراین هر زمان به حداکثر تعداد uniformها رسیدید (مثلاً هنگام skeletal animation) همیشه uniform buffer objectها هستند.

:::translator-note
**نمونهٔ C# این فصل:** `samples/27-advanced-glsl-ubo` — همان برنامهٔ رسمی مثال UBO: ۴ مکعب (قرمز، سبز، آبی، زرد) با ۴ shader program که یک vertex shader مشترک و fragment shaderهای تک‌رنگ دارند؛ ماتریس‌های `projection` و `view` فقط در یک uniform buffer (binding point صفر) هستند و فقط `model` برای هر مکعب جدا تنظیم می‌شود. دوربین و ورودی مثل نمونه‌های قبلی است (کلیک: گرفتن ماوس، `WASD`، `Esc`). داده‌های vertex (فقط position) و shaderها از همان برنامهٔ رسمی در مخزن GitHub متن‌باز LearnOpenGL گرفته شده‌اند.

- **ماتریس projection در WPF:** متن می‌گوید چون *field of view* ثابت است ماتریس projection را فقط یک بار پیش از حلقه می‌نویسیم. در WPF اندازهٔ کنترل (و در نتیجه aspect ratio) تغییر می‌کند، پس نمونه ماتریس projection را در همان `GlControl_OnRender` فقط هنگامی دوباره در UBO می‌نویسد که `PixelSize` عوض شود (و بار اول). ماتریس view هر فریم به‌روز می‌شود. (zoom با چرخ ماوس در این نمونه استفاده نمی‌شود؛ میدان دید ثابت ۴۵ درجه است.)
- **معادل‌های OpenTK** (در مستندات XML بستهٔ OpenTK.Graphics 4.9.4 بررسی شد): `GL_UNIFORM_BUFFER` ← `BufferTarget.UniformBuffer` برای `BindBuffer/BufferData/BufferSubData` اما `BufferRangeTarget.UniformBuffer` برای `BindBufferBase` و `BindBufferRange`؛ `glGetUniformBlockIndex` ← `GL.GetUniformBlockIndex(int program, string name)`؛ `glUniformBlockBinding` ← `GL.UniformBlockBinding(int program, int blockIndex, int binding)`؛ `GL_PROGRAM_POINT_SIZE` ← `EnableCap.ProgramPointSize`؛ `sizeof(glm::mat4)` ← `Unsafe.SizeOf<Matrix4>()` (۶۴ بایت)؛ `glm::value_ptr(m)` ← `ref m` در `GL.BufferSubData<T>(..., ref T)`.
- **چیدمان ماتریس در UBO:** چون OpenTK بردار سطری است و `transpose: false` می‌گذاریم، حافظهٔ `Matrix4` عیناً همان حافظه‌ای است که GLSL در یک `mat4` (ستونی) از `std140` انتظار دارد؛ پس همان ترتیب `projection * view * model * v` در GLSL درست کار می‌کند و `Matrix4` را بدون transpose در UBO می‌نویسیم.
- **`gl_FragCoord`:** مقدار `400` در مثال متن برای پنجرهٔ ۸۰۰×۶۰۰ است. در WPF اندازهٔ واقعی framebuffer (`FrameBufferWidth` با احتساب DPI) متفاوت است؛ اگر همین مثال را آزمایش می‌کنید مقدار را از `uniform` بگیرید (مثلاً نصف عرض framebuffer).
- **نسخهٔ GLSL و OpenGL:** نمونه‌ها context نسخهٔ 3.3 می‌سازند. UBO از نسخهٔ 3.1 در دسترس است، پس مشکلی نیست؛ اما مثال `depth_greater` و `layout(binding = 2)` متن نیاز به OpenGL 4.2 دارند و در نمونه استفاده نشده‌اند (برای آن‌ها `MajorVersion=4, MinorVersion=2` در `GLWpfControlSettings` لازم است).
- **نام `texture` در بلوک interface:** `uniform sampler2D texture;` و `texture(texture, ...)` در متن اصلی چنین نوشته شده؛ این نام با تابع داخلی `texture` تداخل دارد و روی بعضی درایورها خطا می‌دهد؛ برای کد واقعی نام دیگری (مثلاً `diffuseTexture`) بگذارید. متن را همان‌طور که هست ترجمه کردیم.
- تمرین‌ها و سایر قطعه‌کدها (مثل `gl_PointSize`) نمونهٔ جدا ندارند. کد نمونه روی ماشین ما کامپایل یا اجرا نشده است.
:::

:::tabs
```csharp include=samples/27-advanced-glsl-ubo/MainWindow.xaml.cs title="27-advanced-glsl-ubo / MainWindow.xaml.cs"
```

```glsl include=samples/27-advanced-glsl-ubo/shaders/advanced_glsl.vs title="shaders/advanced_glsl.vs"
```

```glsl include=samples/27-advanced-glsl-ubo/shaders/red.fs title="shaders/red.fs"
```

```glsl include=samples/27-advanced-glsl-ubo/shaders/green.fs title="shaders/green.fs"
```

```glsl include=samples/27-advanced-glsl-ubo/shaders/blue.fs title="shaders/blue.fs"
```

```glsl include=samples/27-advanced-glsl-ubo/shaders/yellow.fs title="shaders/yellow.fs"
```
:::
