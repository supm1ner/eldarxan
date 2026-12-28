# Honda Civic EG — original project car
The actual user-authored 1992–95 Civic EG model was recovered from the previous
Race project (20 December 2026), not downloaded from an external asset site.
The original Blender source is preserved in the user's private Library, unchanged:
SHA-256 `e2d0674df991d73d6e82fee4a0a483bee3bce2afbf617b6ee969eeab1e3cae57`.
The geometry-generator script is included; its unused personal filesystem path was removed.
Blender 5.3 was needed to open the original compressed file.

`blender --background --factory-startup --disable-autoexec Honda-Civic-EG.blend -t 2 --python export-civic.py -- honda-civic-eg.glb`

Export evaluates the original authored surfaces/curves, consolidates material
batches, keeps the four independent wheel pivots and skips decorative microscopic
tread/sidewall details as in the prior runtime export. Only very dense batches are
decimated, and glass is mapped to a portable glTF blend material. Studio lamps,
cameras, floor and all other scene objects are excluded. No external textures,
linked libraries or hidden scripts are required. Runtime asset: 211,072 triangles,
4,307,192 bytes, SHA-256
`3858ffa3ef9efdaabeb5155fc9c9f34b04575e372efe0c5d49fb0ab534e90842`.
