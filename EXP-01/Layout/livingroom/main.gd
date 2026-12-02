extends Node3D

## 客廳阻塞測試（B 案）
## 目的：用 3D 決定「誰站在哪裡、朝向誰、離多遠」，輸出 color 與 depth，
##      再交給 ComfyUI 比較「3D 阻塞 + 2D 上色」是否比純 2D 生成可控。
## 執行：
##   Godot_v4.6.3-stable_win64_console.exe --path <此資料夾> \
##     --write-movie out/color/frame.png --fixed-fps 24
##   PROBE_MODE=depth 輸出灰階深度圖

const TOTAL_FRAMES := 2

var mode := "color"
var frame := 0


func _ready() -> void:
	mode = OS.get_environment("PROBE_MODE")
	if mode == "":
		mode = "color"

	_build_room()
	_build_people()

	var cam := Camera3D.new()
	cam.fov = 45.0
	cam.near = 0.05
	cam.far = 40.0
	add_child(cam)
	cam.position = Vector3(0.95, 1.32, 1.65)
	cam.look_at(Vector3(-0.55, 0.80, -1.05))
	cam.current = true

	if mode == "depth":
		_apply_depth_material(self)


func _process(_delta: float) -> void:
	frame += 1
	if frame == 3:
		await RenderingServer.frame_post_draw
		var image := get_viewport().get_texture().get_image()
		var path := OS.get_environment("OUT_PATH")
		if path == "":
			path = "res://out/frame.png"
		DirAccess.make_dir_recursive_absolute(path.get_base_dir())
		image.save_png(path)
		get_tree().quit()


func _build_room() -> void:
	# 地板與地毯
	_box(Vector3(4.2, 0.1, 4.4), Vector3(0, -0.05, 0), Color(0.30, 0.21, 0.15))
	_box(Vector3(2.6, 0.02, 1.6), Vector3(-0.6, 0.01, -0.4), Color(0.32, 0.10, 0.12))
	# 後牆與左牆
	_box(Vector3(4.2, 2.6, 0.1), Vector3(0, 1.3, -2.2), Color(0.42, 0.40, 0.38))
	_box(Vector3(0.1, 2.6, 4.4), Vector3(-2.1, 1.3, 0), Color(0.36, 0.35, 0.35))
	# 窗（左牆上的冷光面）
	_box(Vector3(0.02, 1.1, 1.4), Vector3(-2.04, 1.6, -0.6), Color(0.14, 0.20, 0.36))

	# 沙發：座墊、背靠、扶手
	_box(Vector3(2.1, 0.42, 0.85), Vector3(-0.95, 0.24, -1.45), Color(0.62, 0.56, 0.46))
	_box(Vector3(2.1, 0.62, 0.18), Vector3(-0.95, 0.75, -1.83), Color(0.60, 0.54, 0.44))
	_box(Vector3(0.18, 0.55, 0.85), Vector3(-1.96, 0.42, -1.45), Color(0.60, 0.54, 0.44))
	_box(Vector3(0.18, 0.55, 0.85), Vector3(0.06, 0.42, -1.45), Color(0.60, 0.54, 0.44))

	# 茶几
	_box(Vector3(1.7, 0.08, 0.85), Vector3(0.15, 0.42, -0.35), Color(0.26, 0.16, 0.10))
	_box(Vector3(0.08, 0.42, 0.08), Vector3(-0.65, 0.21, -0.72), Color(0.20, 0.12, 0.08))
	_box(Vector3(0.08, 0.42, 0.08), Vector3(0.95, 0.21, -0.72), Color(0.20, 0.12, 0.08))

	# 電視櫃與電視
	_box(Vector3(2.2, 0.5, 0.45), Vector3(0.4, 0.25, -1.95), Color(0.22, 0.14, 0.10))
	_box(Vector3(1.35, 0.78, 0.05), Vector3(0.4, 1.05, -2.10), Color(0.05, 0.05, 0.06))

	# 立燈（暖光來源）
	_box(Vector3(0.05, 1.5, 0.05), Vector3(-0.25, 0.75, -1.85), Color(0.30, 0.24, 0.18))
	_box(Vector3(0.42, 0.36, 0.42), Vector3(-0.25, 1.65, -1.85), Color(1.0, 0.86, 0.62))


func _build_people() -> void:
	# 父親：坐在沙發上（面朝鏡頭、略偏右）
	_mannequin(Vector3(-1.05, 0.0, -1.30), 0.92, Color(0.16, 0.20, 0.42), true, 0.35)
	# 主角：站在沙發旁（背對鏡頭，面朝父親）
	_mannequin(Vector3(-0.30, 0.0, -0.95), 1.00, Color(0.12, 0.12, 0.14), false, -2.60)


func _mannequin(base: Vector3, scale_y: float, color: Color, seated: bool, face_dir: float) -> void:
	var hip_y := 0.52 if seated else 0.92
	# 軀幹
	var torso := MeshInstance3D.new()
	var capsule := CapsuleMesh.new()
	capsule.radius = 0.20
	capsule.height = 0.62 * scale_y
	torso.mesh = capsule
	torso.position = base + Vector3(0, hip_y + 0.22, 0)
	_apply_color(torso, color)
	add_child(torso)

	# 頭
	var head := MeshInstance3D.new()
	var sphere := SphereMesh.new()
	sphere.radius = 0.115
	sphere.height = 0.24
	head.mesh = sphere
	head.position = base + Vector3(0, hip_y + 0.62, 0)
	_apply_color(head, Color(0.72, 0.62, 0.54))
	add_child(head)

	# 方向提示：臉朝向的小方塊
	var nose := MeshInstance3D.new()
	var nose_mesh := BoxMesh.new()
	nose_mesh.size = Vector3(0.06, 0.06, 0.12)
	nose.mesh = nose_mesh
	nose.position = base + Vector3(sin(face_dir) * 0.12, hip_y + 0.60, cos(face_dir) * 0.12)
	_apply_color(nose, Color(0.85, 0.72, 0.60))
	add_child(nose)

	# 腿
	var leg_len := 0.45 if seated else 0.92
	for side in [-1, 1]:
		var leg := MeshInstance3D.new()
		var leg_mesh := BoxMesh.new()
		leg_mesh.size = Vector3(0.14, leg_len, 0.14)
		leg.mesh = leg_mesh
		leg.position = base + Vector3(side * 0.11, leg_len / 2.0, 0.0 if seated else 0.0)
		_apply_color(leg, color.darkened(0.15))
		add_child(leg)


func _apply_color(mi: MeshInstance3D, color: Color) -> void:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = mat


func _box(size: Vector3, pos: Vector3, color: Color) -> void:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mi.mesh = mesh
	mi.position = pos
	_apply_color(mi, color)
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
