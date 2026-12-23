#version 100
precision mediump float;
varying highp vec2 vUv;
uniform sampler2D uTexture;
uniform lowp vec4 uTint;

void main()
{
#ifdef GL_FRAGMENT_PRECISION_HIGH
  highp float scale = 2.0;
#else
  mediump float scale = 2.0;
#endif
  gl_FragColor = texture2D(uTexture, vUv * scale) * uTint;
}
