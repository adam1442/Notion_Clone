// توابع مشترک نورپردازی — shared lighting helpers
#ifndef COMMON_GLSL
#define COMMON_GLSL

struct Light {
    vec3 position;
    vec3 color;
    float intensity;
};

/** Lambert diffuse term of `light` on a surface with normal `n` at `p`. */
vec3 diffuse(Light light, vec3 p, vec3 n)
{
    vec3 toLight = normalize(light.position - p);
    return light.color * light.intensity * max(dot(n, toLight), 0.0);
}

#endif
