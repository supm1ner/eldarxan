# Poly Haven CC0 urban assets
The urban materials and two real 3D street props come from the following official
asset pages under [CC0](https://polyhaven.com/license):

| Asset | Creator | Use |
| --- | --- | --- |
| [Asphalt 03](https://polyhaven.com/a/asphalt_03) | Charlotte Baglioni, Dario Barresi | Scanned road albedo, normal, roughness |
| [Concrete Pavement 02](https://polyhaven.com/a/concrete_pavement_02) | Charlotte Baglioni | Footpaths and coffee shop terrace |
| [Concrete Tile Facade](https://polyhaven.com/a/concrete_tile_facade) | Charlotte Baglioni | Concrete wall atlases |
| [Brick Wall 08](https://polyhaven.com/a/brick_wall_08) | Amal Kumar | Mid-rise brick facades and coffee shop walls |
| [Utility Box 01](https://polyhaven.com/a/utility_box_01) | James Ray Cock | Actual street infrastructure model |
| [Painted Wooden Bench](https://polyhaven.com/a/painted_wooden_bench) | Kirill Sannikov | Actual café-side outdoor furnishing |

All inputs were downloaded through the official API, using 1K rather than
high-resolution archives. The downloaded byte lengths and MD5 hashes were
verified against the official API's response; the manifest records source URLs
and hashes as well as the compact runtime bytes/SHA-256. Texture maps are
downsampled to 512px WebP. The model GLBs preserve actual indexed geometry,
mesh transforms and UVs, and embed their reduced 512px diffuse maps. Unused
normal/ARM maps are omitted for the small props; asphalt retains real normal
and roughness maps. Facade textures are used in darkened procedural atlases
with authored windows, and asphalt color is graded for nighttime.

`python scripts/polyhaven/fetch-assets.py` regenerates these assets (Pillow
required). The game itself never uses the Poly Haven API. Vite explicitly
inlines all maps and GLBs into the JS bundle and standalone HTML. No live
website or network asset dependencies.
