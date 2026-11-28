# Grundszene: leert die Szene, setzt Format, Welt, Kamera und Glow (in Blender ausführen)
import bpy, os
exec(open(os.path.join(os.environ.get("RIFT_COACH_ROOT") or os.path.dirname(os.path.dirname(bpy.data.filepath)), "video", "helpers.py"), encoding="utf8").read())
sc = bpy.context.scene
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for c in list(bpy.data.collections):
    bpy.data.collections.remove(c)
sc.name = "RiftCoachPromo"
r = sc.render
r.engine = "BLENDER_EEVEE"
r.resolution_x, r.resolution_y, r.resolution_percentage = 1080, 1920, 100
r.fps = FPS
sc.frame_start, sc.frame_end = 1, sec(21)
r.use_motion_blur = True
sc.view_settings.view_transform = "Standard"  # Screenshots farbgetreu
sc.view_settings.look = "None"
sc.eevee.taa_render_samples = 64
w = sc.world or bpy.data.worlds.new("World")
sc.world = w
w.use_nodes = True
bg = w.node_tree.nodes.get("Background")
bg.inputs["Color"].default_value = (*srgb(GRAPHITE), 1)
cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 50
cam_data.sensor_fit = "VERTICAL"
cam_data.sensor_height = 36
cam_data.dof.use_dof = True
cam_data.dof.focus_distance = 10
cam_data.dof.aperture_fstop = 2.8
cam = bpy.data.objects.new("Cam", cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
# Glow (Bloom) im Compositor: nur Flächen mit Leuchtstärke über 1 leuchten
ng = bpy.data.node_groups.new("Comp", "CompositorNodeTree")
sc.compositing_node_group = ng
rl = ng.nodes.new("CompositorNodeRLayers")
gl = ng.nodes.new("CompositorNodeGlare")
out = ng.nodes.new("NodeGroupOutput")
ng.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
ng.links.new(rl.outputs["Image"], gl.inputs[0])
ng.links.new(gl.outputs[0], out.inputs[0])
for name, val in (("Type", "Bloom"), ("Quality", "High"), ("Threshold", 1.0), ("Strength", 0.9), ("Size", 0.6)):
    gl.inputs[name].default_value = val
# Ausgabe als MP4 (H.264)
r.image_settings.file_format = "FFMPEG"
r.ffmpeg.format = "MPEG4"
r.ffmpeg.codec = "H264"
r.ffmpeg.constant_rate_factor = "HIGH"
r.filepath = os.path.join(ROOT, "video", "render", "rift-coach-promo-")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "video", "rift-coach-promo.blend"))
result = {"ok": True}
