# Finite city mode — integration contract

The city is an original, Moscow-inspired **game world**, not a real-world navigation map. The graph in `src/citymap.ts` contains 69 nodes, 102 road edges, four connected loops (outer MKAD), eight broad radial axes, district streets, a stylized river with 12 bridge spans, three cafés and a department-store frontage. Every edge intersects only through shared nodes. All three cafés and the store have connected access roads and actual parking polygons.

## Coordinates, camera and state

- Map coordinates: **X is east, Z is south**. Ground points are `{x,z}` in absolute metres.
- Vehicle coordinates: `race.x = worldX`, `race.distance = -worldZ`, `race.yaw = 0` faces north; positive yaw turns east. The same planar yaw/velocity convention as the original highway remains in use.
- In the 3D scene, choose one longitudinal origin `originNorthing` in metres. For *every* city object, `sceneZ = absoluteWorldZ + originNorthing`. During driving, `originNorthing = race.distance`, so the player's car is at scene Z=0. During foot travel or independent mobility, a camera-relative origin may track the active character instead; the parked car then has `sceneZ = -race.distance + originNorthing`. Don't mutate the car's absolute coordinates to follow a pedestrian.
- Keep city/highway mode separate from menu/drive/foot/photo application state. `CityRace.parking` is always false: that flag means the original highway garage, **not** an ordinary stationary city car.
- Preserving absolute pose during photo/pause means stopping simulation ticks, not resetting a race or moving a car to a camera coordinate.
- `race.travelled` is the city odometer. Do **not** display absolute `race.distance / 1000` as kilometres travelled.

## Driving API

```ts
import { CityRace } from "./cityrace";

const race = new CityRace(); // valid clockwise right-side lane on outer ring
race.setCarModel(id, { halfWidth, halfLength }); // measured model metres; optional bounds
race.setTuning({ power, grip, brakes, steer, response, drift });
race.step(dt, keys); // normal drive input at fixed substeps
race.reset();        // same mode and spawn, retains selected footprint/tune
```

Optional initial spawn for a fixture/mode setup: `new CityRace({ roadId, offset, reverse })`. This chooses a pose only at initialization. Driving uses the existing vehicle rigid-body integration, curved road tangent assistance, separately checked oriented vehicle footprint and swept road-boundary resolution. At junctions and parking access, the player chooses turns; the navigation graph does not steer the player.

`race.worldPoint` is the absolute map position. `race.routeTo(landmarkId)` is the shortest connected road route (for the map overlay, not a teleport). `race.nearbyLandmark(radius = 75)` is proximity, whereas `race.arrivedLandmark()` requires being inside that landmark's real parking footprint and nearly stopped. The main interaction can require its stricter exit speed, e.g. magnitude ≤0.55, before allowing foot exit.

The first free-driving city snapshot deliberately has no city fleet; don't render highway NPC coordinates inside city geometry. If a genuine route-following city fleet is installed, use its explicit absolute/relative pose contract and keep deterministic geometry tests isolated from it.

## Map, ground and landmarks

`CITY_MAP.roads` supplies sampled centre lines, width, lane count, endpoint node IDs, cumulative distances and bridge offsets/lengths. Render from this source, not a second visual-only layout. `sampleRoad(id, metres)`, `projectRoad({x,z})`, `navigate(from,to)`, and `minimapTransform(w,h,pad)` all use the same geometry.

- `insideDrivable(point, margin)` validates a point with radius against paved corridor/parking geometry. `footprintInside(corners,margin)` checks the actual oriented footprint and is used by the car.
- `canRideCity(from,to,radius)` validates the entire movement, including intermediate samples, against the paved surface. It deliberately rejects an implausibly large single move (>250 m).
- `insideCityWalkable(point,radius)` and `canWalkCity(from,to,radius)` permit road shoulders and access plazas; they reject building walls and open water except at actual road decks. The doorway opening is available up to its threshold; the interaction's interior geometry handles café rooms, walls and counters separately.
- `findCityDismount({x,z,yaw}, radius, clearance, preferredSide)` returns a nearby walkable lateral exit or null. Caller must check speed, in-air status and conflicts with other objects before dismounting; parked-car coordinates stay untouched.
- `LANDMARK.parking.direction` points inward from road toward building. `building.door` is its entrance threshold; `building.assetAnchor` and `building.yaw` orient a source asset whose local +Z faces the entrance/parking. The exact department-store source footprint is reserved.

## Automated acceptance

`node --test tests/citymap.mjs tests/cityrace.mjs tests/cityroute-drive.mjs`

Tests check graph connectivity, closed ring seams, declared intersections, indexed boundary queries, every storefront's connected access, swept mobility/foot movement, physical turns at intersections, curved ring passage, barrier collision, car reset and actual continuous driving. The full-route test fixture starts at the outer ring and uses ordinary scripted keyboard input, in an **unobstructed** city (disable traffic if the dynamic fleet is installed). It is not a gameplay autopilot.

The fixture completed all four full routes without leaving pavement, colliding, or changing position outside physics steps:

| Destination | Route length | Result |
| --- | ---: | --- |
| North café | 1.218 km | Stopped at the actual parking |
| West café | 4.702 km | Stopped at the actual parking |
| South café | 4.617 km | Stopped at the actual parking |
| Department store | 3.200 km | Stopped at the actual parking |

Maximum movement in one 120 Hz step was below 0.20 m. These are simulation checks, not evidence of complete browser rendering or all world features; browser integration still needs a separate playable smoke test.
