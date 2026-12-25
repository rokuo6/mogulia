extends "billboard.gd"
## 图图：整张立绘整体移动（走、蹦、倾斜、眨眼），球拍是另外一个物体，自己飞过去接球。

signal stepped                        # 跑动时每走一步

const PAD_Z := -1.56                  # 球拍平时停在哪个深度
const PPM := F / (CAM_Z - Core.BODY_Z)
const K := PPM * 1.68 / 900.0         # 立绘 900 像素高 = 1.68 米
const SIZE := Vector2i(108, 206)      # 改了镜头要重跑 pingpong/tools/bake_godot.js，再照它打印的 w h ox oy 改这两行
const FEET := Vector2i(54, 204)
const FOOT_X := 185.0                 # 立绘里两脚中间的 x
const REDRAW := 1.0 / 26.0            # 像素动画的帧率

const SKIN := Color8(255, 230, 214)
const LASH := Color8(62, 44, 72)
const EYE_W := Color8(255, 252, 246)
const EYE_1 := Color8(58, 146, 204)
const EYE_2 := Color8(37, 80, 126)
const EYE_3 := Color8(126, 206, 232)
const BLUSH := Color8(255, 186, 166)
const MOUTH := Color8(176, 92, 96)
const MOUTH_2 := Color8(232, 104, 104)
const CLIP: Array[Color] = [Color8(232, 78, 28), Color8(255, 150, 48), Color8(70, 170, 70)]

var lift := 0.0                       # 离地多高
var joy := 0.0                        # 还要高兴 / 难过几秒
var sad := 0.0
var smashing := false
var head := Vector2.ZERO              # 头顶在贴片里的位置

var _hand := Vector3(0.27, 1.0, PAD_Z)
var _roll := 0.0
var _pitch := 0.0
var _phase := 0.0
var _steps := 0
var _lean := Vector2.ZERO             # 三个弹簧：(现在的值, 速度)
var _hair := Vector2.ZERO
var _squash := Vector2(1, 0)
var _next_draw := 0.0
var _mat := ShaderMaterial.new()
var _face := Image.create_empty(SIZE.x, SIZE.y, false, Image.FORMAT_RGBA8)
var _face_tex := ImageTexture.create_from_image(_face)


func _init() -> void:
	super()
	size = SIZE
	_mat.shader = preload("shaders/tutu.gdshader")
	_mat.set_shader_parameter("portrait", preload("art/tutu.png"))
	_mat.set_shader_parameter("palette", preload("art/tutu_palette.png"))
	_mat.set_shader_parameter("face", _face_tex)
	_mat.set_shader_parameter("size", Vector2(SIZE))
	_mat.set_shader_parameter("origin", Vector2(FEET))
	_mat.set_shader_parameter("k", K)
	_mat.set_shader_parameter("foot_x", FOOT_X)
	material_override = _mat


func update(g: Core, pad: Node3D, cam: float, dt: float, now: float) -> void:
	var since := g.t - g.swing_t
	# 球拍要去的地方
	var to := Vector3(g.ai_x + 0.47, 1.04 + sin(now * 2.6) * 0.012, PAD_Z)
	var speed := 9.0
	var mood := &"calm"
	if g.phase == Core.Phase.SERVE and g.who == 1:
		to = Vector3(g.ball.p.x + (0.03 if g.tossed else 0.1), g.ball.p.y - (0.05 if g.tossed else 0.16), PAD_Z)
		speed = 12.0
	elif g.ai_plan:
		var c := g.ai_plan
		to = c.p - Vector3(0, 0, 0.02)
		speed = 34.0
		if c.t - g.t > 0.13:                                         # 先引拍，快到了再迎上去
			to += Vector3(0.1, 0.23 if c.smash else -0.03, -0.12)
			speed = 11.0
		if c.smash:
			mood = &"fire"
	if since < 0.3:                                                  # 挥过去
		var k := clampf(since / 0.13, 0.0, 1.0)
		to = g.swing_p + Vector3(-0.2, -0.24 if smashing else 0.14, 0.16) * k
		speed = 40.0
		if smashing:
			mood = &"fire"
	if g.phase == Core.Phase.SERVE:
		joy = 0.0
		sad = 0.0
	var hop := 0.0
	if joy > 0.0:
		joy -= dt
		mood = &"happy"
		hop = absf(sin(joy * 9.0)) * 0.09
		to = Vector3(g.ai_x + 0.47, 1.3 + absf(sin(joy * 9.0 - 0.5)) * 0.14, PAD_Z)
	if sad > 0.0:
		sad -= dt
		mood = &"blink" if sad > 0.9 else &"calm"
		to = Vector3(g.ai_x + 0.46, 0.9, PAD_Z)
	if g.t - g.bonk_t < 0.7:
		mood = &"ouch"
	if mood == &"calm" and fmod(now, 3.7) < 0.13:
		mood = &"blink"

	var old := _hand
	_hand = _hand.lerp(to, 1.0 - exp(-dt * speed))
	var v := (_hand - old) / dt
	var q := 1.0 - exp(-dt * 16.0)
	_roll += (clampf(-v.x * 0.16, -0.8, 0.8) - _roll) * q
	_pitch += (clampf(v.z * 0.18, -0.3, 0.7) - _pitch) * q
	pad.position = _hand
	pad.rotation = Vector3(0.12 + _pitch, _roll * 0.5, _roll - 0.28)

	# 身体
	var run := minf(1.0, absf(g.ai_v) / 0.9)
	var bob := 0.0
	if run > 0.12:
		_phase += dt * (6.0 + run * 14.0)
		bob = absf(sin(_phase)) * 0.028
		var n := floori(_phase / PI)
		if n != _steps:
			_steps = n
			stepped.emit()
	_lean = _spring(_lean, clampf(g.ai_v * 0.05, -0.1, 0.1) - (0.04 if since < 0.25 else 0.0), 160, 17, dt)
	_hair = _spring(_hair, (hop + bob) * -260.0 - absf(g.ai_v) * 9.0, 130, 8, dt)
	_squash = _spring(_squash, 1.0 - clampf(1.0 - (g.t - g.bonk_t) / 0.25, 0.0, 1.0) * 0.08, 300, 16, dt)
	lift = hop + bob
	put(cam, Vector3(g.ai_x, lift, Core.BODY_Z), Vector2(FEET) / Vector2(SIZE))
	_next_draw -= dt
	if _next_draw <= 0.0:
		_next_draw = REDRAW
		_draw_pose(_lean.x, clampf(_squash.x, 0.88, 1.06), clampf(_hair.x, -34.0, 26.0), mood)


func _spring(s: Vector2, want: float, stiff: float, damp: float, dt: float) -> Vector2:
	var v := s.y + ((want - s.x) * stiff - s.y * damp) * dt
	return Vector2(s.x + v * dt, v)


func _draw_pose(lean: float, sq: float, hair: float, mood: StringName) -> void:
	head = Vector2(FEET.x + K * (195.0 - FOOT_X + lean * 780.0), FEET.y - 900.0 * K * sq)
	_mat.set_shader_parameter("lean", lean)
	_mat.set_shader_parameter("squash", sq)
	_mat.set_shader_parameter("hair", hair)
	_face.fill(Color.TRANSPARENT)
	_draw_face(lean, sq, mood)
	_face_tex.update(_face)


## 五官缩小后会糊，直接按像素点上去，位置跟着头走
func _draw_face(lean: float, sq: float, mood: StringName) -> void:
	var at := func(x: float, y: float) -> Vector2i:
		var v := 900.0 - y
		return Vector2i(roundi(FEET.x + K / sqrt(sq) * (x - FOOT_X + lean * v) - 0.5), roundi(FEET.y - v * K * sq - 0.5))
	const EW := 4
	const EH := 5
	for right: bool in [false, true]:
		var o: Vector2i = at.call(215, 125) - Vector2i(2, 3) if right else at.call(163, 126) - Vector2i(1, 3)
		var out := 1 if right else -1                                # 眼尾朝哪边
		var tail := EW - 1 if right else 0
		var front := 0 if right else EW - 1
		_face.fill_rect(Rect2i(o.x, o.y - 1, EW, EH + 2), SKIN)
		match mood:
			&"happy":
				for i in EW:
					_dot(o, i, 2 if i == 0 or i == EW - 1 else 1, LASH)
			&"blink":
				for i in EW:
					_dot(o, i, EH - 2, LASH)
			&"ouch":
				for j in 4:
					_dot(o, [2, 1, 0, 1][j] if right else [1, 2, 3, 2][j], j, LASH)
			_:
				for i in EW:
					_dot(o, i, 0, LASH)
					for j in range(1, EH):
						_dot(o, i, j, EYE_W if i == tail else EYE_2 if j == 1 else EYE_3 if j == EH - 1 else EYE_1)
				_dot(o, tail + out, -1 if mood == &"fire" else 1, LASH)
				_dot(o, tail - out, 1, EYE_W)
				if mood == &"fire":
					_dot(o, front, 0, LASH)
					_dot(o, front - out, 0, LASH)
		_dot(o, tail, EH, BLUSH)
		_dot(o, tail - out, EH, BLUSH)
	var c: Vector2i = at.call(222, 98)                               # 胡萝卜发卡
	for d: Array in [[-2, 2, 0], [-1, 1, 0], [-1, 2, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, -1, 2]]:
		_dot(c, d[0], d[1], CLIP[d[2]])
	var m: Vector2i = at.call(186, 158)
	_face.fill_rect(Rect2i(m.x - 1, m.y - 1, 4, 3), SKIN)
	var y := 0 if mood == &"fire" or mood == &"ouch" else -1
	_dot(m, 0, y, MOUTH)
	_dot(m, 1, y, MOUTH)
	if mood == &"happy":
		_dot(m, 0, 0, MOUTH_2)
		_dot(m, 1, 0, MOUTH_2)
	elif mood == &"ouch":
		_dot(m, 2, -1, MOUTH)


func _dot(o: Vector2i, x: int, y: int, c: Color) -> void:
	var p := o + Vector2i(x, y)
	if Rect2i(Vector2i.ZERO, SIZE).has_point(p):
		_face.set_pixelv(p, c)
