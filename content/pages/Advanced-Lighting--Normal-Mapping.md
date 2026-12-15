---
id: Advanced-Lighting/Normal-Mapping
title: Normal Mapping
titleFa: Normal Mapping (نگاشت نرمال)
---

همهٔ صحنه‌های ما پر از meshهایی هستند که هر کدام از صدها یا شاید هزاران مثلث تشکیل شده‌اند. با پیچیدن texture دوبعدی روی این مثلث‌های تخت، واقع‌گرایی را بالا برده‌ایم و این حقیقت را که چندضلعی‌ها فقط مثلث‌های تخت کوچکی هستند پنهان کرده‌ایم. texture کمک می‌کند، اما وقتی از نزدیک به meshها نگاه کنید هنوز دیدن سطوح تخت زیرین کاملاً آسان است. با این حال بیشتر سطوح دنیای واقعی تخت نیستند و جزئیات (برآمدگی‌دار) زیادی دارند.

برای مثال یک سطح آجری را در نظر بگیرید. سطح آجری سطحی نسبتاً زبر است و آشکارا کاملاً تخت نیست: نوارهای سیمانیِ فرورفته و تعداد زیادی سوراخ و ترک کوچک و ریز دارد. اگر چنین سطح آجری‌ای را در یک صحنهٔ نورپردازی‌شده ببینیم، غوطه‌وری (immersion) به‌آسانی از بین می‌رود. در زیر یک texture آجر را می‌بینیم که روی یک سطح تخت اعمال شده و با یک نور نقطه‌ای روشن شده است.

![سطح آجری که با یک نور نقطه‌ای در OpenGL روشن شده است. چندان واقع‌گرایانه نیست؛ ساختار تخت آن حالا کاملاً آشکار است](assets/advanced-lighting/normal_mapping_flat.png)

نورپردازی هیچ‌کدام از ترک‌ها و سوراخ‌های کوچک را در نظر نمی‌گیرد و نوارهای عمیق بین آجرها را کاملاً نادیده می‌گیرد؛ سطح کاملاً تخت به نظر می‌رسد. می‌توانیم تا حدی این ظاهر تخت را با استفاده از یک <bdi>specular map</bdi> اصلاح کنیم تا وانمود کنیم بعضی سطوح به‌خاطر عمق یا جزئیات دیگر کمتر روشن می‌شوند، اما این بیشتر یک hack است تا یک راه‌حل واقعی. چیزی که لازم داریم راهی است که همهٔ جزئیات عمق‌مانند کوچک سطح را به سیستم نورپردازی اطلاع بدهد.

اگر از دید یک نور به این موضوع فکر کنیم: چطور است که سطح مثل یک سطح کاملاً تخت روشن می‌شود؟ پاسخ بردار normal سطح است. از دید تکنیک نورپردازی، تنها راهی که شکل یک شیء را تعیین می‌کند بردار normal عمود بر آن است. سطح آجری فقط یک بردار normal دارد و در نتیجه سطح بر اساس جهت همین بردار normal به‌طور یکنواخت روشن می‌شود. اگر به‌جای یک normal برای هر سطح که برای همهٔ fragmentها یکسان است، از یک normal برای هر fragment استفاده کنیم که برای هر fragment متفاوت است چه؟ به این ترتیب می‌توانیم بردار normal را بر اساس جزئیات کوچک سطح کمی منحرف کنیم؛ این کار توهم می‌دهد که سطح بسیار پیچیده‌تر است:

![سطوحی که normal به‌ازای هر سطح و normalهای به‌ازای هر fragment را برای normal mapping در OpenGL نشان می‌دهند](assets/advanced-lighting/normal_mapping_surfaces.png)

با استفاده از normalهای per-fragment می‌توانیم نورپردازی را فریب بدهیم تا باور کند سطح از صفحه‌های کوچک ریزی (عمود بر بردارهای normal) تشکیل شده و این به سطح جهش بزرگی در جزئیات می‌دهد. این تکنیک استفاده از normalهای per-fragment در مقابل normalهای per-surface را **<bdi>normal mapping</bdi>** یا **<bdi>bump mapping</bdi>** می‌نامند. اعمال آن روی صفحهٔ آجری چیزی شبیه این می‌شود:

![سطح بدون و با normal mapping در OpenGL](assets/advanced-lighting/normal_mapping_compare.png)

همان‌طور که می‌بینید، این کار جهش بزرگی در جزئیات می‌دهد و هزینهٔ نسبتاً کمی دارد. چون فقط بردارهای normal را به‌ازای هر fragment تغییر می‌دهیم، نیازی به تغییر معادلهٔ نورپردازی نیست. حالا به‌جای normal درون‌یابی‌شدهٔ سطح، یک normal به‌ازای هر fragment به الگوریتم نورپردازی می‌دهیم. بقیهٔ کار را نورپردازی انجام می‌دهد.

## Normal mapping

برای کارکردن normal mapping به یک normal به‌ازای هر fragment نیاز داریم. مشابه کاری که با diffuse و specular map کردیم، می‌توانیم از یک texture دوبعدی برای ذخیرهٔ داده‌های normal به‌ازای هر fragment استفاده کنیم. به این ترتیب می‌توانیم از یک texture دوبعدی نمونه‌برداری کنیم تا یک بردار normal برای همان fragment خاص به دست آوریم.

بردارهای normal موجودیت‌های هندسی هستند و textureها عموماً فقط برای اطلاعات رنگ استفاده می‌شوند، پس ذخیرهٔ بردارهای normal در یک texture ممکن است در نگاه اول بدیهی نباشد. اگر به بردارهای رنگ در یک texture فکر کنید، آن‌ها به‌صورت یک بردار سه‌بعدی با مؤلفه‌های `r` و `g` و `b` نمایش داده می‌شوند. ما هم می‌توانیم مؤلفه‌های `x` و `y` و `z` یک بردار normal را در مؤلفه‌های رنگی متناظر ذخیره کنیم. بردارهای normal بین `-1` و `1` هستند، پس ابتدا به [`0`,`1`] نگاشت می‌شوند:

```glsl
vec3 rgb_normal = normal * 0.5 + 0.5; // transforms from [-1,1] to [0,1]
```

وقتی بردارهای normal به این شکل به مؤلفهٔ رنگ RGB تبدیل شوند، می‌توانیم یک normal به‌ازای هر fragment را که از شکل یک سطح به دست آمده روی یک texture دوبعدی ذخیره کنیم. در زیر یک نمونه **<bdi>normal map</bdi>** از سطح آجری ابتدای این فصل را می‌بینید:

![تصویری از یک normal map در normal mapping با OpenGL](assets/advanced-lighting/normal_mapping_normal_map.png)

این normal map (و تقریباً همهٔ normal mapهایی که آنلاین پیدا می‌کنید) مایل به آبی است. دلیلش این است که normalها همگی تقریباً به سمت محور z مثبت $(0, 0, 1)$ اشاره می‌کنند: یک رنگ مایل به آبی. انحراف‌های رنگ نمایانگر بردارهای normal هستند که کمی از جهت کلی z مثبت منحرف شده‌اند و حس عمق به texture می‌دهند. برای مثال می‌توانید ببینید در بالای هر آجر رنگ تمایل بیشتری به سبز دارد، که منطقی است چون سمت بالای یک آجر normalهایی دارد که بیشتر به سمت y مثبت $(0, 1, 0)$ اشاره می‌کنند و این همان رنگ سبز است!

با یک صفحهٔ ساده که به محور z مثبت نگاه می‌کند، می‌توانیم از [این](https://learnopengl.com/img/textures/brickwall.jpg) diffuse texture و [این](https://learnopengl.com/img/textures/brickwall_normal.jpg) normal map برای رندر تصویر بخش قبل استفاده کنیم. توجه کنید normal map لینک‌شده با آنچه بالاتر نشان داده شد فرق دارد. دلیلش این است که <bdi>OpenGL</bdi> مختصات texture را با مؤلفهٔ y (یا v) وارونه نسبت به روشی که textureها عموماً ساخته می‌شوند می‌خواند. بنابراین normal map لینک‌شده مؤلفهٔ y (یا سبز) وارون‌شده دارد (می‌بینید رنگ‌های سبز حالا به سمت پایین‌اند)؛ اگر این را در نظر نگیرید، نورپردازی نادرست خواهد بود. هر دو texture را load کنید، آن‌ها را به texture unitهای مناسب bind کنید و یک صفحه را با تغییرات زیر در <bdi>fragment shader</bdi> نورپردازی رندر کنید:

```glsl
uniform sampler2D normalMap;  

void main()
{           
    // obtain normal from normal map in range [0,1]
    normal = texture(normalMap, fs_in.TexCoords).rgb;
    // transform normal vector to range [-1,1]
    normal = normalize(normal * 2.0 - 1.0);   
  
    [...]
    // proceed with lighting as normal
}
```

اینجا فرایند نگاشت normalها به رنگ‌های RGB را معکوس می‌کنیم: رنگ normal نمونه‌برداری‌شده را از [`0`,`1`] دوباره به [`-1`,`1`] نگاشت می‌کنیم و سپس از بردارهای normal نمونه‌برداری‌شده برای محاسبات نورپردازی بعدی استفاده می‌کنیم. در این مورد از یک shader مدل <bdi>Blinn-Phong</bdi> استفاده کردیم.

با حرکت آهستهٔ منبع نور در طول زمان، با normal map واقعاً حس عمق می‌گیرید. اجرای این مثال normal mapping دقیقاً همان نتایجی را می‌دهد که ابتدای این فصل نشان داده شد:

![سطح بدون و با normal mapping در OpenGL](assets/advanced-lighting/normal_mapping_correct.png)

با این حال یک مشکل وجود دارد که استفاده از normal mapها را به‌شدت محدود می‌کند. normal mapی که استفاده کردیم بردارهای normalی داشت که همگی تا حدی به سمت z مثبت اشاره می‌کردند. این کار می‌کرد چون normal سطح صفحه هم به سمت z مثبت اشاره می‌کرد. اما اگر همین normal map را روی صفحه‌ای که روی زمین خوابیده و بردار normal سطحش به سمت y مثبت است استفاده کنیم چه می‌شود؟

![تصویری از صفحه با normal mapping بدون تبدیل tangent space که در OpenGL نادرست به نظر می‌رسد](assets/advanced-lighting/normal_mapping_ground.png)

نورپردازی درست به نظر نمی‌رسد! این اتفاق می‌افتد چون normalهای نمونه‌برداری‌شدهٔ این صفحه هنوز تقریباً به سمت z مثبت اشاره می‌کنند، حتی با اینکه باید بیشتر به سمت y مثبت اشاره کنند. در نتیجه نورپردازی تصور می‌کند normalهای سطح همان‌هایی هستند که قبلاً وقتی صفحه به سمت z مثبت بود داشتیم؛ نورپردازی نادرست است. تصویر زیر نشان می‌دهد normalهای نمونه‌برداری‌شده روی این سطح تقریباً چه شکلی هستند:

![تصویری از صفحه با normal mapping بدون تبدیل tangent space همراه با نمایش normalها که در OpenGL نادرست به نظر می‌رسد](assets/advanced-lighting/normal_mapping_ground_normals.png)

می‌توانید ببینید همهٔ normalها تا حدی به سمت z مثبت اشاره می‌کنند، با اینکه باید به سمت y مثبت اشاره کنند. یک راه‌حل برای این مشکل تعریف یک normal map برای هر جهت ممکن سطح است؛ در مورد یک مکعب به ۶ normal map نیاز داریم. اما با meshهای پیشرفته که می‌توانند بیش از صدها جهت ممکن سطح داشته باشند، این رویکرد غیرعملی می‌شود.

راه‌حل دیگری وجود دارد که همهٔ نورپردازی را در یک فضای مختصات متفاوت انجام می‌دهد: فضای مختصاتی که در آن بردارهای normal map همیشه به سمت z مثبت اشاره می‌کنند؛ سپس همهٔ بردارهای نورپردازی دیگر نسبت به این جهت z مثبت تبدیل می‌شوند. به این ترتیب می‌توانیم صرف‌نظر از جهت‌گیری همیشه از همان normal map استفاده کنیم. این فضای مختصات **<bdi>tangent space</bdi>** نام دارد.

## Tangent space (فضای مماس)

بردارهای normal در یک normal map در tangent space بیان می‌شوند، جایی که normalها همیشه تقریباً به سمت z مثبت اشاره می‌کنند. tangent space فضایی است که نسبت به سطح یک مثلث محلی است: normalها نسبت به چارچوب مرجع محلی مثلث‌های منفرد هستند. آن را فضای محلی (<bdi>local space</bdi>) بردارهای normal map در نظر بگیرید؛ همه با جهت z مثبت تعریف شده‌اند، صرف‌نظر از جهت نهایی تبدیل‌شده. با استفاده از یک ماتریس مشخص می‌توانیم بردارهای normal را از این tangent space *محلی* به مختصات world یا view تبدیل کنیم و آن‌ها را در راستای جهت سطح نگاشت‌شدهٔ نهایی جهت‌دهی کنیم.

فرض کنید همان سطح نادرست normal mapشدهٔ بخش قبل را داریم که به سمت y مثبت نگاه می‌کند. normal map در tangent space تعریف شده، پس یک راه حل مشکل این است که ماتریسی محاسبه کنیم که normalها را از tangent space به فضایی دیگر تبدیل کند، به‌طوری که با جهت normal سطح هم‌تراز شوند: بردارهای normal آن‌گاه همگی تقریباً به سمت y مثبت اشاره می‌کنند. نکتهٔ عالی tangent space این است که می‌توانیم این ماتریس را برای هر نوع سطح محاسبه کنیم، تا بتوانیم جهت z در tangent space را درست با جهت normal سطح هم‌تراز کنیم.

چنین ماتریسی **TBN** نام دارد که حروف آن نمایانگر بردارهای **Tangent**، **Bitangent** و **Normal** هستند. این‌ها بردارهایی هستند که برای ساخت این ماتریس لازم داریم. برای ساخت چنین ماتریس *تغییر پایه* (change-of-basis) که یک بردار tangent-space را به یک فضای مختصات دیگر تبدیل می‌کند، به سه بردار عمود بر هم نیاز داریم که در راستای سطح یک normal map هم‌تراز شده‌اند: یک بردار بالا، راست و جلو؛ شبیه کاری که در فصل [camera](https://learnopengl.com/Getting-Started/Camera) کردیم.

بردار بالا را از قبل می‌دانیم که همان بردار normal سطح است. بردارهای راست و جلو به ترتیب بردارهای <bdi>tangent</bdi> و <bdi>bitangent</bdi> هستند. تصویر زیر از یک سطح هر سه بردار را روی سطح نشان می‌دهد:

![بردارهای tangent، bitangent و normal روی یک سطح در normal mapping با OpenGL](assets/advanced-lighting/normal_mapping_tbn_vectors.png)

محاسبهٔ بردارهای tangent و bitangent به سادگی بردار normal نیست. از تصویر می‌توانیم ببینیم جهت بردارهای tangent و bitangent مربوط به normal map با جهتی هم‌تراز است که مختصات texture یک سطح را در آن تعریف می‌کنیم. از همین واقعیت برای محاسبهٔ بردارهای tangent و bitangent برای هر سطح استفاده می‌کنیم. به‌دست‌آوردن آن‌ها کمی ریاضی لازم دارد؛ به تصویر زیر نگاه کنید:

![لبه‌های یک سطح در OpenGL که برای محاسبهٔ ماتریس TBN لازم‌اند](assets/advanced-lighting/normal_mapping_surface_edges.png)

از تصویر می‌بینیم اختلاف‌های مختصات texture در یک لبهٔ $E_2$ از یک مثلث (که با $\Delta U_2$ و $\Delta V_2$ نشان داده شده‌اند) در همان جهت بردار tangent $T$ و بردار bitangent $B$ بیان می‌شوند. به همین دلیل می‌توانیم هر دو لبهٔ نمایش‌داده‌شدهٔ $E_1$ و $E_2$ از مثلث را به‌صورت یک ترکیب خطی از بردار tangent $T$ و بردار bitangent $B$ بنویسیم:

$$E_1 = \Delta U_1T + \Delta V_1B$$
$$E_2 = \Delta U_2T + \Delta V_2B$$

که می‌توانیم آن را این‌گونه هم بنویسیم:

$$(E_{1x}, E_{1y}, E_{1z}) = \Delta U_1(T_x, T_y, T_z) + \Delta V_1(B_x, B_y, B_z)$$
$$(E_{2x}, E_{2y}, E_{2z}) = \Delta U_2(T_x, T_y, T_z) + \Delta V_2(B_x, B_y, B_z)$$

می‌توانیم $E$ را به‌عنوان بردار تفاضل بین دو موقعیت مثلث و $\Delta U$ و $\Delta V$ را به‌عنوان اختلاف‌های مختصات texture آن‌ها محاسبه کنیم. آن‌گاه دو مجهول (tangent $T$ و bitangent $B$) و دو معادله باقی می‌ماند. شاید از درس‌های جبر یادتان باشد که این اجازه می‌دهد $T$ و $B$ را حل کنیم.

معادلهٔ آخر اجازه می‌دهد آن را به شکل دیگری بنویسیم: به‌صورت ضرب ماتریسی:

$$\begin{bmatrix} E_{1x} & E_{1y} & E_{1z} \\ E_{2x} & E_{2y} & E_{2z} \end{bmatrix} = \begin{bmatrix} \Delta U_1 & \Delta V_1 \\ \Delta U_2 & \Delta V_2 \end{bmatrix} \begin{bmatrix} T_x & T_y & T_z \\ B_x & B_y & B_z \end{bmatrix}$$

سعی کنید ضرب‌های ماتریسی را در ذهن‌تان مجسم کنید و تأیید کنید این واقعاً همان معادله است. مزیت بازنویسی معادلات به شکل ماتریسی این است که حل‌کردن $T$ و $B$ قابل‌فهم‌تر می‌شود. اگر دو طرف معادلات را در معکوس ماتریس $\Delta U \Delta V$ ضرب کنیم، به این می‌رسیم:

$$\begin{bmatrix} \Delta U_1 & \Delta V_1 \\ \Delta U_2 & \Delta V_2 \end{bmatrix}^{-1} \begin{bmatrix} E_{1x} & E_{1y} & E_{1z} \\ E_{2x} & E_{2y} & E_{2z} \end{bmatrix} = \begin{bmatrix} T_x & T_y & T_z \\ B_x & B_y & B_z \end{bmatrix}$$

این اجازه می‌دهد $T$ و $B$ را حل کنیم. این کار نیازمند محاسبهٔ معکوس ماتریس اختلاف مختصات texture است. وارد جزئیات ریاضی محاسبهٔ معکوس یک ماتریس نمی‌شوم، اما تقریباً به این معناست که یک بر دترمینان ماتریس را در ماتریس الحاقی (adjugate) آن ضرب می‌کنیم:

$$\begin{bmatrix} T_x & T_y & T_z \\ B_x & B_y & B_z \end{bmatrix}  = \frac{1}{\Delta U_1 \Delta V_2 - \Delta U_2 \Delta V_1} \begin{bmatrix} \Delta V_2 & -\Delta V_1 \\ -\Delta U_2 & \Delta U_1 \end{bmatrix} \begin{bmatrix} E_{1x} & E_{1y} & E_{1z} \\ E_{2x} & E_{2y} & E_{2z} \end{bmatrix}$$

این معادلهٔ نهایی فرمولی برای محاسبهٔ بردار tangent $T$ و بردار bitangent $B$ از دو لبهٔ یک مثلث و مختصات texture آن به ما می‌دهد.

اگر ریاضیات پشت این را کاملاً نمی‌فهمید نگران نباشید. تا وقتی بفهمید می‌توانیم tangentها و bitangentها را از vertexهای یک مثلث و مختصات texture آن محاسبه کنیم (چون مختصات texture در همان فضای بردارهای tangent هستند)، نیمی از راه را رفته‌اید.

### Manual calculation of tangents and bitangents (محاسبهٔ دستی tangentها و bitangentها)

در دموی قبلی یک صفحهٔ ساده با normal mapping داشتیم که به سمت z مثبت بود. این بار می‌خواهیم normal mapping را با tangent space پیاده‌سازی کنیم تا بتوانیم این صفحه را به هر شکل دلخواه جهت‌دهی کنیم و normal mapping همچنان کار کند. با استفاده از ریاضیاتی که قبلاً بحث شد، بردارهای tangent و bitangent این سطح را به‌صورت دستی محاسبه می‌کنیم.

فرض کنیم صفحه از بردارهای زیر ساخته شده است (با ۱، ۲، ۳ و ۱، ۳، ۴ به‌عنوان دو مثلث آن):

```csharp
// positions
Vector3 pos1 = new(-1.0f,  1.0f, 0.0f);
Vector3 pos2 = new(-1.0f, -1.0f, 0.0f);
Vector3 pos3 = new( 1.0f, -1.0f, 0.0f);
Vector3 pos4 = new( 1.0f,  1.0f, 0.0f);
// texture coordinates
Vector2 uv1 = new(0.0f, 1.0f);
Vector2 uv2 = new(0.0f, 0.0f);
Vector2 uv3 = new(1.0f, 0.0f);
Vector2 uv4 = new(1.0f, 1.0f);
// normal vector
Vector3 nm = new(0.0f, 0.0f, 1.0f);
```

ابتدا لبه‌های مثلث اول و مختصات UV دلتا را محاسبه می‌کنیم:

```csharp
Vector3 edge1 = pos2 - pos1;
Vector3 edge2 = pos3 - pos1;
Vector2 deltaUV1 = uv2 - uv1;
Vector2 deltaUV2 = uv3 - uv1;
```

با داشتن داده‌های لازم برای محاسبهٔ tangentها و bitangentها می‌توانیم معادلهٔ بخش قبل را دنبال کنیم:

```csharp
Vector3 tangent1 = default, bitangent1 = default; // (در C++ این‌ها قبلاً تعریف شده بودند)

float f = 1.0f / (deltaUV1.X * deltaUV2.Y - deltaUV2.X * deltaUV1.Y);

tangent1.X = f * (deltaUV2.Y * edge1.X - deltaUV1.Y * edge2.X);
tangent1.Y = f * (deltaUV2.Y * edge1.Y - deltaUV1.Y * edge2.Y);
tangent1.Z = f * (deltaUV2.Y * edge1.Z - deltaUV1.Y * edge2.Z);

bitangent1.X = f * (-deltaUV2.X * edge1.X + deltaUV1.X * edge2.X);
bitangent1.Y = f * (-deltaUV2.X * edge1.Y + deltaUV1.X * edge2.Y);
bitangent1.Z = f * (-deltaUV2.X * edge1.Z + deltaUV1.X * edge2.Z);
  
[...] // similar procedure for calculating tangent/bitangent for plane's second triangle
```

اینجا ابتدا بخش کسری معادله را به‌صورت `f` از پیش محاسبه می‌کنیم و سپس برای هر مؤلفهٔ بردار ضرب ماتریسی متناظر را که در `f` ضرب شده انجام می‌دهیم. اگر این کد را با معادلهٔ نهایی مقایسه کنید می‌بینید ترجمهٔ مستقیم آن است. چون مثلث همیشه یک شکل تخت است، فقط باید برای هر مثلث یک جفت tangent/bitangent محاسبه کنیم، چون برای همهٔ vertexهای آن مثلث یکسان خواهند بود.

بردارهای tangent و bitangent حاصل باید به ترتیب مقدار (`1`,`0`,`0`) و (`0`,`1`,`0`) داشته باشند که همراه با normal (`0`,`0`,`1`) یک ماتریس TBN متعامد (orthogonal) تشکیل می‌دهند. مصورسازی‌شده روی صفحه، بردارهای TBN این‌گونه به نظر می‌رسند:

![تصویری از بردارهای TBN که روی یک صفحه در OpenGL نمایش داده شده‌اند](assets/advanced-lighting/normal_mapping_tbn_shown.png)

با تعریف بردارهای tangent و bitangent برای هر vertex می‌توانیم پیاده‌سازی normal mapping *درست* را شروع کنیم.

### Tangent space normal mapping (normal mapping در tangent space)

برای کارکردن normal mapping، ابتدا باید در shaderها یک ماتریس TBN بسازیم. برای این کار tangent و bitangent محاسبه‌شده قبلی را به‌عنوان <bdi>vertex attribute</bdi> به <bdi>vertex shader</bdi> می‌دهیم:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 1) in vec3 aNormal;
layout (location = 2) in vec2 aTexCoords;
layout (location = 3) in vec3 aTangent;
layout (location = 4) in vec3 aBitangent;
```

سپس درون تابع `main` در vertex shader ماتریس TBN را می‌سازیم:

```glsl
       
void main()
{
   [...]
   vec3 T = normalize(vec3(model * vec4(aTangent,   0.0)));
   vec3 B = normalize(vec3(model * vec4(aBitangent, 0.0)));
   vec3 N = normalize(vec3(model * vec4(aNormal,    0.0)));
   mat3 TBN = mat3(T, B, N);
}
```

اینجا ابتدا همهٔ بردارهای TBN را به سیستم مختصاتی که می‌خواهیم در آن کار کنیم تبدیل می‌کنیم، که در این مورد فضای world است چون آن‌ها را در ماتریس `model` ضرب می‌کنیم. سپس ماتریس TBN واقعی را با دادن مستقیم بردارهای ستونی مربوطه به سازندهٔ `mat3` می‌سازیم. توجه کنید اگر بخواهیم واقعاً دقیق باشیم، بردارهای TBN را در ماتریس normal ضرب می‌کردیم، چون فقط به جهت بردارها اهمیت می‌دهیم.

:::note
از نظر فنی نیازی به متغیر `bitangent` در vertex shader نیست. هر سه بردار TBN بر هم عمودند، پس می‌توانیم `bitangent` را خودمان در vertex shader با ضرب خارجی (<bdi>cross product</bdi>) بردارهای `T` و `N` محاسبه کنیم: `vec3 B = cross(N, T);`
:::

حالا که یک ماتریس TBN داریم، چطور از آن استفاده می‌کنیم؟ دو روش برای استفاده از ماتریس TBN در normal mapping وجود دارد و هر دو را نشان می‌دهیم:

1. ماتریس TBN را که هر بردار را از tangent space به <bdi>world space</bdi> تبدیل می‌کند می‌گیریم، به fragment shader می‌دهیم و normal نمونه‌برداری‌شده را با ماتریس TBN از tangent space به world space تبدیل می‌کنیم؛ آن‌گاه normal در همان فضای متغیرهای نورپردازی دیگر است.
2. معکوس ماتریس TBN را که هر بردار را از world space به tangent space تبدیل می‌کند می‌گیریم و از این ماتریس برای تبدیل نه normal، بلکه متغیرهای نورپردازی مرتبط دیگر به tangent space استفاده می‌کنیم؛ آن‌گاه دوباره normal در همان فضای متغیرهای نورپردازی دیگر است.

بیایید حالت اول را مرور کنیم. بردار normalی که از normal map نمونه‌برداری می‌کنیم در tangent space بیان شده، در حالی که بردارهای نورپردازی دیگر (جهت نور و جهت دید) در world space بیان می‌شوند. با دادن ماتریس TBN به fragment shader می‌توانیم normal نمونه‌برداری‌شدهٔ tangent space را در این ماتریس TBN ضرب کنیم تا بردار normal را به همان فضای مرجع بردارهای نورپردازی دیگر تبدیل کنیم. به این ترتیب همهٔ محاسبات نورپردازی (به‌ویژه <bdi>dot product</bdi>) معنا پیدا می‌کنند.

فرستادن ماتریس TBN به fragment shader آسان است:

```glsl
out VS_OUT {
    vec3 FragPos;
    vec2 TexCoords;
    mat3 TBN;
} vs_out;  
  
void main()
{
    [...]
    vs_out.TBN = mat3(T, B, N);
}
```

در fragment shader هم به همین ترتیب یک `mat3` به‌عنوان متغیر ورودی می‌گیریم:

```glsl
in VS_OUT {
    vec3 FragPos;
    vec2 TexCoords;
    mat3 TBN;
} fs_in;
```

با این ماتریس TBN حالا می‌توانیم کد normal mapping را به‌روز کنیم تا تبدیل tangent-to-world space را هم شامل شود:

```glsl
normal = texture(normalMap, fs_in.TexCoords).rgb;
normal = normal * 2.0 - 1.0;   
normal = normalize(fs_in.TBN * normal);
```

چون `normal` حاصل حالا در world space است، نیازی به تغییر هیچ‌یک از کدهای دیگر fragment shader نیست، چون کد نورپردازی فرض می‌کند بردار normal در world space است.

بیایید حالت دوم را هم مرور کنیم، جایی که معکوس ماتریس TBN را می‌گیریم تا همهٔ بردارهای world-space مرتبط را به فضایی تبدیل کنیم که بردارهای normal نمونه‌برداری‌شده در آن هستند: tangent space. ساخت ماتریس TBN همان است، اما پیش از فرستادن آن به fragment shader ابتدا آن را معکوس می‌کنیم:

```glsl
vs_out.TBN = transpose(mat3(T, B, N));
```

توجه کنید اینجا از تابع `transpose` به‌جای `inverse` استفاده می‌کنیم. یکی از ویژگی‌های عالی ماتریس‌های متعامد (orthogonal) (هر محور یک بردار واحد عمود است) این است که ترانهادهٔ (transpose) یک ماتریس متعامد با معکوسش برابر است. این ویژگی عالی است چون `inverse` گران است و transpose نیست.

درون fragment shader بردار normal را تبدیل نمی‌کنیم، بلکه بردارهای مرتبط دیگر را به tangent space تبدیل می‌کنیم، یعنی بردارهای `lightDir` و `viewDir`. به این شکل هر بردار در یک فضای مختصات یکسان است: tangent space.

```glsl
void main()
{           
    vec3 normal = texture(normalMap, fs_in.TexCoords).rgb;
    normal = normalize(normal * 2.0 - 1.0);   
   
    vec3 lightDir = fs_in.TBN * normalize(lightPos - fs_in.FragPos);
    vec3 viewDir  = fs_in.TBN * normalize(viewPos - fs_in.FragPos);    
    [...]
}
```

رویکرد دوم کار بیشتری به نظر می‌رسد و به ضرب ماتریسی در fragment shader هم نیاز دارد، پس چرا به رویکرد دوم زحمت بدهیم؟

خب، تبدیل بردارها از world به tangent space یک مزیت اضافی دارد: می‌توانیم همهٔ بردارهای نورپردازی مرتبط را در vertex shader به‌جای fragment shader به tangent space تبدیل کنیم. این کار می‌کند، چون `lightPos` و `viewPos` در هر اجرای fragment به‌روز نمی‌شوند و برای `fs_in.FragPos` می‌توانیم موقعیت tangent-space آن را در vertex shader محاسبه کنیم و بگذاریم <bdi>fragment interpolation</bdi> کارش را بکند. در عمل نیازی نیست در fragment shader برداری را به tangent space تبدیل کنیم، در حالی که در رویکرد اول لازم است چون بردارهای normal نمونه‌برداری‌شده مختص هر اجرای fragment shader هستند.

بنابراین به‌جای فرستادن معکوس ماتریس TBN به fragment shader، یک موقعیت نور، موقعیت دید و موقعیت vertex در tangent-space را به fragment shader می‌فرستیم. این کار از ضرب‌های ماتریسی در fragment shader جلوگیری می‌کند. این یک بهینه‌سازی خوب است، چون vertex shader بسیار کمتر از fragment shader اجرا می‌شود. دلیل اینکه این رویکرد اغلب رویکرد ترجیح‌داده‌شده است هم همین است.

```glsl
out VS_OUT {
    vec3 FragPos;
    vec2 TexCoords;
    vec3 TangentLightPos;
    vec3 TangentViewPos;
    vec3 TangentFragPos;
} vs_out;

uniform vec3 lightPos;
uniform vec3 viewPos;
 
[...]
  
void main()
{    
    [...]
    mat3 TBN = transpose(mat3(T, B, N));
    vs_out.TangentLightPos = TBN * lightPos;
    vs_out.TangentViewPos  = TBN * viewPos;
    vs_out.TangentFragPos  = TBN * vec3(model * vec4(aPos, 1.0));
}
```

در fragment shader سپس از این متغیرهای ورودی جدید برای محاسبهٔ نورپردازی در tangent space استفاده می‌کنیم. چون بردار normal از قبل در tangent space است، نورپردازی معنا دارد.

با اعمال normal mapping در tangent space باید نتایجی مشابه چیزی که ابتدای این فصل داشتیم به دست آوریم. این بار اما می‌توانیم صفحه‌مان را به هر شکلی که بخواهیم جهت‌دهی کنیم و نورپردازی همچنان درست خواهد بود:

```csharp
Matrix4 model = Matrix4.CreateFromAxisAngle(Vector3.Normalize(new Vector3(1.0f, 0.0f, 1.0f)), _elapsed * -10.0f); // همان‌طور که در متن اصلی: مقدار بدون تبدیل درجه به رادیان استفاده شده
shader.SetMatrix4("model", model);
RenderQuad();
```

که واقعاً شبیه normal mapping درست به نظر می‌رسد:

![normal mapping درست با تبدیل‌های tangent space در OpenGL](assets/advanced-lighting/normal_mapping_correct_tangent.png)

می‌توانید کد منبع را [اینجا](https://learnopengl.com/code_viewer_gh.php?code=src/5.advanced_lighting/4.normal_mapping/normal_mapping.cpp) پیدا کنید.

## Complex objects (اشیای پیچیده)

نشان دادیم چطور می‌توانیم با محاسبهٔ دستی بردارهای tangent و bitangent از normal mapping همراه با تبدیل‌های tangent space استفاده کنیم. خوشبختانه لازم نیست زیاد این بردارهای tangent و bitangent را دستی محاسبه کنیم. بیشتر اوقات این کار را یک بار در یک model loader سفارشی پیاده‌سازی می‌کنید، یا مثل ما از یک [model loader](https://learnopengl.com/Model-Loading/Assimp) که از <bdi>Assimp</bdi> استفاده می‌کند بهره می‌برید.

Assimp یک بیت پیکربندی بسیار مفید دارد که هنگام load کردن یک مدل می‌توانیم آن را تنظیم کنیم و `aiProcess_CalcTangentSpace` نام دارد. وقتی بیت `aiProcess_CalcTangentSpace` به تابع `ReadFile` در Assimp داده شود، Assimp بردارهای tangent و bitangent نرم (smooth) را برای هر یک از vertexهای load‌شده محاسبه می‌کند، شبیه کاری که ما در این فصل کردیم.

```csharp
// Silk.NET.Assimp: PostProcessSteps.CalculateTangentSpace = aiProcess_CalcTangentSpace
Scene* scene = assimp.ImportFile(
    path, (uint)(PostProcessSteps.Triangulate | PostProcessSteps.FlipUVs | PostProcessSteps.CalculateTangentSpace));
```

درون Assimp سپس می‌توانیم tangentهای محاسبه‌شده را این‌گونه بازیابی کنیم:

```csharp
vector.X = mesh->MTangents[i].X;
vector.Y = mesh->MTangents[i].Y;
vector.Z = mesh->MTangents[i].Z;
vertex.Tangent = vector;
```

سپس باید model loader را به‌روز کنید تا normal mapها را هم از یک مدل texture‌دار load کند. فرمت wavefront object (‎.obj) normal mapها را کمی متفاوت با قراردادهای Assimp export می‌کند، چون `aiTextureType_NORMAL` normal mapها را load نمی‌کند، در حالی که `aiTextureType_HEIGHT` می‌کند:

```csharp
List<Texture> normalMaps = LoadMaterialTextures(material, TextureType.Height, "texture_normal");
```

البته این برای هر نوع مدل load‌شده و فرمت فایل متفاوت است.

اجرای برنامه روی مدلی با specular map و normal map، با یک model loader به‌روزشده، نتیجهٔ زیر را می‌دهد:

![normal mapping در OpenGL روی یک شیء پیچیده که با Assimp load شده است](assets/advanced-lighting/normal_mapping_complex_compare.png)

همان‌طور که می‌بینید، normal mapping جزئیات یک شیء را بدون هزینهٔ اضافی زیاد به مقدار باورنکردنی‌ای افزایش می‌دهد.

استفاده از normal mapها راه عالی برای افزایش کارایی هم هست. پیش از normal mapping باید برای رسیدن به جزئیات زیاد روی یک mesh از تعداد زیادی vertex استفاده می‌کردید. با normal mapping می‌توانیم همان سطح جزئیات را روی یک mesh با vertexهای بسیار کمتر به دست آوریم. تصویر زیر از Paolo Cignoni مقایسهٔ خوبی از هر دو روش نشان می‌دهد:

![مقایسهٔ نمایش جزئیات روی یک mesh با normal mapping و بدون آن](assets/advanced-lighting/normal_mapping_comparison.png)

جزئیات روی mesh با vertex زیاد و mesh با vertex کم همراه با normal mapping تقریباً غیرقابل‌تشخیص‌اند. بنابراین normal mapping فقط خوب به نظر نمی‌رسد، بلکه ابزار عالی‌ای برای جایگزین کردن meshهای پر-vertex با meshهای کم-vertex بدون از دست دادن (زیاد) جزئیات است.

## One last thing (یک نکتهٔ آخر)

یک ترفند آخر باقی مانده که کیفیت را بدون هزینهٔ اضافی زیاد کمی بهبود می‌دهد.

وقتی بردارهای tangent روی meshهای بزرگ‌تر که تعداد قابل‌توجهی vertex را به اشتراک می‌گذارند محاسبه می‌شوند، معمولاً بردارهای tangent میانگین‌گیری می‌شوند تا نتایج صاف و نرمی بدهند. مشکل این رویکرد این است که ممکن است سه بردار TBN غیرعمود بر هم از آب دربیایند، یعنی ماتریس TBN حاصل دیگر متعامد نیست. normal mapping با یک ماتریس TBN غیرمتعامد فقط کمی اشتباه خواهد بود، اما هنوز چیزی است که می‌توانیم بهبود دهیم.

با استفاده از یک ترفند ریاضی به نام **فرایند Gram-Schmidt** می‌توانیم بردارهای TBN را **دوباره متعامد (re-orthogonalize)** کنیم، به‌طوری که هر بردار دوباره بر بردارهای دیگر عمود شود. درون vertex shader این کار را این‌طور انجام می‌دهیم:

```glsl
vec3 T = normalize(vec3(model * vec4(aTangent, 0.0)));
vec3 N = normalize(vec3(model * vec4(aNormal, 0.0)));
// re-orthogonalize T with respect to N
T = normalize(T - dot(T, N) * N);
// then retrieve perpendicular vector B with the cross product of T and N
vec3 B = cross(N, T);

mat3 TBN = mat3(T, B, N)
```

این کار، هرچند کم، معمولاً نتایج normal mapping را با هزینهٔ اضافی کمی بهبود می‌دهد. برای توضیحی عالی از اینکه این فرایند واقعاً چگونه کار می‌کند، انتهای ویدیوی *Normal Mapping Mathematics* را در منابع بیشتر ببینید.

## Additional resources (منابع بیشتر)

- [Tutorial 26: Normal Mapping](http://ogldev.atspace.co.uk/www/tutorial26/tutorial26.html): آموزش normal mapping از ogldev.
- [How Normal Mapping Works](https://www.youtube.com/watch?v=LIOPYmknj5Q): یک ویدیوی آموزشی خوب دربارهٔ نحوهٔ کار normal mapping از TheBennyBox.
- [Normal Mapping Mathematics](https://www.youtube.com/watch?v=4FaWLgsctqY): ویدیویی مشابه از TheBennyBox دربارهٔ ریاضیات پشت normal mapping.
- [Tutorial 13: Normal Mapping](http://www.opengl-tutorial.org/intermediate-tutorials/tutorial-13-normal-mapping/): آموزش normal mapping از opengl-tutorial.org.

:::translator-note
**نمونهٔ C# این فصل:** `samples/36-normal-mapping` (نسخهٔ نهایی `4.normal_mapping` از مخزن رسمی): یک quad با texture آجر و normal map که با گذشت زمان می‌چرخد و نوری (`lightPos = (0.5, 1.0, 0.3)`) که روی آن می‌تابد؛ tangent و bitangent دو مثلث دقیقاً مثل متن صفحه به‌صورت دستی محاسبه می‌شوند و هر vertex ۱۴ عدد دارد (position, normal, texcoords, tangent, bitangent). shader نمونه رویکرد دوم (tangent-space با `transpose(mat3(T, B, N))` در vertex shader) را به کار می‌برد. textureهای `brickwall.jpg` و `brickwall_normal.jpg` از لینک‌های داخل متن صفحه دانلود شده‌اند.

- **فریم‌بافر ۰ نیست** و در این نمونه فقط یک pass داریم؛ viewport و aspect ratio از `FrameBufferWidth/Height` گرفته می‌شود. زمان (`glfwGetTime`) با جمع‌کردن `TimeSpan delta` رویداد `Render` جایگزین شده است.
- **ماتریس‌ها:** `model` بدون تبدیل دیگری مستقیماً ساخته می‌شود و با `transpose: false` آپلود می‌شود؛ در GLSL ترتیب `projection * view * model` بدون تغییر می‌ماند. در متن صفحه مقدار `glfwGetTime() * -10` مستقیماً به `glm::rotate` داده شده (یعنی رادیان)، اما مخزن رسمی از `glm::radians(...)` استفاده می‌کند؛ نمونهٔ ما از نسخهٔ مخزن پیروی می‌کند (`MathHelper.DegreesToRadians`) و قطعه‌کد صفحه عیناً مثل متن اصلی نوشته شده است. همچنین یک quad کوچک‌تر در موقعیت نور رندر می‌شود (مثل مخزن)، و shader مخزن tangent را با ماتریس normal تبدیل و با Gram-Schmidt دوباره متعامد می‌کند (بخش «One last thing»).
- **Assimp:** قطعه‌کدهای `CalcTangentSpace` و `MTangents` به Silk.NET.Assimp ترجمه شده‌اند (`PostProcessSteps.CalculateTangentSpace`، فیلد `Mesh.MTangents`، `TextureType.Height`)؛ وجود نام‌های `CalculateTangentSpace`، `MTangents`، `MBitangents` و `Height` در `Silk.NET.Assimp.dll` نسخهٔ 2.23.0 با جست‌وجوی رشته‌ای بررسی شد (نه با کامپایل)؛ این قطعه‌کدها در نمونه استفاده نشده‌اند.
- **اجرای واقعی:** کد نمونه فقط با یک کپی با `net10.0-windows` و SDK نسخهٔ 10 کامپایل شد؛ هرگز اجرا نشده است.
:::

:::tabs
```csharp include=samples/36-normal-mapping/MainWindow.xaml.cs title="36-normal-mapping / MainWindow.xaml.cs"
```

```glsl include=samples/36-normal-mapping/shaders/normal_mapping.vs title="shaders/normal_mapping.vs"
```

```glsl include=samples/36-normal-mapping/shaders/normal_mapping.fs title="shaders/normal_mapping.fs"
```
:::
