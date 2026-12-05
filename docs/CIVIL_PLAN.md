# Shesha — Civil Engineering Plan (roads, bridges, paths, drainage, structures)

Goal: every carriageway, bridge, ramp, junction, footway and structure in the 35 x 29 km map is designed to real
standards (South African / SADC practice, which Eswatini follows: **SANRAL Geometric Design Guide 2003 / TRH17**,
**TMH7 (bridge loading)**, **SANS 10400 / SANS 784** for pedestrians; cross-checked against the **AASHTO Green Book**
and **Eurocode EN 1991-2 / EN 1317** for parapets). The game is the client: the standards become **hard numeric gates**
that `scripts/road_audit.py` checks on every world build, and the build fails when a gate fails.

## 0. Audit — where we are (build of 2026-12-05, `python3 -I scripts/road_audit.py`)
| Metric (drivable profile = terrain + lift + dz, sampled every 2 m) | Now | Gate |
|---|---|---|
| Roads (c<8) | 12 945 | — |
| Roads with any 2 m stretch steeper than 8 % | 7 663 | per class table §2 |
| ... steeper than 30 % | 596 (32 bridges) | **0** |
| Worst bridge grade | **134 %** (way 8021 near Moneni), 108 % Mdzimba Ave Mbabane | ≤ 6 % on decks |
| Bridge ways (`br`) / OSM bridges (`bk`) / overpass-raised (`dz`) | 343 / 196 / 251 | — |
| Height steps where ways meet (> 0.5 m) | 0 | 0 |

**Root causes (why the car drops through bridges):**
1. **Decks follow the terrain.** Height = DEM(x,z) + lift + dz. An OSM `bridge=yes` over a river valley gets no
   independent profile, so the deck dives into the valley and climbs out again; 20 m DEM cells make that a saw-tooth.
2. **Grade spikes > 100 %** at those points: the wheel ray-casts accept a surface only within +1.5 m of the car
   (`roadSurface(yHint)`), so a deck that jumps more than that inside one physics step is ignored and the car falls to
   the terrain/river under the deck ("through the road").
3. Raw DEM noise on ordinary roads (20 m grid, DSM spikes) gives 5 000+ roads short stretches above legal grades.
4. Overpass ramps are propagated only along "allowed" ways; no vertical curves, no grade-change limit (K-value).

## 0b. Status after phase 1 + 2 (2026-12-05)
- `scripts/road_profile.py` (called by build_world.py): roads densified to 10 m, junction nodes shared, screened-Laplacian
  fairing toward the terrain (+ overpass ramp targets), then an **exact grade guarantee**: lower (cut) and upper (fill)
  Lipschitz envelopes over the whole road graph (Dijkstra, edge weight = class limit x length), averaged, then lifted to the
  propagated hard minimums (bridge soffit >= ground + 0.5 m, overpass clearance 5.2 m + 0.9 m deck against the lower road's
  *solved* profile). Bridge decks (OSM `bridge`, c<=6) <= 7.5 %. Profile stored as `y[]` (cm above sea level) per vertex.
- Terrain conformed to every ground-level road (cut/fill, 1:2 side slopes, max 40 m reach) and written into `height.bin`.
- Client: `WorldBuilder.roadY()` reads `y[]` for road surface (physics), road clearance volume, road mesh (flat across the
  width) and traffic (via `groundHeightAt`, layer-aware hint). Game y = elevation - `WorldBuilder.DATUM` (610 m).
- Audit (`python3 -I scripts/road_audit.py --gate`): **0 roads over class limit, 0 bridge decks over limit, 0 junction
  steps; worst grade on any carriageway 20 % (Mbabane residential), 0 stretches > 30 % (was 596, worst 134 %).**
- Grade limits used (mountainous-terrain maxima, TRH17/AASHTO; the flat-terrain values in §2 are the targets where the
  ground allows): motorway 8, trunk 9, primary 10, secondary 12, tertiary 14, residential/service 20, track 25 %, paths 60 % (steps).

## 1. Data model change (one designed vertical profile per road)
- `build_world.py` gains a **vertical alignment solver** that outputs, per way, an absolute **design elevation `y[]`**
  at ≤ 10 m spacing (densified), shared exactly at every junction node.
- The client stops computing road height from the terrain: `height = interp(y)` + lane cross-fall. The terrain is then
  **conformed to the road** (cut / fill with 1:2 side slopes, retaining wall where the slope does not fit) — the DEM
  raster written to `height.bin` already carries the road; the shader cut and kerbs stay as they are.
- Bridges get `y[]` that is independent of the ground between abutments (spans over rivers, roads, rails).

## 2. Geometric standards (gates per road class)
| Class (code) | Design speed | Max grade (sustained / short ≤ 150 m) | Min crest K / sag K | Lane width | Cross-fall | Max superelevation |
|---|---|---|---|---|---|---|
| Motorway/trunk (0-1) | 120 km/h | 4 % / 6 % | 120 / 50 | 3.7 m | 2.0 % | 8 % |
| Primary (2) | 100 km/h | 6 % / 8 % | 60 / 35 | 3.6 m | 2.0 % | 8 % |
| Secondary (3) | 80 km/h | 7 % / 9 % | 30 / 25 | 3.5 m | 2.0 % | 6 % |
| Tertiary (4) | 60 km/h | 8 % / 10 % | 15 / 15 | 3.3 m | 2.5 % | 6 % |
| Residential/service (5-6) | 40-50 km/h | 12 % / 15 % (hill towns: Mbabane) | 6 / 8 | 3.0 m | 2.5 % | 4 % |
| Track (7) | 30 km/h | 16 % / 20 % | 3 / 4 | 2.8 m | 3 % (gravel) | — |
| Footway / path (8) | walk | 1:12 (8.3 %) ramps, else steps | — | ≥ 1.5 m | 2 % | — |
| Steps (9) | walk | riser 150-180 mm, tread ≥ 280 mm | — | ≥ 1.2 m | — | — |

Vertical curves: parabolic, length L = K x |grade change in %|, minimum 30 m (residential 15 m). Grade change at a node
without a curve ≤ 1 % (major) / 2 % (minor). Junction approaches: last 20 m ≤ 4 % (stop-line platform).

Horizontal: minimum radius per design speed (e.g. 100 km/h → 375 m at 8 % superelevation; 60 → 125 m; 40 → 45 m); OSM
geometry kept, but superelevation applied on curves and design speed (traffic AI and signs) lowered where the radius
is below standard. Corner kerb radii: 6 m residential, 10-12 m arterials, 15 m bus/truck routes.

## 3. Bridges and structures
- **Deck profile:** straight grade or single crest curve between abutments; **≤ 5 % on the deck**, ≤ 6 % on approaches;
  never below `terrain + clearance` along the span.
- **Clearances:** over roads 5.2 m (SANRAL), over rail 6.0 m, over rivers 1.5 m above the mapped bank + water level.
- **Spans and piers:** girders ≤ 35 m span (multi-span beyond), piers at ≤ 30 m, never in a carriageway or the river
  channel centre; pier size from span (0.8-1.5 m columns, cross-head beam). Deck depth ≈ span/20 (min 0.9 m).
- **Abutments + approach slabs:** 6 m approach slab, wing walls, embankment 1:2 with retaining wall where the plot is tight.
- **Parapets:** EN 1317 H2 concrete (0.9-1.0 m) on road bridges, 1.1 m pedestrian rail on footbridges; expansion joints drawn.
- **Physics guarantee:** deck colliders use the same `y[]` as the mesh; the wheel acceptance window becomes
  `max(1.5 m, |grade| x step length + 0.3 m)` so no legal geometry can be skipped.
- **Culverts** where a river crosses a road with no mapped bridge: box/pipe culvert sized by catchment, road stays at grade.

## 4. Junctions, roundabouts, crossings
- Junction platforms flat-ish (≤ 4 % last 20 m), shared node elevation, stop lines at the sight-distance point.
- Sight triangles cleared of walls/props (stopping sight distance per design speed: 50 km/h 65 m, 80 km/h 130 m).
- Roundabouts: inscribed diameter from OSM, 1-2 % outward cross-fall, mountable apron.
- Level crossings: road flat 15 m either side of the rail, crossing boards and barrier booms, 6 m train clearance.
- Pedestrian crossings: zebra at desire lines, kerb drop ramps 1:12, tactile pads.

## 5. Drainage and pavement
- Camber 2-2.5 % (one-way decks: single fall), kerb + channel on urban roads, side drains (V-drain) on rural roads,
  catch-pits every 40-60 m on steep urban grades; water ponding impossible on decks (min longitudinal 0.5 %).
- Pavement layers visual only; wear/potholes already shaded; aquaplaning uses the existing physics wetness.

## 6. Footways, paths, steps
- Footways ≥ 1.5 m (CBD 2.5-4 m), kerb 150 mm, max 1:12 ramps; steeper paths become steps with landings every 12 risers;
  handrails on steps and on bridges; on-foot controller limits respected (STEP_UP 0.55 m).

## 7. Earthworks and slopes
- Cut/fill side slopes 1:2 (soil) / 1:1 (rock cut), retaining walls where the fill would exceed 3 m beside buildings,
  guard rails where fill > 3 m or slope steeper than 1:3 next to a road (already partly built as barriers).

## 8. Implementation phases (each ends with the audit gates green + headless drive test)
1. **Vertical alignment solver** (build_world.py): densify to 10 m, initial elevations = smoothed terrain, then
   iterative constrained least-squares on the road graph: shared junction nodes, class grade limits, K-value curvature
   limits, bridge spans freed from the ground, overpass clearances. Output `y[]`. Gate: 0 roads above the §2 limits.
2. **Client switch** to `y[]` for mesh + physics + traffic + props; wheel acceptance window; terrain conform pass
   (cut/fill into `height.bin`). Gate: headless drive over every bridge at 60 km/h without falling (bridge_drive.js).
3. **Bridge structures v2:** span/pier/abutment/approach-slab layout from the solved profile; culverts.
4. Junction platforms, sight triangles, level-crossing booms, roundabout cross-fall.
5. Footways / steps / ramps; drainage visuals.
6. Superelevation + design-speed signage feeding traffic AI.

## 9. Acceptance tests
- `scripts/road_audit.py` (gates above, run in the build).
- `scripts/shots/bridge_drive.js`: for every bridge, teleport 80 m before it, drive across at 60 km/h, assert the car
  stays within 0.5 m above the deck all the way and ends on the far side.
- Physics suite stays green.
