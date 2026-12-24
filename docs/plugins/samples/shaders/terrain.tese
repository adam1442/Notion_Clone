#version 450 core
layout(triangles, equal_spacing, ccw) in;

uniform float uHeight;

void main()
{
    vec4 p = gl_TessCoord.x * gl_in[0].gl_Position
           + gl_TessCoord.y * gl_in[1].gl_Position
           + gl_TessCoord.z * gl_in[2].gl_Position;
    p.y += uHeight * sin(p.x * 4.0) * cos(p.z * 4.0);
    gl_Position = p;
}
