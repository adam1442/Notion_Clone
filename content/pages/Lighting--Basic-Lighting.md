---
id: Lighting/Basic-Lighting
title: Basic Lighting
titleFa: نورپردازی پایه
---

نورپردازی در دنیای واقعی فوق‌العاده پیچیده است و به عوامل بسیار زیادی بستگی دارد، چیزی که با توان پردازشی محدودی که داریم نمی‌توانیم هزینهٔ محاسبه‌اش را بپردازیم. بنابراین نورپردازی در <bdi>OpenGL</bdi> بر پایهٔ تقریب‌هایی از واقعیت و با استفاده از مدل‌های ساده‌شده است که پردازششان بسیار آسان‌تر است و ظاهری نسبتاً مشابه دارند. این مدل‌های نورپردازی بر پایهٔ فیزیک نور آن‌طور که ما آن را می‌فهمیم ساخته شده‌اند. یکی از این مدل‌ها <bdi>Phong lighting model</bdi> نام دارد. بلوک‌های سازندهٔ اصلی <bdi>Phong lighting model</bdi> از ۳ مؤلفه تشکیل شده‌اند: نورپردازی <bdi>ambient</bdi>، <bdi>diffuse</bdi> و <bdi>specular</bdi>. در تصویر زیر می‌بینید این مؤلفه‌های نورپردازی به‌تنهایی و ترکیب‌شده چگونه به نظر می‌رسند:

![مؤلفه‌های مدل نورپردازی Phong به‌تنهایی و ترکیب‌شده](assets/lighting/basic_lighting_phong.png "نورپردازی Ambient، Diffuse، Specular و ترکیب هر سه")

- **نورپردازی <bdi>Ambient</bdi>**: حتی وقتی هوا تاریک است معمولاً هنوز جایی در دنیا مقداری نور وجود دارد (ماه، یک نور دور)، بنابراین اشیا تقریباً هرگز کاملاً تاریک نیستند. برای شبیه‌سازی این موضوع از یک ثابت نورپردازی ambient استفاده می‌کنیم که همیشه مقداری رنگ به شیء می‌دهد.
- **نورپردازی <bdi>Diffuse</bdi>**: اثر جهت‌دارِ یک شیء نور را بر یک شیء شبیه‌سازی می‌کند. این از نظر بصری مهم‌ترین مؤلفهٔ مدل نورپردازی است. هرچه بخشی از یک شیء بیشتر رو به منبع نور باشد، روشن‌تر می‌شود.
- **نورپردازی <bdi>Specular</bdi>**: لکهٔ روشن نوری را که روی اشیای براق ظاهر می‌شود شبیه‌سازی می‌کند. هایلایت‌های specular بیشتر به رنگ نور متمایل هستند تا رنگ شیء.

برای ساختن صحنه‌های جذاب از نظر بصری، می‌خواهیم دست‌کم این ۳ مؤلفهٔ نورپردازی را شبیه‌سازی کنیم. با ساده‌ترینشان شروع می‌کنیم: *نورپردازی ambient*.

## نورپردازی Ambient (Ambient lighting)

نور معمولاً از یک منبع نور واحد نمی‌آید، بلکه از منابع نور فراوانی است که پیرامون ما پراکنده‌اند، حتی وقتی بی‌واسطه دیده نمی‌شوند. یکی از ویژگی‌های نور این است که می‌تواند در جهت‌های بسیاری پراکنده شود و بازتاب پیدا کند و به نقاطی برسد که مستقیماً دیده نمی‌شوند؛ بنابراین نور می‌تواند روی سطوح دیگر *بازتاب* شود و تأثیری غیرمستقیم بر نورپردازی یک شیء بگذارد. الگوریتم‌هایی که این را در نظر می‌گیرند الگوریتم‌های <bdi>global illumination</bdi> نامیده می‌شوند، اما این الگوریتم‌ها پیچیده‌اند و محاسبه‌شان گران است.

چون طرفدار الگوریتم‌های پیچیده و گران نیستیم، با استفاده از یک مدل بسیار ساده از global illumination یعنی <bdi>ambient lighting</bdi> شروع می‌کنیم. همان‌طور که در بخش قبل دیدید، از یک رنگ (نور) ثابتِ کوچک استفاده می‌کنیم که به رنگ نهایی fragmentهای شیء اضافه می‌شود و باعث می‌شود حتی وقتی منبع نور مستقیمی وجود ندارد، به نظر برسد همیشه مقداری نور پراکنده وجود دارد.

اضافه‌کردن ambient lighting به صحنه واقعاً آسان است. رنگ نور را برمی‌داریم، در یک ضریب ambient ثابتِ کوچک ضرب می‌کنیم، این را در رنگ شیء ضرب می‌کنیم و نتیجه را در shader شیء مکعب به‌عنوان رنگ fragment به کار می‌بریم:

```glsl
void main()
{
    float ambientStrength = 0.1;
    vec3 ambient = ambientStrength * lightColor;

    vec3 result = ambient * objectColor;
    FragColor = vec4(result, 1.0);
}
```

اگر حالا برنامه را اجرا کنید، متوجه می‌شوید که اولین مرحلهٔ نورپردازی با موفقیت روی شیء اعمال شده است. شیء بسیار تاریک است، اما چون ambient lighting اعمال شده کاملاً تاریک نیست (توجه کنید که مکعب نور بی‌تأثیر مانده، چون از shader دیگری استفاده می‌کنیم). باید چیزی شبیه این باشد:

![نتیجهٔ نورپردازی ambient روی مکعب](assets/lighting/ambient_lighting.png "فقط مؤلفهٔ ambient")

## نورپردازی Diffuse (Diffuse lighting)

نورپردازی ambient به‌تنهایی جالب‌ترین نتایج را نمی‌دهد، اما نورپردازی diffuse تأثیر بصری قابل‌توجهی روی شیء می‌گذارد. نورپردازی diffuse هرچه fragmentهای شیء با پرتوهای نور یک منبع نور هم‌راستاتر باشند، روشنایی بیشتری به شیء می‌دهد. برای درک بهتر نورپردازی diffuse به تصویر زیر نگاه کنید:

![پرتو نور و بردار normal روی یک fragment](assets/lighting/diffuse_light.png "زاویهٔ پرتو نور با normal سطح")

در سمت چپ یک منبع نور می‌بینیم که پرتوی نوری آن به یک fragment از شیء ما تابیده است. باید اندازه بگیریم پرتو نور با چه زاویه‌ای به fragment برخورد می‌کند. اگر پرتو نور بر سطح شیء عمود باشد، نور بیشترین تأثیر را دارد. برای اندازه‌گیری زاویهٔ بین پرتو نور و fragment از چیزی به نام <bdi>normal vector</bdi> استفاده می‌کنیم، یعنی <bdi>vector</bdi>ای که بر سطح fragment عمود است (اینجا با یک پیکان زرد نشان داده شده)؛ دربارهٔ آن بعداً صحبت می‌کنیم. زاویهٔ بین این دو <bdi>vector</bdi> را می‌توان به‌آسانی با <bdi>dot product</bdi> محاسبه کرد.

شاید از فصل [تبدیل‌ها (transformations)](https://learnopengl.com/Getting-started/Transformations) به یاد داشته باشید که هرچه زاویهٔ بین دو <bdi>unit vector</bdi> کمتر باشد، <bdi>dot product</bdi> بیشتر به مقدار ۱ میل می‌کند. وقتی زاویهٔ بین دو <bdi>vector</bdi> برابر ۹۰ درجه باشد، <bdi>dot product</bdi> صفر می‌شود. همین در مورد $\theta$ هم صدق می‌کند: هرچه $\theta$ بزرگ‌تر شود، نور باید تأثیر کمتری بر رنگ fragment داشته باشد.

:::note
توجه کنید که برای به‌دست‌آوردن (فقط) کسینوس زاویهٔ بین دو <bdi>vector</bdi> با *unit vector*ها (<bdi>vector</bdi>هایی با طول `1`) کار می‌کنیم، پس باید مطمئن شویم همهٔ <bdi>vector</bdi>ها <bdi>normalize</bdi> شده‌اند؛ وگرنه <bdi>dot product</bdi> چیزی بیشتر از کسینوس را برمی‌گرداند (به [Transformations](https://learnopengl.com/Getting-started/Transformations) نگاه کنید).
:::

بنابراین <bdi>dot product</bdi> حاصل، یک <bdi>scalar</bdi> برمی‌گرداند که می‌توانیم از آن برای محاسبهٔ تأثیر نور بر رنگ fragment استفاده کنیم، و بسته به جهت‌گیری fragmentها نسبت به نور، fragmentهایی با روشنایی متفاوت به دست می‌آید.

پس برای محاسبهٔ نورپردازی diffuse چه چیزهایی لازم داریم:

- <bdi>Normal vector</bdi>: <bdi>vector</bdi>ای که بر سطح vertex عمود است.
- پرتو نورِ جهت‌دار: یک <bdi>vector</bdi> جهت که تفاضل بین بردار موقعیت نور و بردار موقعیت fragment است. برای محاسبهٔ این پرتو نور به بردار موقعیت نور و بردار موقعیت fragment نیاز داریم.

### بردارهای Normal (Normal vectors)

<bdi>Normal vector</bdi> یک <bdi>vector</bdi> (یکه) است که بر سطح یک vertex عمود است. از آنجا که یک vertex به‌تنهایی سطحی ندارد (فقط یک نقطهٔ تنها در فضاست)، با استفاده از vertexهای اطرافش برای تشخیص سطحِ آن vertex، یک normal vector به دست می‌آوریم. می‌توانیم با یک ترفند کوچک و با استفاده از <bdi>cross product</bdi> normal vectorها را برای همهٔ vertexهای مکعب محاسبه کنیم، اما چون مکعب سه‌بعدی شکل پیچیده‌ای نیست، می‌توانیم آن‌ها را ساده‌تر دستی به داده‌های vertex اضافه کنیم. آرایهٔ به‌روزشدهٔ داده‌های vertex را می‌توانید [اینجا](https://learnopengl.com/code_viewer.php?code=lighting/basic_lighting_vertex_data) پیدا کنید. سعی کنید تصور کنید که normalها واقعاً <bdi>vector</bdi>هایی عمود بر سطح هر صفحه هستند (یک مکعب از ۶ صفحه تشکیل شده است).

:::translator-note
در نمونهٔ C# این داده‌ها (۶ float برای هر vertex: ۳ تا موقعیت و ۳ تا normal) در آرایهٔ `_vertices` فایل `MainWindow.xaml.cs` آمده‌اند.
:::

چون داده‌های اضافه‌ای به آرایهٔ vertex اضافه کرده‌ایم، باید <bdi>vertex shader</bdi> مکعب را به‌روز کنیم:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 1) in vec3 aNormal;
...
```

حالا که به هر vertex یک normal vector اضافه کرده‌ایم و vertex shader را به‌روز کرده‌ایم، باید vertex attribute pointerها را هم به‌روز کنیم. توجه کنید که مکعب منبع نور از همان آرایهٔ vertex برای داده‌های vertex خود استفاده می‌کند، اما lamp shader کاربردی برای normal vectorهای تازه اضافه‌شده ندارد. لازم نیست shaderها یا پیکربندی attributeهای lamp را به‌روز کنیم، اما دست‌کم باید vertex attribute pointerها را تغییر بدهیم تا اندازهٔ آرایهٔ vertex جدید را منعکس کنند:

```csharp
GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 6 * sizeof(float), 0);
GL.EnableVertexAttribArray(0);
```

ما فقط می‌خواهیم از `3` float اول هر vertex استفاده کنیم و `3` float آخر را نادیده بگیریم؛ پس فقط پارامتر *stride* را به `6` برابر اندازهٔ یک `float` به‌روز می‌کنیم و کار تمام است.

:::note
استفاده از داده‌های vertex که lamp shader به‌طور کامل از آن‌ها استفاده نمی‌کند ممکن است ناکارآمد به نظر برسد، اما داده‌های vertex پیش‌تر از طریق شیء container در حافظهٔ GPU ذخیره شده‌اند، پس لازم نیست داده‌های جدیدی در حافظهٔ GPU ذخیره کنیم. در واقع این کار نسبت به تخصیص یک VBO جدید مخصوص lamp، کارآمدتر است.
:::

همهٔ محاسبات نورپردازی در <bdi>fragment shader</bdi> انجام می‌شوند، پس باید normal vectorها را از vertex shader به fragment shader بفرستیم. بیایید این کار را بکنیم:

```glsl
out vec3 Normal;

void main()
{
    gl_Position = projection * view * model * vec4(aPos, 1.0);
    Normal = aNormal;
}
```

کاری که باقی می‌ماند این است که متغیر ورودی متناظر را در fragment shader تعریف کنیم:

```glsl
in vec3 Normal;
```

### محاسبهٔ رنگ Diffuse (Calculating the diffuse color)

اکنون normal vector هر vertex را داریم، اما هنوز به بردار موقعیت نور و بردار موقعیت fragment نیاز داریم. چون موقعیت نور یک متغیر ایستای واحد است، می‌توانیم آن را در fragment shader به‌صورت <bdi>uniform</bdi> تعریف کنیم:

```glsl
uniform vec3 lightPos;
```

و سپس uniform را در render loop به‌روز کنیم (یا بیرون از آن، چون در هر فریم تغییر نمی‌کند). از بردار `lightPos` که در فصل قبل تعریف شد، به‌عنوان مکان منبع نور diffuse استفاده می‌کنیم:

```csharp
_lightingShader.SetVector3("lightPos", _lightPos);
```

سپس آخرین چیزی که لازم داریم موقعیت واقعی fragment است. همهٔ محاسبات نورپردازی را در <bdi>world space</bdi> انجام می‌دهیم، پس ابتدا موقعیت vertexی لازم داریم که در world space باشد. با ضرب attribute موقعیت vertex فقط در model matrix (نه view و projection matrix) می‌توانیم آن را به مختصات world space ببریم. این کار را به‌راحتی در vertex shader می‌توان انجام داد؛ پس یک متغیر خروجی تعریف می‌کنیم و مختصات world space آن را محاسبه می‌کنیم:

```glsl
out vec3 FragPos;
out vec3 Normal;

void main()
{
    gl_Position = projection * view * model * vec4(aPos, 1.0);
    FragPos = vec3(model * vec4(aPos, 1.0));
    Normal = aNormal;
}
```

و در نهایت متغیر ورودی متناظر را به fragment shader اضافه می‌کنیم:

```glsl
in vec3 FragPos;
```

این متغیر `in` از ۳ بردار موقعیت world مثلث <bdi>interpolate</bdi> می‌شود تا بردار `FragPos` را بسازد که موقعیت world هر fragment است. حالا که همهٔ متغیرهای لازم تنظیم شده‌اند می‌توانیم محاسبات نورپردازی را شروع کنیم.

اولین چیزی که باید محاسبه کنیم <bdi>vector</bdi> جهت بین منبع نور و موقعیت fragment است. از بخش قبل می‌دانیم که بردار جهت نور تفاضل بین بردار موقعیت نور و بردار موقعیت fragment است. همان‌طور که شاید از فصل [تبدیل‌ها (transformations)](https://learnopengl.com/Getting-started/Transformations) به یاد داشته باشید، می‌توانیم این تفاضل را به‌آسانی با کم‌کردن دو بردار از هم حساب کنیم. همچنین می‌خواهیم مطمئن شویم همهٔ بردارهای مرتبط به <bdi>unit vector</bdi> تبدیل شوند، پس هم normal و هم بردار جهت حاصل را <bdi>normalize</bdi> می‌کنیم:

```glsl
vec3 norm = normalize(Normal);
vec3 lightDir = normalize(lightPos - FragPos);
```

:::note
هنگام محاسبهٔ نورپردازی معمولاً به اندازهٔ یک بردار یا موقعیت آن‌ها اهمیت نمی‌دهیم؛ فقط به جهتشان اهمیت می‌دهیم. چون فقط به جهتشان اهمیت می‌دهیم، تقریباً همهٔ محاسبات با unit vectorها انجام می‌شوند، چون بیشتر محاسبات (مثل <bdi>dot product</bdi>) را ساده می‌کند. بنابراین هنگام محاسبات نورپردازی همیشه مطمئن شوید که بردارهای مرتبط را normalize می‌کنید تا واقعاً unit vector باشند. فراموش‌کردن normalize‌کردن یک بردار اشتباه رایجی است.
:::

سپس باید تأثیر diffuse نور را روی fragment فعلی با گرفتن <bdi>dot product</bdi> بین بردارهای `norm` و `lightDir` محاسبه کنیم. مقدار حاصل سپس در رنگ نور ضرب می‌شود تا مؤلفهٔ diffuse به دست بیاید، که هرچه زاویهٔ بین دو بردار بیشتر باشد مؤلفهٔ diffuse تیره‌تر می‌شود:

```glsl
float diff = max(dot(norm, lightDir), 0.0);
vec3 diffuse = diff * lightColor;
```

اگر زاویهٔ بین دو بردار بیشتر از `90` درجه باشد، نتیجهٔ dot product در واقع منفی می‌شود و به یک مؤلفهٔ diffuse منفی می‌رسیم. به همین دلیل از تابع `max` استفاده می‌کنیم که بزرگ‌تر از دو پارامترش را برمی‌گرداند تا مطمئن شویم مؤلفهٔ diffuse (و در نتیجه رنگ‌ها) هرگز منفی نمی‌شوند. نورپردازی برای رنگ‌های منفی واقعاً تعریف نشده است، پس بهتر است از آن دوری کنیم، مگر اینکه از آن هنرمندان غیرمتعارف باشید.

حالا که هم مؤلفهٔ ambient و هم مؤلفهٔ diffuse را داریم، هر دو رنگ را با هم جمع می‌کنیم و سپس نتیجه را در رنگ شیء ضرب می‌کنیم تا رنگ خروجیِ fragment به دست بیاید:

```glsl
vec3 result = (ambient + diffuse) * objectColor;
FragColor = vec4(result, 1.0);
```

اگر برنامه (و shaderها) با موفقیت کامپایل شد باید چیزی شبیه این ببینید:

![نتیجهٔ نورپردازی diffuse روی مکعب](assets/lighting/basic_lighting_diffuse.png "ambient به‌علاوهٔ diffuse")

می‌بینید که با نورپردازی diffuse مکعب دوباره شبیه یک مکعب واقعی می‌شود. سعی کنید normal vectorها را در ذهنتان تجسم کنید و دوربین را دور مکعب حرکت بدهید تا ببینید هرچه زاویهٔ بین normal vector و بردار جهت نور بیشتر باشد، fragment تیره‌تر می‌شود.

اگر گیر کردید، می‌توانید کد خودتان را با کد منبع کامل [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/2.lighting/2.1.basic_lighting_diffuse/basic_lighting_diffuse.cpp) مقایسه کنید.

### یک چیز آخر (One last thing)

در بخش قبل normal vector را مستقیماً از vertex shader به fragment shader فرستادیم. اما محاسبات fragment shader همه در world space انجام می‌شوند، پس آیا نباید normal vectorها را هم به مختصات world space تبدیل کنیم؟ اساساً بله، اما این کار به‌سادگیِ ضرب‌کردن آن‌ها در یک model matrix نیست.

اول از همه، normal vectorها فقط بردارهای جهت هستند و موقعیت مشخصی در فضا را نشان نمی‌دهند. دوم، normal vectorها مختصات همگن (مؤلفهٔ `w` در موقعیت vertex) ندارند. این یعنی translationها نباید هیچ تأثیری بر normal vectorها داشته باشند. بنابراین اگر بخواهیم normal vectorها را در یک model matrix ضرب کنیم، باید بخش translation ماتریس را حذف کنیم، به این صورت که ماتریس `3x3` بالا-چپ model matrix را بگیریم (توجه کنید که می‌توانیم مؤلفهٔ `w` یک normal vector را برابر `0` بگذاریم و در ماتریس 4x4 ضرب کنیم).

دوم، اگر model matrix یک non-uniform scale اعمال کند، vertexها طوری تغییر می‌کنند که normal vector دیگر بر سطح عمود نیست. تصویر زیر اثر چنین model matrixای (با non-uniform scaling) را روی یک normal vector نشان می‌دهد:

![اثر non-uniform scale بر normal vector](assets/lighting/basic_lighting_normal_transformation.png "normal پس از scale غیریکنواخت دیگر بر سطح عمود نیست")

هر وقت یک non-uniform scale اعمال کنیم (توجه: uniform scale فقط اندازهٔ normal را تغییر می‌دهد نه جهتش را، که با normalize‌کردن به‌راحتی اصلاح می‌شود) normal vectorها دیگر بر سطح متناظر عمود نیستند و این نورپردازی را مخدوش می‌کند.

ترفند اصلاح این رفتار استفاده از یک model matrix متفاوت است که مخصوص normal vectorها طراحی شده است. این ماتریس <bdi>normal matrix</bdi> نامیده می‌شود و با چند عملیات جبر خطی اثر مقیاس‌شدنِ نادرست normal vectorها را حذف می‌کند. اگر می‌خواهید بدانید این ماتریس چگونه محاسبه می‌شود، [مقالهٔ](http://www.lighthouse3d.com/tutorials/glsl-tutorial/the-normal-matrix/) زیر را پیشنهاد می‌کنم.

normal matrix به‌صورت «ترانهادهٔ وارونِ بخش ۳x۳ بالا-چپِ model matrix» تعریف می‌شود. وای، چه دهان‌پرکن است، و اگر منظورش را واقعاً نمی‌فهمید نگران نباشید؛ ما هنوز دربارهٔ ماتریس‌های وارون (inverse) و ترانهاده (transpose) صحبت نکرده‌ایم. توجه کنید که بیشتر منابع normal matrix را از model-view matrix استخراج‌شده تعریف می‌کنند، اما چون ما در world space (و نه view space) کار می‌کنیم، آن را از model matrix استخراج می‌کنیم.

در vertex shader می‌توانیم normal matrix را با استفاده از توابع `inverse` و `transpose` تولید کنیم که روی هر نوع ماتریسی کار می‌کنند. توجه کنید که ماتریس را به ماتریس 3x3 cast می‌کنیم تا ویژگی‌های translation خود را از دست بدهد و بتواند در normal vector از نوع `vec3` ضرب شود:

```glsl
Normal = mat3(transpose(inverse(model))) * aNormal;
```

:::warning
وارون‌کردن ماتریس‌ها برای shaderها عملیاتی پرهزینه است، پس هرجا ممکن است از انجام عملیات inverse پرهیز کنید، چون باید روی هر vertex صحنهٔ شما انجام شوند. برای اهداف آموزشی این کار اشکالی ندارد، اما برای یک برنامهٔ کارآمد احتمالاً می‌خواهید normal matrix را روی CPU محاسبه کنید و پیش از رسم از طریق یک uniform (درست مثل model matrix) به shaderها بفرستید.
:::

:::translator-note
در OpenTK می‌توانید همین محاسبه را روی CPU انجام بدهید: `Matrix3 normalMatrix = new Matrix3(model).Inverted().Transposed();` (`Matrix3` سازنده‌ای دارد که از `Matrix4` ساخته می‌شود؛ وجود این سازنده و متدهای `Inverted` و `Transposed` در مستندات XML بستهٔ OpenTK.Mathematics 4.9.4 بررسی شده است). ما در نمونه‌های این فصل همان نسخهٔ shaderِ متن اصلی را نگه داشته‌ایم و `Shader` هنوز متدی برای `mat3` ندارد؛ برای ارسال به shader باید `GL.UniformMatrix3` را خودتان صدا بزنید.
:::

در بخش نورپردازی diffuse، نورپردازی درست بود چون هیچ scaleای روی شیء اعمال نکردیم، پس واقعاً نیازی به normal matrix نبود و می‌توانستیم normalها را فقط در model matrix ضرب کنیم. اما اگر non-uniform scale انجام می‌دهید، ضروری است که normal vectorهایتان را در normal matrix ضرب کنید.

## نورپردازی Specular (Specular Lighting)

اگر هنوز از این‌همه صحبت دربارهٔ نورپردازی خسته نشده‌اید، می‌توانیم با اضافه‌کردن هایلایت‌های specular، مدل نورپردازی Phong را به پایان برسانیم.

مشابه نورپردازی diffuse، نورپردازی specular هم بر پایهٔ بردار جهت نور و normal vectorهای شیء است، اما این بار بر پایهٔ جهت دید هم هست، یعنی بازیکن از چه جهتی به fragment نگاه می‌کند. نورپردازی specular بر پایهٔ خواص بازتابندگی سطوح است. اگر سطح شیء را آینه تصور کنیم، نورپردازی specular در هر جایی که نور را روی سطح بازتاب‌شده ببینیم قوی‌ترین است. این اثر را در تصویر زیر می‌بینید:

![تئوری نورپردازی specular: بازتاب نور و جهت دید](assets/lighting/basic_lighting_specular_theory.png "بردار بازتاب و جهت دید")

یک <bdi>reflection vector</bdi> را با بازتاب‌دادن جهت نور حول normal vector محاسبه می‌کنیم. سپس فاصلهٔ زاویه‌ای بین این reflection vector و جهت دید را محاسبه می‌کنیم. هرچه زاویهٔ بین آن‌ها نزدیک‌تر باشد، تأثیر نور specular بیشتر است. نتیجه این است که وقتی به جهتی از نور نگاه می‌کنیم که از طریق سطح بازتاب شده، کمی هایلایت می‌بینیم.

بردار دید تنها متغیر اضافه‌ای است که برای نورپردازی specular لازم داریم و می‌توانیم آن را با استفاده از موقعیت world space بیننده و موقعیت fragment محاسبه کنیم. سپس شدت specular را حساب می‌کنیم، آن را در رنگ نور ضرب می‌کنیم و به مؤلفه‌های ambient و diffuse اضافه می‌کنیم.

:::note
ما محاسبات نورپردازی را در world space انجام دادیم، اما بیشتر مردم ترجیح می‌دهند نورپردازی را در view space انجام بدهند. مزیت view space این است که موقعیت بیننده همیشه در `(0,0,0)` است، پس موقعیت بیننده را رایگان در اختیار دارید. با این حال، من برای اهداف آموزشی محاسبهٔ نورپردازی در world space را شهودی‌تر می‌دانم. اگر باز هم می‌خواهید نورپردازی را در view space محاسبه کنید، باید همهٔ بردارهای مرتبط را هم با view matrix تبدیل کنید (فراموش نکنید normal matrix را هم تغییر بدهید).
:::

برای به‌دست‌آوردن مختصات world space بیننده، فقط بردار موقعیت شیء دوربین (که البته همان بیننده است) را می‌گیریم. پس یک uniform دیگر به fragment shader اضافه می‌کنیم و بردار موقعیت دوربین را به shader می‌فرستیم:

```glsl
uniform vec3 viewPos;
```

```csharp
_lightingShader.SetVector3("viewPos", _camera.Position);
```

حالا که همهٔ متغیرهای لازم را داریم می‌توانیم شدت specular را محاسبه کنیم. اول یک مقدار شدت specular تعریف می‌کنیم تا به هایلایت specular یک رنگ با روشنایی متوسط بدهیم که تأثیر بیش از حدی نداشته باشد:

```glsl
float specularStrength = 0.5;
```

اگر این مقدار را `1.0f` بگذاریم یک مؤلفهٔ specular بسیار روشن به دست می‌آید که برای یک مکعب مرجانی کمی زیاد است. در فصل [بعدی](https://learnopengl.com/Lighting/Materials) دربارهٔ تنظیم درست همهٔ این شدت‌های نور و اثرشان بر اشیا صحبت می‌کنیم. در ادامه بردار جهت دید و بردار reflect متناظر را در امتداد محور normal محاسبه می‌کنیم:

```glsl
vec3 viewDir = normalize(viewPos - FragPos);
vec3 reflectDir = reflect(-lightDir, norm);
```

توجه کنید که بردار `lightDir` را قرینه می‌کنیم. تابع `reflect` انتظار دارد بردار اول **از** منبع نور **به سمت** موقعیت fragment اشاره کند، اما بردار `lightDir` فعلاً در جهت مخالف اشاره دارد: از fragment **به سمت** منبع نور (این به ترتیب تفریق قبلی هنگام محاسبهٔ بردار `lightDir` بستگی دارد). برای اینکه بردار `reflect` درست را بگیریم، ابتدا با قرینه‌کردن `lightDir` جهتش را معکوس می‌کنیم. آرگومان دوم یک normal vector می‌خواهد، پس بردار normalize‌شدهٔ `norm` را می‌دهیم.

آنچه باقی می‌ماند محاسبهٔ واقعی مؤلفهٔ specular است. این کار با فرمول زیر انجام می‌شود:

```glsl
float spec = pow(max(dot(viewDir, reflectDir), 0.0), 32);
vec3 specular = specularStrength * spec * lightColor;
```

ابتدا dot product بین جهت دید و جهت reflect را حساب می‌کنیم (و مطمئن می‌شویم منفی نباشد) و سپس آن را به توان `32` می‌رسانیم. این مقدار `32` همان مقدار <bdi>shininess</bdi> هایلایت است. هرچه مقدار shininess یک شیء بیشتر باشد، نور را بیشتر درست بازتاب می‌کند به‌جای اینکه آن را به اطراف پخش کند، و در نتیجه هایلایت کوچک‌تر می‌شود. در تصویر زیر می‌بینید که مقادیر مختلف shininess چه تأثیر بصری دارند:

![اثر مقادیر مختلف shininess بر هایلایت specular](assets/lighting/basic_lighting_specular_shininess.png "shininess برابر ۲، ۸، ۳۲، ۱۲۸ و ...")

نمی‌خواهیم مؤلفهٔ specular بیش از حد حواس را پرت کند، پس توان را روی `32` نگه می‌داریم. تنها کاری که می‌ماند این است که آن را به مؤلفه‌های ambient و diffuse اضافه کنیم و نتیجهٔ ترکیبی را در رنگ شیء ضرب کنیم:

```glsl
vec3 result = (ambient + diffuse + specular) * objectColor;
FragColor = vec4(result, 1.0);
```

اکنون همهٔ مؤلفه‌های نورپردازی مدل نورپردازی Phong را محاسبه کرده‌ایم. بسته به زاویهٔ دید شما باید چیزی شبیه این ببینید:

![نتیجهٔ کامل مدل نورپردازی Phong روی مکعب](assets/lighting/basic_lighting_specular.png "ambient + diffuse + specular")

کد منبع کامل برنامه را می‌توانید [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/2.lighting/2.2.basic_lighting_specular/basic_lighting_specular.cpp) پیدا کنید.

:::note
در روزهای اولیهٔ lighting shaderها، توسعه‌دهندگان مدل نورپردازی Phong را در vertex shader پیاده‌سازی می‌کردند. مزیت انجام نورپردازی در vertex shader این است که بسیار کارآمدتر است، چون معمولاً تعداد vertexها بسیار کمتر از fragmentهاست و بنابراین محاسبات (پرهزینهٔ) نورپردازی کمتر انجام می‌شوند. اما مقدار رنگ حاصل در vertex shader فقط رنگ نورپردازیِ همان vertex است و مقادیر رنگ fragmentهای اطراف نتیجهٔ interpolate‌کردن رنگ‌های نورپردازی هستند. نتیجه این بود که نورپردازی چندان واقع‌گرایانه نبود، مگر اینکه از تعداد زیادی vertex استفاده می‌شد:

![نورپردازی Gouraud روی مکعب](assets/lighting/basic_lighting_gouruad.png "Gouraud shading: نورپردازی در vertex shader")

وقتی مدل نورپردازی Phong در vertex shader پیاده‌سازی شود، به‌جای <bdi>Phong shading</bdi> به آن <bdi>Gouraud shading</bdi> می‌گویند. توجه کنید که به‌دلیل interpolation، نورپردازی تا حدی نادرست به نظر می‌رسد. Phong shading نتایج نورپردازی بسیار نرم‌تری می‌دهد.
:::

تا اینجا باید کم‌کم متوجه شده باشید shaderها چقدر قدرتمند هستند. shaderها با اطلاعات اندک می‌توانند محاسبه کنند که نورپردازی چگونه بر رنگ fragmentهای همهٔ اشیای ما اثر می‌گذارد. در فصل‌های [بعدی](https://learnopengl.com/Lighting/Materials) خیلی عمیق‌تر به آنچه می‌توانیم با مدل نورپردازی انجام بدهیم می‌پردازیم.

:::translator-note
نمونهٔ کامل C# این فصل در `samples/14-basic-lighting` است و مستقیماً نسخهٔ نهایی (ambient + diffuse + specular) را دارد. `viewPos` از `_camera.Position` می‌آید و `lightPos` ثابت است. چون اینجا `model` یک ماتریس همانی است، `mat3(transpose(inverse(model)))` اثری روی normalها ندارد؛ آن را برای اینکه با non-uniform scale هم درست باشد نگه داشته‌ایم. نکتهٔ GLWpfControl مثل فصل‌های قبل: viewport و نسبت تصویر از `FrameBufferWidth/Height` می‌آیند و ماتریس‌ها با `transpose: false` ارسال می‌شوند.
:::

:::tabs
```csharp include=samples/14-basic-lighting/MainWindow.xaml.cs title="14-basic-lighting / MainWindow.xaml.cs"
```

```glsl include=samples/14-basic-lighting/shaders/lighting.vs title="shaders/lighting.vs"
```

```glsl include=samples/14-basic-lighting/shaders/lighting.fs title="shaders/lighting.fs"
```

```glsl include=samples/14-basic-lighting/shaders/light_cube.vs title="shaders/light_cube.vs"
```

```glsl include=samples/14-basic-lighting/shaders/light_cube.fs title="shaders/light_cube.fs"
```
:::

## تمرین‌ها (Exercises)

- در حال حاضر منبع نور یک منبع نور ایستای کسل‌کننده است که حرکت نمی‌کند. سعی کنید منبع نور را در طول زمان با استفاده از `sin` یا `cos` در صحنه حرکت بدهید. تماشای تغییر نورپردازی در طول زمان درک خوبی از مدل نورپردازی Phong به شما می‌دهد: [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/2.lighting/2.3.basic_lighting_exercise1/basic_lighting_exercise1.cpp).
- با شدت‌های مختلف ambient، diffuse و specular بازی کنید و ببینید چه تأثیری بر نتیجه دارند. همچنین با ضریب shininess آزمایش کنید. سعی کنید بفهمید چرا مقادیر خاص خروجی بصری خاصی دارند.
- نورپردازی Phong را به‌جای world space در view space انجام بدهید: [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/2.lighting/2.4.basic_lighting_exercise2/basic_lighting_exercise2.cpp).
- به‌جای Phong shading، Gouraud shading را پیاده‌سازی کنید. اگر درست انجام داده باشید نورپردازی روی مکعب [کمی نادرست به نظر می‌رسد](https://learnopengl.com/img/lighting/basic_lighting_exercise3.png) (به‌ویژه هایلایت‌های specular). سعی کنید دلیل این ظاهر عجیب را بفهمید: [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/2.lighting/2.5.basic_lighting_exercise3/basic_lighting_exercise3.cpp).
