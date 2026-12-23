#version 450
precision highp float;
layout(location = 0) in smooth centroid vec3 vA;
layout(location = 1) flat in highp ivec2 vB;
invariant gl_FragCoord;
layout(early_fragment_tests) in;
layout(location = 0) out vec4 outColor;
layout(binding = 0, r32ui) coherent volatile restrict uniform uimage2D counters;
const highp float ONE = 1.0, TWO = 2.0;
float arr[3] = float[](1.0, 2.0, 3.0);
float[2] other = float[2](ONE, TWO);

void main()
{
  imageAtomicAdd(counters, ivec2(vB), 1u);
  outColor = vec4(vA, arr[1] + other[0]);
}
