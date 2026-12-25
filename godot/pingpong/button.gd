extends BaseButton
## 像素按钮：移上去浮起 1 像素，按下去沉 1 像素，用键盘或手柄选中时有黄框。

var _tex: Texture2D
var show_focus := false:
	set(v):
		show_focus = v
		queue_redraw()


func _init(tex: Texture2D, at: Vector2, label: String) -> void:
	position = at
	accessibility_name = label
	texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	material = ShaderMaterial.new()
	(material as ShaderMaterial).shader = preload("shaders/pixel.gdshader")
	paint(tex)


func paint(tex: Texture2D) -> void:
	_tex = tex
	size = tex.get_size()
	queue_redraw()


func _draw() -> void:
	var focus := show_focus and has_focus()
	var y := 0
	match get_draw_mode():
		DRAW_HOVER:
			y = -1
		DRAW_PRESSED, DRAW_HOVER_PRESSED:
			y = 1
	draw_texture(_tex, Vector2(0, y))
	if focus:
		for r: Rect2 in [Rect2(-2, -2, size.x + 4, 1), Rect2(-2, size.y + 1, size.x + 4, 1), Rect2(-2, -1, 1, size.y + 2), Rect2(size.x + 1, -1, 1, size.y + 2)]:
			draw_rect(r, Color("#ffd75a"))
