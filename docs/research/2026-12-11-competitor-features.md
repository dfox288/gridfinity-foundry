# Other Gridfinity tools, and what fits Foundry (2026-12-11)

A survey of the Gridfinity generators and planners online in December 2026. It lists what they have that Foundry does
not, and which of those fit Foundry, ranked.
The earlier comparison, of fewer tools, is in makerlab `gridfinity-foundry/notes/2026-11-03-comparison.md`.

How the tools were read:
- Pages and source on the web; I did not use any of the tools by hand.
- gridfinity.perplexinglabs.com had an expired certificate, so its row comes from search snippets.
- gridfinitylayouttool.com answered 429 (too many requests), so its row comes from its GitHub repository (content files of 2026-12-10).
- Printables blocks bots, so "what people print" comes from Thangs' all-time list and MakerWorld collections.

The best list of tools is https://github.com/jeffbarr/gridfinity-catalog ("Online Generators": about 25 new web tools in 2026).

## The tools

| Tool | What it is | State |
|---|---|---|
| Gridfinity Layout Tool (andymai), https://gridfinitylayouttool.com | planner, bin designer, baseplates, label maker; OpenCascade in the browser | 655 stars, pushed 2026-12-10; the closest and most complete competitor |
| Perplexing Labs, https://gridfinity.perplexinglabs.com | web front end over Rebuilt, Extended, GridPlates, GRIPS and more; STL only | closed source, the most recommended on Reddit |
| gridfinitygenerator.com | browser editor; boxes, plates, STL cutouts, collections; STL/STEP/GLB | freemium, changelog 2026-07 |
| Gridfinity Rebuilt (kennetek), OpenSCAD | the reference library: bins, 5 baseplate kinds | 2.3k stars, last push 2025-08 |
| Gridfinity Extended (ostat), OpenSCAD | what our bins are made from; lip styles, chambers, scoops, label styles, wall patterns, sliding lids, item holders | 952 stars, push 2026-09 |
| Gridmint, https://gridmint.net/en/ | planner like ours, DE/EN, 200+ ready inserts, photo inserts, Bambu project | new 2026-10 |
| Binforge, https://binforge.app | 6 part kinds, 80+ options, planner with gap fill, AI photo trace | new 2026-05 |
| Gridlab, https://gridlab.es/en/ | compartment editor, cradles and slots, photo trace with perspective fix, STEP | 2026-11, €2.99 a month |
| PrintParams, https://printparams.com/gridfinity/ | bins, plates, lids with finger recess, label plates, photo inlay | 2026-11 |
| Gridfinity Creator (jeroen94704) | CadQuery bins and plates, STL/STEP | pushed 2026-12-10 |
| MakerWorld Parametric Model Maker (e.g. models 466168, 481168) | Rebuilt/Extended in Bambu's customizer; Cullenect labels; Bambu 3MF | many, active |
| Photo-to-pocket sites (TracetoForge, GridPilot, Tracefinity, 3D MakerBench, FormSTL, Pocketry, …) | a tool photo becomes a fitted pocket bin | about 15 new in 2026 |
| Label-only sites (gridlabelstudio.com, nabulabels.com) | label PNG/SVG for P-touch and Dymo tapes | 2026 |

What people print most: racks for pliers and tweezers, hex bit holders, battery holders, divider bins, plain bins, stackable lids, baseplates, and fastener bins with labels.

## Feature matrix

Y yes, p partly, - no or not seen, ? not checked. GLT Layout Tool, PL Perplexing Labs, GG gridfinitygenerator.com,
EX Gridfinity Extended, GM Gridmint, BF Binforge, GLB Gridlab, FDY Foundry (FDY* = new on this branch).

| Feature | GLT | PL | GG | EX | GM | BF | GLB | FDY |
|---|---|---|---|---|---|---|---|---|
| Drawer planner, drag and drop | Y | p | p | - | Y | Y | Y | Y |
| Furniture presets | p | - | - | - | Y (many) | - | - | Y (ALEX, HELMER, MALM) |
| Drawer height check, stacking layers | Y | - | - | - | Y | - | - | Y |
| Bins proposed from the things' sizes | - | - | - | - | p | - | - | Y |
| Inventory list to bins | p | - | - | - | p | - | - | Y |
| Printable drawer map | - | - | - | - | - | - | - | Y |
| Label tab, swappable click labels | Y | Y | ? | Y | Y | ? | Y | Y (groove flex, Cullenect) |
| Removable dividers | Y | Y | - | Y | ? | ? | - | Y |
| Scoop or finger slide | Y | Y | Y | Y | Y | Y | Y | - |
| Magnets or screws in the bin base | Y | Y | Y | Y | Y | Y | ? | - (Reza: no magnets) |
| Wall patterns (hex, voronoi) | Y | Y | - | Y | Y | Y | - | - (honeycomb floor only) |
| Lids, friction or stacking | Y | Y | - | Y | Y | Y | - | Y (and hood lids) |
| Sliding, hinged or magnetic lids | Y | Y | - | Y | - | ? | - | - |
| Pocket from a photo | Y | - | - | - | Y | Y | Y | FDY* (shaped; a rectangle before) |
| Pocket from SVG/DXF, pen tool | Y | p | - | p | Y | Y | Y | - |
| 1:1 paper check of a pocket | - | - | - | - | - | - | - | FDY* (FormSTL has it) |
| Insert presets (bits, SD cards, batteries) | Y | Y | - | Y | Y (200+) | p | Y | Y batteries; FDY* SD, microSD, bits |
| Several different things in one pocket bin | Y | - | Y | - | Y | Y | Y | - |
| Weighted, screw-down, skeleton baseplates | Y | Y | p | Y | - | Y | - | p (all GridFlock options) |
| Plate split for the bed, connectors | Y | Y | Y | Y | Y | Y | Y | Y |
| STEP export | Y | - | Y | p | Y | - | Y | - |
| 3MF | Y | - | - | - | Y | Y | Y | Y |
| Bambu project with plates per colour | - | - | - | - | Y | - | - | Y |
| Filament grams | Y | - | - | - | Y | - | - | Y |
| Print time and cost | Y | - | - | - | Y | - | - | FDY* |
| Share link | Y | - | - | - | Y | - | Y | Y |
| Accounts, cloud sync, gallery | Y | p | Y | - | Y | - | Y | - (presets on the server) |
| Label printer tapes (P-touch, Dymo, Niimbot) | Y | - | - | - | - | - | - | - (makerlab label maker does it) |
| German | Y | - | Y | - | Y | - | - | Y |

## Shortlist for Foundry, ranked

The scores are for Reza. He prints on a Bambu P1S and X2D and plans whole drawers. He uses no magnets (gridfinity-bins Q2) and likes the chamfered, technical look.

| # | Feature | Value for Reza | Effort | Tonight |
|---|---|---|---|---|
| 1 | **Shaped pockets from the photo trace**: the traced outline itself as the pocket, not a box round it; finger notches where the thing is narrowest | high: the headline feature of 2026's tools, and our trace already gives the outline | medium | **built** |
| 2 | **Print time and cost** in the print list | medium: he plans whole drawers, and the time tells him how many nights a drawer takes | small | **built** (rough time, calibrated on 39 slicer runs) |
| 3 | **Card and bit inserts**: SD and microSD cards and 1/4" hex bits as presets of the battery bins, cards with room to pinch one out | medium: these are among the most-printed inserts, and they fit our cell bins with hoods | small | **built** |
| 4 | **1:1 paper check** of a traced pocket: print the A4 drawing and lay the thing on it before a 200 g print | medium, cheap | small | **built** |
| 5 | **Finger scoop** at the front of a bin (in nearly every other tool) | medium: small parts come out easier | medium: it meets our ribs and divider grooves at the front wall; needs a design and a test print | left: a question for Reza |
| 6 | **Several things in one pocket bin** (a tool set: wrench + bits + screwdriver), with the outlines moved by hand | high for tool drawers | large: an outline editor | left, the next step after 1 |
| 7 | **Bin labels to the label maker** (P-touch strips) | small to medium: Reza's makerlab label maker already prints P-touch; Foundry could hand it the labels | small | left: a question for Reza |
| 8 | **More furniture and boxes** (IKEA PAX/MAXIMERA, KALLAX boxes, Systainer, Packout) | small: only what he owns counts | small, but needs measured inner sizes | left |

Not a fit:
- Magnets in the bins (Reza uses none).
- STEP export (our pipeline makes meshes).
- Accounts and cloud sync (presets on his own server are enough).
- Wall patterns: they cost print time and do not match the plain technical look.
- Sliding or hinged lids: our hood lids cover the need.

## What was built (branch night-2026-12-11)

1. Shaped pocket bins: in the photo trace, "Shaped pocket bin".
   - Server: `POST /api/shapes` keeps the outline as `presets/shapes/<id>.json`; the bins are `pockets/print-shaped-bin-<id>-<w>x<d>x<u>.stl`.
   - Logic in `server/pocket_bin.py` (shape functions); tests in `server/test_shaped_bin.py` and `web/e2e/shaped.e2e.ts`.
   - The finger notches are now turned half a facet. Without that, one test outline left edges shared by four faces, so the bin was not closed. This affects the existing box pocket bins too.
2. Print time and cost under the filament total. Code in `web/src/lib/filament.ts`; test in `web/e2e/estimate.e2e.ts`.
3. SD, microSD and hex bit presets in Custom cells.
   - Code in `server/cell_layout.py`; slots for cards get 3 mm ribs.
   - Tests in `server/test_card_cells.py` and `web/e2e/cells.e2e.ts`.
4. The trace's SVG became a 1:1 paper check with a 100 mm bar.
