extends RefCounted
## 乒乓球：物理 + 规则 + 图图的 AI。不碰画面，从网页版 pingpong/core.js 移植。
## 单位是米和秒，尺寸按真实球台：x 向右，y 向上，z 朝玩家。球台中心在 x=0、z=0，玩家在 z>0 一侧。

signal happened(what: StringName, d: Dictionary)

enum Phase { IDLE, SERVE, RALLY, DEAD, OVER }

const L := 2.74
const W := 1.525
const H := 0.76
const NET := 0.1525
const R := 0.02
const G := 9.81
const DT := 1.0 / 480.0
const KD := 0.126              # 空气阻力  0.5·ρ·Cd·A / m（2.7 克的球）
const KM := 0.28               # 马格努斯力 0.5·ρ·A / m
const E_TABLE := 0.93
const MU_TABLE := 0.25
const E_FLOOR := 0.74
const MU_FLOOR := 0.4
const WALL_Z := -3.5
const WALL_X := 3.4
const BODY_Z := -1.78
const REACH := Vector2(0.6, 2.7)   # 玩家球拍能到的最前、最后
const HELP: Array[float] = [0.0, 0.15, 0.32, 9.0]     # 自动对准 0～3 档，最多帮玩家把球拍往球那边挪多远
const TOP := H + R             # 球放在台面上时球心的高度
const CORD_Y := H + NET        # 网顶

# step() 的返回值：这一小步里碰到了什么
const EV_TABLE := 1
const EV_NET := 2
const EV_CORD := 4
const EV_FLOOR := 8
const EV_WALL := 16

## speed 全局快慢；move 图图跑动速度；react 反应时间；miss 失误率；err 落点误差；T 回球用时；
## smash 扣杀欲望；place 往空档打的倾向；side 侧旋；assist 帮玩家对准多少米
const LEVELS: Array[Dictionary] = [
	{ speed = 0.72, move = 0.95, react = 0.3, miss = 0.15, err = 0.1, T = 0.62, smash = 0.04, place = 0.1, side = 0.0, assist = 0.07 },
	{ speed = 0.8, move = 1.25, react = 0.23, miss = 0.07, err = 0.08, T = 0.57, smash = 0.2, place = 0.3, side = 30.0, assist = 0.05 },
	{ speed = 0.88, move = 1.7, react = 0.15, miss = 0.028, err = 0.06, T = 0.52, smash = 0.4, place = 0.5, side = 70.0, assist = 0.035 },
]


class Ball:
	var p := Vector3(0, 1, 0)      # 位置
	var v := Vector3.ZERO          # 速度
	var w := Vector3.ZERO          # 旋转
	var hit := 0.0                 # 最近一次碰撞有多重


## 图图打算在哪里、什么时候击球
class Plan:
	var p := Vector3.ZERO
	var t := 0.0
	var power := 0.0
	var smash := false


# ---------- 物理 ----------

## 落在水平面上：法向按恢复系数弹起，切向靠摩擦，把旋转和速度互相转换（空心球 I = 2/3·m·r²）
static func bounce(b: Ball, e: float, mu: float) -> void:
	var vn := -b.v.y
	b.v.y = vn * e
	var ux := b.v.x + b.w.z * R
	var uz := b.v.z - b.w.x * R
	var u := sqrt(ux * ux + uz * uz)
	if u > 1e-4:
		var j := minf(mu * (1.0 + e) * vn, 0.4 * u)
		var dx := -j * ux / u
		var dz := -j * uz / u
		b.v += Vector3(dx, 0, dz)
		b.w += Vector3(-1.5 * dz / R, 0, 1.5 * dx / R)


## 走一小步，返回碰到了什么（EV_* 的组合），碰撞力度在 b.hit
static func step(b: Ball, dt: float) -> int:
	var v := b.v
	var p := b.p
	var sp := v.length()
	var wl := b.w.length()
	var a := v * (-KD * sp)
	a.y -= G
	if wl > 1.0 and sp > 0.1:
		a += b.w.cross(v) * (KM * sp / (wl * (2.02 + 0.981 * sp / (wl * R))))
	v += a * dt
	var q := p + v * dt
	b.v = v
	b.p = q
	var ev := 0
	if v.y < 0.0 and p.y >= TOP - 0.004 and q.y < TOP and absf(q.x) < W / 2 + 0.008 and absf(q.z) < L / 2 + 0.008:
		b.hit = -v.y
		b.p.y = TOP
		bounce(b, E_TABLE, MU_TABLE)
		ev |= EV_TABLE
	if p.z * q.z <= 0.0 and p.z != q.z and b.p.y > H - 0.05 and absf(q.x) < W / 2 + 0.15:
		var over := b.p.y - CORD_Y
		if over < -R * 0.5:                      # 撞进网里
			b.hit = absf(b.v.z)
			b.p.z = R if p.z > 0.0 else -R
			b.v *= Vector3(0.35, 0.4, -0.1)
			b.w *= 0.2
			ev |= EV_NET
		elif over < R * 0.75:                    # 擦网：减速、蹦一下，继续过去
			b.hit = absf(b.v.z)
			b.v = Vector3(b.v.x * 0.85, absf(b.v.y) * 0.35 + 0.55, b.v.z * 0.6)
			b.w.x *= 0.4
			b.p.y = CORD_Y + R * 0.8
			ev |= EV_CORD
	if b.p.y < R and b.v.y < 0.0:
		b.hit = -b.v.y
		b.p.y = R
		bounce(b, 0.0 if b.hit < 0.35 else E_FLOOR, MU_FLOOR)
		b.v *= Vector3(0.985, 1, 0.985)
		ev |= EV_FLOOR
	if b.p.z < WALL_Z and b.v.z < 0.0:
		b.hit = -b.v.z
		b.p.z = WALL_Z
		b.v.z *= -0.55
		ev |= EV_WALL
	if absf(b.p.x) > WALL_X and b.p.x * b.v.x > 0.0:
		b.v.x *= -0.55
		b.hit = absf(b.v.x)
		ev |= EV_WALL
	return ev


## 求出手速度：带着旋转 w，从 p 飞到台面 (tx, tz)，大约用 T 秒。用同一套物理反复试射修正，所以一定打得准。
## 返回 (vx, vy, vz, 过网时比网高多少)
static func solve(from: Vector3, tx: float, tz: float, T: float, w: Vector3) -> Vector4:
	const D := 1.0 / 240.0
	var aim := Vector3((tx - from.x) / T, (TOP - from.y + 0.5 * G * T * T) / T, (tz - from.z) / T)
	var wl := w.length()
	var wr := wl * 2.02
	var clear := 9.0
	for i in 9:
		var p := from
		var v := aim
		var t := 0.0
		clear = 9.0
		while t < 2.0:
			var pz := p.z
			var sp := v.length()
			var a := v * (-KD * sp)
			a.y -= G
			if wl > 1.0:
				a += w.cross(v) * (KM * sp / (wr + 0.981 * sp / R))
			v += a * D
			p += v * D
			t += D
			if pz * p.z <= 0.0:
				clear = p.y - CORD_Y
			if p.y <= TOP and v.y < 0.0:
				break
		var ex := tx - p.x
		var ez := tz - p.z
		if i == 8 or (absf(ex) < 0.001 and absf(ez) < 0.001 and absf(T - t) < 0.006):
			break
		aim += Vector3(ex / t, (T - t) * G * 0.5, ez / t)
	return Vector4(aim.x, aim.y, aim.z, clear)


## 打不过网就把弧线抬高一点再试
static func plan_shot(from: Vector3, tx: float, tz: float, T: float, w: Vector3, margin: float) -> Vector4:
	var s := Vector4.ZERO
	for k in 16:
		s = solve(from, tx, tz, T, w)
		if s.w >= margin:
			break
		T *= 1.07
	return s


## 发球：先落自己半台、再过网。side = +1 玩家，-1 图图。返回 [速度, 旋转]
static func plan_serve(from: Vector3, side: float, tx: float, tz: float, spin: float) -> Array[Vector3]:
	var w := Vector3(-side * spin, 0, 0)
	var best := Vector3.ZERO
	var best_cost := INF
	var b := Ball.new()
	var far := maxf(1.0, from.z * side / 1.6)         # 站得远，球就飞久一点
	for T0: float in [0.3, 0.27, 0.24, 0.21, 0.18]:
		var T := T0 * far
		for z1: float in [0.4, 0.55, 0.7, 0.85]:
			var f := (from.z * side - z1) / (from.z * side - tz * side)
			var s := solve(from, from.x + (tx - from.x) * f, z1 * side, T, w)
			var v := Vector3(s.x, s.y, s.z)
			b.p = from
			b.v = v
			b.w = w
			var n := 0
			var clear := -1.0
			for i in 900:
				var pz := b.p.z
				var ev := step(b, DT)
				if ev == EV_TABLE:
					n += 1
				elif ev:
					n = 9
				if pz * b.p.z <= 0.0:
					clear = b.p.y - CORD_Y
				if n >= 2:
					break
			if n != 2 or clear < 0.03 or b.p.z * side > -0.25:
				continue
			var cost := absf(b.p.z - tz) + absf(b.p.x - tx) * 0.5 + maxf(0.0, clear - 0.12)
			if cost < best_cost:
				best_cost = cost
				best = v
			if cost < 0.06:                          # 已经够准，不用再试
				return [best, w]
	if best_cost == INF:                             # 怎么都不合适：抬高一点直接吊过去
		var s := plan_shot(from, tx, tz, 0.6, w, 0.05)
		best = Vector3(s.x, s.y, s.z)
	return [best, w]


# ---------- 一局比赛 ----------

var lv: Dictionary
var level := 1
var target := 7
var rng := RandomNumberGenerator.new()

var phase := Phase.IDLE
var t := 0.0
var score: Array[int] = [0, 0]                       # [玩家, 图图]
var who := 0                                         # 这一球谁发
var last := 0                                        # 最后一个碰球的人
var tossed := false
var rally := 0
var best := 0
var slow := 1.0                                      # 扣杀时的慢动作
var ball := Ball.new()

var pad := Vector3(0.15, 0.95, 1.8)                  # 玩家球拍
var pad_v := Vector3.ZERO
var hand_v := Vector2.ZERO                           # 玩家自己的手速 (x, z)
var help := 0                                        # 自动对准：0 关，3 全自动，玩家只管挥
var pad_aim := Vector2(0.15, 1.8)                    # 玩家想让球拍去的 (x, z)
var pad_y := 0.95
var peak := 0.0                                      # 最近往前挥得多快

var ai_x := -0.2
var ai_v := 0.0
var ai_plan: Plan
var ai_wait := 0.0
var swing_t := -9.0                                  # 图图上次挥拍的时间和位置
var swing_p := Vector3.ZERO
var bonk_t := -9.0                                   # 图图上次被球砸到的时间

var _wait := 0.0
var _acc := 0.0
var _bounced := false
var _need_own := false                               # 发球：还没落过自己半台
var _was_serve := false
var _armed := false
var _over := false
var _power := 0.0
var _pad_old := Vector3.ZERO
var _hand := Vector2(0.15, 1.8)
var _shift := Vector2.ZERO                           # 自动对准把球拍挪了多少
var _grip := 0.0
var _prev_pz := NAN
var _path_p := PackedVector3Array()                  # 预测的轨迹：位置、时间、已经落台几次
var _path_t := PackedFloat64Array()
var _path_n := PackedInt32Array()


func _init(p_level := 1, p_target := 7, p_seed := -1) -> void:
	level = clampi(p_level, 0, 2)
	lv = LEVELS[level]
	target = p_target
	if p_seed >= 0:
		rng.seed = p_seed
	ball.p = Vector3(0, 1.06, 1.5)


## 每人发两个；打平以后轮流
func server() -> int:
	var n := score[0] + score[1]
	return n % 2 if mini(score[0], score[1]) >= target - 1 else (n >> 1) % 2


func start() -> void:
	_next()


func aim(x: float, z: float) -> void:
	pad_aim = Vector2(clampf(x, -1.15, 1.15), clampf(z, REACH.x, REACH.y))


func serve() -> void:
	if phase == Phase.SERVE and who == 0 and not tossed:
		tossed = true
		ball.v.y = 1.35
		happened.emit(&"toss", {})


## 暂停回来：球已经飞起来的话这一分重打，免得一回来就漏球
func redo() -> void:
	if phase == Phase.RALLY or (phase == Phase.SERVE and tossed):
		_was_serve = false
		_next()


func update(real: float) -> void:
	real = clampf(real, 0.0005, 0.05)
	_move_pad(real)
	if phase == Phase.IDLE:
		_move_ai(real)
		t += real
		return
	var dt: float = real * lv.speed * slow
	if phase == Phase.SERVE and not tossed:
		if who == 1:
			_wait -= dt
			if _wait <= 0.0:
				tossed = true
				ball.v.y = 1.5
		else:                                        # 往前一挥就发球
			if hand_v.y > -0.4:
				_armed = true
			if _armed and peak > 1.7:
				serve()
	if phase == Phase.RALLY and last == 0 and ai_plan == null and ai_wait > 0.0:
		ai_wait -= dt
		if ai_wait <= 0.0:
			_plan_ai()
	_move_ai(dt)
	_acc += dt
	var n := floori(_acc / DT)
	_acc -= n * DT
	for i in n:
		_sub(DT, float(i + 1) / n)
	if phase == Phase.DEAD:
		_wait -= dt
		if _wait <= 0.0:
			if _over:
				phase = Phase.OVER
				happened.emit(&"over", { win = score[0] > score[1], score = score.duplicate(), best = best, level = level })
			else:
				_next()


func _next() -> void:
	rally = 0
	_path_p.clear()
	_path_t.clear()
	_path_n.clear()
	ai_plan = null
	_bounced = false
	tossed = false
	slow = 1.0
	who = server()
	phase = Phase.SERVE
	_wait = 0.85 if who else 0.0
	peak = 0.0
	_armed = false
	_hold_ball()
	happened.emit(&"ready", { who = who })


func _hold_ball() -> void:
	ball.v = Vector3.ZERO
	ball.w = Vector3.ZERO
	ball.p = Vector3(ai_x + 0.24, H + 0.34, -1.55) if who else Vector3(pad.x, H + 0.3, pad.z - 0.03)


## 用同一套物理把球往后推 2.2 秒
func _predict() -> void:
	_path_p.clear()
	_path_t.clear()
	_path_n.clear()
	var b := Ball.new()
	b.p = ball.p
	b.v = ball.v
	b.w = ball.w
	var n := 0
	for i in 1056:
		var ev := step(b, DT)
		if ev & EV_TABLE:
			n += 1
		if i % 4 == 0:
			_path_p.append(b.p)
			_path_t.append(t + i * DT)
			_path_n.append(n)
		if ev & (EV_FLOOR | EV_WALL):
			break


func _hit_by(p_who: int, v: Vector3, w: Vector3, info: Dictionary) -> void:
	ball.v = v
	ball.w = w
	last = p_who
	_bounced = false
	_need_own = info.has("serve")
	phase = Phase.RALLY
	if not _need_own or p_who == 0:
		rally += 1
	best = maxi(best, rally)
	info.merge({ who = p_who, p = ball.p, speed = v.length(), smash = false })
	happened.emit(&"hit", info)
	_predict()
	if p_who == 0:
		ai_plan = null
		ai_wait = lv.react * rng.randf_range(0.8, 1.2)


# ---------- 玩家的球拍 ----------

func _move_pad(dt: float) -> void:
	var old := pad
	var k := 1.0 - exp(-dt * 26.0)
	var m := 11.0 * dt
	var to := pad_aim
	if phase == Phase.SERVE and who == 0:
		to.y = maxf(1.42, to.y)
	var hand := _hand                                                        # 玩家自己的手，力度和方向只看它，不算自动对准挪的
	_hand += ((to - _hand) * k).clampf(-m, m)
	var land := _landing()
	pad_y = H + 0.17
	if land >= 0:
		_follow(to, land)
	_grip = move_toward(_grip, 1.0 if land >= 0 else 0.0, dt * 5.0)          # 慢慢靠过去，打完再慢慢还给手
	to += _shift * smoothstep(0.0, 1.0, _grip)
	pad.x += clampf((to.x - pad.x) * k, -m, m)
	pad.z += clampf((to.y - pad.z) * k, -m, m)
	pad.y += (pad_y - pad.y) * k
	var f := minf(1.0, dt * 30.0)
	pad_v.x += ((pad.x - old.x) / dt - pad_v.x) * f
	pad_v.z += ((pad.z - old.z) / dt - pad_v.z) * f
	hand_v += ((_hand - hand) / dt - hand_v) * f
	peak = maxf(peak * exp(-dt * (4.0 if help else 9.0)), -hand_v.y)         # 有辅助时，推早了的那一下多留一会儿
	_pad_old = old


## 球过来时，它落在玩家这半台是轨迹里的第几个点；不会落进来就是 -1
func _landing() -> int:
	if last != 1 or phase != Phase.RALLY:
		return -1
	var need := 2 if _was_serve else 1
	for i in _path_p.size():
		if _path_n[i] >= need:
			return i if _path_p[i].z > 0.0 else -1
	return -1


## 高度自动跟着球走；左右和前后按 help 的档位帮忙
func _follow(to: Vector2, land: int) -> void:
	var own := land
	var end := land                                                          # 落台以后，到落第二次或者掉太低之前都能打
	while end + 1 < _path_p.size() and _path_n[end + 1] == _path_n[land] and _path_p[end + 1].y > H - 0.35:
		end += 1
	while own < end and _path_p[own].z < pad.z - 0.06:
		own += 1
	pad_y = clampf(_path_p[own].y, H - (0.05 if pad.z < 1.45 else 0.4), H + 0.62)      # 退到台子后面可以救低球
	var d := _path_p[own].x - to.x
	if help == 0:
		_shift = Vector2(clampf(d, -lv.assist, lv.assist) if absf(d) < 0.3 else 0.0, 0)
		return
	var off := 0.0 if help == 3 else clampf(d * 0.3, -0.06, 0.06)            # 留一点偏差，还能靠拍子的左右控制方向
	_shift.x = clampf(d - off, -HELP[help], HELP[help])
	var back := _path_p[land].z + 0.2                                        # 别站在落点前面；落台以后玩家在挥拍，才放它冲出去
	_shift.y = clampf(to.y, 0.0 if _bounced and peak > 1.0 else back, maxf(back, _path_p[end].z - 0.05)) - to.y


func _player_hit(px: float, d: float) -> void:
	var b := ball
	var pull := hand_v.y > 1.1 and peak < 1.0
	var q := 1.0 - exp(-peak / 3.6)
	var wild := clampf((peak - 8.0) / 5.0, 0.0, 0.5) * (1.0 - minf(help, 2) * 0.5)
	var high := b.p.y > H + 0.27
	var edge := maxf(0.0, d / 0.16 - 0.75) * 4.0                             # 打在拍子边上就不准
	var tx := (_hand.x * 0.5 if help == 3 else (b.p.x - px) * 2.4 + b.p.x * 0.2) + hand_v.x * 0.2 + (rng.randf() - 0.5) * 0.25 * edge      # 全自动时，手在哪边球就往哪边去
	if absf(tx) > 0.55:
		tx = signf(tx) * minf(0.95, 0.55 + (absf(tx) - 0.55) * 0.4)
	var tz := -0.38                                                          # 往回带：搓短球，下旋
	var T := 0.6
	var top := -70.0
	if not pull:
		tz = -lerpf(0.62, 1.12, q) - wild * rng.randf()
		T = lerpf(0.6, 0.25 if high else 0.33, q)
		top = 35.0 + 190.0 * q
	var w := Vector3(-top, clampf(-hand_v.x * 34.0, -130.0, 130.0), 0)
	T *= maxf(1.0, b.p.z / 1.7)                                              # 站得远，球就飞久一点
	var margin := 0.035 - 0.05 * edge * rng.randf()
	var s := plan_shot(b.p, tx, tz, T, w, margin)
	for i in 14:                                                             # 救低球：弧线要绕过台边，不能从台面底下穿上来
		var te := (b.p.z - L / 2) / -s.z
		if te <= 0.0 or b.p.y + s.y * te - 0.5 * G * te * te > TOP + 0.03:
			break
		T *= 1.1
		s = plan_shot(b.p, tx, tz, T, w, margin)
	_power = q
	_hit_by(0, Vector3(s.x, s.y, s.z), w, { power = q, smash = q > 0.62 and high, pull = pull })


# ---------- 图图 ----------

func _plan_ai() -> void:
	var need := 2 if _was_serve else 1
	var n0 := -1
	var c := -1
	var reach := -1
	for i in _path_p.size():
		var n := _path_n[i]
		if n < need:
			continue
		if n0 < 0:
			n0 = n
		if n != n0:
			break
		var p := _path_p[i]
		if p.z >= 0.0:
			continue
		if p.z <= -1.55 and p.y > H - 0.06 and p.y < H + 0.75:
			c = i
			break
		if p.z < -0.5 and (reach < 0 or p.y > _path_p[reach].y):             # 短球：伸手去够最高点
			reach = i
	if c < 0:
		c = reach
	if c < 0:
		ai_plan = null
		return
	ai_plan = Plan.new()
	ai_plan.p = _path_p[c]
	ai_plan.t = _path_t[c]
	ai_plan.power = _power
	ai_plan.smash = ai_plan.p.y > H + 0.24 and rng.randf() < lv.smash
	if ai_plan.smash:
		happened.emit(&"windup", {})


func _move_ai(dt: float) -> void:
	var want := -0.2
	if phase == Phase.RALLY and last == 0 and ai_plan:
		want = clampf(ai_x, ai_plan.p.x - 0.4, ai_plan.p.x - 0.1)
	elif phase == Phase.DEAD or phase == Phase.OVER:
		want = ai_x
	want = clampf(want, -1.25, 0.95)
	var m: float = lv.move * (1.0 if last == 0 else 0.75)
	ai_v += clampf(clampf((want - ai_x) * 9.0, -m, m) - ai_v, -dt * 16.0, dt * 16.0)
	ai_x += ai_v * dt


func _ai_hit(c: Plan) -> void:
	# 跑得远、球又重，就容易失误
	var stress := clampf((absf(c.p.x - 0.28 - ai_x) - 0.1) / 0.25, 0.0, 1.0) * 0.6 + clampf((c.power - 0.35) / 0.65, 0.0, 1.0) * 0.6
	var ramp := maxf(0.78, 1.0 - rally * 0.012)
	var open := -1.0 if pad.x > 0.0 else 1.0
	var sg: float = lv.err * (1.0 + stress * 1.5)
	var tx := open * rng.randf_range(0.3, 0.58) if rng.randf() < lv.place else rng.randf_range(-0.42, 0.42)
	var tz := rng.randf_range(0.75, 1.17)
	var T: float = lv.T * ramp * rng.randf_range(0.92, 1.12)
	var top := rng.randf_range(40.0, 130.0)
	if c.smash:
		T = 0.3
		tz = 1.05
		top = 150.0
	if c.p.z > -1.2:
		T = maxf(T, 0.55)
		top = 10.0
		tz = rng.randf_range(0.6, 1.0)
	tx += _noise() * sg
	tz += _noise() * sg * 1.3
	var into_net := false
	var side: float = lv.side
	if rng.randf() < lv.miss * (1.0 + stress * 2.6) + maxi(0, rally - 16) * 0.006:       # 失误也是真的打歪：出底线、出边线、下网
		var k := rng.randf()
		if k < 0.45:
			tz = rng.randf_range(1.5, 1.75)
		elif k < 0.7:
			tx = signf(tx) * rng.randf_range(0.86, 1.01)
		else:
			into_net = true
			T = 0.34
			tz = 0.7
			top = 160.0
	var w := Vector3(top, side * rng.randf_range(-1.0, 1.0), 0)
	var s := solve(ball.p, tx, tz, T, w) if into_net else plan_shot(ball.p, tx, tz, T, w, 0.055)
	if into_net:
		s.y -= 0.9
	swing_t = t
	swing_p = c.p
	_hit_by(1, Vector3(s.x, s.y, s.z), w, { power = 1.0 if c.smash else 0.4, smash = c.smash })


func _noise() -> float:                                                      # 近似正态
	return (rng.randf() + rng.randf() + rng.randf() - 1.5) / 0.87


# ---------- 规则 ----------

func _point(p_who: int, why: StringName) -> void:
	if phase != Phase.RALLY:
		return
	score[p_who] += 1
	phase = Phase.DEAD
	_wait = 1.5
	ai_plan = null
	_was_serve = false
	_over = maxi(score[0], score[1]) >= target and absi(score[0] - score[1]) >= 2
	happened.emit(&"point", { who = p_who, why = why, rally = rally, over = _over })


func _event(what: StringName, hit: float) -> void:
	happened.emit(what, { p = ball.p, hit = hit })
	if phase != Phase.RALLY:
		return
	match what:
		&"table":
			var side := 0 if ball.p.z > 0.0 else 1
			if _need_own:
				_need_own = false
				if side != last:
					_point(1 - last, &"fault")
			elif side == last:
				_point(1 - last, &"short")
			elif not _bounced:
				_bounced = true
			else:
				_point(last, &"double")
		&"floor", &"wall", &"bonk":
			_point(last if _bounced else 1 - last, &"ace" if _bounced else &"out")


func _sub(dt: float, f: float) -> void:
	var b := ball
	t += dt
	if phase == Phase.SERVE:
		if not tossed:
			_hold_ball()
			return
		b.v.y -= G * dt
		b.p.y += b.v.y * dt
		if who == 0:
			b.p.x = pad.x
			b.p.z = pad.z - 0.03
		else:
			b.p.x = ai_x + 0.24
		if b.v.y < 0.0 and b.p.y <= H + (0.34 if who else 0.3):
			var s: Array[Vector3]
			if who == 0:
				var q := 1.0 - exp(-peak / 3.0)
				s = plan_serve(b.p, 1.0, clampf(b.p.x * -0.2 + hand_v.x * 0.22, -0.55, 0.55), -lerpf(0.7, 1.12, q), 20.0 + 60.0 * q)
			else:
				s = plan_serve(b.p, -1.0, rng.randf_range(-0.5, 0.5), rng.randf_range(0.75, 1.1), rng.randf_range(20.0, 70.0))
				swing_t = t
				swing_p = b.p
			_was_serve = true
			_power = 0.0
			_hit_by(who, s[0], s[1], { serve = true, power = 0.3 })
		return
	var oz := b.p.z
	var ev := step(b, dt)
	if ev:
		var hit := b.hit
		if ev & EV_TABLE:
			_event(&"table", hit)
		if ev & EV_NET:
			_event(&"net", hit)
		if ev & EV_CORD:
			_event(&"cord", hit)
		if ev & EV_FLOOR:
			_event(&"floor", hit)
		if ev & EV_WALL:
			_event(&"wall", hit)
	if phase == Phase.RALLY:
		if last == 1 and _bounced and not _need_own:                         # 扫掠判定：球和球拍这一步里有没有交错
			var pz := lerpf(_pad_old.z, pad.z, f)
			var px := lerpf(_pad_old.x, pad.x, f)
			var r0 := oz - (pz if is_nan(_prev_pz) else _prev_pz)
			var r1 := b.p.z - pz
			var d := Vector2(b.p.x - px, (b.p.y - pad.y) * 0.8).length()
			_prev_pz = pz
			if d < 0.165 and ((r0 < 0.0 and r1 >= -0.01) or absf(r1) < 0.03):
				_was_serve = false
				_player_hit(px, d)
		else:
			_prev_pz = NAN
		if last == 0 and _bounced and ai_plan and t >= ai_plan.t - 1e-6:
			var c := ai_plan
			var dx := c.p.x - ai_x
			ai_plan = null
			_was_serve = false
			if dx > -0.15 and dx < 0.5 and not (c.p.z > -0.9 and rng.randf() < 0.3):
				_ai_hit(c)
			else:
				swing_t = t
				swing_p = c.p
				happened.emit(&"whiff", {})
	if b.v.z < 0.0 and oz > BODY_Z and b.p.z <= BODY_Z and absf(b.p.x - ai_x) < 0.2 and b.p.y < 1.5:      # 打到图图身上
		var h := -b.v.z
		b.v = Vector3(b.v.x + (b.p.x - ai_x) * 4.0, absf(b.v.y) * 0.3 + 0.8, b.v.z * -0.28)
		b.w = Vector3.ZERO
		bonk_t = t
		_event(&"bonk", h)
