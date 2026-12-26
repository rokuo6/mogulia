extends Control
## 放课后乒乓：和图图打一局乒乓球。操作、声音和流程在这里；规则和物理在 core.gd，画面在 stage.gd / hud.gd。
##
## 接进别的场景：
##     var g := preload("res://pingpong/pingpong.tscn").instantiate()
##     g.level = 1                         # 0 简单 1 普通 2 困难；不填就先让玩家自己选
##     g.target = 7                        # 几分一局
##     g.closable = true                   # 左上角有 ×，点了会发 closed，由外面来 queue_free()
##     g.finished.connect(func(r): ...)    # 打完：{ win, score = [玩家, 图图], best = 最长回合, level }
##     add_child(g)
##
## 操作：鼠标 / 触屏拖动球拍，往前推就是挥拍，鼠标点一下也行；方向键或 WASD 移动、空格挥拍；手柄左摇杆或十字键移动、A 挥拍。
## 右上角的齿轮是操作设置（自动对准、灵敏度），存在 user://pingpong.cfg；打球时打开就是暂停，Esc 和手柄 Start 也能开关。

signal finished(result: Dictionary)
signal closed

const Core = preload("core.gd")
const Stage = preload("stage.gd")
const Hud = preload("hud.gd")
const PixelButton = preload("button.gd")
const CANVAS := Vector2(Stage.W, Stage.H)
const SOUNDS := {
	table0 = preload("sounds/table0.wav"), table1 = preload("sounds/table1.wav"), table2 = preload("sounds/table2.wav"),
	pad0 = preload("sounds/pad0.wav"), pad1 = preload("sounds/pad1.wav"), pad2 = preload("sounds/pad2.wav"),
	floor0 = preload("sounds/floor0.wav"), floor1 = preload("sounds/floor1.wav"), floor2 = preload("sounds/floor2.wav"),
	smash = preload("sounds/smash.wav"), net = preload("sounds/net.wav"), cord = preload("sounds/cord.wav"), bonk = preload("sounds/bonk.wav"),
	win1 = preload("sounds/win1.wav"), lose1 = preload("sounds/lose1.wav"), victory = preload("sounds/victory.wav"), defeat = preload("sounds/defeat.wav"),
	tap = preload("sounds/tap.wav"), pop = preload("sounds/pop.wav"), flip = preload("sounds/flip.wav"),
}
const WHITE := Color.WHITE
const GOLD := Color("#ffd75a")
const ORANGE := Color("#ff8a34")

const PREFS := "user://pingpong.cfg"
const SPEED: Array[float] = [0.7, 1.0, 1.35, 1.8, 2.4]                   # 灵敏度，中间那档是默认
const MOST := { help = 3, touch = 3, speed = 4 }

static var muted := false                      # 这次运行里一直记着
## help 鼠标、键盘、手柄的自动对准 0～3；touch 手指的（手指能直接按到球，默认不帮）；speed 灵敏度 0～4
static var prefs := {}

@export_enum("让玩家选:-1", "简单:0", "普通:1", "困难:2") var level := -1
@export_range(1, 21) var target := 7
@export var closable := false
@export var bus := &"Master"                   # 声音走哪条总线，方便跟着 gal 的音效音量

var game := Core.new()
var stage := Stage.new()
var hud := Hud.new()

var _view := &""                               # menu 选难度 / play 打球 / end 结果
var _screen := TextureRect.new()
var _buttons := Control.new()
var _shown_in := {}                            # 按钮 → 在哪些界面出现
var _aim := Vector2(0.15, 1.8)
var _swing := 0.0
var _setting := false                          # 操作设置开着
var _rows := {}                                # 设置里的加减按钮 → 第几行
var _steps := {}                               # 设置里的加减按钮 → 加还是减
var _gear: PixelButton
var _touch := false                            # 最近用的是手指
var _slow := 0.0
var _now := 0.0
var _keys := false                             # 最近用的是键盘 / 手柄，不是鼠标
var _touch_from := Vector2.INF
var _touch_at := 0.0
var _voices: Array[AudioStreamPlayer2D] = []
var _voice := 0


func _ready() -> void:
	clip_contents = true
	_load_prefs()
	var bg := ColorRect.new()
	bg.color = Color("#1c1226")
	bg.set_anchors_preset(PRESET_FULL_RECT)
	bg.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(bg)

	var vp := SubViewport.new()
	vp.size = Vector2i(CANVAS)
	vp.own_world_3d = true
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.canvas_item_default_texture_filter = Viewport.DEFAULT_CANVAS_ITEM_TEXTURE_FILTER_NEAREST
	add_child(vp)
	vp.add_child(stage)
	vp.add_child(hud)
	hud.stage = stage
	stage.tutu.stepped.connect(func() -> void: _any("floor", 0.07, 0.8, game.ai_x * 0.4))

	_screen.texture = vp.get_texture()
	_screen.size = CANVAS
	_screen.texture_filter = TEXTURE_FILTER_LINEAR
	_screen.material = ShaderMaterial.new()
	_screen.material.shader = preload("shaders/pixel.gdshader")
	_screen.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(_screen)
	_buttons.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(_buttons)
	_build_buttons()
	for i in 14:
		var v := AudioStreamPlayer2D.new()
		v.bus = bus
		v.max_distance = 100000.0
		v.attenuation = 0.0
		_voices.append(v)
		add_child(v)
	resized.connect(_layout)
	_layout()
	if level >= 0:
		begin(level)
	else:
		_to_menu()


func _exit_tree() -> void:
	_show_cursor(true)


## 开一局
func begin(p_level: int) -> void:
	level = p_level
	_new_game()
	_show(&"play")
	_emote(&"bang", 0.9)
	game.start()


func _to_menu() -> void:
	_new_game()
	_show(&"menu")


func _new_game() -> void:
	game = Core.new(maxi(level, 0), target)
	game.happened.connect(_on_game)
	hud.game = game
	hud.clear()
	stage.tutu.joy = 0.0
	stage.tutu.sad = 0.0


func _show(view: StringName) -> void:
	_view = view
	hud.view = view
	_setting = false
	_refresh()


func _refresh() -> void:
	for b: PixelButton in _shown_in:
		b.visible = _view in _shown_in[b] and (not _rows.has(b) or (_setting and (_rows[b] == 0 or not _touch)))
		b.focus_mode = FOCUS_NONE if _view == &"play" and not _setting else FOCUS_ALL       # 打球时空格和 A 是挥拍，不能误按到按钮
	for b: PixelButton in _rows:
		var key := _pref_key(_rows[b])
		b.modulate.a = 0.4 if prefs[key] == (0 if _steps[b] < 0 else MOST[key]) else 1.0
	_gear.paint(preload("art/btn_ok.png") if _setting else preload("art/btn_gear.png"))
	hud.setting.clear()
	if _setting:
		hud.setting.append(Vector2i(prefs[_pref_key(0)], 3))
		if not _touch:
			hud.setting.append(Vector2i(prefs.speed + 1, 5))
	_focus_first()


# ---------- 每帧 ----------

func _process(dt: float) -> void:
	dt = clampf(dt, 0.001, 0.05)
	_now += dt
	if _slow > 0.0:
		_slow -= dt
		if _slow <= 0.0:
			game.slow = 1.0
	game.help = prefs[_pref_key(0)]
	if _view == &"play" and not _setting:
		_aim += _move_input() * Vector2(2.4, 2.6) * dt * SPEED[prefs.speed] / SPEED[2]
		_aim = _aim.clamp(Vector2(-1.15, Core.REACH.x), Vector2(1.15, Core.REACH.y))
		game.aim(_aim.x, maxf(1.0, _aim.y - 0.8) if _swing > 0.0 else _aim.y)
	elif _view != &"play":
		game.aim(0.42, 1.8)
	_swing -= dt
	if game.phase != Core.Phase.OVER and not (_setting and _view == &"play"):
		game.update(dt)
	stage.update(game, dt, _now, _view == &"play")
	hud.update(dt, _now)
	_show_cursor(_view != &"play" or _setting or _over_button() or not is_visible_in_tree())


func _layout() -> void:
	var s := minf(size.x / CANVAS.x, size.y / CANVAS.y)                  # 永远 16:9，多出来的地方留边
	for n: Control in [_screen, _buttons]:
		n.scale = Vector2.ONE * s
		n.position = ((size - CANVAS * s) / 2).round()


# ---------- 操作：球拍跟着鼠标，往上推就是往前挥 ----------

func _gui_input(e: InputEvent) -> void:
	if _setting and e is InputEventMouseButton and e.pressed:             # 点面板外面就关掉
		_open_setting(false)
		accept_event()
		return
	if not (e is InputEventMouse) or _view != &"play" or _setting:
		return
	var px: Vector2 = (e.position - _screen.position) / _screen.scale
	if _touch:                                                           # 手指会挡住球拍，所以往上错开一点
		px.y -= 22
		_swing = 0.0
	else:                                                                # 鼠标：以平时站的位置为中心放大
		var home := Vector2(CANVAS.x / 2, Stage.HORIZON + Stage.F * (Stage.CAM_Y - Core.H - 0.17) / (Stage.CAM_Z - 1.8))
		px = home + (px - home) * SPEED[prefs.speed]
	_aim = stage.unproject(px)
	_aim.x = clampf(_aim.x, -1.15, 1.15)
	if e is InputEventMouseButton and e.button_index == MOUSE_BUTTON_LEFT:
		if not _touch:
			if e.pressed:
				_hit()
		elif e.pressed:
			_touch_from = px
			_touch_at = _now
		elif _now - _touch_at < 0.28 and px.distance_to(_touch_from) < 6.0:
			game.serve()
	accept_event()


## 发球，或者往前挥一下
func _hit() -> void:
	if game.phase == Core.Phase.SERVE:
		game.serve()
	else:
		_swing = 0.14


func _input(e: InputEvent) -> void:
	var touch := _touch
	if e is InputEventMouse:
		_touch = e.device == InputEvent.DEVICE_ID_EMULATION
		_set_keys(false)
	elif e is InputEventKey or e is InputEventJoypadButton or (e is InputEventJoypadMotion and absf(e.axis_value) > 0.5):
		_touch = false
		_set_keys(true)
	if touch != _touch:
		_refresh()


func _unhandled_input(e: InputEvent) -> void:
	if not is_visible_in_tree():
		return
	if e.is_pressed() and not e.is_echo():
		var esc: bool = (e is InputEventKey and e.keycode == KEY_ESCAPE) or (e is InputEventJoypadButton and e.button_index == JOY_BUTTON_START)
		if (esc and (_setting or _view == &"play")) or (_setting and e is InputEventJoypadButton and e.button_index == JOY_BUTTON_B):
			_open_setting(not _setting)
			get_viewport().set_input_as_handled()
			return
	if _view != &"play" or _setting:
		if e is InputEventJoypadButton and e.button_index == JOY_BUTTON_A:   # Godot 默认没把 A 当成确认键
			var ok := InputEventAction.new()
			ok.action = &"ui_accept"
			ok.pressed = e.pressed
			Input.parse_input_event(ok)
			get_viewport().set_input_as_handled()
		return
	if not e.is_pressed() or e.is_echo():
		return
	if (e is InputEventKey and e.physical_keycode == KEY_SPACE) or (e is InputEventJoypadButton and e.button_index in [JOY_BUTTON_A, JOY_BUTTON_RIGHT_SHOULDER]):
		_hit()
		get_viewport().set_input_as_handled()


func _move_input() -> Vector2:
	var v := Vector2.ZERO
	for k: Array in [[KEY_LEFT, KEY_A, Vector2.LEFT], [KEY_RIGHT, KEY_D, Vector2.RIGHT], [KEY_UP, KEY_W, Vector2.UP], [KEY_DOWN, KEY_S, Vector2.DOWN]]:
		if Input.is_physical_key_pressed(k[0]) or Input.is_physical_key_pressed(k[1]):
			v += k[2]
	for id in 8:                                   # 哪个手柄都行
		var s := Vector2(Input.get_joy_axis(id, JOY_AXIS_LEFT_X), Input.get_joy_axis(id, JOY_AXIS_LEFT_Y))
		if s.length() > 0.2:
			v += s
		v.x += int(Input.is_joy_button_pressed(id, JOY_BUTTON_DPAD_RIGHT)) - int(Input.is_joy_button_pressed(id, JOY_BUTTON_DPAD_LEFT))
		v.y += int(Input.is_joy_button_pressed(id, JOY_BUTTON_DPAD_DOWN)) - int(Input.is_joy_button_pressed(id, JOY_BUTTON_DPAD_UP))
	return v.clamp(-Vector2.ONE, Vector2.ONE)


func _set_keys(on: bool) -> void:
	if _keys == on:
		return
	_keys = on
	for b: PixelButton in _shown_in:
		b.show_focus = on
	_focus_first()


## 用键盘或手柄时，菜单里总有一个按钮是选中的
func _focus_first() -> void:
	if not _keys or (_view == &"play" and not _setting) or not is_visible_in_tree():
		return
	var now := get_viewport().gui_get_focus_owner()
	if now and now.is_visible_in_tree() and _buttons.is_ancestor_of(now):
		return
	for b: PixelButton in _rows.keys() + _shown_in.keys():
		if b.visible:
			b.grab_focus()
			return


func _over_button() -> bool:
	for b: PixelButton in _shown_in:
		if b.visible and b.is_hovered():
			return true
	return false


func _show_cursor(on: bool) -> void:
	var want := Input.MOUSE_MODE_VISIBLE if on else Input.MOUSE_MODE_HIDDEN
	if Input.mouse_mode != want:
		Input.mouse_mode = want


# ---------- 按钮 ----------

func _build_buttons() -> void:
	const ALL: Array[StringName] = [&"menu", &"play", &"end"]
	_button(preload("art/btn_easy.png"), Vector2(162, 231), "简单", [&"menu"], begin.bind(0))
	_button(preload("art/btn_normal.png"), Vector2(216, 231), "普通", [&"menu"], begin.bind(1))
	_button(preload("art/btn_hard.png"), Vector2(270, 231), "困难", [&"menu"], begin.bind(2))
	_button(preload("art/btn_again.png"), Vector2(196, 231), "再来一局", [&"end"], func() -> void: begin(level))
	_button(preload("art/btn_menu.png"), Vector2(250, 231), "选难度", [&"end"], _to_menu)
	var mute := _button(_mute_icon(), Vector2(456, 4), "声音", ALL, func() -> void: muted = not muted)
	mute.pressed.connect(func() -> void: mute.paint(_mute_icon()))
	_gear = _button(preload("art/btn_gear.png"), Vector2(456, 27), "操作设置", ALL, func() -> void: _open_setting(not _setting))
	for row in 2:
		for step: int in [-1, 1]:
			var at := Hud.SETTING.position + Vector2(32 if step < 0 else 119, 8 + row * Hud.SETTING.size.y)
			var b := _button(preload("art/btn_minus.png") if step < 0 else preload("art/btn_plus.png"), at, ["自动对准", "灵敏度"][row] + ("减" if step < 0 else "加"), ALL, _set_pref.bind(row, step))
			_rows[b] = row
			_steps[b] = step
	if closable:
		_button(preload("art/btn_close.png"), Vector2(4, 4), "离开", ALL, closed.emit)


func _button(tex: Texture2D, at: Vector2, label: String, views: Array[StringName], act: Callable) -> PixelButton:
	var b := PixelButton.new(tex, at, label)
	b.pressed.connect(func() -> void:
		_play("tap", 0.5)
		act.call())
	_shown_in[b] = views
	_buttons.add_child(b)
	return b


func _mute_icon() -> Texture2D:
	return preload("art/btn_sound_off.png") if muted else preload("art/btn_sound_on.png")


# ---------- 操作设置 ----------

## 打球时打开就是暂停
func _open_setting(on: bool) -> void:
	_setting = on
	if not on and _view == &"play":
		game.redo()
	_refresh()


func _pref_key(row: int) -> StringName:
	return &"speed" if row else &"touch" if _touch else &"help"


func _set_pref(row: int, step: int) -> void:
	var key := _pref_key(row)
	prefs[key] = clampi(prefs[key] + step, 0, MOST[key])
	var f := ConfigFile.new()
	for k: StringName in prefs:
		f.set_value("prefs", k, prefs[k])
	f.save(PREFS)                                  # 存不了也没关系，这次运行里还是记着
	_refresh()


static func _load_prefs() -> void:
	if prefs:
		return
	var f := ConfigFile.new()
	f.load(PREFS)
	var base := { &"help": 2, &"touch": 0, &"speed": 2 }
	for k: StringName in base:
		prefs[k] = clampi(int(f.get_value("prefs", k, base[k])), 0, MOST[k])


# ---------- 比赛事件 → 声音和特效 ----------

func _on_game(what: StringName, d: Dictionary) -> void:
	var tutu := stage.tutu
	var at: Vector3 = d.get("p", Vector3.ZERO)
	var pan := at.x * 0.5
	var hit: float = d.get("hit", 0.0)
	var vol := minf(1.0, 0.25 + hit / 5.0) * minf(1.0, hit / 0.5)         # 快停下来的时候越来越轻
	match what:
		&"table":
			_any("table", vol, 1.0 if at.z > 0.0 else 0.94, pan)
			if hit > 0.3:
				hud.burst(Vector3(at.x, Core.H + 0.02, at.z), 4, [WHITE, Color("#b8e2f2")], 0.5, 0.5, 0.2)
		&"floor":
			_any("floor", vol * 0.6, 1.0, pan)
		&"wall":
			_any("floor", vol * 0.5, 0.8, pan)
		&"net":
			_play("net", 0.9, 1.0, pan)
			stage.bump_net(at.x, minf(9.0, 2.0 + hit))
		&"cord":
			_play("cord", 0.7, 1.0, pan)
			stage.bump_net(at.x, 4.0)
			if not hud.emoting():
				_emote(&"bang", 0.6)
		&"bonk":
			_play("bonk", 0.9)
			hud.burst(Vector3(at.x, at.y, Core.BODY_Z + 0.1), 12, [GOLD, WHITE, ORANGE], 1.4)
			stage.shake = 2.0
			_emote(&"anger", 1.5)
		&"hit":
			_any("pad", 0.55 + 0.4 * d.power, 0.92 + 0.25 * d.power, pan)
			tutu.smashing = d.who == 1 and d.smash
			if d.smash:
				_play("smash", 0.75, 1.0, pan)
				stage.shake = 3.0
				stage.hot = 0.6
				game.slow = 0.25
				_slow = 0.07
				hud.burst(at, 14, [GOLD, WHITE, ORANGE, Color("#e2483f")], 1.9)
			else:
				hud.burst(at, 3 + int(d.power * 5.0), [WHITE, GOLD], 0.9)
			if d.who == 0:
				hud.taught = true
				if d.smash and game.level > 0:
					_emote(&"sweat", 0.8)
			elif game.rally == 10:
				_emote(&"note", 1.0)
		&"windup":
			_emote(&"bang", 0.7)
			tutu.smashing = true
		&"whiff":
			if not hud.emoting():
				_emote(&"sweat", 0.9)
		&"toss":
			_play("tap", 0.25, 0.8)
		&"point":
			hud.flip(d.who)
			_play("flip", 0.8)
			if d.who == 0:
				_play("win1", 0.5)
				tutu.sad = 1.3
				if game.bonk_t < game.t - 0.3:                            # 刚被砸到就继续生气
					_emote(&"anger" if d.rally > 7 else &"bang" if d.why == &"ace" else &"sweat", 1.3)
			else:
				_play("lose1", 0.45)
				tutu.joy = 1.25
				_emote(&"heart" if d.rally > 7 else &"note", 1.3)
		&"over":
			_show(&"end")
			hud.finish(d.win)
			_play("victory" if d.win else "defeat", 0.6)
			tutu.joy = 0.0 if d.win else 6.0
			tutu.sad = 6.0 if d.win else 0.0
			_emote(&"dots" if d.win else &"heart", 2.4)
			finished.emit(d)


func _emote(what: StringName, sec: float) -> void:
	hud.emote(what, sec)
	_play("pop", 0.35, 0.7 if what == &"anger" else 1.0)


# ---------- 声音（Kenney CC0 素材，见 sounds/CREDITS.txt） ----------

func _play(what: String, vol := 1.0, rate := 1.0, pan := 0.0) -> void:
	if muted or vol < 0.02:
		return
	var v := _voices[_voice]
	_voice = (_voice + 1) % _voices.size()
	v.stream = SOUNDS[what]
	v.volume_db = linear_to_db(minf(1.0, vol))
	v.pitch_scale = rate
	v.position = size * Vector2(0.5 + clampf(pan, -0.8, 0.8) * 0.5, 0.5)
	v.play()


## 同一种声音有三个版本，随机挑一个，再稍微变调
func _any(what: String, vol: float, rate := 1.0, pan := 0.0) -> void:
	_play(what + str(randi() % 3), vol, rate * randf_range(0.96, 1.04), pan)
