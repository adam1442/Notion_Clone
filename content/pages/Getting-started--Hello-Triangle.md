---
id: Getting-started/Hello-Triangle
title: Hello Triangle
titleFa: سلام مثلث
---

![مراحل pipeline گرافیکی](assets/getting-started/pipeline.png "گام‌های pipeline")

رسم هر چیزی در <bdi>OpenGL</bdi> از <bdi>graphics pipeline</bdi> می‌گذرد. چند مرحلهٔ آن روی GPU با برنامه‌های کوچکی به نام <bdi>shader</bdi> قابل برنامه‌ریزی است. در هر دو حالت، ما ورودی خام را می‌دهیم و چند مرحله بعد پیکسل‌های رنگ‌شده تحویل می‌گیریم. در این درس مینیمم لازم برای رسیدن به اولین مثلث را می‌سازیم: یک <bdi>vertex shader</bdi>، یک <bdi>fragment shader</bdi> و داده‌های <bdi>vertex</bdi>.

## Vertex input

ورودی <bdi>pipeline</bdi> فهرستی از <bdi>vertex</bdi>هاست. در این درس مختصات سه‌بعدی‌اند و هر مثلث سه <bdi>vertex</bdi> دارد. مختصات باید در بازهٔ <bdi>NDC</bdi> باشند؛ هر چیز بیرون از آن بریده می‌شود.

![ناحیهٔ مختصات NDC](assets/getting-started/ndc.png "مختصات NDC")

داده‌ها را در یک <bdi>VBO</bdi> در حافظهٔ GPU ذخیره می‌کنیم.

## Vertex shader

اولین مرحلهٔ قابل برنامه‌ریزی است. اینجا فقط موقعیت ورودی را بدون تغییر به خروجی می‌دهیم. کد <bdi>GLSL</bdi> بدون هیچ تغییری مستقیماً در C# استفاده می‌شود (با raw string literal).

## Compiling a shader

<bdi>shader</bdi> را به‌صورت متن به درایور می‌دهیم، کامپایل می‌کنیم و وضعیت کامپایل را بررسی می‌کنیم تا خطاها دیده شوند.

## Fragment shader

وظیفهٔ این <bdi>shader</bdi> تعیین رنگ خروجی هر <bdi>fragment</bdi> است. اینجا یک رنگ نارنجی ثابت برمی‌گرداند.

### Shader program

دو <bdi>shader</bdi> را به یک <bdi>shader program</bdi> لینک می‌کنیم و پس از لینک، <bdi>shader</bdi>های جداگانه را حذف می‌کنیم.

## Linking Vertex Attributes

<bdi>vertex shader</bdi> هر ورودی را از هر جای buffer نمی‌خواند؛ ما باید مشخص کنیم داده‌ها چطور چیده شده‌اند (نوع، تعداد، stride، offset).

![چیدمان vertex attribute در حافظه](assets/getting-started/vertex_attribute_pointer.png "Vertex attribute pointer")

### Vertex Array Object

<bdi>VAO</bdi> همهٔ تنظیمات attribute را ذخیره می‌کند تا هر بار لازم نباشد همه‌چیز دوباره تنظیم شود. در <bdi>core-profile</bdi> استفاده از <bdi>VAO</bdi> اجباری است.

![ساختار VAO و ارتباط آن با VBO](assets/getting-started/vertex_array_objects.png "VAO")

### مثلثی که منتظرش بودیم

با <bdi>shader program</bdi> و <bdi>VAO</bdi> آماده، یک <bdi>draw call</bdi> مثلث را رسم می‌کند.

![مثلث نارنجی](assets/getting-started/hellotriangle.png "اولین مثلث")

## Element Buffer Objects

برای رسم مستطیل به دو مثلث نیاز داریم و دو راس مشترک بین آن‌هاست. <bdi>EBO</bdi> با فهرست <bdi>index</bdi>ها اجازه می‌دهد هر <bdi>vertex</bdi> فقط یک‌بار ذخیره شود. <bdi>VAO</bdi> هم bindingِ <bdi>EBO</bdi> را به یاد می‌سپارد.

![VAO همراه با EBO](assets/getting-started/vertex_array_objects_ebo.png "VAO با EBO")

![مستطیل رسم‌شده با دو مثلث (حالت wireframe)](assets/getting-started/hellotriangle2.png "مستطیل با EBO")

## جدول تبدیل C++‎ به C#

:::translator-note
| مفهوم | C++‎ (GLAD) | C# (OpenTK) |
|---|---|---|
| آرایهٔ vertex | `float vertices[] = {...}` | `float[] vertices = [...]` |
| ساخت و bind کردن VBO | `glGenBuffers` / `glBindBuffer` | `GL.GenBuffer()` / `GL.BindBuffer(BufferTarget.ArrayBuffer, id)` |
| ارسال داده | `glBufferData(..., sizeof(vertices), vertices, GL_STATIC_DRAW)` | `GL.BufferData(target, vertices.Length * sizeof(float), vertices, BufferUsageHint.StaticDraw)` |
| ساخت shader | `glCreateShader(GL_VERTEX_SHADER)` | `GL.CreateShader(ShaderType.VertexShader)` |
| کامپایل | `glShaderSource` + `glCompileShader` | `GL.ShaderSource(id, string)` + `GL.CompileShader(id)` |
| بررسی خطا | `glGetShaderiv` / `glGetShaderInfoLog` | `GL.GetShader(id, ShaderParameter.CompileStatus, out int ok)` / `GL.GetShaderInfoLog(id)` |
| لینک program | `glLinkProgram` + `glGetProgramiv` | `GL.LinkProgram(p)` + `GL.GetProgram(p, GetProgramParameterName.LinkStatus, out int ok)` |
| attribute | `glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 3*sizeof(float), (void*)0)` | `GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 3 * sizeof(float), 0)` |
| VAO | `glGenVertexArrays` | `GL.GenVertexArray()` |
| رسم | `glDrawArrays(GL_TRIANGLES, 0, 3)` | `GL.DrawArrays(PrimitiveType.Triangles, 0, 3)` |
| رسم با index | `glDrawElements(GL_TRIANGLES, 6, GL_UNSIGNED_INT, 0)` | `GL.DrawElements(PrimitiveType.Triangles, 6, DrawElementsType.UnsignedInt, 0)` |
| wireframe | `glPolygonMode(GL_FRONT_AND_BACK, GL_LINE)` | `GL.PolygonMode(TriangleFace.FrontAndBack, PolygonMode.Line)` |
| حذف منابع | `glDeleteVertexArrays` ... | `GL.DeleteVertexArray(id)` ... |
:::

## پروژهٔ کامل ۱: مثلث (VAO + VBO + shader)

:::tabs
```csharp include=samples/03-hello-triangle/MainWindow.xaml.cs title="MainWindow.xaml.cs"
```

```xml include=samples/03-hello-triangle/MainWindow.xaml title="MainWindow.xaml"
```

```csharp include=samples/03-hello-triangle/Program.cs title="Program.cs"
```

```xml include=samples/03-hello-triangle/03-hello-triangle.csproj title="03-hello-triangle.csproj"
```
:::

## پروژهٔ کامل ۲: مستطیل با EBO و حالت wireframe

:::translator-note
کلید `W` حالت wireframe را روشن و خاموش می‌کند. چون رویداد کلید خارج از `Render` رخ می‌دهد (و <bdi>context</bdi> در آن لحظه فعال نیست)، setter فقط یک پرچم می‌گذارد و خود `GL.PolygonMode` داخل `Render` اجرا می‌شود. این الگو با کلیدواژهٔ `field` (C# 14) خوانا می‌شود.
:::

:::tabs
```csharp include=samples/04-hello-triangle-ebo/MainWindow.xaml.cs title="MainWindow.xaml.cs"
```

```xml include=samples/04-hello-triangle-ebo/MainWindow.xaml title="MainWindow.xaml"
```

```xml include=samples/04-hello-triangle-ebo/04-hello-triangle-ebo.csproj title="04-hello-triangle-ebo.csproj"
```
:::

:::translator-note
دو دام رایج برای ادامهٔ دوره:

- **ترتیب ضرب ماتریس‌ها.** <bdi>OpenTK</bdi> از بردار سطری استفاده می‌کند؛ در C# بنویسید `model * view * projection` و با `transpose: false` به <bdi>shader</bdi> بفرستید، اما در <bdi>GLSL</bdi> همان `projection * view * model` را نگه دارید.
- **Framebuffer صفر.** بعد از رندر در <bdi>framebuffer</bdi> دیگر، برای بازگشت به صفحه `GlControl.BindScreenFramebuffer()` را صدا بزنید.
:::

## منابع بیشتر و تمرین‌ها

فهرست منابع و **تمرین‌های** این درس در [مقالهٔ اصلی](https://learnopengl.com/Getting-started/Hello-Triangle) آمده است. نمونهٔ ۴ (EBO) آمادهٔ آزمایش تمرین‌هاست: کافی است `_vertices` و `_indices` را عوض کنید.
