# Planar

[Watch Planar](https://or13.github.io/planar/)

Two slime molds, White and Black, compete for finite resources on an infinite seeded map. Both AI
networks play autonomously. Drag to pan, scroll or pinch to zoom and
press ◎ to fit the battlefield. Pause with Space or the Pause button.
The speed control cycles through 1×, 2× and 4×. Normal speed advances one deterministic tick every 1.5 seconds, making the same battle play out three times more slowly than before. The menu and hidden tabs
pause the simulation. Camera controls never affect decisions.

## Reading a battle

- The larger round nests are home patches. Capture the opposing home or outlast its health to win.
- Colored polygons occur only in resource patches. Supply and attack paths use only monochrome particles; triangle resources produce needle rushes, squares dense columns, pentagons forked eddies, hexagons swarms and heptagons rolling bursts. Hue band controls cadence and spacing, while the existing factor-affinity bonus boosts visible particle speed and density. Each tree supports 12 live links.
- Feeding spreads smaller fibers through the patch. Cells darken as they run dry. Capture never replenishes a patch.
- Every battle lane drains both sides. The moving white front pushes toward the weaker hub. Hubs cut off from home lose their supply.
- The single white-versus-black bar shows the two networks’ relative reserves. Hover over a discovered patch to see the remaining amount. Open Menu for health, links and unmet needs.

## Factors and colors

Hue bands are numbered 1–24 in 15° steps from red. Each attacker compares
its polygon’s side count with the opposing color number. A greatest common
divisor of one adds nothing. A shared factor adds 0.45, or 1.05 if the
side count divides the color number exactly. For example, against color 12,
a triangle earns 1.05, a heptagon gets zero, and against color 10 a
hexagon earns 0.45. Hover over a contested fiber to see both bonuses.

Both AIs consider those matchups when expanding. Supplies, health, active
branches and concentration of force also affect combat. Shapes request
colors and colors request shapes. Spent patches stop satisfying needs.
An exhausted or unbalanced mold can collapse. Replay repeats the seed.

## Terrain

The simulation reveals neighboring patches as each mold expands. The
viewer loads independent chunks while panning and uses sampled range
markers at distant zoom levels. Each patch’s hub is the cell nearest
its centroid. Both networks use the same noncrossing routes between
hubs. The underlying graph stays planar while the rendered fibers
wander and split; each contested edge shares a single curved centerline. New branches and feeding roots extend progressively; contested fronts interpolate between simulation ticks. Existing particle paths retain their animation phase. The camera eases toward expanding territory without changing orientation until you pan or zoom.

Six seeded profiles include curved ridges, crescents, forks, scalloped
massifs, tapered slopes and eroded chains. Wider gaps and a resource-free
starting area separate discoveries. Resource glyphs follow elevation contours, thinning and fading as they approach dark valleys. Cell boundaries are invisible; hover still inspects the underlying patch. A ridge has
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
replays, resource balance, contact and planar connectivity. Run `node particle-profile.test.js` for all 120 shape/color particle profiles. No build step is required.

world.js clips terrain against weighted bisectors. graph.js supplies tree
and matching rules. battle.js advances both AIs in fixed deterministic ticks; the renderer presents them every 1.5 seconds at normal speed.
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
