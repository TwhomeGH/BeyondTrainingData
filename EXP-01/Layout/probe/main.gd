extends Node3D

## EXP-01 layout probe
## 用途：用 Godot 灰盒定空間與機位，輸出 PNG 序列（color / depth），
##      交給 ComfyUI 做逐幀風格化。
## 執行：
##   Godot_v4.6.3-stable_win64_console.exe --path <此資料夾> \
##     --write-movie out/color/frame.png --fixed-fps 12
##   PROBE_MODE=depth 可輸出深度近似圖（灰階，近白遠黑）

const TOTAL_FRAMES := 24

var cam: Camera3D
var frame := 0
var mode := "color"


func _ready() -> void:
	mode = OS.get_environment("PROBE_MODE")
	if mode == "":
		mode = "color"

	_build_room()

	cam = Camera3D.new()
	cam.fov = 45.0
	cam.near = 0.05
	cam.far = 50.0
	add_child(cam)
	cam.position = Vector3(0.0, 1.35, 2.6)
	cam.look_at(Vector3(0.0, 1.02, -1.8))
	cam.current = true

	if mode == "depth":
		_apply_depth_material(self)


func _process(_delta: float) -> void:
	var t := float(frame) / float(TOTAL_FRAMES - 1)
	cam.position = Vector3(0.0, lerp(1.35, 1.30, t), lerp(2.6, 2.0, t))
	cam.look_at(Vector3(0.0, 1.02, -1.8))
	frame += 1
	if frame >= TOTAL_FRAMES:
		get_tree().quit()


func _build_room() -> void:
	# 地板
	_box(Vector3(4.0, 0.1, 5.0), Vector3(0, -0.05, 0), Color(0.22, 0.15, 0.11))
	# 後牆：門洞在 x 0.9..1.9
	_box(Vector3(2.9, 2.4, 0.1), Vector3(-0.55, 1.2, -2.5), Color(0.32, 0.33, 0.36))
	_box(Vector3(0.1, 2.4, 0.1), Vector3(1.95, 1.2, -2.5), Color(0.32, 0.33, 0.36))
	_box(Vector3(1.0, 0.4, 0.1), Vector3(1.4, 2.2, -2.5), Color(0.32, 0.33, 0.36))

	# 窗外夜景（左牆上的亮面）
	_box(Vector3(0.02, 1.0, 1.6), Vector3(-1.94, 1.45, -1.2), Color(0.10, 0.16, 0.30))
	# 門外暖光
	_box(Vector3(1.0, 2.0, 0.02), Vector3(1.4, 1.0, -2.56), Color(0.95, 0.72, 0.40))

	# 書桌
	_box(Vector3(1.8, 0.06, 0.75), Vector3(0, 0.74, -1.9), Color(0.55, 0.42, 0.28))
	_box(Vector3(0.06, 0.74, 0.06), Vector3(-0.8, 0.37, -1.55), Color(0.35, 0.26, 0.17))
	_box(Vector3(0.06, 0.74, 0.06), Vector3(0.8, 0.37, -1.55), Color(0.35, 0.26, 0.17))

	# 螢幕
	_box(Vector3(0.6, 0.36, 0.04), Vector3(0, 1.05, -2.15), Color(0.06, 0.06, 0.07))
	_box(Vector3(0.56, 0.32, 0.01), Vector3(0, 1.05, -2.12), Color(0.35, 0.62, 0.85))
	# 鍵盤
	_box(Vector3(0.42, 0.02, 0.14), Vector3(0, 0.78, -1.65), Color(0.10, 0.10, 0.11))
	# 桌燈
	_box(Vector3(0.12, 0.12, 0.12), Vector3(-0.72, 0.86, -1.85), Color(1.0, 0.86, 0.55))
	# 椅子（壓低椅背，不遮住螢幕）
	_box(Vector3(0.5, 0.08, 0.5), Vector3(0, 0.42, -1.05), Color(0.12, 0.12, 0.13))
	_box(Vector3(0.5, 0.3, 0.06), Vector3(0, 0.62, -1.28), Color(0.12, 0.12, 0.13))


func _box(size: Vector3, pos: Vector3, color: Color) -> void:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mi.mesh = mesh
	mi.position = pos
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = mat
	add_child(mi)


func _apply_depth_material(node: Node) -> void:
	var shader := Shader.new()
	shader.code = """
shader_type spatial;
render_mode unshaded, cull_disabled;

varying float view_depth;

void vertex() {
	view_depth = -(MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z;
}

void fragment() {
	ALBEDO = vec3(1.0 - clamp(view_depth / 6.0, 0.0, 1.0));
}
"""
	var mat := ShaderMaterial.new()
	mat.shader = shader
	for child in node.get_children():
		if child is MeshInstance3D:
			child.material_override = mat
		_apply_depth_material(child)
