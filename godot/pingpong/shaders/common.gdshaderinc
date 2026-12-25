// 颜色都按 sRGB 写。兼容渲染器直接输出 sRGB，Forward+ / Mobile 要先转成线性，所以传 OUTPUT_IS_SRGB 进来
vec3 out_color(vec3 c, bool is_srgb) {
	return is_srgb ? c : mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}

// 4×4 网点
float bay(vec2 p) {
	p = mod(floor(p), 4.0);
	vec2 a = mod(p, 2.0), b = floor(p / 2.0);
	float v = (a.x == a.y ? (a.x < 0.5 ? 0.0 : 1.0) : (a.x > 0.5 ? 2.0 : 3.0)) * 4.0;
	v += b.x == b.y ? (b.x < 0.5 ? 0.0 : 1.0) : (b.x > 0.5 ? 2.0 : 3.0);
	return (v + 0.5) / 16.0;
}
