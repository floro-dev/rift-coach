# Szenen 1 und 2 plus Untertitel (in Blender ausführen, nach setup in README.md)
import bpy, os
exec(open(os.path.join(os.environ.get("RIFT_COACH_ROOT") or os.path.dirname(os.path.dirname(bpy.data.filepath)), "video", "helpers.py"), encoding="utf8").read())
sc = bpy.context.scene
cam = bpy.data.objects["Cam"]

# ---------- Untertitel (an der Kamera, unten mittig) ----------
subs = collection("Subtitles")
SUBS = [
    ("You have 30 seconds.", 0.15, 2.0),
    ("Who counters who?", 2.0, 5.0),
    ("Rift Coach does the math.", 5.0, 9.0),
    ("With a plan for your lane.", 9.0, 12.0),
    ("Runes in one click.", 12.0, 15.0),
    ("Know who you're playing with.", 15.0, 18.0),
]
for i, (body, a, b) in enumerate(SUBS):
    t = text(f"Sub{i}", body, size=0.3, font=FONT_TEXT, col=subs, emission=1.0)
    t.rotation_euler = (0, 0, 0)
    t.parent = cam
    t.location = (0, -2.75, -10)
    visible(t, sec(a), sec(b))

# ---------- Szene 1: CHAMP SELECT + Timer-Ring (0-2 s) ----------
s1 = collection("S1_Title")
o = scene_origin(0)
title_mat = mat_pbr("M_title", INK, roughness=0.3, emission=INK, emission_strength=0.85)
t1 = text("S1_Champ", "CHAMP", size=1.45, extrude=0.09, bevel=0.01, col=s1, mat=title_mat)
t2 = text("S1_Select", "SELECT", size=1.45, extrude=0.09, bevel=0.01, col=s1, mat=title_mat)
grp = bpy.data.objects.new("S1_TitleGroup", None)
s1.objects.link(grp)
grp.location = o + Vector((0, 0, 0.35))
for t, z in ((t1, 0.72), (t2, -0.72)):
    t.parent = grp
    t.location = (0, 0, z)
key(grp, 1, scale=(2.2, 2.2, 2.2), rotation_euler=(0, 0, math.radians(-4)))
key(grp, 6, scale=(0.94, 0.94, 0.94), rotation_euler=(0, 0, math.radians(1)))
key(grp, 11, scale=(1.0, 1.0, 1.0), rotation_euler=(0, 0, 0))
key(grp, sec(2.0), scale=(1.06, 1.06, 1.06))
for name, strength, depth, dy in (("S1_Ring", None, 0.055, 0.6), ("S1_RingTrack", 1.0, 0.05, 0.62)):
    bpy.ops.curve.primitive_bezier_circle_add(radius=1.85)
    r = bpy.context.active_object
    r.name = name
    link(r, s1)
    r.location = o + Vector((0, dy, 0.35))
    r.rotation_euler = (math.radians(90), 0, 0)
    r.data.bevel_depth = depth
    r.data.bevel_resolution = 6
    if strength is None:
        r.data.materials.append(mat_emission("M_rose_glow", ROSE, 3.2))
        r.data.bevel_factor_mapping_end = "SPLINE"
        r.data.bevel_factor_end = 1.0
        r.data.keyframe_insert("bevel_factor_end", frame=8)
        r.data.bevel_factor_end = 0.02
        r.data.keyframe_insert("bevel_factor_end", frame=sec(2.0))
    else:
        r.data.materials.append(mat_emission("M_track", (0.24, 0.21, 0.27), strength))

# ---------- Szene 2: fünf Fragezeichen-Kacheln (2-5 s) ----------
s2 = collection("S2_Tiles")
o2 = scene_origin(1)
q_mat = mat_emission("M_q", ROSE, 2.6)
pos = [(-0.78, 1.25), (0.78, 1.25), (0.0, 0.15), (-0.78, -0.95), (0.78, -0.95)]
s = 1.35
for i, (x, z) in enumerate(pos):
    tile = card_backing(f"S2_Tile{i}", 0.66, 0.66, depth=0.14, radius=0.09, col=s2)
    q = text(f"S2_Q{i}", "?", size=0.55, col=s2, mat=q_mat, extrude=0.02)
    q.parent = tile
    q.location = (0, -0.08, -0.04)
    q.rotation_euler = (math.radians(90), 0, 0)
    start = sec(2.0) + 4 + i * 5
    key(tile, sec(2.0), location=o2 + Vector((x, 0, z - 4.5)), rotation_euler=(0, 0, math.radians(180)), scale=(0.7 * s,) * 3)
    key(tile, start, location=o2 + Vector((x, 0, z - 4.5)), rotation_euler=(0, 0, math.radians(180)), scale=(0.7 * s,) * 3)
    key(tile, start + 14, location=o2 + Vector((x, 0, z)), rotation_euler=(math.radians(8), 0, math.radians(-12)), scale=(1.08 * s,) * 3)
    key(tile, start + 22, rotation_euler=(0, 0, 0), scale=(s,) * 3)
    key(tile, sec(5.0), location=o2 + Vector((x * 1.04, -0.3, z)), rotation_euler=(math.radians(-4), 0, math.radians(5 * (i - 2))))
for name, energy, color, loc, rot in (
    ("S2_Key", 450, (1.0, 0.85, 0.9), (-2.5, -5, 3.5), (55, 0, -30)),
    ("S2_Rim", 600, ROSE, (3, 3, 2), (-60, 0, 140)),
):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy, ld.size, ld.color = energy, 4, srgb(color)
    lo = bpy.data.objects.new(name, ld)
    s2.objects.link(lo)
    lo.location = o2 + Vector(loc)
    lo.rotation_euler = tuple(math.radians(v) for v in rot)

# ---------- Kamera Szene 1 und 2 ----------
key(cam, 1, location=(0, -11.5, 0.1), rotation_euler=(math.radians(90), 0, 0))
key(cam, sec(2.0) - 1, location=(0, -9.6, 0.1), rotation_euler=(math.radians(90), 0, 0))
key(cam, sec(2.0), location=o2 + Vector((0.6, -10.5, 0.4)), rotation_euler=(math.radians(88), 0, math.radians(3)))
key(cam, sec(5.0) - 1, location=o2 + Vector((-0.4, -9.0, 0.2)), rotation_euler=(math.radians(90), 0, math.radians(-2)))
bpy.ops.wm.save_mainfile()
result = {"objects": len(bpy.data.objects)}
