"""Optional standalone BMW export, run from project root in a fresh Blender MCP scene."""
import os,bpy
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
bpy.ops.import_scene.gltf(filepath=os.path.abspath('public/models/2025_bmw_330i_xdrive.glb'))
for obj in bpy.context.scene.objects:
    if obj.parent is None:
        obj.scale*=100
        obj['credit']='2025 BMW 330i xDrive, Ddiaz Design. Changes: scale and plates.'
        obj['source']='https://sketchfab.com/3d-models/2025-bmw-330i-xdrive-a587961a125340738ca1c6ba53c57cd8'
        obj['license']='https://creativecommons.org/licenses/by-nc-sa/4.0/'
bpy.ops.import_scene.gltf(filepath=os.path.abspath('public/models/plates.glb'))
bpy.ops.export_scene.gltf(filepath=os.path.abspath('scripts/BMW_330i_013.glb'),export_format='GLB',export_extras=True,export_copyright='Ddiaz Design, CC BY-NC-SA 4.0. Scale and plates modified for ELDARHANKA.')
print('BMW exported')
