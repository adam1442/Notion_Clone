#version 400 core
subroutine vec3 ColorFunction(vec3 normal);
subroutine uniform ColorFunction uPickColor;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
out vec3 vColor;

subroutine(ColorFunction) vec3 normalsAsColor(vec3 normal)
{
  return normal * 0.5 + 0.5;
}

subroutine(ColorFunction) vec3 flatColor(vec3 normal)
{
  return vec3(1.0, 0.5, 0.0);
}

void main()
{
  vColor = uPickColor(aNormal);
  gl_Position = vec4(aPosition, 1.0);
}
