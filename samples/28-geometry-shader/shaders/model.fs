#version 330 core
out vec4 FragColor;

in vec2 TexCoords;

// Mesh.Draw sets the samplers as "material.texture_diffuseN" (see the Mesh chapter), so they live in a struct.
// Used by both the exploding shader and the default shader of the normal-visualization demo.
struct Material {
    sampler2D texture_diffuse1;
};
uniform Material material;

void main()
{
    FragColor = texture(material.texture_diffuse1, TexCoords);
}
