shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled;
#include "common.gdshaderinc"
// 图图整张立绘的实时像素化：每个像素取 2×2 个点平均 → 查调色板 → 描边。五官由脚本画在 face 上盖过来。
uniform sampler2D portrait : filter_nearest, repeat_disable;    // 预先缩到输出的 2 倍
uniform sampler2D palette : filter_nearest, repeat_disable;     // 5 位色查表，1024×32
uniform sampler2D face : filter_nearest, repeat_disable;
uniform vec2 size;        // 输出多少像素
uniform vec2 origin;      // 两脚中间在哪个像素
uniform float k;          // 立绘 1 像素 = 输出多少像素
uniform float foot_x;
uniform float lean;
uniform float squash = 1.0;
uniform float hair;       // 双马尾上下甩

const vec3 OUTLINE = vec3(52.0, 32.0, 62.0) / 255.0;

vec4 pick(vec2 cell) {
	vec3 rgb = vec3(0.0);
	float al = 0.0;
	ivec2 lim = textureSize(portrait, 0);
	for (int q = 0; q < 4; q++) {
		vec2 s = cell + vec2(0.25 + float(q & 1) * 0.5, 0.25 + float(q >> 1) * 0.5) - origin;
		float v = -s.y / (k * squash);
		float x = foot_x + s.x / k * sqrt(squash) - lean * v;
		float y = 900.0 - v;
		if (y < 184.0) {                                               // 只有双马尾会甩
			float e = abs(x - 196.0) - 62.0;
			if (e > 0.0) y -= hair * min(1.3, e / 60.0);
		}
		ivec2 c = ivec2(floor(vec2(x, y) * k * 2.0));
		if (x < 0.0 || y < 0.0 || c.x >= lim.x || c.y >= lim.y) continue;
		vec4 t = texelFetch(portrait, c, 0);
		rgb += t.rgb * t.a;
		al += t.a;
	}
	return vec4(rgb / max(al, 0.001), al);
}

void fragment() {
	vec2 cell = floor(UV * size);
	vec4 c = pick(cell);
	if (c.a >= 2.0) {
		vec4 f = texelFetch(face, ivec2(cell), 0);
		ivec3 i = clamp(ivec3(c.rgb * 31.875 + 0.001), ivec3(0), ivec3(31));
		ALBEDO = out_color(f.a > 0.5 ? f.rgb : texelFetch(palette, ivec2(i.r * 32 + i.b, i.g), 0).rgb, OUTPUT_IS_SRGB);
	} else {
		float near = max(max(pick(cell + vec2(1, 0)).a, pick(cell - vec2(1, 0)).a), max(pick(cell + vec2(0, 1)).a, pick(cell - vec2(0, 1)).a));
		if (near < 2.0) discard;
		ALBEDO = out_color(OUTLINE, OUTPUT_IS_SRGB);
	}
}
