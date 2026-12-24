// ShaderToy style — پلاسمای رنگی
uniform float speed;   // @range(0, 4) @default(1)
uniform float scale;   // @range(1, 20) @default(6)
uniform vec3 tint;     // @color @default(1, 0.6, 0.3)

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 uv = fragCoord / iResolution.xy;
    float t = iTime * speed;
    float v = sin(uv.x * scale + t) + sin(uv.y * scale + t * 1.3) + sin((uv.x + uv.y) * scale * 0.5 + t * 0.7);
    vec3 color = 0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + v);
    fragColor = vec4(color * tint, 1.0);
}
