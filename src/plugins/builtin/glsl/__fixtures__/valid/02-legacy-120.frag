#version 120
uniform sampler2D diffuseMap;
varying vec3 vNormal;
varying vec4 vColor;

void main()
{
  float light = max(dot(normalize(vNormal), vec3(0.0, 1.0, 0.0)), 0.1);
  vec4 texel = texture2D(diffuseMap, gl_TexCoord[0].st);
  gl_FragColor = vec4(texel.rgb * light, texel.a) * vColor;
}
