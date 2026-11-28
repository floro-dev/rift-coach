# Szenen 3 bis 7 des Werbevideos (in Blender ausführen, nach helpers.py)
import bpy, os
exec(open(os.path.join(os.environ.get("RIFT_COACH_ROOT") or os.path.dirname(os.path.dirname(bpy.data.filepath)), "video", "helpers.py"), encoding="utf8").read())
sc = bpy.context.scene
cam = bpy.data.objects["Cam"]
PX = 3.6 / 1264  # Meter pro Pixel bei voller Fensterbreite 3.6 m


def lights(col, o, key_energy=500, rim_color=ROSE, rim_energy=500):
    k = bpy.data.lights.new(col.name + "_Key", "AREA")
    k.energy, k.size, k.color = key_energy, 5, srgb((1.0, 0.9, 0.93))
    ko = bpy.data.objects.new(col.name + "_Key", k)
    col.objects.link(ko)
    ko.location = o + Vector((-3, -6, 4))
    ko.rotation_euler = (math.radians(55), 0, math.radians(-28))
    r = bpy.data.lights.new(col.name + "_Rim", "AREA")
    r.energy, r.size, r.color = rim_energy, 3, srgb(rim_color)
    ro = bpy.data.objects.new(col.name + "_Rim", r)
    col.objects.link(ro)
    ro.location = o + Vector((3.5, 3, 2.5))
    ro.rotation_euler = (math.radians(-60), 0, math.radians(140))


def glow_frame(name, w, h, col, strength=2.4, pad=0.035):
    """Rosa leuchtender Rand hinter einer Karte."""
    bpy.ops.mesh.primitive_plane_add(size=1)
    g = bpy.context.active_object
    g.name = name
    g.scale = (w + pad * 2, h + pad * 2, 1)
    bpy.ops.object.transform_apply(scale=True)
    g.data.materials.append(mat_emission("M_glowframe", ROSE, strength))
    link(g, col)
    return g


def child(ob, parent, loc=(0, 0, 0), rot=(0, 0, 0)):
    ob.parent = parent
    ob.location = loc
    ob.rotation_euler = rot
    return ob


def crop_center(crop, iw=1264, ih=801):
    x, y, w, h = crop
    return ((x + w / 2) - iw / 2) * PX, (ih / 2 - (y + h / 2)) * PX


# ================= Szene 3: App-Fenster, Pick-Karte fliegt heraus (5-9 s) =================
s3 = collection("S3_App")
o3 = scene_origin(2)
win = image_plane("S3_Window", "picks.png", width=3.6, col=s3)
wh = 3.6 * 801 / 1264
frame = glow_frame("S3_WinGlow", 3.6, wh, s3, strength=0.6, pad=0.02)
SOFT = mat_emission("M_glowframe_soft", (0.35, 0.3, 0.38), 1.0)  # dezenter Rand für große Flächen
frame.data.materials[0] = SOFT
child(frame, win, (0, 0, -0.01))
CARD = (277, 187, 581, 184)
cx, cz = crop_center(CARD)
card = image_plane("S3_Card", "picks.png", crop=CARD, width=CARD[2] * PX, col=s3)
cg = glow_frame("S3_CardGlow", CARD[2] * PX, CARD[3] * PX, s3, strength=3.0, pad=0.025)
child(cg, card, (0, 0, -0.004))
child(card, win, (cx, cz, 0.003), (0, 0, 0))
a, b = sec(5.0), sec(9.0)
key(win, a, location=o3 + Vector((1.6, 1.5, -0.9)), rotation_euler=(math.radians(96), 0, math.radians(-26)), scale=(0.85, 0.85, 0.85))
key(win, a + 24, location=o3 + Vector((0.45, 0.4, 1.0)), rotation_euler=(math.radians(92), 0, math.radians(-12)), scale=(1.04, 1.04, 1.04))
key(win, b, location=o3 + Vector((0.35, 0.6, 1.1)), rotation_euler=(math.radians(90), 0, math.radians(-7)), scale=(1.06, 1.06, 1.06))
lift = sec(6.6)
key(card, lift, location=(cx, cz, 0.003), rotation_euler=(0, 0, 0), scale=(1, 1, 1))
key(card, lift + 18, location=(cx + 0.45, cz - 1.1, 1.5), rotation_euler=(math.radians(-6), math.radians(10), math.radians(-4)), scale=(1.12, 1.12, 1.12))
key(card, b, location=(cx + 0.5, cz - 1.2, 1.65), rotation_euler=(math.radians(-3), math.radians(6), math.radians(-2)), scale=(1.14, 1.14, 1.14))
key(cam, a, location=o3 + Vector((0.8, -10.5, 0.2)), rotation_euler=(math.radians(90), 0, math.radians(4)))
key(cam, b - 1, location=o3 + Vector((0.0, -8.6, 0.0)), rotation_euler=(math.radians(91), 0, math.radians(-1)))

# ================= Szene 4: Kluft als Leuchtlinien, Phasen-Kacheln (9-12 s) =================
s4 = collection("S4_Map")
o4 = scene_origin(3)
board = bpy.data.objects.new("S4_Board", None)
s4.objects.link(board)


def curve_line(name, pts, color, strength, depth, col, parent):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, (x, y) in zip(sp.points, pts):
        p.co = (x, y, 0, 1)
    cu.bevel_depth = depth
    cu.bevel_resolution = 4
    cu.bevel_factor_mapping_end = "SPLINE"
    ob = bpy.data.objects.new(name, cu)
    col.objects.link(ob)
    ob.parent = parent
    ob.data.materials.append(mat_emission(f"M_line_{name}", color, strength))
    return ob


H = 1.55  # halbe Kantenlänge der Karte
lines = [
    ("S4_Frame", [(-H, -H), (H, -H), (H, H), (-H, H), (-H, -H)], (0.35, 0.3, 0.38), 1.2, 0.012),
    ("S4_Top", [(-H * 0.86, -H * 0.86), (-H * 0.86, H * 0.86), (H * 0.86, H * 0.86)], ROSE, 3.0, 0.03),
    ("S4_Bot", [(-H * 0.86, -H * 0.86), (H * 0.86, -H * 0.86), (H * 0.86, H * 0.86)], ROSE, 3.0, 0.03),
    ("S4_Mid", [(-H * 0.86, -H * 0.86), (H * 0.86, H * 0.86)], ROSE, 3.6, 0.034),
    ("S4_River", [(-H * 0.95, H * 0.95), (H * 0.95, -H * 0.95)], (0.45, 0.7, 1.0), 2.2, 0.02),
]
for i, (n, pts, colr, st, dep) in enumerate(lines):
    ln = curve_line(n, pts, colr, st, dep, s4, board)
    t0 = sec(9.0) + 2 + i * 3
    ln.data.bevel_factor_end = 0.0
    ln.data.keyframe_insert("bevel_factor_end", frame=t0)
    ln.data.bevel_factor_end = 1.0
    ln.data.keyframe_insert("bevel_factor_end", frame=t0 + 20)
# Basen als Leuchtpunkte
for n, (x, y) in (("S4_BaseBlue", (-H * 0.86, -H * 0.86)), ("S4_BaseRed", (H * 0.86, H * 0.86))):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.11)
    s = bpy.context.active_object
    s.name = n
    link(s, s4)
    s.parent = board
    s.location = (x, y, 0)
    s.data.materials.append(mat_emission("M_" + n, (0.45, 0.7, 1.0) if "Blue" in n else ROSE, 4))
a, b = sec(9.0), sec(12.0)
board.rotation_mode = "ZXY"  # erst in der Ebene zur Raute drehen, dann nach hinten kippen
key(board, a, location=o4 + Vector((0, 0, 1.3)), rotation_euler=(math.radians(64), 0, math.radians(38)), scale=(0.82, 0.82, 0.82))
key(board, b, location=o4 + Vector((0, 0, 1.35)), rotation_euler=(math.radians(58), 0, math.radians(48)), scale=(0.88, 0.88, 0.88))
TILES = [(277, 341, 186, 122), (474, 341, 186, 122), (671, 341, 187, 122)]
for i, cr in enumerate(TILES):
    w = 1.22
    t = image_plane(f"S4_Phase{i}", "gameplan.png", crop=cr, width=w, col=s4)
    g = glow_frame(f"S4_PhaseGlow{i}", w, w * cr[3] / cr[2], s4, strength=1.6, pad=0.018)
    child(g, t, (0, 0, -0.004))
    x = (i - 1) * 1.2
    start = sec(10.0) + i * 5
    key(t, a, location=o4 + Vector((x, -0.5, -4.5)), rotation_euler=(math.radians(150), 0, 0), scale=(0.9, 0.9, 0.9))
    key(t, start, location=o4 + Vector((x, -0.5, -4.5)), rotation_euler=(math.radians(150), 0, 0), scale=(0.9, 0.9, 0.9))
    key(t, start + 16, location=o4 + Vector((x, -0.4, -1.25)), rotation_euler=(math.radians(84), 0, math.radians(-4 * (i - 1))))
    key(t, b, location=o4 + Vector((x * 1.02, -0.55, -1.2)), rotation_euler=(math.radians(90), 0, math.radians(-3 * (i - 1))))
key(cam, a, location=o4 + Vector((0, -10.8, 0.6)), rotation_euler=(math.radians(88), 0, 0))
key(cam, b - 1, location=o4 + Vector((0, -9.6, 0.1)), rotation_euler=(math.radians(90), 0, 0))
lights(s4, o4, key_energy=300)

# ================= Szene 5: Runen und Import-Klick (12-15 s) =================
s5 = collection("S5_Runes")
o5 = scene_origin(4)
TREE = (897, 390, 326, 300)
tree = image_plane("S5_Tree", "picks.png", crop=TREE, width=2.9, col=s5)
tg = glow_frame("S5_TreeGlow", 2.9, 2.9 * TREE[3] / TREE[2], s5, strength=0.8, pad=0.02)
tg.data.materials[0] = SOFT
child(tg, tree, (0, 0, -0.004))
BTN = (903, 227, 182, 36)
btn = image_plane("S5_Button", "picks.png", crop=BTN, width=2.4, col=s5)
a, b = sec(12.0), sec(15.0)
key(tree, a, location=o5 + Vector((0, 0.8, 0.9)), rotation_euler=(math.radians(100), 0, math.radians(12)), scale=(0.85, 0.85, 0.85))
key(tree, a + 20, location=o5 + Vector((0, 0.2, 0.75)), rotation_euler=(math.radians(92), 0, math.radians(3)), scale=(1, 1, 1))
key(tree, b, location=o5 + Vector((0, 0.3, 0.8)), rotation_euler=(math.radians(90), 0, 0))
press = sec(13.3)
key(btn, a, location=o5 + Vector((0, -0.6, -2.6)), rotation_euler=(math.radians(90), 0, 0), scale=(0.6, 0.6, 0.6))
key(btn, a + 14, location=o5 + Vector((0, -0.6, -1.65)), scale=(1, 1, 1))
key(btn, press, scale=(1, 1, 1))
key(btn, press + 3, scale=(0.9, 0.9, 0.9))
key(btn, press + 9, scale=(1.04, 1.04, 1.04))
key(btn, press + 14, scale=(1, 1, 1))
# Klick-Welle: Ring wächst und verblasst
bpy.ops.curve.primitive_bezier_circle_add(radius=0.3)
wave = bpy.context.active_object
wave.name = "S5_Wave"
link(wave, s5)
wave.rotation_euler = (math.radians(90), 0, 0)
wave.data.bevel_depth = 0.02
wm = mat_emission("M_wave", ROSE, 3.0)
wave.data.materials.append(wm)
em = wm.node_tree.nodes["Emission"].inputs["Strength"]
em.default_value = 0.0
em.keyframe_insert("default_value", frame=press)
em.default_value = 4.0
em.keyframe_insert("default_value", frame=press + 2)
em.default_value = 0.0
em.keyframe_insert("default_value", frame=press + 22)
key(wave, press, location=o5 + Vector((0.4, -0.7, -1.65)), scale=(0.2, 0.2, 0.2))
key(wave, press + 22, scale=(4.5, 4.5, 4.5))
# grünes Häkchen
bpy.ops.mesh.primitive_cylinder_add(radius=0.42, depth=0.14, vertices=64)
badge = bpy.context.active_object
badge.name = "S5_Badge"
link(badge, s5)
badge.data.materials.append(mat_pbr("M_badge", (0.27, 0.88, 0.65), roughness=0.3, emission=(0.27, 0.88, 0.65), emission_strength=0.9))
bev = badge.modifiers.new("Bevel", "BEVEL")
bev.width, bev.segments = 0.04, 5
check = curve_line("S5_Check", [(-0.17, 0.0), (-0.04, -0.13), (0.2, 0.13)], (0.06, 0.05, 0.07), 1.0, 0.045, s5, badge)
check.location = (0, 0, 0.08)
check.data.bevel_factor_end = 1.0
key(badge, a, location=o5 + Vector((1.2, -1.2, -0.9)), rotation_euler=(math.radians(90), 0, 0), scale=(0, 0, 0))
key(badge, press + 6, scale=(0, 0, 0), rotation_euler=(math.radians(90), math.radians(-90), 0))
key(badge, press + 16, scale=(1.15, 1.15, 1.15), rotation_euler=(math.radians(90), math.radians(10), 0))
key(badge, press + 22, scale=(1, 1, 1), rotation_euler=(math.radians(90), 0, 0))
key(cam, a, location=o5 + Vector((-0.5, -10.2, 0.0)), rotation_euler=(math.radians(90), 0, math.radians(-3)))
key(cam, b - 1, location=o5 + Vector((0.2, -9.0, -0.2)), rotation_euler=(math.radians(91), 0, math.radians(1)))
lights(s5, o5, key_energy=450, rim_color=(0.27, 0.88, 0.65))

# ================= Szene 6: Spielerkarten und goldene S+-Münze (15-18 s) =================
s6 = collection("S6_Players")
o6 = scene_origin(5)
CARDS = [(277, 227, 283, 207), (575, 227, 283, 198), (277, 442, 283, 192), (575, 441, 283, 206)]
SLOTS = [(-0.98, 1.35, -7), (0.98, 1.05, 6), (-0.98, -0.45, 5), (0.98, -0.75, -6)]
a, b = sec(15.0), sec(18.0)
for i, (cr, (x, z, rz)) in enumerate(zip(CARDS, SLOTS)):
    w = 1.85
    c = image_plane(f"S6_Card{i}", "players.png", crop=cr, width=w, col=s6)
    g = glow_frame(f"S6_CardGlow{i}", w, w * cr[3] / cr[2], s6, strength=0.9, pad=0.018)
    g.data.materials[0] = SOFT
    child(g, c, (0, 0, -0.004))
    side = -1 if x < 0 else 1
    start = a + 2 + i * 4
    key(c, a, location=o6 + Vector((x + side * 4, 1.5, z)), rotation_euler=(math.radians(90), 0, math.radians(side * 70)))
    key(c, start, location=o6 + Vector((x + side * 4, 1.5, z)), rotation_euler=(math.radians(90), 0, math.radians(side * 70)))
    key(c, start + 16, location=o6 + Vector((x, 0, z)), rotation_euler=(math.radians(90), math.radians(rz * 0.4), math.radians(rz)))
    key(c, b, location=o6 + Vector((x * 1.04, -0.2, z)), rotation_euler=(math.radians(90), math.radians(rz * 0.3), math.radians(rz * 0.8)))
bpy.ops.mesh.primitive_cylinder_add(radius=0.62, depth=0.16, vertices=96)
coin = bpy.context.active_object
coin.name = "S6_Coin"
link(coin, s6)
coin.data.materials.append(mat_pbr("M_gold", GOLD, metallic=1.0, roughness=0.16, emission=GOLD, emission_strength=0.35))
bev = coin.modifiers.new("Bevel", "BEVEL")
bev.width, bev.segments = 0.05, 6
for side, zz, rot in (("F", 0.085, (0, 0, 0)), ("B", -0.085, (0, math.radians(180), 0))):
    st = text(f"S6_CoinText{side}", "S+", size=0.62, extrude=0.035, col=s6, mat=mat_pbr("M_coin_text", (0.15, 0.09, 0.04), metallic=0.6, roughness=0.4))
    st.parent = coin
    st.location = (0, 0, zz)
    st.rotation_euler = rot
key(coin, a, location=o6 + Vector((0, -1.8, 0.35)), rotation_euler=(math.radians(90), 0, 0), scale=(0, 0, 0))
key(coin, a + 30, location=o6 + Vector((0, -1.8, 0.4)), rotation_euler=(math.radians(90), 0, math.radians(360)), scale=(0.85, 0.85, 0.85))
key(coin, b, location=o6 + Vector((0, -1.8, 0.45)), rotation_euler=(math.radians(90), 0, math.radians(360 + 200)), scale=(0.9, 0.9, 0.9))
spec = bpy.data.lights.new("S6_Spec", "AREA")  # Glanzlicht für die Münze
spec.energy, spec.size = 1200, 2.5
so = bpy.data.objects.new("S6_Spec", spec)
s6.objects.link(so)
so.location = o6 + Vector((1.5, -5.5, 2.8))
so.rotation_euler = (math.radians(60), 0, math.radians(20))
key(cam, a, location=o6 + Vector((0.5, -10.4, 0.3)), rotation_euler=(math.radians(89), 0, math.radians(2)))
key(cam, b - 1, location=o6 + Vector((-0.2, -9.3, 0.0)), rotation_euler=(math.radians(90), 0, math.radians(-1)))
lights(s6, o6, key_energy=700, rim_color=GOLD, rim_energy=700)

# ================= Szene 7: Logo setzt sich zusammen (18-21 s) =================
s7 = collection("S7_Logo")
o7 = scene_origin(6)
logo = bpy.data.objects.new("S7_Logo", None)
s7.objects.link(logo)
logo.location = o7 + Vector((0, 0, 0.75))


def diamond(name, size, depth, color, emis, z):
    bpy.ops.mesh.primitive_cube_add(size=1)
    d = bpy.context.active_object
    d.name = name
    d.scale = (size, depth, size)
    bpy.ops.object.transform_apply(scale=True)
    bv = d.modifiers.new("Bevel", "BEVEL")
    bv.width, bv.segments = size * 0.2, 8
    d.data.materials.append(mat_pbr("M_" + name, color, roughness=0.3, emission=color, emission_strength=emis))
    link(d, s7)
    d.parent = logo
    return d


outer = diamond("S7_Outer", 2.0, 0.3, ROSE, 1.3, 0)
inner = diamond("S7_Inner", 1.0, 0.34, GRAPHITE, 0.0, 0)
core = diamond("S7_Core", 0.46, 0.4, GOLD, 1.0, 0)
a, b = sec(18.0), sec(21.0)
D45 = math.radians(45)
key(outer, a, location=(0, 3, 0), rotation_euler=(0, D45 + math.radians(180), 0), scale=(0.2, 0.2, 0.2))
key(outer, a + 18, location=(0, 0, 0), rotation_euler=(0, D45 - math.radians(8), 0), scale=(1.05, 1.05, 1.05))
key(outer, a + 26, rotation_euler=(0, D45, 0), scale=(1, 1, 1))
key(inner, a, location=(0, -2, 0), rotation_euler=(0, D45 - math.radians(270), 0), scale=(0, 0, 0))
key(inner, a + 8, location=(0, -2, 0), scale=(0, 0, 0))
key(inner, a + 24, location=(0, -0.01, 0), rotation_euler=(0, D45, 0), scale=(1, 1, 1))
key(core, a, location=(0, -0.05, 3.5), rotation_euler=(0, D45, 0), scale=(1, 1, 1))
key(core, a + 16, location=(0, -0.05, 3.5))
key(core, a + 28, location=(0, -0.05, -0.08))
key(core, a + 34, location=(0, -0.05, 0.0))
key(logo, a, rotation_euler=(0, 0, math.radians(-25)))
key(logo, b, rotation_euler=(0, 0, math.radians(12)))
name_t = text("S7_Name", "RIFT COACH", size=0.92, extrude=0.06, col=s7, mat=mat_pbr("M_title", INK, roughness=0.3, emission=INK, emission_strength=0.85))
cta = text("S7_CTA", "Free on GitHub", size=0.34, font=FONT_TEXT, col=s7, color=ROSE, emission=1.6)
for ob, z, d0 in ((name_t, -1.35, a + 30), (cta, -2.15, a + 40)):
    key(ob, a, location=o7 + Vector((0, 0, z - 0.6)), scale=(0, 0, 0))
    key(ob, d0, location=o7 + Vector((0, 0, z - 0.6)), scale=(0, 0, 0))
    key(ob, d0 + 14, location=o7 + Vector((0, 0, z)), scale=(1, 1, 1))
key(cam, a, location=o7 + Vector((0, -11.5, 0.0)), rotation_euler=(math.radians(90), 0, 0))
key(cam, b, location=o7 + Vector((0, -10.0, -0.15)), rotation_euler=(math.radians(90), 0, 0))
lights(s7, o7, key_energy=600, rim_color=ROSE, rim_energy=900)

bpy.ops.wm.save_mainfile()
result = {"objects": len(bpy.data.objects)}
