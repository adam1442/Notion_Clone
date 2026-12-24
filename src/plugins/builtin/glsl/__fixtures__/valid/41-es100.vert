#version 100
attribute vec4 aPosition;
attribute vec2 aUv;
varying highp vec2 vUv;
uniform mat4 uMvp;

void main()
{
  vUv = aUv;
  gl_Position = uMvp * aPosition;
}
