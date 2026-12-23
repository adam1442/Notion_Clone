#version 450 core
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
out gl_PerVertex {
  vec4 gl_Position;
  float gl_PointSize;
};
out VS_OUT {
  vec3 normal;
  vec3 worldPos;
} vsOut[];
layout(location = 2) out Block {
  vec4 color;
  flat int id;
} blockOut;
uniform mat4 uModel;

void main()
{
  vsOut.normal = aNormal;
  gl_Position = uModel * vec4(aPosition, 1.0);
  blockOut.color = vec4(1.0);
  blockOut.id = gl_VertexID;
}
