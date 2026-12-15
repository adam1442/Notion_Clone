---
id: Getting-started/Transformations
title: Transformations
titleFa: تبدیل‌ها
---

اکنون می‌دانیم چگونه اشیا را بسازیم، رنگشان کنیم و/یا با استفاده از <bdi>texture</bdi>ها ظاهری پرجزئیات به آن‌ها بدهیم، اما هنوز چندان جذاب نیستند چون همه‌شان اشیای ثابت (static) هستند. می‌توانیم سعی کنیم با تغییر <bdi>vertex</bdi>ها و پیکربندی دوبارهٔ <bdi>buffer</bdi>ها در هر فریم آن‌ها را حرکت بدهیم، اما این کار دست‌وپاگیر است و توان پردازشی زیادی مصرف می‌کند. راه‌های بسیار بهتری برای **تبدیل** (transform) یک شیء وجود دارد و آن استفاده از (چندین) شیء **matrix** است. این به آن معنا نیست که قرار است دربارهٔ کونگ‌فو و یک دنیای مصنوعی دیجیتال بزرگ صحبت کنیم.

<bdi>matrix</bdi>ها سازه‌های ریاضی بسیار قدرتمندی هستند که در ابتدا ترسناک به نظر می‌رسند، اما وقتی به آن‌ها عادت کنید بی‌نهایت مفید خواهند بود. هنگام بحث دربارهٔ <bdi>matrix</bdi>ها مجبوریم کمی در ریاضیات غور کنیم و برای خوانندگانی که تمایل بیشتری به ریاضی دارند منابع اضافه‌ای برای مطالعهٔ بیشتر معرفی می‌کنم.

با این حال، برای درک کامل تبدیل‌ها، پیش از بحث دربارهٔ <bdi>matrix</bdi>ها ابتدا باید کمی عمیق‌تر به <bdi>vector</bdi>ها بپردازیم. تمرکز این فصل ارائهٔ پیشینهٔ ریاضی پایه‌ای در موضوعاتی است که بعداً به آن‌ها نیاز خواهیم داشت. اگر موضوعات دشوارند، تا جایی که می‌توانید آن‌ها را بفهمید و هر وقت لازم شد دوباره به این فصل برگردید تا مفاهیم را مرور کنید.

## بردارها (Vectors)

در ابتدایی‌ترین تعریف، <bdi>vector</bdi>ها جهت هستند و نه چیزی بیشتر. یک <bdi>vector</bdi> یک **جهت** (direction) و یک **اندازه** (magnitude) (که به قدرت یا طول آن هم معروف است) دارد. می‌توانید <bdi>vector</bdi>ها را مانند راهنمایی‌های یک نقشهٔ گنج در نظر بگیرید: «۱۰ قدم به چپ برو، حالا ۳ قدم به شمال برو و ۵ قدم به راست برو»؛ در اینجا «چپ» جهت و «۱۰ قدم» اندازهٔ <bdi>vector</bdi> است. بنابراین راهنمایی‌های نقشهٔ گنج شامل ۳ <bdi>vector</bdi> است. <bdi>vector</bdi>ها می‌توانند هر بعدی داشته باشند، اما ما معمولاً با بُعدهای ۲ تا ۴ کار می‌کنیم. اگر یک <bdi>vector</bdi> ۲ بعد داشته باشد نشان‌دهندهٔ یک جهت روی صفحه است (نمودارهای دوبعدی را در نظر بگیرید) و وقتی ۳ بعد داشته باشد می‌تواند هر جهتی را در یک دنیای سه‌بعدی نشان بدهد.

در زیر ۳ <bdi>vector</bdi> می‌بینید که هر کدام با `(x,y)` به‌صورت پیکان در یک نمودار دوبعدی نمایش داده شده‌اند. چون نمایش <bdi>vector</bdi>ها در دو بعد (به‌جای سه بعد) شهودی‌تر است، می‌توانید <bdi>vector</bdi>های دوبعدی را مانند <bdi>vector</bdi>های سه‌بعدی با مختصهٔ `z` برابر `0` در نظر بگیرید. چون <bdi>vector</bdi>ها جهت را نشان می‌دهند، مبدأ <bdi>vector</bdi> مقدار آن را تغییر نمی‌دهد. در نمودار زیر می‌بینیم که <bdi>vector</bdi>های $\color{red}{\bar{v}}$ و $\color{blue}{\bar{w}}$ با اینکه مبدأشان متفاوت است برابرند:

![سه vector در یک نمودار دوبعدی](assets/getting-started/vectors.png "سه vector به‌صورت پیکان؛ vectorهای قرمز و آبی برابرند")

ریاضی‌دانان هنگام توصیف <bdi>vector</bdi>ها عموماً ترجیح می‌دهند آن‌ها را به‌صورت نمادهای نویسه‌ای با یک خط کوچک بالای سرشان، مانند $\bar{v}$، بنویسند. همچنین هنگام نمایش <bdi>vector</bdi>ها در فرمول‌ها، معمولاً به شکل زیر نمایش داده می‌شوند: $$\bar{v} = \begin{pmatrix} \color{red}x \\ \color{green}y \\ \color{blue}z \end{pmatrix}$$

چون <bdi>vector</bdi>ها به‌عنوان جهت مشخص می‌شوند، گاهی تصور آن‌ها به‌عنوان موقعیت دشوار است. اگر بخواهیم <bdi>vector</bdi>ها را به‌عنوان موقعیت تصور کنیم، می‌توانیم فرض کنیم مبدأ <bdi>vector</bdi> جهت `(0,0,0)` است و سپس به سمت جهت مشخصی اشاره می‌کند که یک نقطه را تعیین می‌کند؛ این همان **position vector** (بردار موقعیت) است (می‌توانیم مبدأ دیگری هم مشخص کنیم و بگوییم: «این <bdi>vector</bdi> از این مبدأ به آن نقطه در فضا اشاره می‌کند»). پس بردار موقعیت `(3,5)` روی نمودار با مبدأ `(0,0)` به نقطهٔ `(3,5)` اشاره می‌کند. با استفاده از <bdi>vector</bdi>ها می‌توانیم هم جهت **و** هم موقعیت را در فضای دوبعدی و سه‌بعدی توصیف کنیم.

درست مثل اعداد معمولی می‌توانیم چندین عملیات روی <bdi>vector</bdi>ها هم تعریف کنیم (که برخی از آن‌ها را قبلاً دیده‌اید).

### عملیات اسکالر روی بردار (Scalar vector operations)

یک **scalar** (اسکالر) فقط یک عدد منفرد است. هنگام جمع/تفریق/ضرب یا تقسیم یک <bdi>vector</bdi> با یک اسکالر، کافی است هر عنصر <bdi>vector</bdi> را با اسکالر جمع/تفریق/ضرب یا تقسیم کنیم. برای جمع به این شکل است: $$\begin{pmatrix} \color{red}1 \\ \color{green}2 \\ \color{blue}3 \end{pmatrix} + x \rightarrow \begin{pmatrix} \color{red}1 \\ \color{green}2 \\ \color{blue}3 \end{pmatrix} + \begin{pmatrix} x \\ x \\ x \end{pmatrix} = \begin{pmatrix} \color{red}1 + x \\ \color{green}2 + x \\ \color{blue}3 + x \end{pmatrix}$$ که در آن $+$ می‌تواند $+$، $-$، $\cdot$ یا $\div$ باشد، که $\cdot$ عملگر ضرب است.

### قرینه کردن بردار (Vector negation)

قرینه کردن (negate) یک <bdi>vector</bdi> به <bdi>vector</bdi>ای در جهت معکوس منجر می‌شود. <bdi>vector</bdi>ای که به شمال‌شرق اشاره می‌کند پس از قرینه شدن به جنوب‌غرب اشاره خواهد کرد. برای قرینه کردن یک <bdi>vector</bdi> یک علامت منفی به هر مؤلفه اضافه می‌کنیم (می‌توانید آن را به‌صورت ضرب اسکالر در بردار با مقدار اسکالر `-1` هم نمایش بدهید): $$-\bar{v} = -\begin{pmatrix} \color{red}{v_x} \\ \color{blue}{v_y} \\ \color{green}{v_z} \end{pmatrix} = \begin{pmatrix} -\color{red}{v_x} \\ -\color{blue}{v_y} \\ -\color{green}{v_z} \end{pmatrix}$$

### جمع و تفریق (Addition and subtraction)

جمع دو <bdi>vector</bdi> به‌صورت جمع **مؤلفه‌به‌مؤلفه** (component-wise) تعریف می‌شود، یعنی هر مؤلفهٔ یک <bdi>vector</bdi> با همان مؤلفهٔ <bdi>vector</bdi> دیگر جمع می‌شود، به این شکل: $$\bar{v} = \begin{pmatrix} \color{red}1 \\ \color{green}2 \\ \color{blue}3 \end{pmatrix}, \bar{k} = \begin{pmatrix} \color{red}4 \\ \color{green}5 \\ \color{blue}6 \end{pmatrix} \rightarrow \bar{v} + \bar{k} = \begin{pmatrix} \color{red}1 + \color{red}4 \\ \color{green}2 + \color{green}5 \\ \color{blue}3 + \color{blue}6 \end{pmatrix} = \begin{pmatrix} \color{red}5 \\ \color{green}7 \\ \color{blue}9 \end{pmatrix}$$ از نظر بصری، روی <bdi>vector</bdi>های `v=(4,2)` و `k=(1,2)` این‌گونه است که <bdi>vector</bdi> دوم روی انتهای <bdi>vector</bdi> اول قرار داده می‌شود تا نقطهٔ پایانی <bdi>vector</bdi> حاصل پیدا شود (روش سر به دم، head-to-tail):

![جمع دو vector به روش سر به دم](assets/getting-started/vectors_addition.png "جمع دو vector")

درست مثل جمع و تفریق معمولی، تفریق <bdi>vector</bdi>ها مانند جمع با <bdi>vector</bdi> دومِ قرینه‌شده است: $$\bar{v} = \begin{pmatrix} \color{red}{1} \\ \color{green}{2} \\ \color{blue}{3} \end{pmatrix}, \bar{k} = \begin{pmatrix} \color{red}{4} \\ \color{green}{5} \\ \color{blue}{6} \end{pmatrix} \rightarrow \bar{v} + -\bar{k} = \begin{pmatrix} \color{red}{1} + (-\color{red}{4}) \\ \color{green}{2} + (-\color{green}{5}) \\ \color{blue}{3} + (-\color{blue}{6}) \end{pmatrix} = \begin{pmatrix} -\color{red}{3} \\ -\color{green}{3} \\ -\color{blue}{3} \end{pmatrix}$$

تفریق دو <bdi>vector</bdi> از یکدیگر، <bdi>vector</bdi>ای می‌دهد که تفاضل موقعیت‌هایی است که هر دو <bdi>vector</bdi> به آن‌ها اشاره می‌کنند. این در مواردی که لازم است <bdi>vector</bdi>ی را که تفاضل دو نقطه است به دست بیاوریم مفید است.

![تفریق دو vector](assets/getting-started/vectors_subtraction.png "تفریق دو vector")

### طول (Length)

برای به دست آوردن طول/اندازهٔ یک <bdi>vector</bdi> از **قضیهٔ فیثاغورس** استفاده می‌کنیم که احتمالاً از کلاس‌های ریاضی به خاطر دارید. وقتی مؤلفه‌های `x` و `y` یک <bdi>vector</bdi> را به‌عنوان دو ضلع یک مثلث تصور کنید، <bdi>vector</bdi> یک مثلث می‌سازد:

![vector به‌عنوان وتر یک مثلث قائم‌الزاویه](assets/getting-started/vectors_triangle.png "مثلث تشکیل‌شده از مؤلفه‌های x و y یک vector")

چون طول دو ضلع `(x, y)` معلوم است و می‌خواهیم طول ضلع مایل $\color{red}{\bar{v}}$ را بدانیم، می‌توانیم آن را با قضیهٔ فیثاغورس این‌گونه محاسبه کنیم: $$||\color{red}{\bar{v}}|| = \sqrt{\color{green}x^2 + \color{blue}y^2}$$ که در آن $||\color{red}{\bar{v}}||$ به‌عنوان *طول بردار $\color{red}{\bar{v}}$* نمایش داده می‌شود. این را می‌توان به‌سادگی با افزودن $z^2$ به معادله به سه بعد گسترش داد.

در این مورد، طول <bdi>vector</bdi> `(4, 2)` برابر است با: $$||\color{red}{\bar{v}}|| = \sqrt{\color{green}4^2 + \color{blue}2^2} = \sqrt{\color{green}16 + \color{blue}4} = \sqrt{20} = 4.47$$ که برابر `4.47` است.

نوع خاصی از <bdi>vector</bdi> هم وجود دارد که آن را **unit vector** (بردار یکه) می‌نامیم. یک بردار یکه یک ویژگی اضافه دارد و آن اینکه طولش دقیقاً ۱ است. می‌توانیم با تقسیم هر مؤلفهٔ یک <bdi>vector</bdi> بر طول آن، از هر <bdi>vector</bdi>ای یک بردار یکه $\hat{n}$ به دست بیاوریم: $$\hat{n} = \frac{\bar{v}}{||\bar{v}||}$$ به این کار **normalize کردن** (نرمال‌سازی) یک <bdi>vector</bdi> می‌گوییم. بردارهای یکه با یک «سقف» کوچک بالای سرشان نمایش داده می‌شوند و عموماً کار کردن با آن‌ها آسان‌تر است، به‌ویژه وقتی فقط به جهتشان اهمیت می‌دهیم (اگر طول یک <bdi>vector</bdi> را تغییر بدهیم جهت آن عوض نمی‌شود).

### ضرب بردار در بردار (Vector-vector multiplication)

ضرب دو <bdi>vector</bdi> کمی مورد عجیبی است. ضرب معمولی روی <bdi>vector</bdi>ها در واقع تعریف نشده است چون معنای بصری ندارد، اما دو حالت خاص داریم که هنگام ضرب می‌توانیم از بین آن‌ها انتخاب کنیم: یکی **dot product** (ضرب داخلی) که با $\bar{v} \cdot \bar{k}$ نمایش داده می‌شود و دیگری **cross product** (ضرب خارجی) که با $\bar{v} \times \bar{k}$ نمایش داده می‌شود.

#### ضرب داخلی (Dot product)

ضرب داخلی دو <bdi>vector</bdi> برابر است با ضرب اسکالر طول‌های آن‌ها در کسینوس زاویهٔ بینشان. اگر این گیج‌کننده به نظر می‌رسد به فرمولش نگاه کنید: $$\bar{v} \cdot \bar{k} = ||\bar{v}|| \cdot ||\bar{k}|| \cdot \cos \theta$$ که در آن زاویهٔ بینشان با تتا ($\theta$) نمایش داده می‌شود. چرا این جالب است؟ خب، تصور کنید $\bar{v}$ و $\bar{k}$ بردار یکه باشند؛ آن‌گاه طولشان برابر ۱ است. این در عمل فرمول را به این شکل ساده می‌کند: $$\hat{v} \cdot \hat{k} = 1 \cdot 1 \cdot \cos \theta = \cos \theta$$ اکنون ضرب داخلی **فقط** زاویهٔ بین دو <bdi>vector</bdi> را تعریف می‌کند. ممکن است به یاد بیاورید که تابع کسینوس (cos) وقتی زاویه ۹۰ درجه است `0` و وقتی زاویه ۰ است `1` می‌شود. این به ما اجازه می‌دهد با ضرب داخلی به‌آسانی آزمایش کنیم که دو <bdi>vector</bdi> نسبت به هم **orthogonal** (متعامد) یا **parallel** (موازی) هستند یا نه (متعامد یعنی <bdi>vector</bdi>ها با یکدیگر **زاویهٔ قائمه** (right-angle) دارند). اگر می‌خواهید دربارهٔ توابع `sin` یا `cos` بیشتر بدانید، [ویدیوهای Khan Academy](https://www.khanacademy.org/math/trigonometry/basic-trigonometry/basic_trig_ratios/v/basic-trigonometry) دربارهٔ مثلثات پایه را پیشنهاد می‌کنم.

:::note
می‌توانید زاویه بین دو <bdi>vector</bdi> غیر یکه را هم محاسبه کنید، اما آن‌وقت باید طول هر دو <bdi>vector</bdi> را از نتیجه تقسیم کنید تا $cos \theta$ باقی بماند.
:::

پس ضرب داخلی را چگونه حساب کنیم؟ ضرب داخلی یک ضرب مؤلفه‌به‌مؤلفه است که نتایج را با هم جمع می‌کنیم. روی دو بردار یکه این‌گونه است (می‌توانید بررسی کنید که طول هر دو دقیقاً `1` است): $$\begin{pmatrix} \color{red}{0.6} \\ -\color{green}{0.8} \\ \color{blue}0 \end{pmatrix} \cdot \begin{pmatrix} \color{red}0 \\ \color{green}1 \\ \color{blue}0 \end{pmatrix} = (\color{red}{0.6} * \color{red}0) + (-\color{green}{0.8} * \color{green}1) + (\color{blue}0 * \color{blue}0) = -0.8$$ برای محاسبهٔ زاویه بین این دو بردار یکه از وارون تابع کسینوس $cos^{-1}$ استفاده می‌کنیم و نتیجه `143.1` درجه می‌شود. اکنون در عمل زاویهٔ بین این دو <bdi>vector</bdi> را محاسبه کردیم. ضرب داخلی هنگام انجام محاسبات نورپردازی در ادامه بسیار مفید خواهد بود.

#### ضرب خارجی (Cross product)

ضرب خارجی فقط در فضای سه‌بعدی تعریف شده است و دو <bdi>vector</bdi> غیرموازی را به‌عنوان ورودی می‌گیرد و <bdi>vector</bdi> سومی تولید می‌کند که بر هر دو <bdi>vector</bdi> ورودی عمود (orthogonal) است. اگر هر دو <bdi>vector</bdi> ورودی هم بر هم عمود باشند، ضرب خارجی ۳ <bdi>vector</bdi> متعامد به دست می‌دهد؛ این در فصل‌های پیش رو مفید خواهد بود. تصویر زیر نشان می‌دهد این در فضای سه‌بعدی چه شکلی است:

![ضرب خارجی دو vector در فضای سه‌بعدی](assets/getting-started/vectors_crossproduct.png "cross product دو vector")

برخلاف عملیات دیگر، ضرب خارجی بدون فرو رفتن در جبر خطی واقعاً شهودی نیست، پس بهتر است فقط فرمولش را حفظ کنید و کارتان راه می‌افتد (یا حفظ نکنید، احتمالاً باز هم کارتان راه می‌افتد). در زیر ضرب خارجی دو <bdi>vector</bdi> متعامد A و B را می‌بینید: $$\begin{pmatrix} \color{red}{A_{x}} \\ \color{green}{A_{y}} \\ \color{blue}{A_{z}} \end{pmatrix} \times \begin{pmatrix} \color{red}{B_{x}} \\ \color{green}{B_{y}} \\ \color{blue}{B_{z}} \end{pmatrix} = \begin{pmatrix} \color{green}{A_{y}} \cdot \color{blue}{B_{z}} - \color{blue}{A_{z}} \cdot \color{green}{B_{y}} \\ \color{blue}{A_{z}} \cdot \color{red}{B_{x}} - \color{red}{A_{x}} \cdot \color{blue}{B_{z}} \\ \color{red}{A_{x}} \cdot \color{green}{B_{y}} - \color{green}{A_{y}} \cdot \color{red}{B_{x}} \end{pmatrix}$$ همان‌طور که می‌بینید، واقعاً معنی‌دار به نظر نمی‌رسد. با این حال اگر فقط این مراحل را دنبال کنید، <bdi>vector</bdi> دیگری به دست می‌آورید که بر <bdi>vector</bdi>های ورودی شما عمود است.

## ماتریس‌ها (Matrices)

اکنون که تقریباً هر آنچه دربارهٔ <bdi>vector</bdi>ها هست بحث شد، وقت آن است که وارد ماتریکس شویم! یک <bdi>matrix</bdi> آرایه‌ای مستطیلی از اعداد، نمادها و/یا عبارت‌های ریاضی است. هر عنصر منفرد در یک <bdi>matrix</bdi> یک **element** (عنصر) آن <bdi>matrix</bdi> نامیده می‌شود. نمونه‌ای از یک <bdi>matrix</bdi> ۲×۳ را در زیر می‌بینید: $$\begin{bmatrix} 1 & 2 & 3 \\ 4 & 5 & 6 \end{bmatrix}$$ <bdi>matrix</bdi>ها با `(i,j)` اندیس‌گذاری می‌شوند که `i` سطر و `j` ستون است؛ به همین دلیل <bdi>matrix</bdi> بالا را <bdi>matrix</bdi> 2x3 می‌نامند (۳ ستون و ۲ سطر، که **dimensions** (ابعاد) <bdi>matrix</bdi> هم نامیده می‌شود). این برعکس چیزی است که برای اندیس‌گذاری نمودارهای دوبعدی به شکل `(x,y)` به آن عادت دارید. برای گرفتن مقدار ۴ آن را با `(2,1)` (سطر دوم، ستون اول) اندیس‌گذاری می‌کنیم.

<bdi>matrix</bdi>ها در اصل چیزی بیش از این نیستند، فقط آرایه‌های مستطیلی از عبارت‌های ریاضی. آن‌ها مجموعهٔ بسیار خوبی از ویژگی‌های ریاضی دارند و درست مثل <bdi>vector</bdi>ها می‌توانیم چندین عملیات روی <bdi>matrix</bdi>ها تعریف کنیم، یعنی: جمع، تفریق و ضرب.

### جمع و تفریق (Addition and subtraction)

جمع و تفریق ماتریس بین دو <bdi>matrix</bdi> به‌صورت عنصر‌به‌عنصر انجام می‌شود. بنابراین همان قواعد کلی که برای اعداد معمولی با آن‌ها آشنا هستیم صادق است، اما روی عناصر هر دو <bdi>matrix</bdi> که اندیس یکسان دارند انجام می‌شود. این یعنی جمع و تفریق فقط برای <bdi>matrix</bdi>هایی با ابعاد یکسان تعریف شده است. یک <bdi>matrix</bdi> 3x2 و یک <bdi>matrix</bdi> 2x3 (یا یک <bdi>matrix</bdi> 3x3 و یک <bdi>matrix</bdi> 4x4) را نمی‌توان با هم جمع یا تفریق کرد. ببینیم جمع ماتریس روی دو <bdi>matrix</bdi> 2x2 چگونه کار می‌کند: $$\begin{bmatrix} \color{red}1 & \color{red}2 \\ \color{green}3 & \color{green}4 \end{bmatrix} + \begin{bmatrix} \color{red}5 & \color{red}6 \\ \color{green}7 & \color{green}8 \end{bmatrix} = \begin{bmatrix} \color{red}1 + \color{red}5 & \color{red}2 + \color{red}6 \\ \color{green}3 + \color{green}7 & \color{green}4 + \color{green}8 \end{bmatrix} = \begin{bmatrix} \color{red}6 & \color{red}8 \\ \color{green}{10} & \color{green}{12} \end{bmatrix}$$ همان قواعد برای تفریق ماتریس هم برقرارند: $$\begin{bmatrix} \color{red}4 & \color{red}2 \\ \color{green}1 & \color{green}6 \end{bmatrix} - \begin{bmatrix} \color{red}2 & \color{red}4 \\ \color{green}0 & \color{green}1 \end{bmatrix} = \begin{bmatrix} \color{red}4 - \color{red}2 & \color{red}2 - \color{red}4 \\ \color{green}1 - \color{green}0 & \color{green}6 - \color{green}1 \end{bmatrix} = \begin{bmatrix} \color{red}2 & -\color{red}2 \\ \color{green}1 & \color{green}5 \end{bmatrix}$$

### ضرب ماتریس در اسکالر (Matrix-scalar products)

ضرب ماتریس در اسکالر هر عنصر <bdi>matrix</bdi> را در یک اسکالر ضرب می‌کند. مثال زیر این ضرب را نشان می‌دهد: $$\color{green}2 \cdot \begin{bmatrix} 1 & 2 \\ 3 & 4 \end{bmatrix} = \begin{bmatrix} \color{green}2 \cdot 1 & \color{green}2 \cdot 2 \\ \color{green}2 \cdot 3 & \color{green}2 \cdot 4 \end{bmatrix} = \begin{bmatrix} 2 & 4 \\ 6 & 8 \end{bmatrix}$$ اکنون معلوم می‌شود چرا آن اعداد منفرد را اسکالر می‌نامند. یک اسکالر در اصل همهٔ عناصر <bdi>matrix</bdi> را با مقدارش *مقیاس* (scale) می‌کند. در مثال قبلی همهٔ عناصر با `2` مقیاس شدند.

تا اینجا خوب است، هیچ‌کدام از موارد ما واقعاً خیلی پیچیده نبودند. تا زمانی که به ضرب ماتریس در ماتریس برسیم.

### ضرب ماتریس در ماتریس (Matrix-matrix multiplication)

ضرب <bdi>matrix</bdi>ها لزوماً پیچیده نیست، اما عادت کردن به آن نسبتاً دشوار است. ضرب ماتریس در اصل یعنی هنگام ضرب، مجموعه‌ای از قواعد از پیش تعریف‌شده را دنبال کنیم. با این حال چند محدودیت وجود دارد:

1. فقط در صورتی می‌توانید دو <bdi>matrix</bdi> را در هم ضرب کنید که تعداد ستون‌های <bdi>matrix</bdi> سمت چپ برابر تعداد سطرهای <bdi>matrix</bdi> سمت راست باشد.
2. ضرب ماتریس **جابه‌جایی‌پذیر** (commutative) نیست، یعنی $A \cdot B \neq B \cdot A$.

بیایید با مثالی از ضرب ماتریس دو <bdi>matrix</bdi> `2x2` شروع کنیم: $$\begin{bmatrix} \color{red}1 & \color{red}2 \\ \color{green}3 & \color{green}4 \end{bmatrix} \cdot \begin{bmatrix} \color{blue}5 & \color{purple}6 \\ \color{blue}7 & \color{purple}8 \end{bmatrix} = \begin{bmatrix} \color{red}1 \cdot \color{blue}5 + \color{red}2 \cdot \color{blue}7 & \color{red}1 \cdot \color{purple}6 + \color{red}2 \cdot \color{purple}8 \\ \color{green}3 \cdot \color{blue}5 + \color{green}4 \cdot \color{blue}7 & \color{green}3 \cdot \color{purple}6 + \color{green}4 \cdot \color{purple}8 \end{bmatrix} = \begin{bmatrix} 19 & 22 \\ 43 & 50 \end{bmatrix}$$ احتمالاً الان در حال فهمیدن این هستید که چه اتفاقی افتاد! ضرب ماتریس ترکیبی از ضرب و جمع معمولی با استفاده از سطرهای <bdi>matrix</bdi> چپ و ستون‌های <bdi>matrix</bdi> راست است. بیایید این را با تصویر زیر بررسی کنیم:

![ضرب دو ماتریس ۲×۲ با مسیرهای رنگی](assets/getting-started/matrix_multiplication.png "نحوهٔ ضرب سطر در ستون در ضرب ماتریس")

ابتدا سطر بالایی <bdi>matrix</bdi> چپ را برمی‌داریم و سپس یک ستون از <bdi>matrix</bdi> راست. سطر و ستونی که انتخاب می‌کنیم تعیین می‌کنند کدام مقدار خروجی از <bdi>matrix</bdi> `2x2` حاصل را محاسبه می‌کنیم. اگر سطر اول <bdi>matrix</bdi> چپ را برداریم مقدار حاصل در سطر اول <bdi>matrix</bdi> نتیجه قرار می‌گیرد؛ سپس یک ستون انتخاب می‌کنیم و اگر ستون اول باشد، مقدار حاصل در ستون اول <bdi>matrix</bdi> نتیجه قرار می‌گیرد. این دقیقاً مورد مسیر قرمز است. برای محاسبهٔ نتیجهٔ پایین‌راست، سطر پایینی <bdi>matrix</bdi> اول و ستون سمت راستِ <bdi>matrix</bdi> دوم را برمی‌داریم.

برای محاسبهٔ مقدار حاصل، اولین عنصر سطر و ستون را با ضرب معمولی در هم ضرب می‌کنیم، همین کار را برای عناصر دوم، سوم، چهارم و غیره انجام می‌دهیم. سپس نتایج ضرب‌های منفرد را جمع می‌کنیم و نتیجه را داریم. اکنون این هم معنی پیدا می‌کند که یکی از الزام‌ها این است که اندازهٔ ستون‌های <bdi>matrix</bdi> چپ و سطرهای <bdi>matrix</bdi> راست برابر باشد، وگرنه نمی‌توانیم عملیات را تمام کنیم!

نتیجه سپس <bdi>matrix</bdi>ای با ابعاد (`n,m`) است که `n` برابر تعداد سطرهای <bdi>matrix</bdi> سمت چپ و `m` برابر تعداد ستون‌های <bdi>matrix</bdi> سمت راست است.

اگر تجسم ضرب‌ها در ذهن‌تان دشوار است نگران نباشید. فقط به انجام دستی محاسبات ادامه بدهید و هر وقت مشکل داشتید به این صفحه برگردید. با گذشت زمان، ضرب ماتریس برای شما به طبیعت دوم تبدیل می‌شود.

بیایید بحث ضرب ماتریس در ماتریس را با یک مثال بزرگ‌تر به پایان ببریم. سعی کنید الگو را با استفاده از رنگ‌ها تجسم کنید. به‌عنوان یک تمرین مفید، ببینید می‌توانید پاسخ خودتان را برای این ضرب به دست بیاورید و سپس آن را با <bdi>matrix</bdi> حاصل مقایسه کنید (وقتی ضرب ماتریس را یک بار با دست امتحان کنید، به‌سرعت آن را یاد می‌گیرید). $$\begin{bmatrix} \color{red}4 & \color{red}2 & \color{red}0 \\ \color{green}0 & \color{green}8 & \color{green}1 \\ \color{blue}0 & \color{blue}1 & \color{blue}0 \end{bmatrix} \cdot \begin{bmatrix} \color{red}4 & \color{green}2 & \color{blue}1 \\ \color{red}2 & \color{green}0 & \color{blue}4 \\ \color{red}9 & \color{green}4 & \color{blue}2 \end{bmatrix} = \begin{bmatrix} \color{red}4 \cdot \color{red}4 + \color{red}2 \cdot \color{red}2 + \color{red}0 \cdot \color{red}9 & \color{red}4 \cdot \color{green}2 + \color{red}2 \cdot \color{green}0 + \color{red}0 \cdot \color{green}4 & \color{red}4 \cdot \color{blue}1 + \color{red}2 \cdot \color{blue}4 + \color{red}0 \cdot \color{blue}2 \\ \color{green}0 \cdot \color{red}4 + \color{green}8 \cdot \color{red}2 + \color{green}1 \cdot \color{red}9 & \color{green}0 \cdot \color{green}2 + \color{green}8 \cdot \color{green}0 + \color{green}1 \cdot \color{green}4 & \color{green}0 \cdot \color{blue}1 + \color{green}8 \cdot \color{blue}4 + \color{green}1 \cdot \color{blue}2 \\ \color{blue}0 \cdot \color{red}4 + \color{blue}1 \cdot \color{red}2 + \color{blue}0 \cdot \color{red}9 & \color{blue}0 \cdot \color{green}2 + \color{blue}1 \cdot \color{green}0 + \color{blue}0 \cdot \color{green}4 & \color{blue}0 \cdot \color{blue}1 + \color{blue}1 \cdot \color{blue}4 + \color{blue}0 \cdot \color{blue}2 \end{bmatrix} \\ = \begin{bmatrix} 20 & 8 & 12 \\ 25 & 4 & 34 \\ 2 & 0 & 4 \end{bmatrix}$$

همان‌طور که می‌بینید ضرب ماتریس در ماتریس فرایندی کاملاً دست‌وپاگیر و بسیار مستعد خطاست (به همین دلیل معمولاً اجازه می‌دهیم کامپیوترها این کار را انجام بدهند) و وقتی <bdi>matrix</bdi>ها بزرگ‌تر شوند خیلی زود مشکل‌ساز می‌شود. اگر هنوز تشنهٔ بیشتر هستید و دربارهٔ برخی دیگر از ویژگی‌های ریاضی <bdi>matrix</bdi>ها کنجکاوید، قویاً پیشنهاد می‌کنم [ویدیوهای Khan Academy](https://www.khanacademy.org/math/algebra-home/alg-matrices) دربارهٔ <bdi>matrix</bdi>ها را ببینید.

به هر حال، اکنون که می‌دانیم چگونه <bdi>matrix</bdi>ها را در هم ضرب کنیم، می‌توانیم به سراغ بخش اصلی برویم.

## ضرب ماتریس در بردار (Matrix-Vector multiplication)

تا اینجا سهم خودمان را از <bdi>vector</bdi>ها داشته‌ایم. از آن‌ها برای نمایش موقعیت، رنگ و حتی مختصات <bdi>texture</bdi> استفاده کردیم. بیایید کمی بیشتر در لانهٔ خرگوش پایین برویم و بگوییم که یک <bdi>vector</bdi> در اصل یک <bdi>matrix</bdi> `Nx1` است که `N` تعداد مؤلفه‌های <bdi>vector</bdi> است (که **N-بعدی** هم نامیده می‌شود). اگر به آن فکر کنید کاملاً منطقی است. <bdi>vector</bdi>ها هم مثل <bdi>matrix</bdi>ها آرایه‌ای از اعداد هستند، اما فقط با ۱ ستون. خب، این اطلاعات جدید چه کمکی به ما می‌کند؟ اگر یک <bdi>matrix</bdi> `MxN` داشته باشیم می‌توانیم این <bdi>matrix</bdi> را در <bdi>vector</bdi> `Nx1` خود ضرب کنیم، چون ستون‌های <bdi>matrix</bdi> برابر تعداد سطرهای <bdi>vector</bdi> است و بنابراین ضرب ماتریس تعریف شده است.

اما چرا اهمیت می‌دهیم که بتوانیم <bdi>matrix</bdi> را در یک <bdi>vector</bdi> ضرب کنیم؟ اتفاقاً تبدیل‌های دوبعدی/سه‌بعدی جالب زیادی وجود دارد که می‌توانیم در یک <bdi>matrix</bdi> قرار بدهیم، و ضرب آن <bdi>matrix</bdi> در یک <bdi>vector</bdi> سپس آن <bdi>vector</bdi> را *تبدیل* (transform) می‌کند. اگر هنوز کمی گیج هستید، با چند مثال شروع می‌کنیم و به‌زودی خواهید دید منظورمان چیست.

### ماتریس همانی (Identity matrix)

در <bdi>OpenGL</bdi> معمولاً به چند دلیل با <bdi>matrix</bdi>های تبدیل `4x4` کار می‌کنیم و یکی از آن‌ها این است که بیشتر <bdi>vector</bdi>ها اندازهٔ ۴ دارند. ساده‌ترین <bdi>matrix</bdi> تبدیلی که می‌توانیم تصور کنیم **identity matrix** (ماتریس همانی) است. ماتریس همانی یک <bdi>matrix</bdi> `NxN` است که به‌جز روی قطرش فقط صفر دارد. همان‌طور که می‌بینید، این <bdi>matrix</bdi> تبدیل <bdi>vector</bdi> را کاملاً دست‌نخورده باقی می‌گذارد: $$\begin{bmatrix} \color{red}1 & \color{red}0 & \color{red}0 & \color{red}0 \\ \color{green}0 & \color{green}1 & \color{green}0 & \color{green}0 \\ \color{blue}0 & \color{blue}0 & \color{blue}1 & \color{blue}0 \\ \color{purple}0 & \color{purple}0 & \color{purple}0 & \color{purple}1 \end{bmatrix} \cdot \begin{bmatrix} 1 \\ 2 \\ 3 \\ 4 \end{bmatrix} = \begin{bmatrix} \color{red}1 \cdot 1 \\ \color{green}1 \cdot 2 \\ \color{blue}1 \cdot 3 \\ \color{purple}1 \cdot 4 \end{bmatrix} = \begin{bmatrix} 1 \\ 2 \\ 3 \\ 4 \end{bmatrix}$$ <bdi>vector</bdi> کاملاً دست‌نخورده است. این از قواعد ضرب معلوم می‌شود: اولین عنصر نتیجه، هر عنصر منفرد سطر اول <bdi>matrix</bdi> ضرب‌شده در هر عنصر <bdi>vector</bdi> است. چون همهٔ عناصر سطر به‌جز اولی ۰ هستند، به دست می‌آوریم: $\color{red}1\cdot1 + \color{red}0\cdot2 + \color{red}0\cdot3 + \color{red}0\cdot4 = 1$ و همین برای ۳ عنصر دیگر <bdi>vector</bdi> هم صادق است.

:::note
ممکن است از خودتان بپرسید فایدهٔ یک <bdi>matrix</bdi> تبدیل که تبدیلی انجام نمی‌دهد چیست؟ ماتریس همانی معمولاً نقطهٔ شروعی برای تولید <bdi>matrix</bdi>های تبدیل دیگر است و اگر عمیق‌تر در جبر خطی کاوش کنیم، <bdi>matrix</bdi> بسیار مفیدی برای اثبات قضایا و حل معادلات خطی است.
:::

### مقیاس‌دهی (Scaling)

وقتی یک <bdi>vector</bdi> را مقیاس می‌دهیم، طول پیکان را به‌اندازهٔ مقداری که می‌خواهیم مقیاس بدهیم افزایش می‌دهیم و جهتش را همان نگه می‌داریم. چون در ۲ یا ۳ بعد کار می‌کنیم، می‌توانیم مقیاس‌دهی را با یک <bdi>vector</bdi> از ۲ یا ۳ متغیر مقیاس تعریف کنیم که هر کدام یک محور (`x`، `y` یا `z`) را مقیاس می‌دهد.

بیایید <bdi>vector</bdi> $\color{red}{\bar{v}} = (3,2)$ را مقیاس بدهیم. <bdi>vector</bdi> را در راستای محور x به اندازهٔ `0.5` مقیاس می‌دهیم و بدین‌ترتیب دو برابر باریک‌تر می‌شود؛ و آن را در راستای محور y به اندازهٔ `2` مقیاس می‌دهیم تا دو برابر بلندتر شود. ببینیم اگر <bdi>vector</bdi> را با `(0.5,2)` مقیاس بدهیم، که آن را $\color{blue}{\bar{s}}$ می‌نامیم، چه شکلی می‌شود:

![مقیاس‌دهی یک vector با ضریب (0.5, 2)](assets/getting-started/vectors_scale.png "مقیاس‌دهی غیریکنواخت یک vector")

به یاد داشته باشید که <bdi>OpenGL</bdi> معمولاً در فضای سه‌بعدی کار می‌کند، پس برای این حالت دوبعدی می‌توانیم مقیاس محور z را `1` قرار بدهیم تا دست‌نخورده بماند. عملیات مقیاس‌دهی که همین الان انجام دادیم یک مقیاس **non-uniform** (غیریکنواخت) است، چون ضریب مقیاس برای هر محور یکسان نیست. اگر اسکالر روی همهٔ محورها برابر بود، آن را مقیاس **uniform** (یکنواخت) می‌نامیدند.

بیایید ساختن یک <bdi>matrix</bdi> تبدیل را که مقیاس‌دهی را برای ما انجام می‌دهد آغاز کنیم. از ماتریس همانی دیدیم که هر یک از عناصر قطر در عنصر متناظر <bdi>vector</bdi> ضرب می‌شود. اگر `1`‌های ماتریس همانی را به `3` تغییر بدهیم چه؟ در آن صورت هر یک از عناصر <bdi>vector</bdi> را در مقدار `3` ضرب می‌کنیم و در نتیجه <bdi>vector</bdi> را به‌صورت یکنواخت به اندازهٔ ۳ مقیاس می‌دهیم. اگر متغیرهای مقیاس را به‌صورت $(\color{red}{S_1}, \color{green}{S_2}, \color{blue}{S_3})$ نمایش بدهیم، می‌توانیم یک <bdi>matrix</bdi> مقیاس‌دهی را روی هر <bdi>vector</bdi> $(x,y,z)$ این‌گونه تعریف کنیم: $$\begin{bmatrix} \color{red}{S_1} & \color{red}0 & \color{red}0 & \color{red}0 \\ \color{green}0 & \color{green}{S_2} & \color{green}0 & \color{green}0 \\ \color{blue}0 & \color{blue}0 & \color{blue}{S_3} & \color{blue}0 \\ \color{purple}0 & \color{purple}0 & \color{purple}0 & \color{purple}1 \end{bmatrix} \cdot \begin{pmatrix} x \\ y \\ z \\ 1 \end{pmatrix} = \begin{pmatrix} \color{red}{S_1} \cdot x \\ \color{green}{S_2} \cdot y \\ \color{blue}{S_3} \cdot z \\ 1 \end{pmatrix}$$ توجه کنید که مقدار مقیاس چهارم را `1` نگه می‌داریم. مؤلفهٔ `w` برای اهداف دیگری استفاده می‌شود که بعداً خواهیم دید.

### جابه‌جایی (Translation)

**Translation** (جابه‌جایی) فرایند افزودن یک <bdi>vector</bdi> دیگر روی <bdi>vector</bdi> اصلی است تا یک <bdi>vector</bdi> جدید با موقعیتی متفاوت برگردانده شود، و بدین‌ترتیب <bdi>vector</bdi> بر اساس یک translation vector *جابه‌جا* می‌شود. جمع <bdi>vector</bdi>ها را قبلاً بحث کرده‌ایم، پس این نباید چندان جدید باشد.

درست مثل <bdi>matrix</bdi> مقیاس‌دهی، چندین مکان روی یک <bdi>matrix</bdi> چهار در چهار وجود دارد که می‌توانیم برای انجام عملیات خاص از آن‌ها استفاده کنیم و برای جابه‌جایی، این‌ها سه مقدار بالای ستون چهارم هستند. اگر translation vector را به‌صورت $(\color{red}{T_x},\color{green}{T_y},\color{blue}{T_z})$ نمایش بدهیم می‌توانیم <bdi>matrix</bdi> جابه‌جایی را این‌گونه تعریف کنیم: $$\begin{bmatrix} \color{red}1 & \color{red}0 & \color{red}0 & \color{red}{T_x} \\ \color{green}0 & \color{green}1 & \color{green}0 & \color{green}{T_y} \\ \color{blue}0 & \color{blue}0 & \color{blue}1 & \color{blue}{T_z} \\ \color{purple}0 & \color{purple}0 & \color{purple}0 & \color{purple}1 \end{bmatrix} \cdot \begin{pmatrix} x \\ y \\ z \\ 1 \end{pmatrix} = \begin{pmatrix} x + \color{red}{T_x} \\ y + \color{green}{T_y} \\ z + \color{blue}{T_z} \\ 1 \end{pmatrix}$$ این کار می‌کند چون همهٔ مقادیر جابه‌جایی در ستون `w` <bdi>vector</bdi> ضرب می‌شوند و به مقادیر اصلی <bdi>vector</bdi> اضافه می‌گردند (قواعد ضرب ماتریس را به خاطر بیاورید). این با یک <bdi>matrix</bdi> سه در سه ممکن نبود.

:::note
**مختصات همگن (Homogeneous coordinates)**  
مؤلفهٔ `w` یک <bdi>vector</bdi> را **homogeneous coordinate** (مختصهٔ همگن) هم می‌نامند. برای به دست آوردن <bdi>vector</bdi> سه‌بعدی از یک <bdi>vector</bdi> همگن، مختصه‌های `x`، `y` و `z` را بر مختصهٔ `w` آن تقسیم می‌کنیم. ما معمولاً متوجه این موضوع نمی‌شویم چون مؤلفهٔ `w` بیشتر اوقات `1.0` است. استفاده از مختصات همگن چند مزیت دارد: به ما اجازه می‌دهد جابه‌جایی ماتریسی را روی <bdi>vector</bdi>های سه‌بعدی انجام بدهیم (بدون مؤلفهٔ `w` نمی‌توانیم <bdi>vector</bdi>ها را جابه‌جا کنیم) و در فصل بعد از مقدار `w` برای ایجاد پرسپکتیو سه‌بعدی استفاده خواهیم کرد.<br><br>
همچنین هر وقت مختصهٔ همگن برابر `0` باشد، <bdi>vector</bdi> را به‌طور خاص **direction vector** (بردار جهت) می‌نامند، چون <bdi>vector</bdi>ای با مختصهٔ `w` برابر `0` را نمی‌توان جابه‌جا کرد.
:::

با یک <bdi>matrix</bdi> جابه‌جایی می‌توانیم اشیا را در هر یک از ۳ جهت محور (`x`، `y`، `z`) حرکت بدهیم، که آن را به یک <bdi>matrix</bdi> تبدیل بسیار مفید برای جعبه‌ابزار تبدیل ما می‌کند.

### چرخش (Rotation)

چند تبدیل آخر در فضای دوبعدی یا سه‌بعدی نسبتاً آسان قابل درک و تجسم بودند، اما چرخش‌ها کمی پیچیده‌ترند. اگر می‌خواهید دقیقاً بدانید این <bdi>matrix</bdi>ها چگونه ساخته می‌شوند، توصیه می‌کنم بخش‌های مربوط به چرخش را در ویدیوهای [جبر خطی](https://www.khanacademy.org/math/linear-algebra/matrix_transformations) Khan Academy تماشا کنید.

ابتدا تعریف کنیم که چرخش یک <bdi>vector</bdi> در واقع چیست. چرخش در دو یا سه بعد با یک **زاویه** (angle) نمایش داده می‌شود. زاویه می‌تواند بر حسب درجه یا رادیان باشد که یک دایرهٔ کامل ۳۶۰ درجه یا ۲ رادیان [PI](http://en.wikipedia.org/wiki/Pi) است. من ترجیح می‌دهم چرخش‌ها را با درجه توضیح بدهم چون معمولاً با آن‌ها آشناتریم. چرخش نصف دایره ما را 360/2 = 180 درجه می‌چرخاند و چرخش یک‌پنجم به سمت راست یعنی 360/5 = 72 درجه به سمت راست می‌چرخیم. این برای یک <bdi>vector</bdi> دوبعدی ساده نشان داده شده است که در آن $\color{red}{\bar{v}}$ به اندازهٔ ۷۲ درجه به سمت راست، یا در جهت عقربه‌های ساعت، از $\color{green}{\bar{k}}$ چرخیده است:

:::note
بیشتر توابع چرخش زاویه را بر حسب رادیان می‌خواهند، اما خوشبختانه تبدیل درجه به رادیان آسان است:  
`angle in degrees = angle in radians * (180 / PI)`  
`angle in radians = angle in degrees * (PI / 180)`  
که در آن `PI` برابر (با گرد کردن) `3.14159265359` است.
:::

![چرخش یک vector دوبعدی به اندازهٔ ۷۲ درجه](assets/getting-started/vectors_angle.png "چرخش یک vector دوبعدی")

چرخش‌ها در سه بعد با یک زاویه **و** یک **rotation axis** (محور چرخش) مشخص می‌شوند. زاویهٔ مشخص‌شده شیء را در راستای محور چرخش داده‌شده می‌چرخاند. سعی کنید با چرخاندن سرتان به‌اندازهٔ زاویه‌ای مشخص، در حالی که پیوسته در امتداد یک محور چرخش را نگاه می‌کنید، آن را تجسم کنید. برای مثال هنگام چرخاندن <bdi>vector</bdi>های دوبعدی در یک دنیای سه‌بعدی، محور چرخش را محور z قرار می‌دهیم (سعی کنید این را تجسم کنید).

با استفاده از مثلثات می‌توان با داشتن یک زاویه، <bdi>vector</bdi>ها را به <bdi>vector</bdi>های جدید چرخیده تبدیل کرد. این معمولاً با ترکیب هوشمندانه‌ای از توابع `sine` و `cosine` (که معمولاً به `sin` و `cos` مخفف می‌شوند) انجام می‌شود. بحث دربارهٔ اینکه <bdi>matrix</bdi>های چرخش چگونه تولید می‌شوند از حوصلهٔ این فصل خارج است.

یک <bdi>matrix</bdi> چرخش برای هر محور یکهٔ فضای سه‌بعدی تعریف شده است که در آن زاویه با نماد تتا $\theta$ نمایش داده می‌شود.

چرخش حول محور X: $$\begin{bmatrix} \color{red}1 & \color{red}0 & \color{red}0 & \color{red}0 \\ \color{green}0 & \color{green}{\cos \theta} & - \color{green}{\sin \theta} & \color{green}0 \\ \color{blue}0 & \color{blue}{\sin \theta} & \color{blue}{\cos \theta} & \color{blue}0 \\ \color{purple}0 & \color{purple}0 & \color{purple}0 & \color{purple}1 \end{bmatrix} \cdot \begin{pmatrix} x \\ y \\ z \\ 1 \end{pmatrix} = \begin{pmatrix} x \\ \color{green}{\cos \theta} \cdot y - \color{green}{\sin \theta} \cdot z \\ \color{blue}{\sin \theta} \cdot y + \color{blue}{\cos \theta} \cdot z \\ 1 \end{pmatrix}$$

چرخش حول محور Y: $$\begin{bmatrix} \color{red}{\cos \theta} & \color{red}0 & \color{red}{\sin \theta} & \color{red}0 \\ \color{green}0 & \color{green}1 & \color{green}0 & \color{green}0 \\ - \color{blue}{\sin \theta} & \color{blue}0 & \color{blue}{\cos \theta} & \color{blue}0 \\ \color{purple}0 & \color{purple}0 & \color{purple}0 & \color{purple}1 \end{bmatrix} \cdot \begin{pmatrix} x \\ y \\ z \\ 1 \end{pmatrix} = \begin{pmatrix} \color{red}{\cos \theta} \cdot x + \color{red}{\sin \theta} \cdot z \\ y \\ - \color{blue}{\sin \theta} \cdot x + \color{blue}{\cos \theta} \cdot z \\ 1 \end{pmatrix}$$

چرخش حول محور Z: $$\begin{bmatrix} \color{red}{\cos \theta} & - \color{red}{\sin \theta} & \color{red}0 & \color{red}0 \\ \color{green}{\sin \theta} & \color{green}{\cos \theta} & \color{green}0 & \color{green}0 \\ \color{blue}0 & \color{blue}0 & \color{blue}1 & \color{blue}0 \\ \color{purple}0 & \color{purple}0 & \color{purple}0 & \color{purple}1 \end{bmatrix} \cdot \begin{pmatrix} x \\ y \\ z \\ 1 \end{pmatrix} = \begin{pmatrix} \color{red}{\cos \theta} \cdot x - \color{red}{\sin \theta} \cdot y \\ \color{green}{\sin \theta} \cdot x + \color{green}{\cos \theta} \cdot y \\ z \\ 1 \end{pmatrix}$$

با استفاده از <bdi>matrix</bdi>های چرخش می‌توانیم بردارهای موقعیت خود را حول یکی از سه محور یکه تبدیل کنیم. برای چرخش حول یک محور سه‌بعدی دلخواه می‌توانیم هر سه را ترکیب کنیم، مثلاً ابتدا حول محور X، سپس Y و بعد Z بچرخیم. با این حال این کار خیلی زود مشکلی به نام **Gimbal lock** ایجاد می‌کند. جزئیات را بحث نمی‌کنیم، اما راه‌حل بهتر این است که به‌جای ترکیب <bdi>matrix</bdi>های چرخش، مستقیماً حول یک محور یکهٔ دلخواه، مثلاً `(0.662,0.2,0.722)` (توجه کنید این یک بردار یکه است) بچرخیم. چنین <bdi>matrix</bdi> (طولانی‌ای) وجود دارد و در زیر با $(\color{red}{R_x}, \color{green}{R_y}, \color{blue}{R_z})$ به‌عنوان محور چرخش دلخواه داده شده است: $$\begin{bmatrix} \cos \theta + \color{red}{R_x}^2(1 - \cos \theta) & \color{red}{R_x}\color{green}{R_y}(1 - \cos \theta) - \color{blue}{R_z} \sin \theta & \color{red}{R_x}\color{blue}{R_z}(1 - \cos \theta) + \color{green}{R_y} \sin \theta & 0 \\ \color{green}{R_y}\color{red}{R_x} (1 - \cos \theta) + \color{blue}{R_z} \sin \theta & \cos \theta + \color{green}{R_y}^2(1 - \cos \theta) & \color{green}{R_y}\color{blue}{R_z}(1 - \cos \theta) - \color{red}{R_x} \sin \theta & 0 \\ \color{blue}{R_z}\color{red}{R_x}(1 - \cos \theta) - \color{green}{R_y} \sin \theta & \color{blue}{R_z}\color{green}{R_y}(1 - \cos \theta) + \color{red}{R_x} \sin \theta & \cos \theta + \color{blue}{R_z}^2(1 - \cos \theta) & 0 \\ 0 & 0 & 0 & 1 \end{bmatrix}$$ بحث ریاضی دربارهٔ تولید چنین <bdi>matrix</bdi>ای از حوصلهٔ این فصل خارج است. به یاد داشته باشید که حتی این <bdi>matrix</bdi> هم به‌طور کامل از gimbal lock جلوگیری نمی‌کند (هرچند خیلی سخت‌تر رخ می‌دهد). برای جلوگیری واقعی از gimbal lock باید چرخش‌ها را با **quaternion**‌ها نمایش بدهیم، که نه‌تنها امن‌ترند بلکه از نظر محاسباتی هم بهتر عمل می‌کنند. با این حال بحث دربارهٔ quaternionها از حوصلهٔ این فصل خارج است.

### ترکیب ماتریس‌ها (Combining matrices)

قدرت واقعی استفاده از <bdi>matrix</bdi>ها برای تبدیل‌ها این است که به لطف ضرب ماتریس در ماتریس می‌توانیم چندین تبدیل را در یک <bdi>matrix</bdi> واحد ترکیب کنیم. ببینیم می‌توانیم <bdi>matrix</bdi> تبدیلی تولید کنیم که چند تبدیل را ترکیب می‌کند. فرض کنید <bdi>vector</bdi>ی `(x,y,z)` داریم و می‌خواهیم آن را در ۲ مقیاس بدهیم و سپس با `(1,2,3)` جابه‌جا کنیم. برای مراحل موردنیازمان به یک <bdi>matrix</bdi> جابه‌جایی و یک <bdi>matrix</bdi> مقیاس‌دهی نیاز داریم. <bdi>matrix</bdi> تبدیل حاصل چنین به نظر می‌رسد: $$Trans . Scale = \begin{bmatrix} \color{red}1 & \color{red}0 & \color{red}0 & \color{red}1 \\ \color{green}0 & \color{green}1 & \color{green}0 & \color{green}2 \\ \color{blue}0 & \color{blue}0 & \color{blue}1 & \color{blue}3 \\ \color{purple}0 & \color{purple}0 & \color{purple}0 & \color{purple}1 \end{bmatrix} . \begin{bmatrix} \color{red}2 & \color{red}0 & \color{red}0 & \color{red}0 \\ \color{green}0 & \color{green}2 & \color{green}0 & \color{green}0 \\ \color{blue}0 & \color{blue}0 & \color{blue}2 & \color{blue}0 \\ \color{purple}0 & \color{purple}0 & \color{purple}0 & \color{purple}1 \end{bmatrix} = \begin{bmatrix} \color{red}2 & \color{red}0 & \color{red}0 & \color{red}1 \\ \color{green}0 & \color{green}2 & \color{green}0 & \color{green}2 \\ \color{blue}0 & \color{blue}0 & \color{blue}2 & \color{blue}3 \\ \color{purple}0 & \color{purple}0 & \color{purple}0 & \color{purple}1 \end{bmatrix}$$ توجه کنید که هنگام ضرب ماتریس‌ها ابتدا یک جابه‌جایی و سپس یک تبدیل مقیاس انجام می‌دهیم. ضرب ماتریس جابه‌جایی‌پذیر نیست، یعنی ترتیب آن‌ها مهم است. هنگام ضرب <bdi>matrix</bdi>ها، سمت‌راست‌ترین <bdi>matrix</bdi> ابتدا در <bdi>vector</bdi> ضرب می‌شود، پس باید ضرب‌ها را از راست به چپ بخوانید. توصیه می‌شود هنگام ترکیب <bdi>matrix</bdi>ها ابتدا عملیات مقیاس‌دهی، سپس چرخش‌ها و در آخر جابه‌جایی‌ها را انجام بدهید، وگرنه ممکن است روی هم اثر (منفی) بگذارند. مثلاً اگر ابتدا جابه‌جایی و بعد مقیاس‌دهی انجام بدهید، translation vector هم مقیاس می‌شود!

اجرای <bdi>matrix</bdi> تبدیل نهایی روی <bdi>vector</bdi> ما نتیجه زیر را می‌دهد: $$\begin{bmatrix} \color{red}2 & \color{red}0 & \color{red}0 & \color{red}1 \\ \color{green}0 & \color{green}2 & \color{green}0 & \color{green}2 \\ \color{blue}0 & \color{blue}0 & \color{blue}2 & \color{blue}3 \\ \color{purple}0 & \color{purple}0 & \color{purple}0 & \color{purple}1 \end{bmatrix} . \begin{bmatrix} x \\ y \\ z \\ 1 \end{bmatrix} = \begin{bmatrix} \color{red}2x + \color{red}1 \\ \color{green}2y + \color{green}2 \\ \color{blue}2z + \color{blue}3 \\ 1 \end{bmatrix}$$ عالی! <bdi>vector</bdi> ابتدا ۲ برابر مقیاس شد و سپس با `(1,2,3)` جابه‌جا شد.

## در عمل (In practice)

اکنون که همهٔ نظریهٔ پشت تبدیل‌ها را توضیح دادیم، وقت آن است که ببینیم چگونه واقعاً از این دانش به نفع خودمان استفاده کنیم. <bdi>OpenGL</bdi> هیچ شکلی از دانش <bdi>matrix</bdi> یا <bdi>vector</bdi> به‌صورت داخلی ندارد، پس باید کلاس‌ها و توابع ریاضی خودمان را تعریف کنیم. در این کتاب ترجیح می‌دهیم از همهٔ جزئیات ریز ریاضی انتزاع کنیم و فقط از کتابخانه‌های ریاضی آماده استفاده کنیم. خوشبختانه کتابخانهٔ ریاضی آسان‌استفاده‌ای که مخصوص <bdi>OpenGL</bdi> طراحی شده وجود دارد به نام GLM.

### GLM

GLM مخفف Open**GL** **M**athematics است و یک کتابخانهٔ *header-only* است، یعنی فقط باید فایل‌های header مناسب را include کنیم و کار تمام است؛ نیازی به link و کامپایل نیست. GLM را می‌توان از [وب‌سایت](https://glm.g-truc.net/0.9.8/index.html) آن دانلود کرد. پوشهٔ ریشهٔ فایل‌های header را در پوشهٔ *includes* خود کپی کنید و شروع کنیم.

![لوگوی GLM](assets/getting-started/glm.png "GLM — OpenGL Mathematics")

:::translator-note
در پورت C# به GLM نیازی نیست. بخش ریاضی OpenTK، یعنی فضای نام `OpenTK.Mathematics`، همراه بستهٔ `OpenTK` نصب می‌شود (نصب جدا یا کپی هدر لازم نیست) و `Vector2/3/4`، `Matrix4`، `Quaternion` و `MathHelper` را دارد. معادل‌ها: `glm::vec3` ← `Vector3`، `glm::vec4` ← `Vector4`، `glm::mat4` ← `Matrix4`، `glm::radians` ← `MathHelper.DegreesToRadians`، `glm::translate` ← `Matrix4.CreateTranslation`، `glm::scale` ← `Matrix4.CreateScale`، `glm::rotate` ← `Matrix4.CreateFromAxisAngle` (یا `CreateRotationX/Y/Z`). مهم‌ترین تفاوت: OpenTK از قرارداد **بردار سطری** (row vector) استفاده می‌کند. در GLM می‌نویسیم `trans * vec` و ماتریس‌ها از راست به چپ اعمال می‌شوند؛ در OpenTK می‌نویسیم `vec * trans` و ماتریس‌ها از **چپ به راست** اعمال می‌شوند. همین است که ترتیب ضرب‌ها در کدهای C# زیر با ترتیب `glm::` فرق می‌کند. بازتاب ماتریسی (در حافظه) با GLM یکی است، پس `transpose` همچنان `false` می‌ماند.
:::

بیشتر قابلیت‌های GLM که نیاز داریم در ۳ فایل header قرار دارند که به این شکل include می‌کنیم:

```csharp
using OpenTK.Mathematics; // Vector3, Vector4, Matrix4, MathHelper ...
```

ببینیم می‌توانیم دانش تبدیل‌هایمان را با جابه‌جا کردن <bdi>vector</bdi> `(1,0,0)` با `(1,1,0)` به کار بگیریم یا نه (توجه کنید آن را به‌صورت `glm::vec4` با مختصهٔ همگن `1.0` تعریف می‌کنیم):

```csharp
Vector4 vec = new(1.0f, 0.0f, 0.0f, 1.0f);
Matrix4 trans = Matrix4.CreateTranslation(1.0f, 1.0f, 0.0f); // starts from the identity matrix
vec = vec * trans; // row vectors: the vector goes on the LEFT of the matrix
Debug.WriteLine($"{vec.X}{vec.Y}{vec.Z}");
```

ابتدا یک <bdi>vector</bdi> به نام `vec` با استفاده از کلاس <bdi>vector</bdi> داخلی GLM تعریف می‌کنیم. سپس یک `mat4` تعریف می‌کنیم و آن را با مقداردهی قطر <bdi>matrix</bdi> به `1.0` صریحاً به ماتریس همانی مقداردهی می‌کنیم؛ اگر آن را به ماتریس همانی مقداردهی نکنیم، <bdi>matrix</bdi> یک ماتریس صفر (همهٔ عناصر `0`) خواهد بود و همهٔ عملیات ماتریسی بعدی هم به ماتریس صفر ختم می‌شود.

گام بعدی ساختن یک <bdi>matrix</bdi> تبدیل با دادن ماتریس همانی‌مان به تابع `glm::translate` همراه با یک translation vector است (<bdi>matrix</bdi> داده‌شده در یک <bdi>matrix</bdi> جابه‌جایی ضرب می‌شود و <bdi>matrix</bdi> حاصل برگردانده می‌شود).  
سپس <bdi>vector</bdi> خود را در <bdi>matrix</bdi> تبدیل ضرب می‌کنیم و نتیجه را چاپ می‌کنیم. اگر هنوز یادمان باشد که جابه‌جایی ماتریسی چگونه کار می‌کند، <bdi>vector</bdi> حاصل باید `(1+1,0+1,0+0)` یعنی `(2,1,0)` باشد. این قطعه کد `210` را چاپ می‌کند، پس <bdi>matrix</bdi> جابه‌جایی کارش را انجام داد.

:::translator-note
در C# `Matrix4.CreateTranslation` مستقیماً یک ماتریس جابه‌جایی کامل می‌سازد؛ برای همین لازم نیست مثل `glm::translate` یک ماتریس همانی به آن بدهیم (`Matrix4.Identity` در OpenTK همان `glm::mat4(1.0f)` است). `Debug.WriteLine` به‌جای `std::cout` در پنجرهٔ Output ویژوال استودیو چاپ می‌کند.
:::

بیایید کار جالب‌تری انجام بدهیم و شیء container فصل قبل را مقیاس بدهیم و بچرخانیم:

```csharp
Matrix4 trans = Matrix4.CreateScale(0.5f, 0.5f, 0.5f)
              * Matrix4.CreateFromAxisAngle(new Vector3(0.0f, 0.0f, 1.0f), MathHelper.DegreesToRadians(90.0f));
```

ابتدا container را در هر محور `0.5` مقیاس می‌دهیم و سپس آن را `90` درجه حول محور Z می‌چرخانیم. GLM زاویه‌هایش را بر حسب رادیان می‌خواهد، پس درجه‌ها را با `glm::radians` به رادیان تبدیل می‌کنیم. توجه کنید که مستطیل دارای <bdi>texture</bdi> روی صفحهٔ XY قرار دارد، پس می‌خواهیم حول محور Z بچرخانیم. به یاد داشته باشید محوری که حول آن می‌چرخیم باید یک بردار یکه باشد، پس اگر حول محور X، Y یا Z نمی‌چرخید حتماً ابتدا <bdi>vector</bdi> را normalize کنید. چون <bdi>matrix</bdi> را به هر یک از توابع GLM می‌دهیم، GLM به‌طور خودکار <bdi>matrix</bdi>ها را در هم ضرب می‌کند و در نتیجه یک <bdi>matrix</bdi> تبدیل حاصل می‌شود که همهٔ تبدیل‌ها را ترکیب می‌کند.

:::translator-note
به ترتیب توجه کنید: در GLM ابتدا `rotate` و بعد `scale` را روی `trans` اعمال می‌کردیم و `trans = R * S` می‌شد (که روی بردار ابتدا مقیاس و بعد چرخش اعمال می‌کند). در OpenTK با بردار سطری ماتریس‌ها را به همان ترتیبی که اعمال می‌شوند می‌نویسیم: `S * R`، یعنی اول مقیاس و بعد چرخش. نتیجهٔ نهایی روی صفحه یکی است. اگر ترتیب را اشتباه بنویسید، شکل تبدیل‌شده فرق می‌کند (تمرین اول همین را بررسی می‌کند).
:::

سؤال بزرگ بعدی این است: <bdi>matrix</bdi> تبدیل را چگونه به <bdi>shader</bdi>ها برسانیم؟ قبلاً به‌اختصار اشاره کردیم که <bdi>GLSL</bdi> هم نوع `mat4` دارد. پس <bdi>vertex shader</bdi> را طوری تطبیق می‌دهیم که یک متغیر <bdi>uniform</bdi> از نوع `mat4` بپذیرد و بردار موقعیت را در <bdi>uniform</bdi> ماتریسی ضرب کنیم:

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 1) in vec2 aTexCoord;

out vec2 TexCoord;
  
uniform mat4 transform;

void main()
{
    gl_Position = transform * vec4(aPos, 1.0f);
    TexCoord = vec2(aTexCoord.x, aTexCoord.y);
}
```

:::note
<bdi>GLSL</bdi> نوع‌های `mat2` و `mat3` را هم دارد که عملیات شبیه swizzling را مانند <bdi>vector</bdi>ها اجازه می‌دهند. همهٔ عملیات ریاضی که پیش‌تر ذکر شد (مثل ضرب ماتریس در اسکالر، ضرب ماتریس در بردار و ضرب ماتریس در ماتریس) روی نوع‌های ماتریسی مجازند. هر جا عملیات ماتریسی خاصی استفاده شود حتماً توضیح می‌دهیم چه اتفاقی می‌افتد.
:::

ما <bdi>uniform</bdi> را اضافه کردیم و بردار موقعیت را پیش از دادن به `gl_Position` در <bdi>matrix</bdi> تبدیل ضرب کردیم. حالا container ما باید دو برابر کوچک‌تر باشد و `90` درجه چرخیده باشد (به سمت چپ کج شده باشد). هنوز باید <bdi>matrix</bdi> تبدیل را به <bdi>shader</bdi> بدهیم:

```csharp
int transformLoc = GL.GetUniformLocation(_ourShader.Id, "transform");
GL.UniformMatrix4(transformLoc, false, ref trans);
```

ابتدا محل متغیر <bdi>uniform</bdi> را پرس‌وجو می‌کنیم و سپس داده‌های <bdi>matrix</bdi> را با `glUniform` با پسوند `Matrix4fv` به <bdi>shader</bdi>ها می‌فرستیم. آرگومان اول باید تا اینجا آشنا باشد: محل <bdi>uniform</bdi>. آرگومان دوم به <bdi>OpenGL</bdi> می‌گوید چند <bdi>matrix</bdi> می‌خواهیم بفرستیم که `1` است. آرگومان سوم می‌پرسد آیا می‌خواهیم <bdi>matrix</bdi> را ترانهاده (transpose) کنیم، یعنی سطرها و ستون‌ها را عوض کنیم. توسعه‌دهندگان <bdi>OpenGL</bdi> اغلب از یک چینش داخلی <bdi>matrix</bdi> به نام **column-major ordering** استفاده می‌کنند که چینش پیش‌فرض <bdi>matrix</bdi> در GLM است، پس لازم نیست <bdi>matrix</bdi>ها را ترانهاده کنیم؛ می‌توانیم آن را روی `GL_FALSE` نگه داریم. آخرین پارامتر داده‌های واقعی <bdi>matrix</bdi> است، اما GLM داده‌های <bdi>matrix</bdi>هایش را به شکلی ذخیره می‌کند که همیشه با انتظار <bdi>OpenGL</bdi> مطابقت ندارد، پس ابتدا داده‌ها را با تابع داخلی GLM به نام `value_ptr` تبدیل می‌کنیم.

:::translator-note
در OpenTK نیازی به `value_ptr` نیست: `GL.UniformMatrix4(location, transpose, ref matrix)` مستقیماً `ref Matrix4` می‌گیرد. `Matrix4` در OpenTK سطر به سطر ذخیره می‌شود و بخش جابه‌جایی در سطر چهارم (`M41..M43`) است؛ در حافظه دقیقاً همان چیدمانی است که OpenGL «column-major» می‌نامد. پس برخلاف تصور رایج، **`transpose` باید `false` بماند** و در GLSL همچنان `transform * vec4(aPos, 1.0)` می‌نویسیم، هرچند در C# ضرب‌ها به‌ترتیب چپ به راست نوشته می‌شوند. در کلاس `Shader` یک متد `SetMatrix4(name, matrix)` برای همین کار اضافه شده است.
:::

ما یک <bdi>matrix</bdi> تبدیل ساختیم، یک <bdi>uniform</bdi> در <bdi>vertex shader</bdi> اعلان کردیم و <bdi>matrix</bdi> را به <bdi>shader</bdi>ها فرستادیم که در آن مختصات <bdi>vertex</bdi> خود را تبدیل می‌کنیم. نتیجه باید چیزی شبیه این باشد:

![container چرخیده و کوچک‌شده](assets/getting-started/transformations.png "container دو برابر کوچک‌تر و ۹۰ درجه چرخیده")

عالی! container ما واقعاً به سمت چپ کج شده و دو برابر کوچک‌تر است، پس تبدیل موفق بود. بیایید کمی جالب‌تر کنیم و ببینیم می‌توانیم container را در طول زمان بچرخانیم، و برای سرگرمی آن را در سمت پایین‌راست پنجره هم قرار می‌دهیم. برای چرخاندن container در طول زمان باید <bdi>matrix</bdi> تبدیل را در render loop به‌روز کنیم چون باید در هر فریم به‌روز شود. برای گرفتن یک زاویه در طول زمان از تابع زمان GLFW استفاده می‌کنیم:

```csharp
Matrix4 trans = Matrix4.CreateRotationZ((float)_clock.Elapsed.TotalSeconds)
              * Matrix4.CreateTranslation(0.5f, -0.5f, 0.0f);
```

:::translator-note
زمان را از `Stopwatch` می‌گیریم (جایگزین `glfwGetTime()`، همان‌طور که در درس Shaders گفته شد). مقدار `TotalSeconds` به رادیان نیز تعبیر می‌شود و `CreateRotationZ` رادیان می‌خواهد، پس بدون تبدیل مستقیم استفاده می‌شود.
:::

به یاد داشته باشید که در حالت قبل می‌توانستیم <bdi>matrix</bdi> تبدیل را هر جا که بخواهیم تعریف کنیم، اما اکنون باید آن را در هر تکرار بسازیم تا چرخش را پیوسته به‌روز کنیم. این یعنی باید <bdi>matrix</bdi> تبدیل را در هر تکرار render loop دوباره بسازیم. معمولاً هنگام رندر صحنه‌ها چندین <bdi>matrix</bdi> تبدیل داریم که در هر فریم با مقادیر جدید دوباره ساخته می‌شوند.

در اینجا ابتدا container را حول مبدأ `(0,0,0)` می‌چرخانیم و وقتی چرخید، نسخهٔ چرخیدهٔ آن را به گوشهٔ پایین‌راست صفحه جابه‌جا می‌کنیم. به یاد داشته باشید که ترتیب واقعی تبدیل‌ها باید برعکس خوانده شود: با اینکه در کد ابتدا جابه‌جایی و بعد چرخش را می‌نویسیم، تبدیل‌های واقعی ابتدا چرخش و سپس جابه‌جایی را اعمال می‌کنند. درک همهٔ این ترکیب‌های تبدیل و نحوهٔ اعمال آن‌ها روی اشیا دشوار است. با تبدیل‌هایی از این دست آزمایش کنید و خیلی زود آن را یاد می‌گیرید.

اگر درست انجام داده باشید باید نتیجهٔ زیر را بگیرید:

:::video assets/getting-started/transformations.mp4
![container در حال چرخش در گوشهٔ پایین‌راست](assets/getting-started/transformations2.png "container جابه‌جا‌شده که در طول زمان می‌چرخد")
:::

و بفرمایید. یک container جابه‌جا‌شده که در طول زمان می‌چرخد، همه با یک <bdi>matrix</bdi> تبدیل واحد! اکنون می‌بینید چرا <bdi>matrix</bdi>ها چنین سازهٔ قدرتمندی در دنیای گرافیک هستند. می‌توانیم تعداد بی‌نهایتی تبدیل تعریف کنیم و همه را در یک <bdi>matrix</bdi> واحد ترکیب کنیم که هر قدر بخواهیم می‌توانیم از آن دوباره استفاده کنیم. استفاده از تبدیل‌هایی از این دست در <bdi>vertex shader</bdi> زحمت تعریف دوبارهٔ داده‌های <bdi>vertex</bdi> را از ما می‌گیرد و کمی از زمان پردازش را هم صرفه‌جویی می‌کند، چون لازم نیست داده‌هایمان را مدام دوباره بفرستیم (که کاملاً کند است)؛ تنها کاری که باید بکنیم به‌روزرسانی <bdi>uniform</bdi> تبدیل است.

اگر نتیجهٔ درست را نگرفتید یا جای دیگری گیر کرده‌اید، [کد منبع](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/5.1.transformations/transformations.cpp) و کلاس [shader](https://learnopengl.com/code_viewer_gh.php?code=includes/learnopengl/shader_m.h) به‌روزشده را ببینید.

در فصل بعد بحث می‌کنیم که چگونه می‌توانیم از <bdi>matrix</bdi>ها برای تعریف فضاهای مختصات مختلف برای <bdi>vertex</bdi>هایمان استفاده کنیم. این اولین گام ما به سوی گرافیک سه‌بعدی خواهد بود!

:::translator-note
معادل C# این درس پروژهٔ `10-transformations` است (کد کامل در انتهای صفحه). کلاس `Shader` در `LearnOpenGL.Shared` با تابع `SetMatrix4` گسترش پیدا کرده است. کدی که در انتهای صفحهٔ Shaders از آن فایل نشان داده می‌شود هم همین نسخهٔ به‌روز است.
:::

### مطالعهٔ بیشتر

- [Essence of Linear Algebra](https://www.youtube.com/playlist?list=PLZHQObOWTQDPD3MizzM2xVFitgF8hE_ab): مجموعه‌ویدیوی آموزشی عالی از Grant Sanderson دربارهٔ ریاضیات پایه‌ای تبدیل‌ها و جبر خطی.
- [Matrix Multiplication XYZ](http://matrixmultiplication.xyz/): این ابزار بصری تعاملی شگفت‌انگیز را برای نمایش ضرب ماتریس ببینید. امتحان چند نمونه از آن‌ها باید به تثبیت درک شما کمک کند.

### تمرین‌ها

- با استفاده از آخرین تبدیل روی container، سعی کنید ترتیب را عوض کنید و ابتدا بچرخانید و سپس جابه‌جا کنید. ببینید چه اتفاقی می‌افتد و سعی کنید دلیلش را توضیح بدهید: [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/5.2.transformations_exercise1/transformations_exercise1.cpp).
- سعی کنید container دومی را با یک فراخوانی دیگر `glDrawElements` رسم کنید، اما آن را **فقط** با تبدیل‌ها در موقعیت دیگری قرار بدهید. مطمئن شوید این container دوم در بالا‌چپ پنجره قرار می‌گیرد و به‌جای چرخش، در طول زمان مقیاس می‌شود (استفاده از تابع `sin` اینجا مفید است؛ توجه کنید که استفاده از `sin` باعث می‌شود به‌محض اعمال مقیاس منفی شیء وارونه شود): [راه‌حل](https://learnopengl.com/code_viewer_gh.php?code=src/1.getting_started/5.2.transformations_exercise2/transformations_exercise2.cpp).

:::translator-note
**کد کامل نمونهٔ C#** (`Program.cs` و `MainWindow.xaml` مانند نمونه‌های قبلی‌اند).
:::

:::tabs
```csharp include=samples/10-transformations/MainWindow.xaml.cs title="10-transformations / MainWindow.xaml.cs"
```

```glsl include=samples/10-transformations/shaders/shader.vs title="shaders/shader.vs"
```

```glsl include=samples/10-transformations/shaders/shader.fs title="shaders/shader.fs"
```

```csharp include=samples/LearnOpenGL.Shared/Shader.cs title="LearnOpenGL.Shared / Shader.cs"
```
:::
