# Schärfere Screenshots (App mit Faktor 1,6 aufgenommen) auf die vorhandenen Flächen legen.
import bpy, os
exec(open(os.path.join(os.environ.get("RIFT_COACH_ROOT") or os.path.dirname(os.path.dirname(bpy.data.filepath)), "video", "helpers.py"), encoding="utf8").read())
IMG = os.path.join(ROOT, "video", "assets", "hi")
O = bpy.data.objects
S = 1.6


def hi(c):
    """Ausschnitt in App-Pixeln (logisch) -> Pixel im 1,6-fachen Screenshot."""
    return tuple(round(v * S) for v in c)


def retarget(name, file, crop=None):
    ob = O[name]
    m, img = mat_image("M_" + file, file)
    iw, ih = img.size
    x, y, w, h = crop or (0, 0, iw, ih)
    u0, u1 = x / iw, (x + w) / iw
    v0, v1 = 1 - (y + h) / ih, 1 - y / ih
    uv = ob.data.uv_layers.active.data
    for poly in ob.data.polygons:
        for li in poly.loop_indices:
            co = ob.data.vertices[ob.data.loops[li].vertex_index].co
            uv[li].uv = (u0 if co.x < 0 else u1, v0 if co.y < 0 else v1)
    ob.data.materials[0] = m


retarget("S3_Window", "hi_picks.png")
retarget("S3_Card", "hi_picks.png", hi((277, 187, 587, 184)))
retarget("S5_Tree", "hi_picks.png", hi((903, 390, 326, 300)))
for i, c in enumerate([(277, 341, 188, 122), (476, 341, 188, 122), (675, 341, 189, 122)]):
    retarget(f"S4_Phase{i}", "hi_gameplan.png", hi(c))
for i, c in enumerate([(277, 227, 286, 207), (578, 227, 286, 198), (277, 442, 286, 192), (578, 441, 286, 206)]):
    retarget(f"S6_Card{i}", "hi_players.png", hi(c))
bpy.ops.wm.save_mainfile()
result = {"ok": True}
