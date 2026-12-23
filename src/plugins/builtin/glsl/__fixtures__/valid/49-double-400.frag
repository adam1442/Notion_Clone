#version 400 core
uniform dvec2 uCenter;
uniform double uZoom;
in vec2 vUv;
out vec4 fragColor;

void main()
{
  dvec2 c = uCenter + dvec2(vUv - 0.5) * uZoom;
  dvec2 z = dvec2(0.0lf);
  int iterations = 0;
  while (iterations < 200 && dot(z, z) < 4.0lf) {
    z = dvec2(z.x * z.x - z.y * z.y, 2.0lf * z.x * z.y) + c;
    ++iterations;
  }
  float t = float(iterations) / 200.0;
  fragColor = vec4(t, t * t, sqrt(t), 1.0);
}
