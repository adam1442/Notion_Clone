---
id: Advanced-OpenGL/Geometry-Shader
title: Geometry Shader
titleFa: Geometry Shader
---

بین vertex shader و fragment shader یک مرحلهٔ shader اختیاری وجود دارد به نام **geometry shader**. یک geometry shader به‌عنوان ورودی مجموعه‌ای از vertexها را می‌گیرد که یک primitive واحد را می‌سازند، مثلاً یک نقطه یا یک مثلث. سپس geometry shader می‌تواند این vertexها را هر طور که صلاح می‌داند تبدیل کند و بعد به مرحلهٔ shader بعدی بفرستد. چیزی که geometry shader را جالب می‌کند این است که می‌تواند primitive اصلی (مجموعهٔ vertexها) را به primitiveهایی کاملاً متفاوت تبدیل کند و حتی تعداد vertexهای بیشتری از آنچه در ابتدا داده شده بود تولید کند.

بیایید بدون مقدمه شما را وسط ماجرا بیندازیم و یک نمونه geometry shader نشان بدهیم:

```glsl
#version 330 core
layout (points) in;
layout (line_strip, max_vertices = 2) out;

void main() {    
    gl_Position = gl_in[0].gl_Position + vec4(-0.1, 0.0, 0.0, 0.0); 
    EmitVertex();

    gl_Position = gl_in[0].gl_Position + vec4( 0.1, 0.0, 0.0, 0.0);
    EmitVertex();
    
    EndPrimitive();
}
```

در ابتدای یک geometry shader باید نوع primitive ورودی را که از vertex shader دریافت می‌کنیم اعلام کنیم. این کار را با اعلام یک layout specifier پیش از کلیدواژهٔ `in` انجام می‌دهیم. این input layout qualifier می‌تواند هر یک از مقادیر primitive زیر را بپذیرد:

- `points`: هنگام رسم primitiveهای `GL_POINTS` (`1`).
- `lines`: هنگام رسم `GL_LINES` یا `GL_LINE_STRIP` (`2`).
- `lines_adjacency`: `GL_LINES_ADJACENCY` یا `GL_LINE_STRIP_ADJACENCY` (`4`).
- `triangles`: `GL_TRIANGLES`، `GL_TRIANGLE_STRIP` یا `GL_TRIANGLE_FAN` (`3`).
- `triangles_adjacency`: `GL_TRIANGLES_ADJACENCY` یا `GL_TRIANGLE_STRIP_ADJACENCY` (`6`).

این‌ها تقریباً همهٔ primitiveهای رندری هستند که می‌توانیم به فراخوانی‌های رسمی مثل `glDrawArrays` بدهیم. اگر انتخاب کرده‌ایم vertexها را به‌صورت `GL_TRIANGLES` رسم کنیم، باید input qualifier را `triangles` بگذاریم. عددی که داخل پرانتز آمده نشان‌دهندهٔ حداقل تعداد vertexهایی است که یک primitive واحد دارد.

همچنین باید نوع primitiveای را که geometry shader خروجی می‌دهد مشخص کنیم و این کار را با یک layout specifier پیش از کلیدواژهٔ `out` انجام می‌دهیم. مثل input layout qualifier، output layout qualifier هم می‌تواند چند مقدار primitive را بپذیرد:

- `points`
- `line_strip`
- `triangle_strip`

تنها با همین ۳ output specifier می‌توانیم تقریباً هر شکلی را که بخواهیم از primitiveهای ورودی بسازیم. مثلاً برای تولید یک مثلث واحد، `triangle_strip` را به‌عنوان خروجی مشخص می‌کنیم و ۳ vertex خروجی می‌دهیم.

geometry shader همچنین انتظار دارد یک حداکثر برای تعداد vertexهایی که خروجی می‌دهد تعیین کنیم (اگر از این عدد بیشتر شوید، <bdi>OpenGL</bdi> *vertexهای اضافه* را رسم نمی‌کند)؛ این را هم می‌توانیم داخل layout qualifier کلیدواژهٔ `out` بنویسیم. در این مورد خاص، یک `line_strip` با حداکثر ۲ vertex خروجی می‌دهیم.

:::note
اگر نمی‌دانید line strip چیست: line strip مجموعه‌ای از نقاط را به هم وصل می‌کند تا بین آن‌ها یک خط پیوسته ساخته شود و حداقل به ۲ نقطه نیاز دارد. هر نقطهٔ اضافه یک خط جدید بین نقطهٔ جدید و نقطهٔ قبلی می‌سازد، همان‌طور که در تصویر زیر با ۵ نقطهٔ vertex می‌بینید:

![تصویر primitive از نوع line_strip در geometry shader](assets/advanced-opengl/geometry_shader_line_strip.png)
:::

برای اینکه نتایج معناداری بسازیم، به راهی نیاز داریم که خروجی مرحلهٔ shader قبلی را بخوانیم. GLSL یک متغیر **built-in** به نام `gl_in` در اختیارمان می‌گذارد که در داخل (احتمالاً) چیزی شبیه این است:

```glsl
in gl_Vertex
{
    vec4  gl_Position;
    float gl_PointSize;
    float gl_ClipDistance[];
} gl_in[];
```

اینجا به‌صورت یک **interface block** اعلام شده است (که در فصل [قبل](https://learnopengl.com/Advanced-OpenGL/Advanced-GLSL) دربارهٔ آن صحبت کردیم) و چند متغیر جالب دارد که جالب‌ترین آن‌ها `gl_Position` است؛ همان برداری که آن را به‌عنوان خروجی vertex shader تنظیم کردیم.

توجه کنید که این متغیر به‌صورت یک آرایه اعلام شده است، چون بیشتر primitiveهای رندر بیش از ۱ vertex دارند. geometry shader **همهٔ** vertexهای یک primitive را به‌عنوان ورودی دریافت می‌کند.

با استفاده از داده‌های vertex که از مرحلهٔ vertex shader می‌آید می‌توانیم با ۲ تابع geometry shader به نام‌های `EmitVertex` و `EndPrimitive` داده‌های جدید تولید کنیم. geometry shader انتظار دارد دست‌کم یکی از primitiveهایی را که به‌عنوان خروجی تعیین کرده‌اید تولید/خروجی کنید. در مورد ما می‌خواهیم دست‌کم یک primitive از نوع line strip تولید کنیم.

```glsl
#version 330 core
layout (points) in;
layout (line_strip, max_vertices = 2) out;
  
void main() {    
    gl_Position = gl_in[0].gl_Position + vec4(-0.1, 0.0, 0.0, 0.0); 
    EmitVertex();

    gl_Position = gl_in[0].gl_Position + vec4( 0.1, 0.0, 0.0, 0.0);
    EmitVertex();
    
    EndPrimitive();
}
```

هر بار که `EmitVertex` را صدا می‌زنیم، برداری که همان لحظه در `gl_Position` قرار دارد به primitive خروجی اضافه می‌شود. هر وقت `EndPrimitive` صدا زده شود، همهٔ vertexهایی که برای این primitive emit شده‌اند در primitive رندر خروجی‌ای که مشخص شده ترکیب می‌شوند. با صدا زدن مکرر `EndPrimitive` پس از یک یا چند فراخوانی `EmitVertex` می‌توان چند primitive تولید کرد. این مورد خاص دو vertex را emit می‌کند که با یک offset کوچک از موقعیت vertex اصلی جابه‌جا شده‌اند و سپس `EndPrimitive` را صدا می‌زند و این دو vertex را در یک line strip با ۲ vertex ترکیب می‌کند.

حالا که (تا حدی) می‌دانید geometry shaderها چگونه کار می‌کنند، احتمالاً می‌توانید حدس بزنید این geometry shader چه می‌کند. این geometry shader یک primitive نقطه‌ای را به‌عنوان ورودی می‌گیرد و یک primitive خط افقی می‌سازد که نقطهٔ ورودی در مرکز آن است. اگر آن را رندر کنیم چیزی شبیه این می‌شود:

![رسم خط از نقطه با geometry shader در OpenGL](assets/advanced-opengl/geometry_shader_lines.png)

هنوز چندان چشمگیر نیست، اما جالب است بدانید این خروجی فقط با فراخوانی رندر زیر تولید شده است:

```csharp
GL.DrawArrays(PrimitiveType.Points, 0, 4);
```

با اینکه این مثال نسبتاً ساده است، نشان می‌دهد چگونه می‌توانیم با geometry shaderها شکل‌های جدید را (به‌صورت پویا) در لحظه تولید کنیم. در ادامهٔ همین فصل چند جلوهٔ جالب را که با geometry shaderها می‌توان ساخت بررسی می‌کنیم، اما فعلاً با یک مثال ساده شروع می‌کنیم.

### استفاده از geometry shaderها

برای نشان دادن کاربرد geometry shader، یک صحنهٔ واقعاً ساده رندر می‌کنیم که در آن ۴ نقطه را روی صفحهٔ z در normalized device coordinates رسم می‌کنیم. مختصات این نقطه‌ها این‌هاست:

```csharp
float[] points =
[
    -0.5f,  0.5f, // top-left
     0.5f,  0.5f, // top-right
     0.5f, -0.5f, // bottom-right
    -0.5f, -0.5f  // bottom-left
];
```

vertex shader باید نقطه‌ها را روی صفحهٔ z رسم کند، پس یک vertex shader ساده می‌سازیم:

```glsl
#version 330 core
layout (location = 0) in vec2 aPos;

void main()
{
    gl_Position = vec4(aPos.x, aPos.y, 0.0, 1.0); 
}
```

و رنگ سبز را برای همهٔ نقطه‌ها خروجی می‌دهیم که مستقیماً در fragment shader کد می‌کنیم:

```glsl
#version 330 core
out vec4 FragColor;

void main()
{
    FragColor = vec4(0.0, 1.0, 0.0, 1.0);   
}
```

یک VAO و یک VBO برای داده‌های vertex نقطه‌ها بسازید و سپس با `glDrawArrays` آن‌ها را رسم کنید:

```csharp
shader.Use();
GL.BindVertexArray(vao);
GL.DrawArrays(PrimitiveType.Points, 0, 4);
```

نتیجه یک صحنهٔ تاریک با ۴ نقطهٔ سبز (که به‌سختی دیده می‌شوند) است:

![۴ نقطه که با OpenGL رسم شده‌اند](assets/advanced-opengl/geometry_shader_points.png)

اما مگر همهٔ این‌ها را قبلاً یاد نگرفته بودیم؟ بله، و حالا می‌خواهیم با اضافه کردن جادوی geometry shader به صحنه این صحنهٔ کوچک را جذاب‌تر کنیم.

برای اهداف آموزشی، ابتدا یک geometry shader به اصطلاح **pass-through** می‌سازیم که یک primitive نقطه‌ای را به‌عنوان ورودی می‌گیرد و آن را بدون تغییر به shader بعدی *عبور می‌دهد*:

```glsl
#version 330 core
layout (points) in;
layout (points, max_vertices = 1) out;

void main() {    
    gl_Position = gl_in[0].gl_Position; 
    EmitVertex();
    EndPrimitive();
}
```

تا اینجا فهمیدن این geometry shader باید نسبتاً آسان باشد. این shader فقط موقعیت vertexِ بدون‌تغییری را که به‌عنوان ورودی گرفته emit می‌کند و یک primitive نقطه‌ای تولید می‌کند.

یک geometry shader هم مثل vertex shader و fragment shader باید compile شود و به یک program لینک شود، اما این بار shader را با نوع shader برابر `GL_GEOMETRY_SHADER` می‌سازیم:

```csharp
int geometryShader = GL.CreateShader(ShaderType.GeometryShader);
GL.ShaderSource(geometryShader, gShaderCode);
GL.CompileShader(geometryShader);  
// [...]
GL.AttachShader(program, geometryShader);
GL.LinkProgram(program);
```

کد compile کردن shader همان کد vertex shader و fragment shader است. حتماً خطاهای compile یا link را بررسی کنید!

اگر حالا compile و اجرا کنید باید نتیجه‌ای ببینید که کمی شبیه این است:

![۴ نقطه که با OpenGL رسم شده‌اند (این بار با geometry shader!)](assets/advanced-opengl/geometry_shader_points.png)

دقیقاً مثل حالتی است که geometry shader نداشتیم! اعتراف می‌کنم کمی کسل‌کننده است، اما اینکه هنوز توانستیم نقطه‌ها را رسم کنیم یعنی geometry shader کار می‌کند؛ پس وقت آن رسیده که سراغ کارهای باحال‌تر برویم!

### بیایید خانه بسازیم

رسم نقطه و خط **آن‌قدر** جالب نیست، پس کمی خلاق می‌شویم و از geometry shader استفاده می‌کنیم تا در محل هر نقطه یک خانه برایمان رسم کند. این کار را با تنظیم خروجی geometry shader روی **triangle_strip** و رسم مجموعاً سه مثلث انجام می‌دهیم: دو مثلث برای خانهٔ مربعی و یکی برای سقف.

triangle strip در <bdi>OpenGL</bdi> راهی کارآمدتر برای رسم مثلث‌ها با vertexهای کمتر است. بعد از رسم مثلث اول، هر vertex بعدی یک مثلث دیگر کنار مثلث اول می‌سازد: هر ۳ vertex مجاور یک مثلث تشکیل می‌دهند. اگر در مجموع ۶ vertex داشته باشیم که یک triangle strip می‌سازند، این مثلث‌ها را خواهیم داشت: (1,2,3)، (2,3,4)، (3,4,5) و (4,5,6)؛ یعنی در مجموع ۴ مثلث. یک triangle strip حداقل به ۳ vertex نیاز دارد و N-2 مثلث تولید می‌کند؛ با ۶ vertex ما 6-2 = 4 مثلث ساختیم. تصویر زیر این موضوع را نشان می‌دهد:

![تصویر یک triangle strip همراه با ترتیب اندیس‌ها در OpenGL](assets/advanced-opengl/geometry_shader_triangle_strip.png)

با استفاده از triangle strip به‌عنوان خروجی geometry shader می‌توانیم به‌راحتی شکل خانه‌ای را که می‌خواهیم با تولید ۳ مثلث مجاور به ترتیب درست بسازیم. تصویر زیر نشان می‌دهد برای گرفتن مثلث‌های موردنیاز باید vertexها را به چه ترتیبی رسم کنیم؛ نقطهٔ آبی همان نقطهٔ ورودی است:

![چگونه یک شکل خانه باید از یک نقطه با geometry shader رسم شود](assets/advanced-opengl/geometry_shader_house.png)

این به geometry shader زیر ترجمه می‌شود:

```glsl
#version 330 core
layout (points) in;
layout (triangle_strip, max_vertices = 5) out;

void build_house(vec4 position)
{    
    gl_Position = position + vec4(-0.2, -0.2, 0.0, 0.0);    // 1:bottom-left
    EmitVertex();   
    gl_Position = position + vec4( 0.2, -0.2, 0.0, 0.0);    // 2:bottom-right
    EmitVertex();
    gl_Position = position + vec4(-0.2,  0.2, 0.0, 0.0);    // 3:top-left
    EmitVertex();
    gl_Position = position + vec4( 0.2,  0.2, 0.0, 0.0);    // 4:top-right
    EmitVertex();
    gl_Position = position + vec4( 0.0,  0.4, 0.0, 0.0);    // 5:top
    EmitVertex();
    EndPrimitive();
}

void main() {    
    build_house(gl_in[0].gl_Position);
}
```

این geometry shader ۵ vertex تولید می‌کند که هر کدام موقعیت نقطه به‌علاوهٔ یک offset است تا یک triangle strip بزرگ بسازند. سپس primitive حاصل rasterize می‌شود و fragment shader روی کل triangle strip اجرا می‌شود و برای هر نقطه‌ای که رندر کرده‌ایم یک خانهٔ سبز می‌دهد:

![خانه‌هایی که با نقطه‌ها و با geometry shader در OpenGL رسم شده‌اند](assets/advanced-opengl/geometry_shader_houses.png)

می‌بینید که هر خانه واقعاً از ۳ مثلث ساخته شده است، و همه با یک نقطه در فضا رسم شده‌اند. البته خانه‌های سبز کمی خسته‌کننده‌اند، پس بیایید با دادن یک رنگ منحصربه‌فرد به هر خانه کمی سرزنده‌شان کنیم. برای این کار یک vertex attribute اضافه در vertex shader می‌گذاریم که اطلاعات رنگ را برای هر vertex دارد و آن را به geometry shader می‌فرستیم که آن را به fragment shader هم می‌رساند.

داده‌های vertex به‌روزشده در زیر آمده است:

```csharp
float[] points =
[
    -0.5f,  0.5f, 1.0f, 0.0f, 0.0f, // top-left
     0.5f,  0.5f, 0.0f, 1.0f, 0.0f, // top-right
     0.5f, -0.5f, 0.0f, 0.0f, 1.0f, // bottom-right
    -0.5f, -0.5f, 1.0f, 1.0f, 0.0f  // bottom-left
];
```

سپس vertex shader را به‌روز می‌کنیم تا attribute رنگ را با یک interface block به geometry shader بفرستد:

```glsl
#version 330 core
layout (location = 0) in vec2 aPos;
layout (location = 1) in vec3 aColor;

out VS_OUT {
    vec3 color;
} vs_out;

void main()
{
    gl_Position = vec4(aPos.x, aPos.y, 0.0, 1.0); 
    vs_out.color = aColor;
}
```

سپس باید همان interface block را (با یک نام interface متفاوت) در geometry shader هم اعلام کنیم:

```glsl
in VS_OUT {
    vec3 color;
} gs_in[];
```

چون geometry shader روی مجموعه‌ای از vertexها به‌عنوان ورودی کار می‌کند، داده‌های ورودی‌اش از vertex shader همیشه به‌صورت آرایه‌ای از داده‌های vertex نمایش داده می‌شوند، حتی اگر فعلاً فقط یک vertex داشته باشیم.

:::note
لازم نیست حتماً از interface blockها برای انتقال داده به geometry shader استفاده کنیم. می‌توانستیم آن را به این شکل هم بنویسیم:

```glsl
in vec3 outColor[];
```

این کار وقتی جواب می‌دهد که vertex shader بردار رنگ را به‌صورت `out` `vec3` `outColor` فرستاده باشد. با این حال، کار کردن با interface blockها در shaderهایی مثل geometry shader آسان‌تر است. در عمل، ورودی‌های geometry shader می‌توانند بسیار بزرگ شوند و گروه‌بندی‌شان در یک آرایهٔ بزرگ interface block معنای بسیار بیشتری دارد.
:::

باید یک بردار رنگ خروجی هم برای مرحلهٔ بعدی، یعنی fragment shader، اعلام کنیم:

```glsl
out vec3 fColor;
```

چون fragment shader فقط یک رنگ (interpolate شده) انتظار دارد، فرستادن چند رنگ معنا ندارد. بنابراین بردار `fColor` آرایه نیست، بلکه یک بردار تکی است. وقتی یک vertex را emit می‌کنیم، آن vertex آخرین مقداری را که در `fColor` ذخیره شده به‌عنوان مقدار خروجی خودش نگه می‌دارد. برای خانه‌ها می‌توانیم قبل از emit کردن اولین vertex، `fColor` را یک بار با رنگی که از vertex shader آمده پر کنیم تا کل خانه رنگ شود:

```glsl
fColor = gs_in[0].color; // gs_in[0] since there's only one input vertex
gl_Position = position + vec4(-0.2, -0.2, 0.0, 0.0);    // 1:bottom-left   
EmitVertex();   
gl_Position = position + vec4( 0.2, -0.2, 0.0, 0.0);    // 2:bottom-right
EmitVertex();
gl_Position = position + vec4(-0.2,  0.2, 0.0, 0.0);    // 3:top-left
EmitVertex();
gl_Position = position + vec4( 0.2,  0.2, 0.0, 0.0);    // 4:top-right
EmitVertex();
gl_Position = position + vec4( 0.0,  0.4, 0.0, 0.0);    // 5:top
EmitVertex();
EndPrimitive();
```

همهٔ vertexهای emit شده آخرین مقدار ذخیره‌شده در `fColor` را در داده‌های خود دارند که برابر با رنگ vertex ورودی است، همان‌طور که در attributeهایش تعریف کردیم. حالا همهٔ خانه‌ها رنگ خودشان را دارند:

![خانه‌های رنگی که با نقطه‌ها و با geometry shader در OpenGL ساخته شده‌اند](assets/advanced-opengl/geometry_shader_houses_colored.png)

فقط برای سرگرمی می‌توانیم وانمود کنیم زمستان است و با دادن رنگی جداگانه به آخرین vertex، کمی برف روی سقف‌ها بنشانیم:

```glsl
fColor = gs_in[0].color; 
gl_Position = position + vec4(-0.2, -0.2, 0.0, 0.0);    // 1:bottom-left   
EmitVertex();   
gl_Position = position + vec4( 0.2, -0.2, 0.0, 0.0);    // 2:bottom-right
EmitVertex();
gl_Position = position + vec4(-0.2,  0.2, 0.0, 0.0);    // 3:top-left
EmitVertex();
gl_Position = position + vec4( 0.2,  0.2, 0.0, 0.0);    // 4:top-right
EmitVertex();
gl_Position = position + vec4( 0.0,  0.4, 0.0, 0.0);    // 5:top
fColor = vec3(1.0, 1.0, 1.0);
EmitVertex();
EndPrimitive();
```

نتیجه حالا چیزی شبیه این است:

![خانه‌های برفی که با نقطه‌ها و با geometry shader در OpenGL ساخته شده‌اند](assets/advanced-opengl/geometry_shader_houses_snow.png)

می‌توانید کد خودتان را با کد <bdi>OpenGL</bdi> [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/9.1.geometry_shader_houses/geometry_shader_houses.cpp) مقایسه کنید.

می‌بینید که با geometry shaderها حتی با ساده‌ترین primitiveها هم می‌توان بسیار خلاق بود. چون شکل‌ها به‌صورت پویا روی سخت‌افزار فوق‌سریع GPU شما تولید می‌شوند، این روش می‌تواند بسیار قدرتمندتر از تعریف خودِ این شکل‌ها داخل vertex bufferها باشد. geometry shaderها ابزار عالی‌ای برای شکل‌های ساده (و اغلب تکراری) هستند، مثل مکعب‌ها در یک دنیای voxel یا برگ‌های علف در یک دشت بزرگ بیرونی.

## منفجر کردن اشیا

رسم خانه سرگرم‌کننده است، اما چیزی نیست که زیاد از آن استفاده کنیم. برای همین حالا یک پله بالاتر می‌رویم و اشیا را منفجر می‌کنیم! این هم احتمالاً چیزی نیست که زیاد از آن استفاده کنیم، اما قطعاً انجامش سرگرم‌کننده است!

وقتی می‌گوییم یک شیء را *منفجر* می‌کنیم، واقعاً مجموعه‌های عزیز و بسته‌بندی‌شدهٔ vertexهایمان را منفجر نمی‌کنیم؛ بلکه هر مثلث را در طول یک بازهٔ زمانی کوتاه در جهت بردار normal آن جابه‌جا می‌کنیم. اثر این کار این است که انگار همهٔ مثلث‌های شیء *منفجر* می‌شوند. اثر منفجر شدن مثلث‌ها روی مدل backpack چیزی شبیه این است:

![جلوهٔ انفجار با geometry shaderها در OpenGL](assets/advanced-opengl/geometry_shader_explosion.png)

نکتهٔ عالی چنین جلوهٔ geometry shaderی این است که روی همهٔ اشیا کار می‌کند، فارغ از پیچیدگی‌شان.

چون می‌خواهیم هر vertex را در جهت بردار normal مثلث جابه‌جا کنیم، اول باید این بردار normal را محاسبه کنیم. آنچه باید انجام دهیم محاسبهٔ برداری است که بر سطح یک مثلث عمود باشد، آن هم فقط با ۳ vertexای که به آن‌ها دسترسی داریم. شاید از فصل [transformations](https://learnopengl.com/Getting-started/Transformations) یادتان باشد که با **cross product** می‌توانیم برداری را که بر دو بردار دیگر عمود است به دست آوریم. اگر دو بردار `a` و `b` را که با سطح مثلث موازی‌اند به دست آوریم، می‌توانیم با cross product این دو بردار، بردار normal آن را پیدا کنیم. تابع geometry shader زیر دقیقاً همین کار را می‌کند و بردار normal را با ۳ مختصات vertex ورودی به دست می‌آورد:

```glsl
vec3 GetNormal()
{
   vec3 a = vec3(gl_in[0].gl_Position) - vec3(gl_in[1].gl_Position);
   vec3 b = vec3(gl_in[2].gl_Position) - vec3(gl_in[1].gl_Position);
   return normalize(cross(a, b));
}
```

اینجا با تفریق برداری، دو بردار `a` و `b` را که با سطح مثلث موازی‌اند به دست می‌آوریم. تفریق دو بردار از هم برداری می‌دهد که تفاضل آن دو بردار است. چون هر ۳ نقطه روی صفحهٔ مثلث قرار دارند، تفریق هر کدام از آن‌ها از دیگری برداری موازی با صفحه می‌دهد. توجه کنید که اگر جای `a` و `b` را در تابع `cross` عوض کنیم، برداری normal به دست می‌آوریم که در جهت مخالف اشاره می‌کند؛ ترتیب اینجا مهم است!

حالا که می‌دانیم بردار normal را چگونه محاسبه کنیم، می‌توانیم تابع `explode` را بسازیم که این بردار normal را همراه با یک بردار موقعیت vertex می‌گیرد. این تابع برداری جدید برمی‌گرداند که بردار موقعیت را در جهت بردار normal جابه‌جا کرده است:

```glsl
vec4 explode(vec4 position, vec3 normal)
{
    float magnitude = 2.0;
    vec3 direction = normal * ((sin(time) + 1.0) / 2.0) * magnitude; 
    return position + vec4(direction, 0.0);
}
```

خود تابع نباید زیاد پیچیده باشد. تابع `sin` یک متغیر uniform به نام `time` را به‌عنوان آرگومان می‌گیرد و بسته به زمان مقداری بین `-1.0` و `1.0` برمی‌گرداند. چون نمی‌خواهیم شیء را *درون‌فروریزی* (implode) کنیم، مقدار sin را به بازهٔ `[0,1]` تبدیل می‌کنیم. سپس مقدار حاصل برای مقیاس کردن بردار `normal` استفاده می‌شود و بردار `direction` حاصل به بردار موقعیت اضافه می‌شود.

geometry shader کامل برای جلوهٔ **explode** هنگام رسم مدلی که با [model loader](https://learnopengl.com/Model-Loading/Assimp) خودمان بارگذاری شده، چیزی شبیه این است:

```glsl
#version 330 core
layout (triangles) in;
layout (triangle_strip, max_vertices = 3) out;

in VS_OUT {
    vec2 texCoords;
} gs_in[];

out vec2 TexCoords; 

uniform float time;

vec4 explode(vec4 position, vec3 normal) { ... }

vec3 GetNormal() { ... }

void main() {    
    vec3 normal = GetNormal();

    gl_Position = explode(gl_in[0].gl_Position, normal);
    TexCoords = gs_in[0].texCoords;
    EmitVertex();
    gl_Position = explode(gl_in[1].gl_Position, normal);
    TexCoords = gs_in[1].texCoords;
    EmitVertex();
    gl_Position = explode(gl_in[2].gl_Position, normal);
    TexCoords = gs_in[2].texCoords;
    EmitVertex();
    EndPrimitive();
}
```

توجه کنید که پیش از emit کردن هر vertex، مختصات texture مناسب را هم خروجی می‌دهیم.

همچنین فراموش نکنید که uniform به نام `time` را در کد <bdi>OpenGL</bdi> خود واقعاً مقداردهی کنید:

```csharp
shader.SetFloat("time", _time); // _time: زمان سپری‌شده (معادل glfwGetTime())، از delta رویداد Render جمع می‌شود
```

نتیجه یک مدل سه‌بعدی است که انگار با گذشت زمان مدام vertexهایش را منفجر می‌کند و بعد دوباره به حالت عادی برمی‌گردد. اگرچه زیاد کاربردی نیست، اما کاربرد پیشرفته‌تری از geometry shader را نشان می‌دهد. می‌توانید کد خودتان را با کد کامل [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/9.2.geometry_shader_exploding/geometry_shader_exploding.cpp) مقایسه کنید.

## مصورسازی بردارهای normal

برای اینکه فضا را عوض کنیم، حالا مثالی از استفاده از geometry shader را بررسی می‌کنیم که واقعاً مفید است: مصورسازی بردارهای normal هر شیء. وقتی shaderهای نورپردازی برنامه‌نویسی می‌کنید، دیر یا زود به خروجی‌های بصری عجیبی برمی‌خورید که تشخیص علت‌شان سخت است. یک علت رایج خطاهای نورپردازی بردارهای normal نادرست است. این مشکل یا از بارگذاری نادرست داده‌های vertex می‌آید، یا از تعریف نادرست آن‌ها به‌عنوان vertex attribute، یا از مدیریت نادرست آن‌ها در shaderها. چیزی که می‌خواهیم راهی است برای تشخیص اینکه بردارهای normalی که فراهم کرده‌ایم درست‌اند یا نه. راهی عالی برای فهمیدن درستی بردارهای normal، مصورسازی آن‌هاست و اتفاقاً geometry shader ابزاری فوق‌العاده مفید برای همین کار است.

ایده این است: ابتدا صحنه را مثل همیشه و بدون geometry shader رسم می‌کنیم و سپس صحنه را بار دوم رسم می‌کنیم، اما این بار فقط بردارهای normalی را نمایش می‌دهیم که با geometry shader تولید می‌کنیم. geometry shader یک primitive مثلث را به‌عنوان ورودی می‌گیرد و از آن ۳ خط در جهت normalها می‌سازد؛ یک بردار normal برای هر vertex. در کد چیزی شبیه این می‌شود:

```csharp
shader.Use();
DrawScene();
normalDisplayShader.Use();
DrawScene();
```

این بار geometry shaderای می‌سازیم که به‌جای تولید normal توسط خودمان، از normalهای vertex که مدل فراهم کرده استفاده می‌کند. برای در نظر گرفتن scale و rotation (به‌خاطر ماتریس view و model) normalها را با یک normal matrix تبدیل می‌کنیم. geometry shader بردارهای موقعیتش را به‌صورت مختصات view-space دریافت می‌کند، پس باید بردارهای normal را هم به همان فضا ببریم. همهٔ این کارها در vertex shader قابل انجام است:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 1) in vec3 aNormal;

out VS_OUT {
    vec3 normal;
} vs_out;

uniform mat4 view;
uniform mat4 model;

void main()
{
    gl_Position = view * model * vec4(aPos, 1.0); 
    mat3 normalMatrix = mat3(transpose(inverse(view * model)));
    vs_out.normal = normalize(vec3(vec4(normalMatrix * aNormal, 0.0)));
}
```

بردار normalِ تبدیل‌شده به view-space با یک interface block به مرحلهٔ shader بعدی فرستاده می‌شود. سپس geometry shader هر vertex (با یک موقعیت و یک بردار normal) را می‌گیرد و از هر بردار موقعیت یک بردار normal رسم می‌کند:

```glsl
#version 330 core
layout (triangles) in;
layout (line_strip, max_vertices = 6) out;

in VS_OUT {
    vec3 normal;
} gs_in[];

const float MAGNITUDE = 0.4;
  
uniform mat4 projection;

void GenerateLine(int index)
{
    gl_Position = projection * gl_in[index].gl_Position;
    EmitVertex();
    gl_Position = projection * (gl_in[index].gl_Position + 
                                vec4(gs_in[index].normal, 0.0) * MAGNITUDE);
    EmitVertex();
    EndPrimitive();
}

void main()
{
    GenerateLine(0); // first vertex normal
    GenerateLine(1); // second vertex normal
    GenerateLine(2); // third vertex normal
}
```

محتوای geometry shaderهایی مثل این تا حالا باید خودتوضیح‌دهنده باشد. توجه کنید که بردار normal را در `MAGNITUDE` ضرب می‌کنیم تا اندازهٔ بردارهای normalِ نمایش‌داده‌شده را مهار کنیم (وگرنه کمی بیش از حد بزرگ می‌شدند).

چون مصورسازی normalها بیشتر برای اشکال‌زدایی (debugging) استفاده می‌شود، می‌توانیم با کمک fragment shader آن‌ها را به‌صورت خط‌های تک‌رنگ (یا اگر دوست دارید خط‌های فوق‌شیک) نمایش دهیم:

```glsl
#version 330 core
out vec4 FragColor;

void main()
{
    FragColor = vec4(1.0, 1.0, 0.0, 1.0);
}
```

حالا اگر مدل‌تان را اول با shaderهای معمولی و بعد با shader ویژهٔ *مصورسازی normal* رندر کنید، چیزی شبیه این می‌بینید:

![تصویر geometry shader که بردارهای normal را در OpenGL نمایش می‌دهد](assets/advanced-opengl/geometry_shader_normals.png)

جدا از اینکه backpack ما حالا کمی پشمالو به نظر می‌رسد، این روش راه واقعاً مفیدی برای تشخیص درست بودن بردارهای normal یک مدل در اختیارمان می‌گذارد. می‌توانید تصور کنید که geometry shaderهایی مثل این برای اضافه کردن **مو و پشم (fur)** به اشیا هم قابل استفاده‌اند.

کد منبع <bdi>OpenGL</bdi> را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/4.advanced_opengl/9.3.geometry_shader_normals/normal_visualization.cpp) پیدا کنید.

:::translator-note
**نمونهٔ C# این فصل:** `samples/28-geometry-shader`. یک پنجره و سه دموی قابل‌تعویض: کلید `1` خانه‌ها (۴ نقطه + geometry shader با رنگ و برف روی سقف)، کلید `2` مدل backpack در حال منفجر شدن، کلید `3` مدل همراه با خطوط normal. `WASD` و ماوس (کلیک برای گرفتن ماوس، `Esc` برای رها کردن) برای دوربین. دموهای ۲ و ۳ به مدل backpack نیاز دارند؛ مثل نمونهٔ ۱۹ آن را از `learnopengl.com/data/models/backpack.zip` دانلود کنید و در `samples/resources/models/backpack/` بگذارید.

- **تغییر در کلاس `Shader`:** مثل `shader.h` اصلی، حالا یک پارامتر اختیاری سوم دارد: `new Shader(vs, fs, gs)`. اگر مسیر geometry shader داده شود با `ShaderType.GeometryShader` compile و پیش از link به program وصل می‌شود؛ سازنده‌های قدیمی بدون تغییر کار می‌کنند.
- **متن اصلی GLSL:** فایل‌های `.gs` همان GLSL بدون تغییر صفحه‌اند، با ترکیبی که مثل مخزن اصلی است (مثلاً `houses.gs` نسخهٔ نهایی با رنگ و برف است و `MAGNITUDE` در shader مصورسازی normal برابر `0.2` است؛ متن صفحه برای نمایش `0.4` گذاشته).
- **نام sampler:** `Mesh.Draw` در نمونهٔ ما sampler را با نام `material.texture_diffuse1` تنظیم می‌کند (فصل Mesh)، پس `model.fs` یک `struct Material` دارد، نه `uniform sampler2D texture_diffuse1` تنها.
- **زمان:** `glfwGetTime()` در WPF وجود ندارد؛ `_time` از `TimeSpan delta` رویداد `Render` جمع می‌شود.
- **ماتریس‌ها:** شکل کلی `projection * view * model` در GLSL بدون تغییر می‌ماند؛ ماتریس‌ها جداگانه با `transpose: false` به‌صورت uniform فرستاده می‌شوند (در C# ترتیب ترکیب `model * view * projection` است). نکتهٔ مهم: در geometry shader مربوط به انفجار، محاسبهٔ normal در فضای clip انجام می‌شود (همان‌طور که در متن اصلی است).
- **API:** `ShaderType.GeometryShader`، `PrimitiveType.Points`، `GL.DrawArrays` از OpenTK.Graphics.OpenGL4 هستند و در سایر نمونه‌ها یا مستندات 4.9.4 وجود دارند؛ context پیش‌فرض ما 3.3 core است که geometry shader را پشتیبانی می‌کند (از 3.2 به بعد).
- کد نمونه روی ماشین ما کامپایل یا اجرا نشده است.
:::

:::tabs
```csharp include=samples/28-geometry-shader/MainWindow.xaml.cs title="28-geometry-shader / MainWindow.xaml.cs"
```

```csharp include=samples/LearnOpenGL.Shared/Shader.cs title="LearnOpenGL.Shared / Shader.cs"
```

```glsl include=samples/28-geometry-shader/shaders/houses.vs title="shaders/houses.vs"
```

```glsl include=samples/28-geometry-shader/shaders/houses.gs title="shaders/houses.gs"
```

```glsl include=samples/28-geometry-shader/shaders/houses.fs title="shaders/houses.fs"
```

```glsl include=samples/28-geometry-shader/shaders/explode.vs title="shaders/explode.vs"
```

```glsl include=samples/28-geometry-shader/shaders/explode.gs title="shaders/explode.gs"
```

```glsl include=samples/28-geometry-shader/shaders/model.fs title="shaders/model.fs"
```

```glsl include=samples/28-geometry-shader/shaders/default.vs title="shaders/default.vs"
```

```glsl include=samples/28-geometry-shader/shaders/normal_visualization.vs title="shaders/normal_visualization.vs"
```

```glsl include=samples/28-geometry-shader/shaders/normal_visualization.gs title="shaders/normal_visualization.gs"
```

```glsl include=samples/28-geometry-shader/shaders/normal_visualization.fs title="shaders/normal_visualization.fs"
```
:::
