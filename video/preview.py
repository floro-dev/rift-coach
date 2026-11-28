# Einzelbilder als Vorschau rendern: FRAMES = [..] vorher setzen, PCT = Auflösung in %
import bpy, os
sc = bpy.context.scene
ims = sc.render.image_settings
out_dir = os.path.join(os.environ.get("RIFT_COACH_ROOT") or os.path.dirname(os.path.dirname(bpy.data.filepath)), "video", "render", "preview")
os.makedirs(out_dir, exist_ok=True)
old = (sc.render.resolution_percentage, sc.render.filepath, sc.eevee.taa_render_samples, getattr(ims, "media_type", None), ims.file_format)
sc.render.resolution_percentage = PCT
sc.eevee.taa_render_samples = 16
# Video-Ausgabe kurz auf Einzelbild (PNG) umstellen
if hasattr(ims, "media_type"):
    ims.media_type = "IMAGE"
ims.file_format = "PNG"
paths = []
try:
    for f in FRAMES:
        sc.frame_set(f)
        sc.render.filepath = os.path.join(out_dir, f"f{f:04d}.png")
        bpy.ops.render.render(write_still=True)
        paths.append(sc.render.filepath)
finally:
    sc.render.resolution_percentage, sc.render.filepath, sc.eevee.taa_render_samples = old[:3]
    if old[3]:
        ims.media_type = old[3]
    ims.file_format = old[4]
result = {"paths": paths}
