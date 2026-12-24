#version 330 core
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec4 aModelRow0;
layout(location = 2) in vec4 aModelRow1;
layout(location = 3) in vec4 aModelRow2;
layout(location = 4) in vec4 aModelRow3;
uniform mat4 uViewProjection;
invariant gl_Position;
flat out int vInstance;

void main()
{
  mat4 model = mat4(aModelRow0, aModelRow1, aModelRow2, aModelRow3);
  vInstance = gl_InstanceID;
  gl_Position = uViewProjection * model * vec4(aPosition, 1.0);
}
