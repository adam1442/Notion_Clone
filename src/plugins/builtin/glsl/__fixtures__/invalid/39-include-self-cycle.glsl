// EXPECT: GLSL1115@4:10
#version 450
#extension GL_GOOGLE_include_directive : enable
#include "include-self-cycle.glsl"
