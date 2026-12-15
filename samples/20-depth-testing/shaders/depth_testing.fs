#version 330 core
out vec4 FragColor;

in vec2 TexCoords;

uniform sampler2D texture1;
// 0 = the textured scene, 1 = non-linear depth (gl_FragCoord.z), 2 = linearized depth
uniform int visualize;

float near = 0.1;
float far  = 100.0;

float LinearizeDepth(float depth)
{
    float z = depth * 2.0 - 1.0; // back to NDC
    return (2.0 * near * far) / (far + near - z * (far - near));
}

void main()
{
    if (visualize == 1)
    {
        FragColor = vec4(vec3(gl_FragCoord.z), 1.0);
    }
    else if (visualize == 2)
    {
        float depth = LinearizeDepth(gl_FragCoord.z) / far; // divide by far for demonstration
        FragColor = vec4(vec3(depth), 1.0);
    }
    else
    {
        FragColor = texture(texture1, TexCoords);
    }
}
