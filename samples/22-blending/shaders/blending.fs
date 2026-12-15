#version 330 core
out vec4 FragColor;

in vec2 TexCoords;

uniform sampler2D texture1;
// 1 = discard (almost) fully transparent fragments (the grass); 0 = keep every fragment (blending decides, the windows)
uniform int useDiscard;

void main()
{
    vec4 texColor = texture(texture1, TexCoords);
    if (useDiscard == 1 && texColor.a < 0.1)
        discard;
    FragColor = texColor;
}
