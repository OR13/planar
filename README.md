# Planar

[Watch Planar](https://or13.github.io/planar/)

Frost and Ember compete for colored patches on a seeded map. Both AI
networks play autonomously. Drag to pan, scroll or pinch to zoom and
press ◎ to fit the battlefield. Pause with Space or the Pause button.
The speed control cycles through 1×, 2× and 4×. The menu and hidden tabs
pause the simulation. Camera controls never affect decisions.

## Reading a battle

- Diamonds mark permanent home patches. Rings mark other hubs.
- Solid lines carry supply. Each tree can sustain 12 links. Both AIs
  prune local branches to make room for connections between hubs.
- Dashed lines are battle lanes. Each active lane spends reserves on
  both sides. The moving white front advances toward the weaker hub.
  A breakthrough takes the patch or neutralizes it at capacity.
- The two bars show reserves. Hover over a patch for its yield and
  rarity. Open Menu for health, link counts and unmet needs.

Each patch supplies resources based on shape and size. Shapes request
colors and colors request shapes. Each AI weighs missing traits, yield,
distance and enemy contact before expanding. Unmet needs and exhausted
reserves weaken the tree. A collapse forces a retreat, and any patch cut
off from home becomes neutral. Defending a larger territory costs more.
The protected homes keep the match running through repeated reversals.

## Terrain

Each match samples up to 17 patches near the origin of the seeded world.
A patch uses the cell closest to its centroid as its hub. Both AIs use
the same noncrossing routes between hubs. Each controls a minimum
spanning tree over its connected routes. The camera fits the same field
in portrait or landscape orientation.

Six seeded profiles include curved ridges, crescents, forks, scalloped
massifs, tapered slopes and eroded chains. Wider gaps and a resource-free
starting area separate discoveries. The polygons follow elevation
contours, thinning and fading as they approach dark valleys. A ridge has
one hue and shape. A site normally holds 1–9 equal-sized polygons. Near
the crest, a site has a 0.2% chance of holding 32–40.

The power diagram uses squared distance minus the site weight
`min(880, 125 × (count − 4))`. Higher counts push boundaries outward.
The origin and transit sites have zero weight.

## Share a world

Enter a name and press Return, then copy the URL. The seed reproduces
the battle from its opening moves. Restart replays the same decisions.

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
for trees, matching, decay and music tests. Run `node battle.test.js` for
replays, resource balance, contact and planar connectivity. No build step is required.

world.js clips terrain against weighted bisectors. graph.js supplies tree
and matching rules. battle.js advances both AIs at fixed half-second steps.
game.js handles rendering, playback and camera input.

GitHub Pages publishes the repository root on pushes to main.

## Sound

Sound defaults to on. Open Menu to mute it or change the volume. The menu plays steady
brown noise. Return to the map to hear resonant noise tuned to Camelot
1A, the initial and only option in the key selector.

Each connection plays a tone. Direction selects a scale degree, edge length
affects register and decay, and horizontal position controls stereo pan.
The latest 12 edges form a repeating phrase. Both trees shape the
sustained tones and tempo. Branches introduce syncopation and active
battle lanes increase tension.

audio.js generates all sound locally with the Web Audio API. If the browser blocks autoplay,
the first interaction starts playback. Audio suspends when muted or in a hidden tab.
