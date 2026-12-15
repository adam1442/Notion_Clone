---
id: Getting-started/Hello-Window
title: Hello Window
titleFa: سلام پنجره
---

## GLAD

در نسخهٔ C++‎ ابتدا باید <bdi>GLAD</bdi> مقداردهی شود تا توابع <bdi>OpenGL</bdi> در دسترس باشند و فایل‌های header به ترتیب درست include شوند.

:::translator-note
در C# فقط یک `using OpenTK.Graphics.OpenGL4;` کافی است. بارگذاری توابع خودکار است و برنامه‌نویس کاری انجام نمی‌دهد.
:::

## Viewport

پیش از رسم باید به <bdi>OpenGL</bdi> گفت پنجره چند پیکسل است تا مختصات <bdi>NDC</bdi> به مختصات صفحه نگاشت شوند. اندازهٔ <bdi>viewport</bdi> با هر تغییر اندازهٔ پنجره باید به‌روز شود.

![نتیجهٔ اولیهٔ برنامه: یک پنجرهٔ خالی](assets/getting-started/hellowindow.png "پنجرهٔ خالی")

:::translator-note
در <bdi>GLFW</bdi> برای این کار یک callback ثبت می‌کنیم (`glfwSetFramebufferSizeCallback`). در <bdi>GLWpfControl</bdi> اندازهٔ <bdi>framebuffer</bdi> را از `FrameBufferWidth` و `FrameBufferHeight` می‌خوانیم. این مقادیر با DPI صفحه هماهنگ‌اند (برخلاف `ActualWidth` که بر حسب واحدهای WPF است). در نمونه، با یک extension member کوچک (قابلیت C# 14) این دو را در `PixelSize` جمع کرده‌ایم و فقط وقتی اندازه عوض شد `GL.Viewport` را دوباره صدا می‌زنیم.
:::

## موتورها را روشن کن

در C++‎ یک حلقهٔ `while` تا بسته شدن پنجره تکرار می‌شود و در هر دور ورودی را بررسی، رسم و <bdi>buffer</bdi>ها را عوض می‌کند. به آن <bdi>render loop</bdi> می‌گویند؛ همچنین <bdi>double buffering</bdi> باعث می‌شود تصویر نیمه‌کاره نمایش داده نشود.

### یک نکتهٔ پایانی

در انتهای برنامه باید منابع آزاد شوند و <bdi>GLFW</bdi> بسته شود.

:::translator-note
در <bdi>WPF</bdi> حلقهٔ اصلی را خود Dispatcher اجرا می‌کند. شما هیچ `while` ای نمی‌نویسید؛ فقط رویداد `Render` را پر می‌کنید. به همین دلیل معادل `glfwTerminate` هم لازم نیست و منابع <bdi>OpenGL</bdi> که خودتان ساخته‌اید را در `Closing` پاک می‌کنید (نمونهٔ مثلث این کار را نشان می‌دهد).
:::

## ورودی (Input)

در <bdi>GLFW</bdi> هر فریم وضعیت کلیدها را می‌پرسیم (`glfwGetKey`). در <bdi>WPF</bdi> ورودی به‌صورت رویداد می‌رسد.

:::translator-note
معادل `processInput` برای کلید Escape:

```csharp
private void Window_KeyDown(object sender, KeyEventArgs e)
{
    if (e.Key == Key.Escape)
        Close();
}
```
:::

## رندر (Rendering)

دستور رسم همیشه با پاک کردن صفحه شروع می‌شود. با `ClearColor` رنگ پاک‌سازی را تعیین (*state-setting*) و با `Clear` اعمال می‌کنیم (*state-using*).

![خروجی نهایی: پنجره‌ای با رنگ سبز مایل به آبی](assets/getting-started/hellowindow2.png "پنجرهٔ پاک‌شده با رنگ دلخواه")

## پروژهٔ کامل

:::tabs
```csharp include=samples/02-hello-window/MainWindow.xaml.cs title="MainWindow.xaml.cs"
```

```xml include=samples/02-hello-window/MainWindow.xaml title="MainWindow.xaml"
```

```csharp include=samples/02-hello-window/Program.cs title="Program.cs"
```

```xml include=samples/02-hello-window/02-hello-window.csproj title="02-hello-window.csproj"
```
:::

:::translator-note
کتابخانهٔ مشترک `LearnOpenGL.Shared` شامل `GLWpfControlExtensions.cs` است که از extension members زبان C# 14 استفاده می‌کند:

```csharp include=samples/LearnOpenGL.Shared/GLWpfControlExtensions.cs title="GLWpfControlExtensions.cs"
```
:::
