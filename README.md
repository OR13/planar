# Planar

[Play Planar](https://or13.github.io/planar/)

Click or tap any colored cluster to connect it to your tree. Hover to
preview the route. The game finds the shortest added path from anywhere
on the connected tree to any cell in the cluster. Existing branches
are free to reuse. Selecting a connected cluster adds no extra links.
Drag anywhere to pan. Dim dots mark transit cells used by automatic routes.

## Balance

A shape asks for a color and a color asks for a shape. Requests come from
nearby terrain. Each deposit counts once, even if you connect several of
its cells. A connected match satisfies all requests for that trait. A
deposit that answers a request creates no new requests on that move.
Select a request to locate a match. Any deposit with that trait will do.

Green means the tree is recovering or at full health. Missing matches
or disconnected branches drain health. Longer trees with more missing
matches lose health faster. Amber shows time to failure and turns red at
30% health. Dashed links break when time runs out. Repeated failures
can take 3, 6, then 12 links. Closing a loop costs 15 health and starts
a separate three-second countdown. The menu pauses play.

## Routing

Double-click or double-tap the map, or press B with the map focused.
The game cuts cycles, rejoins detached trees and routes to nearby matches.
An empty tree starts with the nearest deposit. A balanced tree with
deposits only looks for shorter routes. The search uses shortest paths
from the connected tree, with up to eight additions of at most 3,600
world units each for matching. This local strategy can miss a globally
shorter tree. Undo restores the previous layout in one step.

Right-click a loop edge to cut it, a node to prune it, or open ground
to shorten the tree. Use Cmd/Ctrl+Z or Undo in the menu.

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
for trees, matching, decay and music tests. No build step is required.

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
