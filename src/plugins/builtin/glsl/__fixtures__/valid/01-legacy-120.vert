#version 120
// Fixed-function style vertex shader (GLSL 1.20).
attribute vec3 tangent;
varying vec3 vNormal;
varying vec4 vColor;
uniform float time;

void main()
{
  vNormal = normalize(gl_NormalMatrix * gl_Normal);
  vColor = gl_Color * (0.5 + 0.5 * sin(time));
  gl_TexCoord[0] = gl_MultiTexCoord0;
  gl_Position = gl_ModelViewProjectionMatrix * gl_Vertex + vec4(tangent * 0.0, 0.0);
}
