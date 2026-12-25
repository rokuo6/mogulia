shader_type canvas_item;
// 把小像素画面放大：整数倍时完全清晰，非整数倍时只在像素边缘混一点点，像素看起来还是一样大。
// 需要节点的 texture_filter = LINEAR
varying vec4 tint;

void vertex() {
	tint = COLOR;
}

void fragment() {
	vec2 p = UV / TEXTURE_PIXEL_SIZE;
	vec2 w = max(fwidth(p), vec2(0.00001));
	vec2 edge = floor(p + 0.5);
	p = edge + clamp((p - edge) / w, -0.5, 0.5);
	COLOR = texture(TEXTURE, p * TEXTURE_PIXEL_SIZE) * tint;
}
