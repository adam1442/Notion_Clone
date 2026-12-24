#version 450 core
layout(triangles) in;
layout(triangle_strip, max_vertices = 3) out;

uniform float uAmount;

void main()
{
    vec3 a = gl_in[1].gl_Position.xyz - gl_in[0].gl_Position.xyz;
    vec3 b = gl_in[2].gl_Position.xyz - gl_in[0].gl_Position.xyz;
    vec3 n = normalize(cross(a, b));
    for (int i = 0; i < 3; ++i) {
        gl_Position = gl_in[i].gl_Position + vec4(n * uAmount, 0.0);
        EmitVertex();
    }
    EndPrimitive();
}
