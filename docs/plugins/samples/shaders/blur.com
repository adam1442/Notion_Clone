#version 450 core
layout(local_size_x = 8, local_size_y = 8) in;

layout(rgba8, binding = 0) uniform readonly image2D uSource;
layout(rgba8, binding = 1) uniform writeonly image2D uTarget;

void main()
{
    ivec2 pixel = ivec2(gl_GlobalInvocationID.xy);
    vec4 sum = vec4(0.0);
    for (int y = -1; y <= 1; ++y) {
        for (int x = -1; x <= 1; ++x) {
            sum += imageLoad(uSource, pixel + ivec2(x, y));
        }
    }
    imageStore(uTarget, pixel, sum / 9.0);
}
