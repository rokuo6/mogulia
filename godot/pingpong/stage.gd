extends Node3D
## 3D 场景：美术室、球台、球网、球、两个球拍和图图。画在 480×270 的小画布上，和屏幕像素一一对齐。

const Core = preload("core.gd")

const Billboard = preload("billboard.gd")
const Tutu = preload("tutu.gd")

const W := Billboard.W
const H := Billboard.H
const CAM_Z := Billboard.CAM_Z
const CAM_Y := Billboard.CAM_Y
const F := Billboard.F
const HORIZON := Billboard.HORIZON
const NEAR := 0.5
const PROPS_Z := -2.95
const HALF_NET := Core.W / 2 + 0.15

var tutu := Tutu.new()
var tutu_pad: MeshInstance3D          # 图图的球拍，和她分开动
var cam_x := 0.0
var shake := 0.0
var hot := 0.0                        # 扣杀后球拖着火的时间

var _cam := Camera3D.new()
var _wall := Billboard.new()
var _easel := Billboard.new()
var _bust := Billboard.new()
var _ball := Billboard.new()
var _ball_tex := {}
var _trail: Array[Billboard] = []
var _track: Array[Vector3] = []
var _ball_shadow: MeshInstance3D
var _tutu_shadow: MeshInstance3D
var _pad: MeshInstance3D
var _tilt := Vector2.ZERO
var _net_mat := ShaderMaterial.new()
var _net_v := 0.0
var _net_a := 0.0

func _init() -> void:
	_cam.keep_aspect = Camera3D.KEEP_HEIGHT
	_cam.environment = Environment.new()
	_cam.environment.background_mode = Environment.BG_COLOR
	_cam.environment.background_color = Color("#38294f")
	_cam.environment.ambient_light_source = Environment.AMBIENT_SOURCE_DISABLED
	_cam.environment.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED
	add_child(_cam)
	add_child(_plane(Vector2(16, 10), 0.0, preload("shaders/floor.gdshader")))
	var top := _plane(Vector2(Core.W, Core.L), Core.H, preload("shaders/table.gdshader"))
	(top.material_override as ShaderMaterial).set_shader_parameter("half_size", Vector2(Core.W, Core.L) / 2)
	add_child(top)
	_build_table()
	for d: Array in [[_wall, preload("art/wall.png")], [_easel, preload("art/easel.png")], [_bust, preload("art/bust.png")]]:
		add_child(d[0].paint(d[1]))
	_ball_shadow = _shadow(Color("#12233f"))
	_tutu_shadow = _shadow(Color("#2c1c3c", 0.55))
	add_child(tutu)
	add_child(_ball)
	for i in 9:
		var t := Billboard.new()
		var m := StandardMaterial3D.new()
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		t.material_override = m
		_trail.append(t)
		add_child(t)
	_pad = _paddle(Color("#df463e"), Color("#9c2a38"), Color("#f47a68"))
	tutu_pad = _paddle(Color("#3a78dc"), Color("#234f9e"), Color("#7db4f6"))


## 世界坐标 → 小画布上的像素
func project(p: Vector3) -> Vector2:
	var k := F / (CAM_Z - p.z)
	return Vector2(W / 2.0 + (p.x - cam_x) * k, HORIZON - (p.y - CAM_Y) * k)


## 小画布上的像素 → 球拍该去的 (x, z)
func unproject(px: Vector2) -> Vector2:
	var d := F * (CAM_Y - (Core.H + 0.17)) / (px.y - HORIZON) if px.y > HORIZON + 4 else 99.0
	var z := clampf(CAM_Z - d, Core.REACH.x, Core.REACH.y)
	return Vector2((px.x - W / 2.0) * (CAM_Z - z) / F, z)


func bump_net(x: float, power: float) -> void:
	_net_mat.set_shader_parameter("hit_x", x)
	_net_v = power


func update(g: Core, dt: float, now: float, playing: bool) -> void:
	cam_x += (clampf(g.pad.x * 0.17, -0.2, 0.2) - cam_x) * (1.0 - exp(-dt * 5.0))
	var jolt := Vector2.ZERO
	if shake > 0.0:
		jolt = Vector2(roundf((randf() - 0.5) * shake * 2.0), roundf((randf() - 0.5) * shake * 2.0))
		shake -= dt * 14.0
	_cam.position = Vector3(cam_x, CAM_Y, CAM_Z)
	_cam.set_frustum(H * NEAR / F, Vector2(jolt.x, HORIZON - H / 2.0 + jolt.y) * NEAR / F, NEAR, 16.0)
	_wall.put(cam_x, Vector3(0, 0, Core.WALL_Z - 0.1))
	_easel.put(cam_x, Vector3(-1.72, 0, PROPS_Z))
	_bust.put(cam_x, Vector3(1.78, 0, PROPS_Z))
	tutu.update(g, tutu_pad, cam_x, dt, now)
	_tutu_shadow.position = Vector3(g.ai_x, 0.006, Core.BODY_Z)
	_tutu_shadow.scale = Vector3(0.36 - tutu.lift * 0.8, 1, 0.16)
	_update_ball(g, dt, now, playing)
	# 球网
	_net_v += (-_net_a * 420.0 - _net_v * 7.0) * dt
	_net_a += _net_v * dt
	_net_mat.set_shader_parameter("amp", _net_a)
	# 玩家球拍：往前挥就前倾，左右带就侧转
	var q := 1.0 - exp(-dt * 18.0)
	_tilt.x += (clampf(g.pad_v.z * 0.16, -0.75, 0.5) - _tilt.x) * q
	_tilt.y += (clampf(-g.pad_v.x * 0.14, -0.7, 0.7) - g.pad.x * 0.18 - _tilt.y) * q
	_pad.position = g.pad
	_pad.rotation = Vector3(-0.25 + _tilt.x, _tilt.y * 0.6, _tilt.y + 0.32)
	_pad.visible = playing


func _update_ball(g: Core, dt: float, now: float, playing: bool) -> void:
	var b := g.ball.p
	var held := g.phase == Core.Phase.SERVE and not g.tossed
	var vis := playing and b.z < CAM_Z - 0.8 and g.phase != Core.Phase.OVER
	var n := clampi(roundi(0.056 * F / (CAM_Z - b.z)), 3, 26)
	hot = maxf(0.0, hot - dt)
	_ball.visible = vis
	_ball_shadow.visible = vis and not held
	if vis:
		_ball.paint(_ball_texture(n)).put(cam_x, b + Vector3(0, sin(now * 4.0) * 0.012 if held else 0.0, 0), Vector2(0.5, 0.5))
		var on := absf(b.x) < Core.W / 2 and absf(b.z) < Core.L / 2 and b.y > Core.H
		var h := b.y - (Core.H if on else 0.0)
		var r := 0.03 * (1.0 + minf(1.2, h) * 0.5)
		_ball_shadow.position = Vector3(b.x, (Core.H if on else 0.0) + 0.004, b.z)
		_ball_shadow.scale = Vector3(r, 1, r * 1.25)
		(_ball_shadow.material_override as StandardMaterial3D).albedo_color.a = clampf(0.7 - h * 0.35, 0.25, 0.7)
	_track.push_front(b)
	if _track.size() > 19:
		_track.resize(19)
	var fast := g.ball.v.length() > 2.2 and g.phase != Core.Phase.SERVE
	for i in _trail.size():
		var t := _trail[i]
		var j := (i + 1) * 2
		t.visible = vis and fast and j < _track.size() and i < (9 if hot > 0.0 else 6)
		if t.visible:
			t.size = Vector2i.ONE * maxi(1, roundi(n * (0.62 - i * 0.075)))
			var c: String = ["#fff0b0", "#ffd75a", "#ff9a3f", "#ff7a34", "#e2483f"][i >> 1] if hot > 0.0 else ["#fff0d8", "#ffd0a0", "#d9a08c"][i >> 1]
			(t.material_override as StandardMaterial3D).albedo_color = Color(c)
			t.put(cam_x, _track[j] - Vector3(0, 0, 0.004), Vector2(0.5, 0.5))
	if not vis or g.phase == Core.Phase.SERVE:
		_track.clear()


## 直径 n 像素的球，外面一圈描边
func _ball_texture(n: int) -> Texture2D:
	if _ball_tex.has(n):
		return _ball_tex[n]
	var im := Image.create_empty(n + 2, n + 2, false, Image.FORMAT_RGBA8)
	var r := n / 2.0
	for y in n + 2:
		for x in n + 2:
			var d := Vector2(x + 0.5 - r - 1.0, y + 0.5 - r - 1.0)
			if d.length() <= r + 0.08:
				var l := (d.x + d.y) / n
				im.set_pixel(x, y, Color("#d8622c") if l > 0.42 else Color("#ffd9a0") if l < -0.32 else Color("#ff9a3f"))
			elif d.length() <= r + 1.02:
				im.set_pixel(x, y, Color("#4a2338"))
	if n > 3:
		im.fill_rect(Rect2i(floori(1 + n * 0.25), floori(1 + n * 0.22), maxi(1, n >> 2), maxi(1, n >> 2)), Color("#fffaf0"))
	_ball_tex[n] = ImageTexture.create_from_image(im)
	return _ball_tex[n]


# ---------- 搭东西 ----------

func _plane(size: Vector2, y: float, shader: Shader) -> MeshInstance3D:
	var n := MeshInstance3D.new()
	n.mesh = PlaneMesh.new()
	n.mesh.size = size
	n.position.y = y
	n.material_override = ShaderMaterial.new()
	n.material_override.shader = shader
	return n


func _shadow(c: Color) -> MeshInstance3D:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in 14:
		for v: Vector3 in [Vector3.ZERO, Vector3(cos(TAU * i / 14), 0, sin(TAU * i / 14)), Vector3(cos(TAU * (i + 1) / 14), 0, sin(TAU * (i + 1) / 14))]:
			st.add_vertex(v)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	m.albedo_color = c
	var n := MeshInstance3D.new()
	n.mesh = st.commit()
	n.material_override = m
	add_child(n)
	return n


## 每个面一个纯色的模型
class Solid:
	var st := SurfaceTool.new()

	func _init() -> void:
		st.begin(Mesh.PRIMITIVE_TRIANGLES)

	func quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, col: Color) -> void:
		for v: Vector3 in [a, b, c, a, c, d]:
			st.set_color(col)
			st.add_vertex(v)

	func box(at: Vector3, size: Vector3, top: Color, front: Color, side: Color) -> void:
		var h := size / 2
		for s: float in [-1.0, 1.0]:
			quad(at + Vector3(s * h.x, -h.y, -h.z), at + Vector3(s * h.x, h.y, -h.z), at + Vector3(s * h.x, h.y, h.z), at + Vector3(s * h.x, -h.y, h.z), side)
			quad(at + Vector3(-h.x, s * h.y, -h.z), at + Vector3(h.x, s * h.y, -h.z), at + Vector3(h.x, s * h.y, h.z), at + Vector3(-h.x, s * h.y, h.z), top if s > 0 else front)
			quad(at + Vector3(-h.x, -h.y, s * h.z), at + Vector3(h.x, -h.y, s * h.z), at + Vector3(h.x, h.y, s * h.z), at + Vector3(-h.x, h.y, s * h.z), front)

	## 朝着 z 的圆片，sx/sy/rot 可以压成斜的椭圆
	func disc(at: Vector3, r: float, thick: float, face: Color, side: Color, n := 22, sx := 1.0, sy := 1.0, rot := 0.0) -> void:
		for i in n:
			var a := TAU * i / n
			var b := TAU * (i + 1) / n
			var p := Vector2(cos(a) * sx, sin(a) * sy).rotated(rot) * r
			var q := Vector2(cos(b) * sx, sin(b) * sy).rotated(rot) * r
			for s: float in [-0.5, 0.5]:
				var o := at + Vector3(0, 0, s * thick)
				quad(o, o + Vector3(p.x, p.y, 0), o + Vector3(q.x, q.y, 0), o, face)
			var h := Vector3(0, 0, thick / 2)
			quad(at + Vector3(p.x, p.y, 0) - h, at + Vector3(q.x, q.y, 0) - h, at + Vector3(q.x, q.y, 0) + h, at + Vector3(p.x, p.y, 0) + h, side)

	func node() -> MeshInstance3D:
		var m := StandardMaterial3D.new()
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
		m.vertex_color_use_as_albedo = true
		m.vertex_color_is_srgb = true
		var n := MeshInstance3D.new()
		n.mesh = st.commit()
		n.material_override = m
		return n


func _build_table() -> void:
	var s := Solid.new()
	s.box(Vector3(0, Core.H - 0.022, 0), Vector3(Core.W, 0.04, Core.L), Color("#2a6f98"), Color("#1d4a72"), Color("#173c60"))
	s.box(Vector3(0, Core.H - 0.075, 0), Vector3(Core.W - 0.12, 0.07, Core.L - 0.14), Color("#1b2c50"), Color("#22345c"), Color("#16243f"))
	for z: float in [-1.05, 1.05]:
		for x: float in [-0.6, 0.6]:
			s.box(Vector3(x, 0.35, z), Vector3(0.06, 0.7, 0.06), Color("#4b5a80"), Color("#46547a"), Color("#2e3a5c"))
			s.box(Vector3(x, 0.03, z), Vector3(0.1, 0.06, 0.12), Color("#2b2440"), Color("#2b2440"), Color("#1f1a30"))
		s.box(Vector3(0, 0.2, z), Vector3(1.2, 0.04, 0.04), Color("#4b5a80"), Color("#3b486c"), Color("#2e3a5c"))
	for x: float in [-1.0, 1.0]:
		s.box(Vector3(x * HALF_NET, Core.H + 0.075, 0), Vector3(0.022, 0.17, 0.03), Color("#d8dcec"), Color("#8f98b8"), Color("#5a648a"))
		s.box(Vector3(x * (Core.W / 2 + 0.08), Core.H - 0.03, 0), Vector3(0.16, 0.04, 0.05), Color("#8f98b8"), Color("#5a648a"), Color("#464f72"))
	add_child(s.node())
	var net := MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(HALF_NET * 2, Core.NET)
	q.subdivide_width = 35
	net.mesh = q
	net.position.y = Core.H + Core.NET / 2
	_net_mat.shader = preload("shaders/net.gdshader")
	_net_mat.set_shader_parameter("tex", preload("art/net.png"))
	_net_mat.set_shader_parameter("half_width", HALF_NET)
	net.material_override = _net_mat
	add_child(net)


func _paddle(face: Color, side: Color, shine: Color) -> MeshInstance3D:
	var dark := Color("#2f1c36")
	var grip := Color("#8a5640")
	var s := Solid.new()
	s.disc(Vector3(0, 0, -0.012), 0.099, 0.006, dark, dark)
	s.disc(Vector3.ZERO, 0.09, 0.02, Color("#d8a062"), Color("#a86f48"))
	s.disc(Vector3(0, 0, 0.009), 0.082, 0.012, face, side)
	s.disc(Vector3(-0.03, 0.03, 0.0165), 0.03, 0.0, shine, shine, 10, 1.2, 0.7, 0.7)
	s.box(Vector3(0, -0.13, -0.014), Vector3(0.05, 0.13, 0.012), dark, dark, grip)
	s.box(Vector3(0, -0.125, 0.004), Vector3(0.032, 0.12, 0.026), Color("#c98d55"), Color("#c98d55"), grip)
	s.box(Vector3(0, -0.175, 0.004), Vector3(0.033, 0.02, 0.028), grip, grip, grip)
	var n := s.node()
	n.scale = Vector3.ONE * 1.12
	n.rotation_order = EULER_ORDER_XYZ
	add_child(n)
	return n
