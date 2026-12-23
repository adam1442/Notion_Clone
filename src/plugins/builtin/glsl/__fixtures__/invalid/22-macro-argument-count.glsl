// EXPECT: GLSL1111@4:11 GLSL1004@4:15
#version 450
#define F(a, b) a + b
float x = F(1);
