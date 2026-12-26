extends Node2D
## 小画布上的平面部分：比分、图图头上的气泡、火花、第一次发球的小手、输赢大字。没有说明文字，只用图标和数字。

const Core = preload("core.gd")
const Stage = preload("stage.gd")
const W := Stage.W
const H := Stage.H

const DARK := Color("#2a1c33")
const CREAM := Color("#fff8ec")
const DIGITS: Array[Texture2D] = [preload("art/digit_0.png"), preload("art/digit_1.png"), preload("art/digit_2.png"), preload("art/digit_3.png"), preload("art/digit_4.png"), preload("art/digit_5.png"), preload("art/digit_6.png"), preload("art/digit_7.png"), preload("art/digit_8.png"), preload("art/digit_9.png")]
const ICONS := {
	note = preload("art/icon_note.png"), bang = preload("art/icon_bang.png"), anger = preload("art/icon_anger.png"),
	sweat = preload("art/icon_sweat.png"), dots = preload("art/icon_dots.png"), heart = preload("art/icon_heart.png"),
}
const WIN: Array[Texture2D] = [preload("art/win_0.png"), preload("art/win_1.png"), preload("art/win_2.png")]
const LOSE: Array[Texture2D] = [preload("art/lose_0.png"), preload("art/lose_1.png"), preload("art/lose_2.png"), preload("art/lose_3.png")]
const SETTING := Rect2(169, 104, 142, 28)                 # 面板的位置和每行的高度
const SETTING_ICONS: Array[Texture2D] = [preload("art/icon_magnet.png"), preload("art/icon_mouse.png")]
const CONFETTI: Array[Color] = [Color("#ffd75a"), Color("#e2483f"), Color("#3f86e8"), Color("#5fbf4a"), Color("#fff8ec"), Color("#ff9bb5")]

var stage: Stage
var game: Core
var view := &"menu"
var taught := false                   # 玩家已经会发球了，不用再示范

var setting: Array[Vector2i] = []     # 操作设置面板的每一行：(亮几格, 一共几格)；空的就是没打开

var _now := 0.0
var _sparks: Array[Dictionary] = []
var _confetti: Array[Dictionary] = []
var _emote := &""
var _emote_t := 0.0
var _emote_full := 1.0
var _flip_who := 0
var _flip := 0.0
var _idle := 0.0
var _end_t := -1.0
var _won := false


func emote(what: StringName, sec := 1.2) -> void:
	_emote = what
	_emote_t = sec
	_emote_full = sec


func emoting() -> bool:
	return _emote_t > 0.0


func flip(who: int) -> void:
	_flip_who = who
	_flip = 1.0


func burst(at: Vector3, n: int, colors: Array[Color], speed: float, up := 0.6, life := 0.35) -> void:
	for i in n:
		var v := Vector2.from_angle(randf() * TAU) * speed * randf_range(0.4, 1.0)
		_sparks.append({ p = at, v = Vector3(v.x, v.y * 0.6 + up, 0), t = life * randf_range(0.6, 1.1), s = 2 if randf() < 0.35 else 1, c = colors.pick_random() })


func finish(win: bool) -> void:
	_end_t = 0.0
	_won = win
	if win:
		for i in 90:
			_confetti.append({ x = randf() * W, y = -randf() * H * 0.9, v = randf_range(26, 60), p = randf() * 6.0, c = CONFETTI[i % 6] })


func clear() -> void:
	_end_t = -1.0
	_confetti.clear()


func update(dt: float, now: float) -> void:
	_now = now
	_emote_t -= dt
	_flip = maxf(0.0, _flip - dt / 0.32)
	for s in _sparks:
		s.t -= dt
		s.v.y -= 5.0 * dt
		s.p += s.v * dt
	_sparks = _sparks.filter(func(s: Dictionary) -> bool: return s.t > 0.0)
	for c in _confetti:
		c.y += c.v * dt
		if c.y > H:
			c.y -= H * 1.1
	if _end_t >= 0.0:
		_end_t += dt
	var teach := view == &"play" and game.phase == Core.Phase.SERVE and game.who == 0 and not game.tossed and not taught
	_idle = _idle + dt if teach else 0.0
	queue_redraw()


func _draw() -> void:
	for s in _sparks:
		_rect(stage.project(s.p).floor(), Vector2(s.s, s.s), s.c)
	if _emote_t > 0.0:
		_draw_emote()
	if view != &"menu":
		_draw_score(0)
		_draw_score(1)
	if _idle > 0.9:
		_draw_hand()
	if _end_t >= 0.0:
		_draw_end()
	if setting:
		_draw_setting()


func _rect(at: Vector2, size: Vector2, c: Color) -> void:
	draw_rect(Rect2(at, size), c)


func _draw_emote() -> void:
	var tex: Texture2D = ICONS[_emote]
	var pop := minf(1.0, (_emote_full - _emote_t) / 0.09)
	var top := stage.project(Vector3(game.ai_x, stage.tutu.lift, Core.BODY_Z)) + stage.tutu.head - Vector2(stage.tutu.FEET)
	var s := tex.get_size() + Vector2(8, 7)
	var o := Vector2(roundf(top.x + 13), maxf(2, roundf(top.y - 2 + (1.0 - pop) * 4)))
	_rect(o + Vector2(1, 0), s - Vector2(2, 0), DARK)
	_rect(o + Vector2(0, 1), s - Vector2(0, 2), DARK)
	_rect(o + Vector2(1, 1), s - Vector2(2, 2), CREAM)
	_rect(o + Vector2(-1, s.y - 3), Vector2(3, 3), DARK)
	_rect(o + Vector2(-2, s.y - 1), Vector2(2, 2), DARK)
	_rect(o + Vector2(0, s.y - 4), Vector2(3, 2), CREAM)
	if pop >= 1.0:
		var sway := roundf(sin(_now * 9.0) * 0.6) if _emote == &"note" or _emote == &"heart" else 0.0
		draw_texture(tex, o + Vector2(4, 3 + sway))


func _draw_score(who: int) -> void:
	const S := Vector2(28, 21)
	var o := Vector2(W - 82 if who else 44, 4)                                    # 在两个角上，中间留给图图
	var fl := _flip if _flip_who == who else 0.0
	draw_texture(preload("art/score_blue.png") if who else preload("art/score_red.png"), o)
	var text := str(maxi(0, game.score[who] - (1 if fl > 0.5 else 0)))            # 翻牌翻到一半才换数字
	var x := o.x + floorf((S.x - (text.length() * 11 - 1)) / 2)
	for i in text.length():
		draw_texture(DIGITS[int(text[i])], Vector2(x + i * 11, o.y + 3))
	_rect(o + Vector2(1, 10), Vector2(S.x - 2, 1), Color(DARK, 0.45))
	if fl > 0.0:
		var h := roundf(absf(fl - 0.5) * 20.0)
		var c := Color("#5a94ea") if who else Color("#ef6d5c")
		if fl > 0.5:
			_rect(o + Vector2(1, h), Vector2(S.x - 2, 10 - h), c)
		else:
			_rect(o + Vector2(1, 11 + h), Vector2(S.x - 2, maxf(0, 9 - h)), c)
	if who:
		draw_texture(preload("art/face_tutu.png"), o + Vector2(S.x + 2, -2))
	else:
		draw_texture(preload("art/icon_paddle.png"), o + Vector2(-13, 5))
	if game.server() == who and game.phase != Core.Phase.OVER and game.phase != Core.Phase.DEAD:       # 谁发球，球就停在谁的牌子上
		var b := o + Vector2(S.x - 7 if who else 1.0, 18)
		_rect(b + Vector2(0, 1), Vector2(6, 4), Color("#4a2338"))
		_rect(b + Vector2(1, 0), Vector2(4, 6), Color("#4a2338"))
		_rect(b + Vector2(1, 1), Vector2(4, 4), Color("#ff9a3f"))
		_rect(b + Vector2(1, 1), Vector2(2, 1), Color("#fff3d8"))


## 磁铁：自动对准；鼠标：灵敏度。加减按钮在 pingpong.gd
func _draw_setting() -> void:
	var o := SETTING.position
	var s := Vector2(SETTING.size.x, 8 + setting.size() * SETTING.size.y)
	_rect(o + Vector2(1, 0), s - Vector2(2, 0), DARK)
	_rect(o + Vector2(0, 1), s - Vector2(0, 2), DARK)
	_rect(o + Vector2(1, 1), s - Vector2(2, 2), Color("#57446f"))
	_rect(o + Vector2(1, 1), Vector2(s.x - 2, 1), Color("#7d679a"))
	_rect(o + Vector2(1, s.y - 3), Vector2(s.x - 2, 2), Color("#3d2f54"))
	for i in setting.size():
		var row := o + Vector2(0, 8 + i * SETTING.size.y)
		var tex := SETTING_ICONS[i]
		draw_texture(tex, row + Vector2(9 + (15 - tex.get_width()) / 2, 10 - tex.get_height() / 2))
		for k in setting[i].y:
			var at := row + Vector2(86 - (setting[i].y * 11 - 2) / 2 + k * 11, 5)
			var lit := k < setting[i].x
			_rect(at, Vector2(9, 10), DARK)
			_rect(at + Vector2(1, 1), Vector2(7, 8), Color("#ff9a3f") if lit else Color("#3d2f54"))
			if lit:
				_rect(at + Vector2(1, 1), Vector2(7, 1), Color("#ffd9a0"))


## 小手示范往前一挥
func _draw_hand() -> void:
	var t := fmod(_now, 1.5) / 1.5
	if t >= 0.9:
		return
	var k := clampf((t - 0.3) / 0.25, 0.0, 1.0)
	var o := stage.project(game.pad).round()
	var up := roundf(k * k * 34)
	for i in range(0, int(up), 4):
		_rect(o + Vector2(22, 26 - i), Vector2(2, 2), Color(CREAM, 0.55))
	draw_texture(preload("art/icon_hand.png"), o + Vector2(18, 24 - up))


func _draw_end() -> void:
	for c in _confetti:
		_rect(Vector2(roundf(c.x + sin(_now * 2.0 + c.p) * 4.0), roundf(c.y)), Vector2(3 if absf(sin(_now * 5.0 + c.p)) > 0.5 else 1, 2), c.c)
	var word := WIN if _won else LOSE
	var x := roundf((W - (word.size() * 38 - 8)) / 2.0) - 1
	for i in word.size():
		var k := clampf((_end_t - i * 0.09) / 0.22, 0.0, 1.0)
		if k > 0.0:
			var up := (1.0 - k) * 30.0 + (maxf(0.0, sin(_now * 5.0 - i * 0.7)) * 2.0 if k >= 1.0 else 0.0)
			draw_texture(word[i], Vector2(x + i * 38, 150 - roundf(up)))
