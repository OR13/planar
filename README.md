# Planar

[Play Planar](https://or13.github.io/planar/)

Drag from any white node.
Trace a rough outline around a deposit. The preview follows nearby transit
points and snaps to the network near the end of a loop. Release to build. Click or use Tab and Enter for single steps.
Drag away from the graph to pan. Scroll to zoom. Use Menu → Undo last move or press ⌘Z / Ctrl+Z.

Right-click a graph point to remove it and its incident edges. Right-click
the origin or its dangling trail to remove it and move the origin to the
remaining graph. The last build point and points on loops are protected. Other branches remain in place,
even if disconnected. Undo restores the point and its connections.

## Orbital defense

Zoom all the way out or use Defense to see the black hole. Tap the black
hole, pinch outward or scroll in to return to the same graph. On mobile,
open Fleet in orbit to manage ships. The first graph edge starts a 35-second
countdown. Graph upkeep and combat continue in either view. The menu and
hidden browser tabs pause both.

One scout starts in orbit. Spend 6 Resource 00 to launch another. Each
colored recipe sends 25% of its yield to the shipyard by default. Set this
share between 0% and 100% per recipe in orbit. A ship consumes 3,000 stored
units of that recipe. Unused units survive a loop breaking. The eight fleet
slots can be freed by retiring ships without a refund.

| Void attack | Seek | Ship |
| --- | --- | --- |
| Swarms | Red through yellow | Flare, area damage |
| Armor | Green through cyan | Lance, armor piercing |
| Raiders | Blue through violet | Swift, rapid fire |

Matching ships gain damage, range and targeting priority. Prism ships
combine all ingredient specialties. Each additional distinct ingredient,
higher polygon degree and rarity raise power, durability and fire rate.
Ships orbit and fire automatically. Contact damages hulls. One breach
costs one of the core’s 12 integrity points, or two for armor. Later waves
mix attackers, increase their speed and durability, and add more intricate
shapes. The run ends when the black hole is destroyed.

## Capture and production

Graph edges can only connect transit points and the origin. Close a loop to
collect the colored cells whose centers lie inside. Overlapping loops count
each cell once. Opening a loop stops its production.

Empty loops dissolve on release. Shared boundaries and paths needed to
connect branches stay in place.

Each loop produces one resource. Its identity comes from the distinct
hue and side-count pairs inside it. A loop containing multiple types
produces a composite, with no separate ingredient payouts. Identical
combinations share a production rate. If loops nest, only the innermost loop
counts each cell. Splitting a loop recalculates production and keeps
the white path already produced. Ingredients sort by hue, then descending side count.

Each ingredient contributes `sides × polygon count × (1 + 0.08 × elevation)`
units per second. Elevation is hue divided by the greater of 285 and the
highest configured hue. Divide the combined rate by the cube of the number
of distinct ingredients. A pair runs at ⅛ speed and a triple at 1/27.

## White path

Start with 40 path. Every 100 world units of graph costs one path.
Dragging previews the cost. A stroke that exceeds the available path
after empty loops dissolve is rejected in full. Removing or shortening
paths frees their length. There is no passive refill. Restart plays the
same seed again and New seed starts a fresh world.

Production left after the shipyard allocation converts to white path. Every 400 units yield
1 path for common, 2 for uncommon, 3 for rare, 4 for epic or 5 for mythic.
Composites use the average multiplier weighted by each ingredient’s
production. On small screens choose Yield to see the rates.

Right-click inside a loop or on open ground to optimize the whole graph.
Multi-source A* reroutes paths between loops, letting connections move
along their boundaries. The solver alternates these searches with inward
shortcuts on every loop. It keeps endpoints, branch junctions and enclosed
resources. This is a length-reducing heuristic, not a proof of global
optimality. One undo restores the complete previous layout.

## Terrain and visibility

Six seeded profiles include curved ridges, crescents, forks, scalloped
massifs, tapered slopes and eroded chains. Wider gaps and a resource-free
starting area separate discoveries. The polygons follow elevation
contours, thinning and fading as they approach dark valleys. A ridge has
one hue and shape. A site normally holds 1–9 equal-sized polygons. Near
the crest, a site has a 0.2% chance of holding 32–40.

The power diagram uses squared distance minus the site weight
`min(880, 125 × (count − 4))`. Higher counts push boundaries outward.
The origin and transit sites have zero weight.

The map has no fixed boundary. Generation starts at the origin in chunk
(0, 0). Each chunk contains 15 × 11 sites. Coordinates and seed determine
its contents, including the buffer used to calculate shared borders.
The browser keeps the 32 most recently used chunks and stores the player
graph separately. Returning to a discarded chunk regenerates its terrain.

Zoom out to increase the visible distance. The minimum zoom is 25%
of the opening view. The center button returns to the selected point.

The fog fades with distance from the nearest point on the controlled graph.
Extending a branch reveals terrain and undoing it restores the fog.
Enclosed colors stay illuminated and brighten slightly until the loop opens.

## Resource 00

Start with 8 units in reserve. Every 35 path consumes one unit per second,
including branches, shared edges (charged once) and paths between loops.
Each productive loop supplies one unit per second plus a bonus of 0.2 per
rarity tier above Common, weighted by polygon count. Converting 10 units
to one path spends that reserve.

A deficit drains the reserve. At zero, the next section to fail thins and
turns dashed. Up to three connected edges break after six seconds. If the
deficit continues, up to six break four seconds later, then up to twelve
every two seconds. Cover upkeep to stop the cascade and reset its speed. Trim branches, tighten the graph or capture more colors.
Open tips fail first, then exposed edges of loops with the most perimeter
per unit of income. Longest edges break ties. A broken loop releases any
cells no longer enclosed. Undoing a failure restores the section with two
seconds to act if the deficit remains.

Upper tones drift out of tune as the reserve approaches zero. Opening the
menu or hiding the tab pauses both production and decay.

The graph uses static white SVG lines and nodes. The larger white node
marks the selection or the tip of the path being drawn.

## Share a world

Enter a name and press Return, then copy the URL. The seed reproduces
the starting world. Progress lasts until you reload or change worlds.

A seed can contain four fields separated by pipes, for example
`Prism|0,60,120,240,300|3,4,6,9|2`.

1. World name
2. Distinct integer hues from 0 to 359, defaulting to 20 steps of 15° (0–285°)
3. Distinct polygon side counts from 3 to 12, defaulting to that full range
4. Power from 0 to 6, defaulting to 1.45

Hues use seed order. Side counts are ranked from highest to lowest.
Each list uses zero-based weights `w(i) = (1 + i/4)^(-power)` divided by
their sum. The product of the two normalized weights gives the pair's
nominal probability. Below 0.05% is Mythic, below 0.15% Epic, below 0.4%
Rare, below 0.9% Uncommon, and the rest Common. These are distribution
weights across seeds. Local frequencies vary because nearby cells sample
related value and gradient noise fields. A single world may omit rare pairs.

## Development

Open index.html directly or run a local static server. Run `node world.test.js`
to check deterministic generation, configuration, connectivity, spatial
correlation and edge crossings. Run `node graph.test.js` and `node audio.test.js`
for enclosure, resources, flow and music tests. Run `node defense.test.js` for waves, fleet limits and survival. No build step is required.

world.js clips each region against weighted bisectors. A shared edge
enables a straight connection between the two generating sites in the
weighted Delaunay graph. game.js draws the clusters and handles graph editing.

GitHub Pages publishes the repository root on pushes to main.

## Sound

Sound defaults to on. Open Menu to mute it or change the volume. The menu plays steady
brown noise. Return to the map to hear resonant noise tuned to Camelot
1A, the initial and only option in the key selector.

Each connection plays a tone. Direction selects a scale degree, edge length
affects register and decay, and horizontal position controls stereo pan.
The latest 12 edges form a repeating phrase. The full graph shapes the
sustained tones and tempo. Branches introduce syncopation and cycles add
lower echoes. Undo and restart recompute the score.

audio.js generates all sound locally with the Web Audio API. If the browser blocks autoplay,
the first interaction starts playback. Audio suspends when muted or in a hidden tab.
