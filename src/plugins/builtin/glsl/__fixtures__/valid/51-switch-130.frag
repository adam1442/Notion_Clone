#version 130
uniform int uMode;
in vec2 vUv;
out vec4 fragColor;

void main()
{
  vec3 color;
  switch (uMode) {
    case 0:
      color = vec3(vUv, 0.0);
      break;
    case 1:
    case 2:
      color = vec3(0.0, vUv);
      break;
    default:
      color = vec3(1.0);
  }
  fragColor = vec4(color, 1.0);
}
