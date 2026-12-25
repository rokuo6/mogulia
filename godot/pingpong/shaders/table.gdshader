shader_type spatial;
render_mode unshaded, shadows_disabled;
#include "common.gdshaderinc"
uniform vec2 half_size;
varying vec3 pos;

void vertex() {
	pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 d = half_size - abs(pos.xz), f = fwidth(pos.xz);
	float t = bay(FRAGCOORD.xy);
	vec3 c = mix(vec3(0.15, 0.42, 0.60), vec3(0.20, 0.52, 0.68), step(t, clamp(0.5 - pos.z * 0.42 + pos.x * 0.12, 0.0, 1.0)));
	float g = pos.x * 0.7 - pos.z * 0.35;                                  // 反光
	if (abs(g + 0.32) < 0.055 || abs(g + 0.18) < 0.02) c = mix(c, vec3(0.36, 0.66, 0.78), step(t, 0.55));
	// 白线至少 1 像素宽
	if (d.x < max(0.02, f.x * 1.1) || d.y < max(0.02, f.y * 1.05) || abs(pos.x) < max(0.004, f.x * 0.5)) c = vec3(0.96, 0.96, 0.92);
	ALBEDO = out_color(c, OUTPUT_IS_SRGB);
}
