#version 330 core
out vec4 FragColor;

in vec2 TexCoords;

uniform sampler2D screenTexture;
uniform int effect; // 0: none, 1: inversion, 2: grayscale, 3: sharpen kernel, 4: blur kernel, 5: edge detection kernel

const float offset = 1.0 / 300.0;

// Samples the 3x3 neighbourhood of the current texture coordinate and combines it with the given kernel.
vec3 applyKernel(float kernel[9])
{
    vec2 offsets[9] = vec2[](
        vec2(-offset,  offset), // top-left
        vec2( 0.0f,    offset), // top-center
        vec2( offset,  offset), // top-right
        vec2(-offset,  0.0f),   // center-left
        vec2( 0.0f,    0.0f),   // center-center
        vec2( offset,  0.0f),   // center-right
        vec2(-offset, -offset), // bottom-left
        vec2( 0.0f,   -offset), // bottom-center
        vec2( offset, -offset)  // bottom-right
    );

    vec3 sampleTex[9];
    for (int i = 0; i < 9; i++)
    {
        sampleTex[i] = vec3(texture(screenTexture, TexCoords.st + offsets[i]));
    }
    vec3 col = vec3(0.0);
    for (int i = 0; i < 9; i++)
        col += sampleTex[i] * kernel[i];
    return col;
}

void main()
{
    if (effect == 1)
    {
        // Inversion.
        FragColor = vec4(vec3(1.0 - texture(screenTexture, TexCoords)), 1.0);
    }
    else if (effect == 2)
    {
        // Grayscale with weighted channels.
        FragColor = texture(screenTexture, TexCoords);
        float average = 0.2126 * FragColor.r + 0.7152 * FragColor.g + 0.0722 * FragColor.b;
        FragColor = vec4(average, average, average, 1.0);
    }
    else if (effect == 3)
    {
        // Sharpen.
        float kernel[9] = float[](
            -1, -1, -1,
            -1,  9, -1,
            -1, -1, -1
        );
        FragColor = vec4(applyKernel(kernel), 1.0);
    }
    else if (effect == 4)
    {
        // Blur.
        float kernel[9] = float[](
            1.0 / 16, 2.0 / 16, 1.0 / 16,
            2.0 / 16, 4.0 / 16, 2.0 / 16,
            1.0 / 16, 2.0 / 16, 1.0 / 16
        );
        FragColor = vec4(applyKernel(kernel), 1.0);
    }
    else if (effect == 5)
    {
        // Edge detection.
        float kernel[9] = float[](
            1,  1, 1,
            1, -8, 1,
            1,  1, 1
        );
        FragColor = vec4(applyKernel(kernel), 1.0);
    }
    else
    {
        // No post-processing: the scene exactly as it was rendered.
        FragColor = vec4(texture(screenTexture, TexCoords).rgb, 1.0);
    }
}
