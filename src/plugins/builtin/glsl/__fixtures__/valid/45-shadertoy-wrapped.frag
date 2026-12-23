#version 330 core
uniform vec3 iResolution;
uniform float iTime;
out vec4 outColor;

// --- ShaderToy snippet start ---
void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
  vec2 uv = fragCoord / iResolution.xy;
  vec3 col = 0.5 + 0.5 * cos(iTime + uv.xyx + vec3(0.0, 2.0, 4.0));
  fragColor = vec4(col, 1.0);
}
// --- ShaderToy snippet end ---

void main()
{
  mainImage(outColor, gl_FragCoord.xy);
}
