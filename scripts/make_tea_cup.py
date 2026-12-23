import os
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)

def make_material(name, rgba, roughness=0.4, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat

mat_tea = make_material("TeaBrown", (0.50, 0.14, 0.07, 1.0), roughness=0.28)
mat_red = make_material("RetroRed", (0.76, 0.18, 0.14, 1.0), roughness=0.35)
mat_cream = make_material("CreamSleeve", (0.97, 0.94, 0.88, 1.0), roughness=0.65)
mat_gold = make_material("WarmGold", (0.92, 0.72, 0.25, 1.0), roughness=0.30)

# 1. 上寬下窄的手搖飲料杯身
bpy.ops.mesh.primitive_cone_add(
    vertices=32,
    radius1=0.34,
    radius2=0.48,
    depth=1.18,
    location=(0, 0, 0.59),
)
cup = bpy.context.active_object
cup.name = "TeaCupBody"
cup.data.materials.append(mat_tea)

# 2. 中段米白色杯套/標籤環
bpy.ops.mesh.primitive_cone_add(
    vertices=32,
    radius1=0.40,
    radius2=0.46,
    depth=0.38,
    location=(0, 0, 0.62),
)
sleeve = bpy.context.active_object
sleeve.name = "TeaCupSleeve"
sleeve.data.materials.append(mat_cream)

# 3. 復古紅色杯蓋外環（凸出一圈，強化杯子輪廓）
bpy.ops.mesh.primitive_cylinder_add(
    vertices=32,
    radius=0.52,
    depth=0.11,
    location=(0, 0, 1.21),
)
lid = bpy.context.active_object
lid.name = "TeaCupLid"
lid.data.materials.append(mat_red)

# 4. 杯蓋上層封膜凸緣
bpy.ops.mesh.primitive_cylinder_add(
    vertices=32,
    radius=0.44,
    depth=0.05,
    location=(0, 0, 1.28),
)
seal = bpy.context.active_object
seal.name = "TeaCupSeal"
seal.data.materials.append(mat_cream)

# 5. 明顯斜插的暖黃粗吸管
bpy.ops.mesh.primitive_cylinder_add(
    vertices=20,
    radius=0.055,
    depth=0.58,
    location=(0.14, 0.0, 1.48),
)
straw = bpy.context.active_object
straw.name = "TeaCupStraw"
straw.rotation_euler = (0.0, 0.22, 0.0)
straw.data.materials.append(mat_gold)

out_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "models"))
os.makedirs(out_dir, exist_ok=True)
out_path = os.path.join(out_dir, "tea_cup.glb")

bpy.ops.export_scene.gltf(
    filepath=out_path,
    export_format="GLB",
    use_selection=False,
)
print(f"EXPORTED: {out_path}")
