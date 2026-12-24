#version 330 core
// این شیدر رنگ پیکسل را محاسبه می‌کند — سلام دنیا 😀
/* توضیح چندخطی:
   مقدار «نور» بین ۰ و ۱ است 🌟 */
uniform vec3 uColor; // رنگ پایه
out vec4 fragColor;

void main()
{
  // ضریب روشنایی 🔆
  float k = 0.5;
  fragColor = vec4(uColor * k, 1.0);
}
