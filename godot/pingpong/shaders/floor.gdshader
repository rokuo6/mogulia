shader_type spatial;
render_mode unshaded, shadows_disabled;
#include "common.gdshaderinc"
varying vec3 pos;

void vertex() {
	pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	// 木地板
	float w = 0.22, i = floor(pos.x / w), off = fract(sin(i * 12.98) * 437.5);
	float j = floor(pos.z / 1.5 + off * 3.0), h = fract(sin(i * 7.1 + j * 31.7) * 913.3);
	vec3 c = mix(vec3(0.60, 0.38, 0.33), vec3(0.68, 0.45, 0.36), step(0.5, h));
	if (h > 0.82) c = vec3(0.55, 0.34, 0.32);
	float ex = abs(fract(pos.x / w + 0.5) - 0.5) * w, fx = fwidth(pos.x) * 0.55;
	float ez = abs(fract(pos.z / 1.5 + off * 3.0 + 0.5) - 0.5) * 1.5, fz = fwidth(pos.z) * 0.55;
	if (ex < max(0.006, fx) || ez < max(0.006, fz)) c = vec3(0.43, 0.26, 0.30);
	// 灯光和球台的影子
	float t = bay(FRAGCOORD.xy);
	float l = 1.0 - length(pos.xz * vec2(0.34, 0.36) - vec2(0.0, 0.1));
	c *= 0.72 + 0.14 * clamp(floor(l * 3.2 + t), 0.0, 3.0);
	vec2 q = abs(pos.xz - vec2(0.05)) - vec2(0.72, 1.3);
	if (1.0 - max(q.x, q.y) / 0.3 > t) c *= vec3(0.62, 0.58, 0.72);
	ALBEDO = out_color(c, OUTPUT_IS_SRGB);
}
