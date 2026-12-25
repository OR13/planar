# Planar

[Play Planar](https://or13.github.io/planar/)

Start at the black cell. Choose a neighbor on a dashed line to connect its
center. Select a claimed cell to branch or connect two already claimed
neighbors to close a loop. Reach all 165 cells. Drag to pan, scroll to zoom,
or use the on-screen controls. Undo removes the last edge.

## Share a world

Enter a name and press Return, then copy the URL. The seed reproduces
the starting world. Progress lasts until you reload or change worlds.

A seed can contain four fields separated by pipes, for example
`Prism|0,60,120,240,300|3,4,6,9|2`.

1. World name
2. Distinct integer hues from 0 to 359, defaulting to 24 steps of 15°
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

world.js clips a rectangle against site bisectors. A shared Voronoi edge
enables a straight connection between the two generating sites in the
Delaunay graph. game.js draws the clusters and handles graph editing.

GitHub Pages publishes the repository root on pushes to main.

## Sound

Use the speaker button or Menu to enable sound. The menu plays steady
brown noise. Return to the map to hear resonant noise tuned to Camelot
1A, the initial and only option in the key selector.

Each connection plays a tone. Hue selects a scale degree, side count
affects register and decay, and horizontal position controls stereo pan.
The latest 12 edges form a repeating phrase. The full graph shapes the
sustained tones and tempo. Branches introduce syncopation and cycles add
lower echoes. Undo and restart recompute the score.

audio.js generates all sound locally with the Web Audio API. Audio starts
off on each page load and suspends when muted or in a hidden tab.
