# Independent drift comparison

Run from the root of any checkout, with project dependencies already present.

```sh
node tests/drift-audit.mjs /path/to/checkout > /tmp/drift.json
DRIFT_AUDIT_TRACE=turnLead,releaseLong node tests/drift-audit.mjs /path/to/checkout
```

735 fixed-key input traces on five stock automotive profiles, both turn
directions, independently stepped at 120 Hz. Speeds are 54, 90, 144 km/h
with free-body-only additional release tests at 216 km/h. The harness
reads actual UI `baseTune` and `handlingProfiles`; if their source location
changes, it fails rather than silently testing old tuning.

- `lab` isolates the real Race vehicle solver with the road assist enabled,
  without the collision boundary. `free` disables the road assist and
  measures stability without demanding a return to the initial heading.
- `highway` and `city` drive the actual Race and CityRace step entry points,
  including their real collision constraints. Traffic is disabled to isolate
  handling, not to simulate a live driving session.
- `maxBeta` is signed true center-of-mass sideslip during intended drift
  before the first impact, not a graphics steering or yaw angle.
  `peakAbsSlip` additionally measures rear axle slip. Angle units: degrees.
- `qualTime` counts cumulative seconds of true and rear slip ≥10°, true body
  slip ≤45°, speed ≥8 m/s (and heading ±75° when assisted), before any
  impact. `longest` is the longest uninterrupted qualified interval.
- `counterTrue` is seconds of that actual slide with the opposite rack
  engaged during the driver’s countersteer phase, not just key-left/right.
- `recovery` first reaches |beta|<3°, |rear slip|<5°, |yaw rate|<0.10 rad/s
  and, if assisted, |heading error|<7°. Null denotes no recovery by the
  fixed trace deadline. Check final slip and angle separately.
- `initialValid`, `invalid`, `landed` independently sample highway hull
  or CityRace clearance. `impacts` reports actual solver events.
- `driftEvents`, `driftSeconds`, and `score` are actual Race emissions, not
  fabricated rewards. These do not apply to lab/free direct solver steps.
- `normal` checks ordinary alternating steering without handbrake. Its
  active drift angle is not measured; final state, scores, impacts,
  recovery and displacement are still sampled. `straightBrake` similarly
  checks no false drift reward on straight braking. `spaceLead` and
  `turnLead` differ only in input ordering. `releaseLong` checks stability
  after holding a handbrake 1.25s without manual catch.

These are isolated software-solver comparisons, not hardware performance
tests or guarantees about driving in traffic, all junctions, all tuning
levels, networked multiplayer, or human preference. Compare identical
trace IDs and inspect outliers by model, speed, and direction.

`steerResponseMs`, `driftEntryMs`, `counterRackMs` are simulated reaction
intervals from the actual key phase edge to a 0.5° rack movement in the
requested initial direction, to the first qualified body/rear slide,
or to a 0.5° opposite rack angle. If the rack was already countersteering
at the first counter-key tick, this reports one tick. This is not hardware
keyboard/display latency. `peakBodyAll` and `peakRearAll` track absolute
angles across every phase, including non-drift control scenarios.
