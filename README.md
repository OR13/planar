# Planar

[Play Planar](https://or13.github.io/planar/)

Start at the black cell. Choose a bright diamond to start a path or a white ring to claim a cell.
Select a solid white point to branch or connect two already claimed
neighbors to close a loop. Expand as far as you like. Drag to pan, scroll to zoom,
or use the on-screen controls. Undo removes the last edge.

## Terrain and visibility

Seeded displacement bends the site layout, while a minimum separation
keeps neighboring centers distinct. Widely spaced local peaks seed
color patches. A site becomes dark transit space when it is too far
from the nearest peak or lies between competing peaks.

The default elevation palette runs from red at the bottom to violet
at the top. A patch uses one hue and one polygon shape. Its center has
5–10 polygons, with a 0.2% chance of a dense center with 32–40. As
distance from the center increases, the polygons fade toward black and
their count falls to as few as one. Polygons form rings on peaks and
follow curved contours along the slopes. When a contour will not fit,
the shapes pack into the cell. All polygons in a cell have equal size.

The power diagram uses squared distance minus the site weight
`min(880, 125 × (count − 4))`. Higher counts push boundaries outward.
The origin and transit sites have zero weight.

Every site participates in the graph. Follow bright diamonds to trace
a path of any length, then choose a white ring to finish. You can also
choose a ring one diamond away to cross that diamond automatically.
Transit sites stay unclaimed, and each can carry one connection.
Undo backs up one unfinished step or removes one completed connection.
Cancel or Escape discards the entire unfinished path.

The map has no fixed boundary. Generation starts at the origin in chunk
(0, 0). Each chunk contains 15 × 11 sites. Coordinates and seed determine
its contents, including the buffer used to calculate shared borders.
The browser keeps the 32 most recently used chunks and stores the player
graph separately. Returning to a discarded chunk regenerates its terrain.

Zoom out to increase the visible distance. The minimum zoom is 25%
of the opening view. The center button returns to the selected point.

The fog fades with distance from the nearest point on the controlled graph.
Extending a branch reveals terrain and undoing it restores the fog.
Claimed cells lose their borders. Their polygons retain a faint tint
of their original color. Candidate rings glow inward around black centers.

## Share a world

Enter a name and press Return, then copy the URL. The seed reproduces
the starting world. Progress lasts until you reload or change worlds.

A seed can contain four fields separated by pipes, for example
`Prism|0,60,120,240,300|3,4,6,9|2`.

1. World name
2. Distinct integer hues from 0 to 359, defaulting to 20 steps of 15° (0–285°)
3. Distinct polygon side counts from 3 to 12, defaulting to that full range
4. Power from 0 to 6, defaulting to 1.45

Each list uses zero-based weights `w(i) = (1 + i/4)^(-power)` divided by
their sum. The product of the two normalized weights gives the pair's
nominal probability. Below 0.05% is Mythic, below 0.15% Epic, below 0.4%
Rare, below 0.9% Uncommon, and the rest Common. These are distribution
weights across seeds. Local frequencies vary because nearby cells sample
related value and gradient noise fields. A single world may omit rare pairs.

## Development

Open index.html directly or run a local static server. Run `node world.test.js`
to check deterministic generation, configuration, connectivity, spatial
correlation and edge crossings. No build step is required.

world.js clips each region against weighted bisectors. A shared edge
enables a straight connection between the two generating sites in the
weighted Delaunay graph. game.js draws the clusters and handles graph editing.

GitHub Pages publishes the repository root on pushes to main.

## Sound

Sound defaults to on. Use the speaker button or Menu to mute it. The menu plays steady
brown noise. Return to the map to hear resonant noise tuned to Camelot
1A, the initial and only option in the key selector.

Each connection plays a tone. Hue selects a scale degree, side count
affects register and decay, and horizontal position controls stereo pan.
The latest 12 edges form a repeating phrase. The full graph shapes the
sustained tones and tempo. Branches introduce syncopation and cycles add
lower echoes. Undo and restart recompute the score.

audio.js generates all sound locally with the Web Audio API. If the browser blocks autoplay,
the first interaction starts playback. Audio suspends when muted or in a hidden tab.
