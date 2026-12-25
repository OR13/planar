# Planar

[Play Planar](https://or13.github.io/planar/)

Build a short tree connecting colored cells to the origin. Click a colored
cell to add the shortest route from the connected tree. Drag from a white
node to choose your own route. Click or use Tab and Enter for single steps.
Drag empty ground to pan, scroll or pinch to zoom, and press ◎ to center.

Right-click a node to remove it. Removing the origin moves it to a surviving
neighbor when possible. Detached branches still cost upkeep. Reconnect them
to restore production. Undo restores a stroke or edit with ⌘Z or Ctrl+Z.

## Cycles and branches

A cycle drains up to two Resource 00 immediately. The dashed cycle begins
breaking after three seconds even with a full reserve. Cut a dashed edge
with a right-click or use Tighten tree. Undo does not refund the penalty.

Only directly connected resource cells generate materials. Every independent
branch leaving the origin combines its connected cells into a recipe.
A branch with multiple color–shape pairs yields one composite. Repeated
recipes pool output. Redundant edges do not unlock effects.

Each ingredient contributes `sides × polygon count × (1 + 0.08 × elevation)`
units per second. Elevation is hue divided by the greater of 285 and the
highest configured hue. Divide the combined rate by the cube of the number
of distinct ingredients. A pair runs at ⅛ speed and a triple at 1/27.

## Recipes and supply

Separate branches give independent production. Mix distinct hue and side-count
pairs within one branch for a slower composite. Special effects apply across
the graph while any branch supplies them. Duplicate sources provide backup.
The drag preview shows which effects would start or stop.

| Path length | Supply needed beyond this point | Effect |
| --- | --- | --- |
| 60 | Two distinct pairs anywhere | Diversity |
| 100 | Two pairs on one branch | Composite production |
| 135 | Alloy, two side counts on one branch | 20% lower base upkeep |
| 165 | Lens, two hues at least 60° apart on one branch | 35% farther vision |
| 210 | Capacitor, three pairs on one branch | Reserve capacity rises to 32 |

Each missing supply costs an additional 1 Resource 00 per second per 70
path above its threshold, prorated. The game skips requirements unavailable
in the seed palette. Losing the last Capacitor cuts stored reserves to 20
if they were higher. Discoveries stay listed until restart.

## White path

Start with 40 path. Every 100 world units of graph costs one path.
Dragging previews the cost. A stroke that exceeds the available path
is rejected in full. Removing or shortening
paths frees their length. There is no passive refill. Restart plays the
same seed again and New seed starts a fresh world.

Resources immediately convert to white path. Every 400 units yield
1 path for common, 2 for uncommon, 3 for rare, 4 for epic or 5 for mythic.
Composites use the average multiplier weighted by each ingredient’s
production. On small screens choose Yield to see the rates.

Right-click open ground or use Tighten tree to reduce total length.
The solver removes cycles with a minimum spanning forest, prunes unused
transit tips when resource terminals are connected and compares this with a
tree grown by repeatedly routing to the nearest outstanding terminal.
It keeps the shorter network. This heuristic does not guarantee a global
minimum with optional transit points. Rerouting can change branch recipes.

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
Connected colors brighten slightly until disconnected.

## Resource 00

Start with 8 units in reserve. Storage is capped at 20. Every 35 path consumes one unit per second,
including detached branches. A connected deposit pays 0.36 per second
plus 0.012 per connected polygon up to 20 polygons and an additional 0.1
per rarity tier above Common. Cells in the same deposit share its base
payment. Converting 10 units to one path spends that reserve.

A deficit drains the reserve. At zero, up to three connected edges fail after
six seconds. If the deficit continues, up to six break four seconds later,
then up to twelve every two seconds. Cover upkeep to stop the cascade.
The drag preview includes new income from connected deposits and shows
how long the reserve and grace period will last. The sidebar shows how
much length the current graph can sustain or needs to shed. Trim branches, tighten the graph or capture more colors.
Detached edges and empty tips fail first. Any resources cut off from the
origin stop producing. Undoing a failure restores the section with two
seconds to act if the deficit remains.

Upper tones drift out of tune as the reserve approaches zero. Opening the
menu or hiding the tab pauses both production and decay.

The graph uses static white SVG lines and nodes. The larger white node
marks the selection or the tip of the path being drawn.

## Share a world

Enter a name and press Return, then copy the URL. The seed reproduces
the starting world. Progress lasts until you reload or change worlds.

A seed can contain four fields separated by pipes, for example
`Prism|0,60,120,240,300|3,4,6,7|2`.

1. World name
2. Distinct integer hues from 0 to 359, defaulting to 20 steps of 15° (0–285°)
3. Distinct polygon side counts from 3 to 7, defaulting to that full range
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
for trees, resources, decay and music tests. No build step is required.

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
