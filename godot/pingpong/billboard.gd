extends MeshInstance3D
## 永远正对镜头、和屏幕像素一一对齐的贴片。镜头参数也在这里。

const Core = preload("core.gd")

const W := 480                                                           # 小画布，1080p 时放大 4 倍
const H := 270
const CAM_Z := 6.2
const CAM_Y := 2.1
const F := H * 0.912 / Core.W * (CAM_Z - Core.L / 2)                     # 离镜头 1 米的地方，1 米有多少像素
const HORIZON := -H * 0.1                                                # 地平线在画面上面：球台靠上，下面留一大块给球拍。镜头不俯仰，靠偏移画面

var size := Vector2i.ONE


func _init() -> void:
	mesh = QuadMesh.new()


func paint(tex: Texture2D) -> MeshInstance3D:
	if not material_override:
		var m := StandardMaterial3D.new()
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
		material_override = m
	(material_override as StandardMaterial3D).albedo_texture = tex
	size = tex.get_size()
	return self


## anchor：贴片的哪个位置对准 at，(0.5, 1) 是底边中点
func put(cam: float, at: Vector3, anchor := Vector2(0.5, 1.0)) -> void:
	var ppm := F / (CAM_Z - at.z)
	var sx := roundf(W / 2.0 + (at.x - cam) * ppm - anchor.x * size.x)
	var sy := roundf(HORIZON - (at.y - CAM_Y) * ppm - anchor.y * size.y)
	position = Vector3(cam + (sx + size.x / 2.0 - W / 2.0) / ppm, CAM_Y - (sy + size.y / 2.0 - HORIZON) / ppm, at.z)
	scale = Vector3(size.x / ppm, size.y / ppm, 1)
