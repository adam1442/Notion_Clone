#version 330 core
#define CAT(a, b) a##b
#define MAKE_VEC(n) CAT(vec, n)
#define SQUARE(x) ((x) * (x))
#define LERP(a, b, t) ((a) + ((b) - (a)) * (t))
#define TWO_PI (2.0 * PI)
#define PI 3.14159265
#define QUALITY 3
#if QUALITY >= 3 && defined(PI)
#define SAMPLES 16
#elif QUALITY == 2
#define SAMPLES 8
#else
#define SAMPLES 4
#endif
#ifndef GL_ES
#define PRECISION
#endif
out vec4 fragColor;

void main()
{
  MAKE_VEC(3) c = MAKE_VEC(3)(0.0);
  for (int i = 0; i < SAMPLES; ++i) {
    float a = float(i) / float(SAMPLES) * TWO_PI;
    c += LERP(vec3(SQUARE(cos(a))), vec3(SQUARE(sin(a))), 0.5);
  }
  fragColor = vec4(c / float(SAMPLES), float(__LINE__ > 0));
}
