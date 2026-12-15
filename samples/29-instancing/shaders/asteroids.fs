#version 330 core
out vec4 FragColor;

in vec2 TexCoords;

// The instanced rocks are NOT drawn with Mesh.Draw: we bind the rock texture ourselves on unit 0.
uniform sampler2D texture_diffuse1;

void main()
{
    FragColor = texture(texture_diffuse1, TexCoords);
}
