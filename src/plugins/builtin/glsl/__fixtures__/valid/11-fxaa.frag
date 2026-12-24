#version 330 core
#define FXAA_REDUCE_MIN (1.0 / 128.0)
#define FXAA_REDUCE_MUL (1.0 / 8.0)
#define FXAA_SPAN_MAX 8.0
#define LUMA(c) dot((c), vec3(0.299, 0.587, 0.114))
uniform sampler2D uColor;
uniform vec2 uInvResolution;
in vec2 vUv;
out vec4 fragColor;

void main()
{
  vec3 rgbNW = texture(uColor, vUv + vec2(-1.0, -1.0) * uInvResolution).xyz;
  vec3 rgbNE = texture(uColor, vUv + vec2(1.0, -1.0) * uInvResolution).xyz;
  vec3 rgbSW = texture(uColor, vUv + vec2(-1.0, 1.0) * uInvResolution).xyz;
  vec3 rgbSE = texture(uColor, vUv + vec2(1.0, 1.0) * uInvResolution).xyz;
  vec3 rgbM = texture(uColor, vUv).xyz;
  float lumaNW = LUMA(rgbNW);
  float lumaNE = LUMA(rgbNE);
  float lumaSW = LUMA(rgbSW);
  float lumaSE = LUMA(rgbSE);
  float lumaM = LUMA(rgbM);
  float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
  float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
  vec2 dir = vec2(-((lumaNW + lumaNE) - (lumaSW + lumaSE)), (lumaNW + lumaSW) - (lumaNE + lumaSE));
  float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * (0.25 * FXAA_REDUCE_MUL), FXAA_REDUCE_MIN);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-FXAA_SPAN_MAX), vec2(FXAA_SPAN_MAX)) * uInvResolution;
  vec3 rgbA = 0.5 * (texture(uColor, vUv + dir * (1.0 / 3.0 - 0.5)).xyz + texture(uColor, vUv + dir * (2.0 / 3.0 - 0.5)).xyz);
  float lumaB = LUMA(rgbA);
  fragColor = vec4((lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbM, 1.0);
}
