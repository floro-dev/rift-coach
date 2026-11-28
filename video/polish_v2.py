# Feinschliff v2: hellere Champ-Select-Reihe, größere ?-Abzeichen, Kapsel-Welle, edlere S+-Plakette
import bpy, os
exec(open(os.path.join(os.environ.get("RIFT_COACH_ROOT") or os.path.dirname(os.path.dirname(bpy.data.filepath)), "video", "helpers.py"), encoding="utf8").read())
O = bpy.data.objects
D = bpy.data

# Szene 1: Karten dahinter heller
for i in range(5):
    mat = O[f"S1_Bg{i}"].data.materials[0]
    mat.node_tree.nodes["Emission"].inputs["Strength"].default_value = 0.62

# Szene 2: ?-Abzeichen größer, oben rechts über dem Rand
s2 = D.collections["S2_Tiles"]
for i in range(1, 5):
    for n in (f"S2_QBadge{i}", f"S2_QMark{i}"):
        if O.get(n):
            D.objects.remove(O[n], do_unlink=True)
    card = O[f"S2_Card{i}"]
    w = card.dimensions.x
    h = card.dimensions.y
    bpy.ops.mesh.primitive_cylinder_add(radius=0.2, depth=0.06, vertices=64)
    b = bpy.context.active_object
    b.name = f"S2_QBadge{i}"
    b.data.materials.append(mat_emission("M_qbadge_rose", ROSE, 1.6))
    link(b, s2)
    b.parent = card
    b.location = (w / 2 - 0.02, h / 2 - 0.02, 0.05)
    b.rotation_euler = (math.radians(90), 0, 0)
    q = text(f"S2_QMark{i}", "?", size=0.3, col=s2, color=(0.08, 0.05, 0.07), emission=1.0)
    q.parent = card
    q.location = (w / 2 - 0.02, h / 2 - 0.03, 0.09)
    q.rotation_euler = (0, 0, 0)

# Szene 5: Welle als Kapsel-Kurve (abgerundet wie der Knopf), mittig auf dem Knopf
old = O.get("S5_Wave")
loc_keys = None
if old:
    D.objects.remove(old, do_unlink=True)
btn = O["S5_Button"]
W, H = 2.7, 0.56
R = H / 2
pts = []
for k in range(17):  # rechte Rundung
    a = -math.pi / 2 + math.pi * k / 16
    pts.append((W / 2 - R + R * math.cos(a), R * math.sin(a)))
for k in range(17):  # linke Rundung
    a = math.pi / 2 + math.pi * k / 16
    pts.append((-W / 2 + R + R * math.cos(a), R * math.sin(a)))
cu = D.curves.new("S5_Wave", "CURVE")
cu.dimensions = "3D"
sp = cu.splines.new("POLY")
sp.points.add(len(pts) - 1)
for p, (x, z) in zip(sp.points, pts):
    p.co = (x, z, 0, 1)
sp.use_cyclic_u = True
cu.bevel_depth = 0.022
wave = D.objects.new("S5_Wave", cu)
D.collections["S5_Runes"].objects.link(wave)
wm = mat_emission("M_wave3", ROSE, 3.0)
cu.materials.append(wm)
em = wm.node_tree.nodes["Emission"].inputs["Strength"]
press = sec(13.3)
for f, v in ((press, 0.0), (press + 2, 4.5), (press + 18, 0.0)):
    em.default_value = v
    em.keyframe_insert("default_value", frame=f)
o5 = scene_origin(4)
BTN_LOC = o5 + Vector((0, -0.6, -1.6))
wave.rotation_euler = (math.radians(90), 0, 0)
key(wave, press, location=BTN_LOC + Vector((0, 0.02, 0)), scale=(1.0, 1.0, 1.0))
key(wave, press + 18, scale=(1.12, 1.6, 1.0))

# Szene 6: Plakette runder und flacher, weichere Spiegelung, dunkle Schrift
pl = O["S6_Plaque"]
pl.data.materials[0] = mat_pbr("M_gold3", (1.0, 0.78, 0.36), metallic=1.0, roughness=0.3)
for m in pl.modifiers:
    if m.type == "BEVEL":
        m.width, m.segments, m.profile = 0.3, 16, 0.5
pl.scale = (1.0, 0.7, 1.0)  # dünner (Tiefe)
st = O["S6_PlaqueText"]
st.data.materials[0] = mat_pbr("M_plaque_text2", (0.07, 0.04, 0.01), metallic=0.0, roughness=0.55)
st.data.extrude = 0.04
st.location = (0, -0.1, -0.04)
for i in range(3):
    sb = O.get(f"S6_Players_Softbox{i}")
    if sb:
        sb.data.materials[0] = mat_emission("M_softbox_soft", (1.0, 0.96, 0.9), 3.5 if i == 2 else 5.0)
bpy.ops.wm.save_mainfile()
result = {"ok": True}
