# Hilfsfunktionen für das Werbevideo (in Blender ausgeführt: exec(open(HELPERS).read()))
import bpy, math, os
from mathutils import Vector

# Projektordner: Umgebungsvariable RIFT_COACH_ROOT, sonst der Ordner über der .blend-Datei (video/)
ROOT = os.environ.get("RIFT_COACH_ROOT") or os.path.dirname(os.path.dirname(bpy.data.filepath))
IMG = os.path.join(ROOT, "docs", "images")
FONT_TITLE = r"C:\Windows\Fonts\impact.ttf"
FONT_TEXT = r"C:\Windows\Fonts\segoeuib.ttf"
FPS = 30
SCENE_GAP = 60.0  # Abstand der Szenen auf der X-Achse

ROSE = (1.0, 0.373, 0.561)
GOLD = (0.91, 0.69, 0.29)
INK = (0.957, 0.937, 0.965)
GRAPHITE = (0.078, 0.067, 0.09)
SURFACE = (0.114, 0.102, 0.129)


def srgb(c):
    """sRGB (0-1) -> linear, damit Farben wie in der App aussehen."""
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


def sec(s):
    return int(round(s * FPS)) + 1


def get_font(path):
    for f in bpy.data.fonts:
        if f.filepath == path:
            return f
    return bpy.data.fonts.load(path)


def collection(name):
    col = bpy.data.collections.get(name)
    if not col:
        col = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(col)
    return col


def link(obj, col):
    for c in obj.users_collection:
        c.objects.unlink(obj)
    col.objects.link(obj)
    return obj


def mat_emission(name, color, strength=1.0, alpha=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*srgb(color), 1)
    em.inputs["Strength"].default_value = strength
    if alpha < 1:
        tr = nt.nodes.new("ShaderNodeBsdfTransparent")
        mix = nt.nodes.new("ShaderNodeMixShader")
        mix.inputs[0].default_value = alpha
        nt.links.new(tr.outputs[0], mix.inputs[1])
        nt.links.new(em.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs["Surface"])
    else:
        nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def mat_pbr(name, color, metallic=0.0, roughness=0.4, emission=None, emission_strength=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*srgb(color), 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = roughness
    if emission:
        b.inputs["Emission Color"].default_value = (*srgb(emission), 1)
        b.inputs["Emission Strength"].default_value = emission_strength
    return m


def mat_image(name, image_file, strength=1.0):
    """Screenshot exakt zeigen (Emission, unabhängig vom Licht)."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    img = bpy.data.images.load(os.path.join(IMG, image_file), check_existing=True)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Cubic"
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = strength
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(tex.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m, img


def image_plane(name, image_file, crop=None, width=3.6, col=None):
    """Ebene mit (Ausschnitt eines) Screenshots. crop = (x, y, w, h) in Pixeln, y von oben."""
    m, img = mat_image("M_" + image_file, image_file)
    iw, ih = img.size
    x, y, w, h = crop or (0, 0, iw, ih)
    height = width * h / w
    bpy.ops.mesh.primitive_plane_add(size=1)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (width, height, 1)
    bpy.ops.object.transform_apply(scale=True)
    ob.rotation_euler = (math.radians(90), 0, 0)  # zur Kamera (Blick entlang +Y)
    uv = ob.data.uv_layers.active.data
    u0, u1 = x / iw, (x + w) / iw
    v0, v1 = 1 - (y + h) / ih, 1 - y / ih
    for poly in ob.data.polygons:
        for li in poly.loop_indices:
            vi = ob.data.loops[li].vertex_index
            co = ob.data.vertices[vi].co
            uv[li].uv = (u0 if co.x < 0 else u1, v0 if co.y < 0 else v1)
    ob.data.materials.append(m)
    if col:
        link(ob, col)
    return ob


def card_backing(name, width, height, depth=0.06, radius=0.08, col=None, color=SURFACE):
    """Abgerundete dunkle Platte hinter einem Screenshot (Karten-Look mit Kante)."""
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (width, depth, height)
    bpy.ops.object.transform_apply(scale=True)
    bev = ob.modifiers.new("Bevel", "BEVEL")
    bev.width = radius
    bev.segments = 6
    ob.data.materials.append(mat_pbr("M_backing", color, roughness=0.35))
    if col:
        link(ob, col)
    return ob


def text(name, body, size=1.0, font=FONT_TITLE, color=INK, extrude=0.0, bevel=0.0, align="CENTER", col=None, emission=1.0, mat=None):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    cu.font = get_font(font)
    cu.size = size
    cu.align_x = align
    cu.align_y = "CENTER"
    cu.extrude = extrude
    cu.bevel_depth = bevel
    ob = bpy.data.objects.new(name, cu)
    ob.rotation_euler = (math.radians(90), 0, 0)
    ob.data.materials.append(mat or mat_emission("M_text_" + name, color, emission))
    (col or bpy.context.scene.collection).objects.link(ob)
    return ob


def key(ob, frame, **props):
    """Schlüsselbilder setzen: key(ob, 10, location=(..), scale=(..), rotation_euler=(..))"""
    for p, v in props.items():
        setattr(ob, p, v)
        ob.keyframe_insert(p, frame=frame)


def visible(ob, start, end):
    """Nur zwischen start und end (Frames) sichtbar."""
    for f, hide in ((1, True), (start, False), (end, True)):
        if f == 1 and start <= 1:
            continue
        ob.hide_render = hide
        ob.hide_viewport = False
        ob.keyframe_insert("hide_render", frame=f)


def scene_origin(i):
    return Vector((i * SCENE_GAP, 0, 0))
