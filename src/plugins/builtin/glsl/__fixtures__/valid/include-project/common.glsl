#ifndef COMMON_GLSL
#define COMMON_GLSL
const float PI = 3.14159265;
struct Light {
  vec3 direction;
  vec3 color;
};
float saturate(float x)
{
  return clamp(x, 0.0, 1.0);
}
#endif
