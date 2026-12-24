#version 450 core
#extension GL_GOOGLE_include_directive : require
#include "common.glsl"

layout(location = 0) in vec3 vPosition;
layout(location = 1) in vec3 vNormal;

layout(location = 0) out vec4 fragColor;

uniform vec3 uTint;

void main()
{
    Light sun = Light(vec3(4.0, 8.0, 2.0), vec3(1.0, 0.9, 0.75), 1.2);
    vec3 n = normalize(vNormal);
    vec3 color = diffuse(sun, vPosition, n) * uTint + vec3(0.05, 0.07, 0.1);
    fragColor = vec4(color, 1.0);
}
