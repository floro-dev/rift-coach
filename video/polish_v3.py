# Feinschliff v3: ?-Abzeichen richtig drehen, Spielerkarten neu ausmessen, S+ als freistehende Goldbuchstaben
import bpy, os
exec(open(os.path.join(os.environ.get("RIFT_COACH_ROOT") or os.path.dirname(os.path.dirname(bpy.data.filepath)), "video", "helpers.py"), encoding="utf8").read())
IMG = os.path.join(ROOT, "video", "assets", "hi")
O = bpy.data.objects
D = bpy.data

# ?-Abzeichen: Zylinderachse zeigt zur Kamera (lokal Z der Karte)
for i in range(1, 5):
    O[f"S2_QBadge{i}"].rotation_euler = (math.radians(90), 0, 0)
    O[f"S2_QBadge{i}"].rotation_euler = (0, 0, 0) if False else O[f"S2_QBadge{i}"].rotation_euler
for i in range(1, 5):
    b = O[f"S2_QBadge{i}"]
    b.rotation_euler = (math.radians(90), 0, 0)
    # Zylinder liegt im Mesh entlang Z; die Karte ist um X gedreht, ihr lokales Z zeigt zur Kamera -> keine Drehung nötig
    b.rotation_euler = (0, 0, 0)

# Spielerkarten: Ausschnitte im 1,6-fachen Screenshot gemessen; Höhe an das neue Seitenverhältnis anpassen
CROPS = [(443, 362, 458, 284), (925, 362, 458, 284), (443, 660, 458, 284), (925, 660, 458, 284)]
m, img = mat_image("M_hi_players.png", "hi_players.png")
iw, ih = img.size
for i, (x, y, w, h) in enumerate(CROPS):
    ob = O[f"S6_Card{i}"]
    me = ob.data
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    old_aspect = (max(ys) - min(ys)) / (max(xs) - min(xs))
    ob.scale = (1, (h / w) / old_aspect, 1)
    u0, u1 = x / iw, (x + w) / iw
    v0, v1 = 1 - (y + h) / ih, 1 - y / ih
    uv = me.uv_layers.active.data
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (u0 if co.x < 0 else u1, v0 if co.y < 0 else v1)
    me.materials[0] = m

# S+: Plakette weg, freistehende Goldbuchstaben mit Fase, Studio-Spiegelungen bleiben
pl = O.get("S6_Plaque")
anim_src = None
if pl:
    for ch in list(pl.children):
        D.objects.remove(ch, do_unlink=True)
    D.objects.remove(pl, do_unlink=True)
s6 = D.collections["S6_Players"]
gold = mat_pbr("M_gold_letters", (1.0, 0.77, 0.34), metallic=1.0, roughness=0.24)
sp = text("S6_SPlus", "S+", size=1.5, extrude=0.16, bevel=0.035, col=s6, mat=gold)
sp.data.bevel_resolution = 4
sp.data.offset_y = 0
o6 = scene_origin(5)
P = o6 + Vector((0, -1.8, 0.4))
a, b = sec(15.0), sec(18.0)
key(sp, a, location=P + Vector((0, 0, -1.0)), rotation_euler=(math.radians(90 + 20), 0, math.radians(-45)), scale=(0, 0, 0))
key(sp, a + 10, location=P + Vector((0, 0, -1.0)), scale=(0, 0, 0))
key(sp, a + 28, location=P, rotation_euler=(math.radians(90 - 4), 0, math.radians(14)), scale=(1.05, 1.05, 1.05))
key(sp, a + 36, scale=(1, 1, 1))
key(sp, b, location=P + Vector((0, 0, 0.1)), rotation_euler=(math.radians(90 + 3), 0, math.radians(-12)))
# weiches rosa Leuchten dahinter, damit die Buchstaben sich vom Hintergrund lösen
bpy.ops.mesh.primitive_circle_add(radius=1.0, vertices=64, fill_type="NGON")
halo = bpy.context.active_object
halo.name = "S6_Halo"
link(halo, s6)
halo.rotation_euler = (math.radians(90), 0, 0)
halo.data.materials.append(mat_emission("M_halo", ROSE, 0.0))
hm = halo.data.materials[0].node_tree.nodes["Emission"].inputs["Strength"]
for f, v in ((a + 10, 0.0), (a + 30, 0.6), (b, 0.5)):
    hm.default_value = v
    hm.keyframe_insert("default_value", frame=f)
halo.location = P + Vector((0, 0.9, 0.05))
halo.scale = (1.15, 1.15, 1.15)
bpy.ops.wm.save_mainfile()
result = {"ok": True}
