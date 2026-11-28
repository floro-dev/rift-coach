# Version 2 des Videos (nach Feedback): echte Champions und Karte, scharfer Import-Knopf,
# Gold-Plakette statt Münze, Schluss mit "Link in bio". Läuft auf der Datei aus setup/scenes_1_2/scenes_3_7.
import bpy, os
exec(open(os.path.join(os.environ.get("RIFT_COACH_ROOT") or os.path.dirname(os.path.dirname(bpy.data.filepath)), "video", "helpers.py"), encoding="utf8").read())
sc = bpy.context.scene
cam = bpy.data.objects["Cam"]
O = bpy.data.objects
ASSETS = os.path.join(ROOT, "video", "assets")


def remove(names):
    for n in names:
        ob = O.get(n)
        if ob:
            for ch in list(ob.children_recursive):
                bpy.data.objects.remove(ch, do_unlink=True)
            bpy.data.objects.remove(ob, do_unlink=True)


def asset_mat(file, strength=1.0):
    name = "MA_" + file + f"_{strength}"
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(os.path.join(ASSETS, file), check_existing=True)
    tex.interpolation = "Cubic"
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = strength
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(tex.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def asset_plane(name, file, width, col, strength=1.0, aspect=None):
    img = bpy.data.images.load(os.path.join(ASSETS, file), check_existing=True)
    h = width * (aspect or img.size[1] / img.size[0])
    bpy.ops.mesh.primitive_plane_add(size=1)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (width, h, 1)
    bpy.ops.object.transform_apply(scale=True)
    ob.rotation_euler = (math.radians(90), 0, 0)
    ob.data.materials.append(asset_mat(file, strength))
    link(ob, col)
    return ob, h


def frame_plane(name, w, h, color, strength, col, pad=0.03):
    bpy.ops.mesh.primitive_plane_add(size=1)
    g = bpy.context.active_object
    g.name = name
    g.scale = (w + pad * 2, h + pad * 2, 1)
    bpy.ops.object.transform_apply(scale=True)
    g.data.materials.append(mat_emission(f"M_frame_{name}", color, strength))
    link(g, col)
    return g


def champ_card(name, file, width, col, strength=1.0, frame_color=None, frame_strength=2.5):
    card, h = asset_plane(name, file, width, col, strength)
    if frame_color:
        f = frame_plane(name + "_Frame", width, h, frame_color, frame_strength, col, pad=0.025)
        f.parent = card
        f.location = (0, 0, -0.004)
    return card, h


def softboxes(col, target, energy=8.0):
    """Unsichtbare Leuchtflächen: Metall spiegelt sie (Studio-Look), die Kamera sieht sie nicht."""
    for i, (off, rot, sz) in enumerate((
        ((-2.6, -2.2, 1.6), (70, 0, -50), (2.4, 1.2)),
        ((2.4, -2.6, 0.6), (80, 0, 45), (1.6, 2.6)),
        ((0.0, -1.8, 3.0), (30, 0, 0), (3.0, 0.8)),
    )):
        bpy.ops.mesh.primitive_plane_add(size=1)
        p = bpy.context.active_object
        p.name = f"{col.name}_Softbox{i}"
        p.scale = (*sz, 1)
        p.location = target + Vector(off)
        p.rotation_euler = tuple(math.radians(v) for v in rot)
        p.data.materials.append(mat_emission("M_softbox", (1.0, 0.97, 0.92), energy))
        p.visible_camera = False
        p.visible_shadow = False
        link(p, col)


# ================= Szene 1: Champ-Select-Reihe, Titel im Ring =================
s1 = bpy.data.collections["S1_Title"]
o1 = scene_origin(0)
grp = O["S1_TitleGroup"]
for t, z in ((O["S1_Champ"], 0.5), (O["S1_Select"], -0.5)):
    t.data.size = 0.98
    t.location = (0, 0, z)
grp.animation_data_clear()
grp.location = o1 + Vector((0, 0, 0.35))
key(grp, 1, scale=(2.0, 2.0, 2.0), rotation_euler=(0, 0, math.radians(-4)))
key(grp, 6, scale=(0.94, 0.94, 0.94), rotation_euler=(0, 0, math.radians(1)))
key(grp, 11, scale=(1.0, 1.0, 1.0), rotation_euler=(0, 0, 0))
key(grp, sec(2.0), scale=(1.05, 1.05, 1.05))
label = text("S1_Label", "League of Legends", size=0.27, font=FONT_TEXT, col=s1, color=GOLD, emission=1.4)
key(label, 1, location=o1 + Vector((0, -0.1, 2.55)), scale=(0, 0, 0))
key(label, 6, location=o1 + Vector((0, -0.1, 2.55)), scale=(0, 0, 0))
key(label, 14, location=o1 + Vector((0, -0.1, 2.45)), scale=(1, 1, 1))
# Reihe aus fünf Ladebildschirm-Karten wie in der echten Champ Select, gedimmt und unscharf dahinter
row = ["Garen", "Vi", "Ahri", "Jinx", "Lux"]
for i, champ in enumerate(row):
    c, h = champ_card(f"S1_Bg{i}", f"{champ}.jpg", 1.05, s1, strength=0.42)
    x = (i - 2) * 1.12
    d = abs(i - 2) * 2
    key(c, 1, location=o1 + Vector((x * 1.6, 3.0, 0.3 - 0.4)), scale=(0.9, 0.9, 0.9))
    key(c, 4 + d, location=o1 + Vector((x * 1.6, 3.0, -0.1)), scale=(0.9, 0.9, 0.9))
    key(c, 16 + d, location=o1 + Vector((x, 3.0, 0.35)), scale=(1, 1, 1))
    key(c, sec(2.0), location=o1 + Vector((x * 1.03, 3.0, 0.4)))

# ================= Szene 2: echte Champions =================
remove([f"S2_Tile{i}" for i in range(5)])
s2 = bpy.data.collections["S2_Tiles"]
o2 = scene_origin(1)
LAYOUT = [("Ahri", 0.0, 0.25, ROSE, True), ("Zed", -1.0, 1.75, None, False), ("Darius", 1.0, 1.75, None, False),
          ("LeeSin", -1.0, -1.25, None, False), ("Caitlyn", 1.0, -1.25, None, False)]
RED = (1.0, 0.36, 0.36)
for i, (champ, x, z, fc, mine) in enumerate(LAYOUT):
    w = 0.95 if mine else 0.78
    c, h = champ_card(f"S2_Card{i}", f"{champ}.jpg", w, s2, strength=1.0, frame_color=ROSE if mine else RED, frame_strength=3.2 if mine else 1.6)
    if not mine:
        bpy.ops.mesh.primitive_cylinder_add(radius=0.17, depth=0.05, vertices=48)
        b = bpy.context.active_object
        b.name = f"S2_QBadge{i}"
        b.data.materials.append(mat_emission("M_qbadge", (0.08, 0.07, 0.09), 1.0))
        link(b, s2)
        b.parent = c
        b.location = (w / 2 - 0.08, h / 2 - 0.08, 0.04)
        b.rotation_euler = (math.radians(90), 0, 0)
        q = text(f"S2_QMark{i}", "?", size=0.24, col=s2, color=ROSE, emission=3.0)
        q.parent = c
        q.location = (w / 2 - 0.08, h / 2 - 0.085, 0.07)
        q.rotation_euler = (0, 0, 0)
    start = sec(2.0) + (0 if mine else 6 + (i - 1) * 4)
    key(c, sec(2.0), location=o2 + Vector((x, 0.5, z - 0.4)), rotation_euler=(math.radians(90), 0, math.radians(180)), scale=(0.6, 0.6, 0.6))
    key(c, start, location=o2 + Vector((x, 0.5, z - 0.4)), rotation_euler=(math.radians(90), 0, math.radians(180)), scale=(0.6, 0.6, 0.6))
    key(c, start + 14, location=o2 + Vector((x, 0, z)), rotation_euler=(math.radians(90), 0, math.radians(-10)), scale=(1.06, 1.06, 1.06))
    key(c, start + 22, rotation_euler=(math.radians(90), 0, 0), scale=(1, 1, 1))
    key(c, sec(5.0), location=o2 + Vector((x * 1.04, -0.25 if mine else -0.1, z)), rotation_euler=(math.radians(90), 0, math.radians(4 * x)))

# ================= Szene 4: echte Karte mit Lane-Lasern =================
remove(["S4_Frame", "S4_Top", "S4_Bot", "S4_Mid", "S4_River", "S4_BaseBlue", "S4_BaseRed"])
s4 = bpy.data.collections["S4_Map"]
o4 = scene_origin(3)
board = O["S4_Board"]
W = 3.3
m, _ = asset_plane("S4_MapImg", "map11.png", W, s4, strength=0.85)
m.parent = board
m.location = (0, 0, 0)
m.rotation_euler = (0, 0, 0)
mf = frame_plane("S4_MapFrame", W, W, (0.35, 0.3, 0.38), 1.0, s4, pad=0.02)
mf.parent = board
mf.location = (0, 0, -0.005)
U = lambda u, v: ((u - 0.5) * W, (v - 0.5) * W)  # Bildkoordinaten (0-1, v nach oben) -> Kartenebene


def laser(name, pts, color, strength, depth, t0):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, (u, v) in zip(sp.points, pts):
        x, y = U(u, v)
        p.co = (x, y, 0.03, 1)
    cu.bevel_depth = depth
    cu.bevel_resolution = 4
    cu.bevel_factor_mapping_end = "SPLINE"
    ob = bpy.data.objects.new(name, cu)
    s4.objects.link(ob)
    ob.parent = board
    ob.data.materials.append(mat_emission(f"M_laser_{name}", color, strength))
    cu.bevel_factor_end = 0.0
    cu.keyframe_insert("bevel_factor_end", frame=t0)
    cu.bevel_factor_end = 1.0
    cu.keyframe_insert("bevel_factor_end", frame=t0 + 20)
    return ob


t0 = sec(9.0) + 4
laser("S4_LaserTop", [(0.13, 0.17), (0.075, 0.30), (0.075, 0.85), (0.16, 0.925), (0.80, 0.925), (0.85, 0.88)], ROSE, 4.0, 0.026, t0)
laser("S4_LaserMid", [(0.17, 0.17), (0.83, 0.83)], ROSE, 4.5, 0.03, t0 + 4)
laser("S4_LaserBot", [(0.17, 0.13), (0.30, 0.075), (0.85, 0.075), (0.925, 0.16), (0.925, 0.80), (0.88, 0.85)], ROSE, 4.0, 0.026, t0 + 8)
for n, (u, v), colr in (("S4_BaseBlue", (0.12, 0.12), (0.45, 0.7, 1.0)), ("S4_BaseRed", (0.88, 0.88), RED)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.1)
    s = bpy.context.active_object
    s.name = n
    link(s, s4)
    s.parent = board
    x, y = U(u, v)
    s.location = (x, y, 0.06)
    s.data.materials.append(mat_emission("M_" + n, colr, 5))
board.animation_data_clear()
board.rotation_mode = "XYZ"
a, b = sec(9.0), sec(12.0)
key(board, a, location=o4 + Vector((0, 0.4, 1.25)), rotation_euler=(math.radians(58), 0, math.radians(-6)), scale=(0.9, 0.9, 0.9))
key(board, b, location=o4 + Vector((0, 0.3, 1.3)), rotation_euler=(math.radians(50), 0, math.radians(4)), scale=(0.97, 0.97, 0.97))

# ================= Szene 5: Import-Knopf nativ in 3D, Welle mittig =================
remove(["S5_Button", "S5_Wave"])
s5 = bpy.data.collections["S5_Runes"]
o5 = scene_origin(4)
BTN_LOC = o5 + Vector((0, -0.6, -1.6))
bpy.ops.mesh.primitive_cube_add(size=1)
btn = bpy.context.active_object
btn.name = "S5_Button"
btn.scale = (2.7, 0.2, 0.56)
bpy.ops.object.transform_apply(scale=True)
bv = btn.modifiers.new("Bevel", "BEVEL")
bv.width, bv.segments = 0.27, 12
btn.data.materials.append(mat_pbr("M_button", ROSE, roughness=0.35, emission=ROSE, emission_strength=0.95))
link(btn, s5)
lbl = text("S5_ButtonLabel", "Import runes & spells", size=0.25, font=FONT_TEXT, col=s5, color=(0.1, 0.06, 0.08), emission=1.0)
lbl.parent = btn
lbl.location = (0.12, -0.105, -0.01)
arrow = text("S5_ButtonIcon", "\u2193", size=0.28, font=FONT_TEXT, col=s5, color=(0.1, 0.06, 0.08), emission=1.0)
arrow.parent = btn
arrow.location = (-1.0, -0.105, -0.005)
a, b = sec(12.0), sec(15.0)
press = sec(13.3)
key(btn, a, location=BTN_LOC + Vector((0, 0, -1.0)), rotation_euler=(math.radians(12), 0, 0), scale=(0.6, 0.6, 0.6))
key(btn, a + 14, location=BTN_LOC, rotation_euler=(0, 0, 0), scale=(1, 1, 1))
key(btn, press, location=BTN_LOC, scale=(1, 1, 1))
key(btn, press + 3, location=BTN_LOC + Vector((0, 0.08, 0)), scale=(0.93, 0.93, 0.93))
key(btn, press + 9, location=BTN_LOC, scale=(1.03, 1.03, 1.03))
key(btn, press + 14, scale=(1, 1, 1))
# Welle: abgerundetes Rechteck in Knopfform, wächst mittig und verblasst
bpy.ops.mesh.primitive_cube_add(size=1)
wave = bpy.context.active_object
wave.name = "S5_Wave"
wave.scale = (2.7, 0.01, 0.56)
bpy.ops.object.transform_apply(scale=True)
bw = wave.modifiers.new("Bevel", "BEVEL")
bw.width, bw.segments = 0.27, 12
sol = wave.modifiers.new("Wire", "WIREFRAME")
sol.thickness = 0.025
wm = mat_emission("M_wave2", ROSE, 3.0)
wave.data.materials.append(wm)
link(wave, s5)
em = wm.node_tree.nodes["Emission"].inputs["Strength"]
for f, v in ((press, 0.0), (press + 2, 4.0), (press + 20, 0.0)):
    em.default_value = v
    em.keyframe_insert("default_value", frame=f)
key(wave, press, location=BTN_LOC + Vector((0, 0.05, 0)), scale=(1.0, 1.0, 1.0))
key(wave, press + 20, scale=(1.25, 1.0, 1.9))
badge = O["S5_Badge"]
badge.animation_data_clear()
key(badge, a, location=BTN_LOC + Vector((1.45, -0.3, 0.45)), rotation_euler=(math.radians(90), 0, 0), scale=(0, 0, 0))
key(badge, press + 6, scale=(0, 0, 0), rotation_euler=(math.radians(90), math.radians(-90), 0))
key(badge, press + 16, scale=(0.9, 0.9, 0.9), rotation_euler=(math.radians(90), math.radians(10), 0))
key(badge, press + 22, scale=(0.8, 0.8, 0.8), rotation_euler=(math.radians(90), 0, 0))

# ================= Szene 6: Gold-Plakette statt Münze =================
remove(["S6_Coin"])
s6 = bpy.data.collections["S6_Players"]
o6 = scene_origin(5)
bpy.ops.mesh.primitive_cube_add(size=1)
pl = bpy.context.active_object
pl.name = "S6_Plaque"
pl.scale = (1.3, 0.24, 0.9)
bpy.ops.object.transform_apply(scale=True)
bv = pl.modifiers.new("Bevel", "BEVEL")
bv.width, bv.segments, bv.profile = 0.2, 14, 0.6
pl.data.materials.append(mat_pbr("M_gold2", (1.0, 0.76, 0.33), metallic=1.0, roughness=0.18))
link(pl, s6)
st = text("S6_PlaqueText", "S+", size=0.62, extrude=0.03, col=s6, mat=mat_pbr("M_plaque_text", (0.13, 0.08, 0.02), metallic=0.3, roughness=0.5))
st.parent = pl
st.location = (0, -0.13, -0.04)
st.rotation_euler = (math.radians(90), 0, 0)
a, b = sec(15.0), sec(18.0)
P = o6 + Vector((0, -1.8, 0.4))
key(pl, a, location=P + Vector((0, 0, -1.2)), rotation_euler=(math.radians(25), math.radians(-12), math.radians(-40)), scale=(0, 0, 0))
key(pl, a + 10, location=P + Vector((0, 0, -1.2)), scale=(0, 0, 0))
key(pl, a + 30, location=P, rotation_euler=(math.radians(-6), math.radians(4), math.radians(14)), scale=(0.95, 0.95, 0.95))
key(pl, b, location=P + Vector((0, 0, 0.08)), rotation_euler=(math.radians(4), math.radians(-2), math.radians(-10)), scale=(1.0, 1.0, 1.0))
softboxes(s6, P)

# ================= Szene 7: Free on GitHub + Link in bio =================
s7 = bpy.data.collections["S7_Logo"]
o7 = scene_origin(6)
bio = text("S7_Bio", "Link in bio", size=0.3, font=FONT_TEXT, col=s7, color=INK, emission=1.0)
a = sec(18.0)
key(bio, a, location=o7 + Vector((0, 0, -3.25)), scale=(0, 0, 0))
key(bio, a + 50, location=o7 + Vector((0, 0, -3.25)), scale=(0, 0, 0))
key(bio, a + 64, location=o7 + Vector((0, 0, -2.75)), scale=(1, 1, 1))

bpy.ops.wm.save_mainfile()
result = {"objects": len(bpy.data.objects)}
