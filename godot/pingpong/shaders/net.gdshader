shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled;
uniform sampler2D tex : source_color, filter_nearest, repeat_disable;
uniform float half_width;
uniform float amp;       // 被球撞得往后鼓多少
uniform float hit_x;

void vertex() {
	if (VERTEX.y > 0.0) {
		float q = (VERTEX.x - hit_x) / 0.35, e = abs(VERTEX.x) / half_width;
		float w = exp(-q * q) * (1.0 - e * e * e * e * e * e);
		VERTEX.z = -amp * w * 0.25;
		VERTEX.y -= abs(amp) * w * 0.12;
	}
}

void fragment() {
	vec4 c = texture(tex, UV);
	if (c.a < 0.5) discard;
	ALBEDO = c.rgb;
}
