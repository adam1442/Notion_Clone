#version 300 es
precision highp float;
precision mediump int;
in vec2 vUv;
uniform sampler2D uTexture;
uniform mediump sampler2DArray uLayers;
layout(location = 0) out vec4 fragColor;

void main()
{
  vec4 base = texture(uTexture, vUv);
  vec4 layer = texture(uLayers, vec3(vUv, 1.0));
  fragColor = base + layer * 0.5;
}
