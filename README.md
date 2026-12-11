# Gridfinity Foundry

Plan a drawer full of Gridfinity bins in your browser: generate the baseplate, split it for your print bed, drop bins
onto it, and download everything as STL files or as a Bambu Studio project with the build plates already laid out.

![Layout](docs/layout.png)

## What it does

- **Baseplates** with every option of [GridFlock](https://github.com/yawkat/gridflock) (magnets, puzzle connectors,
  fillers, walls, screws, lightweight mode, …), rendered live by native OpenSCAD. The plate is split into pieces that fit
  your print bed; explode them, see each piece's size, download all pieces or one.
- **Layout**: enter your drawer size and pick your printer, then click or drag bins from the library onto the plate. Bins
  snap to the 42 mm grid (half-cell bins to half cells), never overlap, and can be turned, moved, copied, coloured and labelled ("M3 screws"; the label shows on the bin and in the print list)
  (Bambu Lab filament colours, PLA Basic/Matte, PETG). Undo and redo, keyboard shortcuts, camera views.
- **Drawer planner**: a project holds several drawers, each with its own size and layout (tabs above the 3D view).
  Common furniture is built in (IKEA ALEX with 5 or 9 drawers, HELMER, MALM 80) and sets the inner size, or all its
  drawers at once. The print list and the downloads cover one drawer or all of them, with a baseplate per drawer.
- **Fill gaps** fills every free spot of the drawer with the biggest bin of the chosen type and height that fits
  (up to a size you pick, e.g. 2×2); one undo takes them all back.
- **Examples**: an empty layout offers two example drawers (screws in an IKEA ALEX, electronics in a HELMER) to start
  from.
- **Drawer height**: give the drawer's inner height and bins that would stick out are framed in red (heights measured
  from the bins' meshes, standing in the baseplate).
- **From your inventory**: paste what you want to store (one thing per line) or upload a CSV (a template to download);
  each line gets a suggested bin (size and height guessed from the words, the count and a length in cm, English and
  German), you check the guesses, and the bins are placed and labelled in the drawer; what does not fit goes into a
  new drawer.
- **Stacking**: bins can stand on bins. Pick a layer (Floor, 2, 3, 4) and place on top of the bins below; a stacked bin
  needs bins of equal height under its whole footprint. Other layers are shown faded, the drawer height check counts the
  whole stack, and the drawer map has a page per layer.
- **Your own bins**: drop any Gridfinity STL onto the plate (or into the Community section). It is centred, measured
  against the grid and added to the library on the server with your name, for everyone using that installation.
- **Engraved labels**: every labelled flex bin gets its flex label with the text engraved (sized to fit), in the print
  list and in the downloads.
- **Dividers and labels** from the default library can be added to the print list (with "+ Dividers" / "+ Label" on a
  bin, or from the parts list).
- **Lids**: every bin can get a lid in its card: a friction lid with a flat top or with a Gridfinity grid on top (a bin
  stands on it), or a hood lid of any height (in mm or in 7 mm units) for what sticks out of the bin. The lid is drawn on
  the bin, counted in the drawer height, and printed with it (in the bin's colour, laid the way it prints). A bin stacked
  on a stacking lid or stacking hood stands in its grid, that much higher; a flat lid carries no bin. The drawer map
  marks the bins with a lid (a hood with its height), and hood lids of any height are loose parts too.
- **Batteries**: bins for AA cells (16 or 22), AAA cells (16 or 25) and for coin cells (CR2032/2025/2016, LR44), the cells standing in
  pockets in a solid 3U bin; each is placed with the hood lid that covers its cells.
- **Cards and bits**: the batteries tab's "Custom cells" also has SD and microSD cards (standing in slots with 3 mm
  between them, so one can be pinched out) and 1/4" hex bits (25 and 50 mm), each with the hood that covers them.
- **Bins for your things**: type what you want to store with its size ("bar magnet 65x10x2 x12", "disc magnet d8x3
  x100", words flat, stand, lid, precious; German words too) and get ranked bins the app can make: plain bins (the pose,
  rows, layers, headroom), cell bins with a hood for long or round things, a divided bin for several small things, and
  pocket bins (one fitted pocket per thing, with finger notches) for precious things. "Place" puts them into the drawer,
  labelled and with their lids. The rules run in the browser (`web/src/lib/proposer.ts`, a port of makerlab's
  `bin_proposer.py`; reading sizes from Homebox stays in that local tool).
- **Photo trace**: photograph a thing on a white A4 sheet; the page finds the sheet and the thing's outline in the
  browser (OpenCV.js, loaded only when the trace opens). "Shaped pocket bin" makes a pocket bin whose pockets have the
  thing's own outline (plus the clearance), turned to fit, with two finger notches where the thing is narrowest near
  its middle; "Rectangular pocket" a box pocket round it. The traced outline also downloads as JSON, and as an A4
  drawing at 1:1 with a 100 mm bar: print it at 100 % and lay the thing on it before printing the bin.
- **Filament estimate**: grams per line of the print list and the total in grams and metres, from the solid volume of
  each part (infill makes the real amount somewhat lower).
- **Print time and cost**: under the filament total, a rough print time (1.6 min per cm³ of solid volume plus 6 min
  per plate, from Bambu Studio slices of earlier Gridfinity prints on a P1S at 0.20 mm) and the filament cost at a
  price per kg you set (kept in the browser, 20 €/kg to start).
- **Drawer map**: a printable top view of each drawer (A4, one page each) with every bin's label, to stick inside the
  cabinet.
- **Downloads**: a print list with counts and filaments; a zip of all STL files; a Bambu Studio project (.3mf) with every
  part packed onto build plates of your printer's size, one plate per colour, or one file per plate.
- **Printers**: every Bambu Lab printer and nozzle from Bambu Studio's profiles sets the bed size. A Bambu project needs
  a template of that printer's settings (see below); the P1S 0.6 mm one is included.
- **Share links**: "Share" copies a link that holds the whole project (baseplate, drawers, bins, labels, colours) in
  the URL itself; whoever opens it gets the project, without signing in and without anything stored on the server.
  A traced shape travels in the link too, so a shaped pocket bin opens on any installation of the app (where sign-in
  is on, making the shape there needs a signed-in visitor).
- **Presets** for plates and layouts, saved on the server. English and German. Light and dark theme.

![Baseplate](docs/baseplate.png)

## Run it

```
docker run -d -p 127.0.0.1:8742:8080 -v ./presets:/data/presets -v ./uploads:/data/uploads ghcr.io/dfox288/gridfinity-foundry
```

or from a checkout:

```
docker compose up -d --build                     # http://localhost:8742
```

Runs on Linux (amd64) and macOS (Apple Silicon). Settings in `compose.yaml`:

- `STUDIO_BIND=0.0.0.0` to open it to other machines on your network (it listens on localhost by default).
- On Linux, `STUDIO_UID=$(id -u) STUDIO_GID=$(id -g)` so the presets and uploads it writes belong to you.

Saved presets go to `presets/`, uploaded bins to `uploads/`.

A public installation in Germany needs an imprint and a privacy notice: put `imprint.de.md`, `imprint.en.md`,
`privacy.de.md` and `privacy.en.md` (Markdown) into `LEGAL_DIR` (default `/data/legal`); the app then links them in the
top bar and serves them at `/imprint` and `/privacy`. The fonts are bundled, so the app itself makes no requests to
third parties.

## The default library

The bins are made on demand: every size from 0.5 to 6 cells, 3 to 18 units high, hex and solid, in both label systems,
with dividers to match (`server/catalog.py`, about a second per bin the first time it is needed, then cached; set
`CACHE_MAX_MB`, default 2000). They are light Gridfinity bins (made with
[Gridfinity Extended](https://github.com/ostat/gridfinity_extended_openscad)) with two additions: divider ribs at the
joints between cells with a groove in the floor, so a loose divider slides in at every cell joint, and a honeycomb per
cell. Two label systems:

- **groove**: a groove all round the inside of the lip; a flex label springs into it when you want one, the bin stays
  stackable.
- **click**: a socket on a shelf in one corner for [Cullenect V2](https://makerworld.com/en/models/446624) click labels.

Dividers fit both. The labels in `library/labels/`: flex labels for the groove bins (fit 0.2), lip plugs (fit 0.6) and
glue labels for plain light bins, all tested; the corner labels with a tab divider are still being tested.

Lids (`generator/scad/click_lid.scad`) are made on demand too: one friction lid per footprint that fits every bin of it
(a ring pressed 0.1 mm into the lip), and hood lids with the same seat and a hood 2 to 120 mm high over the lip. A hood
is a stiff box that cannot peel off like a flat lid, so its ring sits 0.05 mm off the lip (HOOD_FIT -0.05, not pressed in;
Reza 2026-12-08: the hoods with 0.1 needed pliers; the hood fit test picked the 0.05 gap). Every hood has a finger recess in the middle of its front wall (20 mm wide, 2.4 mm deep, open at the bottom), so a tight hood
lifts off easily.

The battery and coin cell bins are ready-made files in `library/cells/` (listed in `cells.json` with the hood height
their cells need: the cell tops plus 1.5 mm, rounded up to whole 7 mm units; custom cells get their hood the same way).

## Bambu Studio projects and printer templates

Bambu Studio only keeps the build plates of a project that carries printer settings, and it refuses settings that
were not written by Bambu Studio itself. So each printer needs a template: a project saved by Bambu Studio for that
printer. Its printer and process settings are kept; the filament settings are rebuilt for the colours of your layout.

To add a printer: in Bambu Studio select the printer, your process and filament, put any object on the plate, save the
project, and copy `Metadata/project_settings.config` out of the .3mf (it is a zip) to
`templates/<printer preset name>.json`, e.g. `templates/Bambu Lab A1 0.4 nozzle.json`. Printers without a template still
get the per-plate download, without settings.

## Development

- `server/`: plain Python (no packages): OpenSCAD renders, the library, presets, uploads, zip and 3MF export. The API is
  described at the top of `server/app.py`.
- `web/`: Vite, React, three.js (react-three-fiber, drei), zustand. `pnpm install && pnpm dev` against a server on :8742.
- The Docker build fetches GridFlock, Gridfinity Extended and Bambu Studio's printer profiles at pinned versions.
- Tests: `pnpm test` runs the unit tests (vitest, `src/**/*.test.ts`: placement, fill, grid, filament); the Docker
  build runs them too. `pnpm e2e` runs the browser checks in `e2e/` (Playwright) against a running app
  (`docker compose up -d --build`; `E2E_URL` for another address; `npx playwright install chromium` once).
- Server tests: `python3 -m unittest discover -s server -p 'test_*.py'` (baseplate pieces in the 3MF: one closed
  body each, no non-manifold edge; the GridFlock part needs OpenSCAD and `GRIDFLOCK_DIR`, else it is skipped).
- Photo trace: OpenCV.js is not in git (10 MB): `sh web/scripts/fetch-opencv.sh` once for `pnpm dev`; the Docker build
  fetches the same file (sha256-checked) to `/vendor/opencv-4.10.0.js`. It needs `'unsafe-eval'` and
  `'wasm-unsafe-eval'` in `script-src` (and `data:` in `connect-src`) if a Content-Security-Policy is ever set in front.
- Pocket bins: `pockets/print-pocket-bin-<l>x<w>x<h>-<w>x<d>x<u>.stl` (or `d<D>x<h>`), `server/pocket_bin.py` +
  `generator/scad/pocket_bin.scad`, rendered on demand like the cell bins (a GET under `/files/bins/`).
  Shaped pocket bins: the page posts the traced outline to `POST /api/shapes`, the server keeps it as
  `presets/shapes/<id>.json` (the id a hash of the outline and the height) and renders
  `pockets/print-shaped-bin-<id>-<w>x<d>x<u>.stl`; the proposer's line carries `shape:<id>`. Projects (presets, the
  draft, share links) carry each outline they use as `shapes: {<id>: {h, n, p}}` (`web/src/lib/shapes.ts`: the kept
  outline in 0.01 mm steps, as differences); before such a project is shown, the page posts back the outlines the
  server lacks with their id (`POST /api/shapes {id, outline, h, name}`), and the server takes one only if the id is the
  hash of its outline and height. Older links without outlines open where the shape is kept; elsewhere the page says
  which shapes it could not make. Posting a shape is a write (sign-in when `USER_HEADER` is set); over 5000 shapes the
  least used go, never one a saved layout preset uses, and a bin rendered once is served even without its record.
- `web/src/lib/cellLayout.ts` is a port of `server/cell_layout.py` for the proposer; `cellLayout.test.ts` checks it
  against the server's answers (`web/scripts/cell_fixtures.py` writes the fixtures).
- In the browser console, `studio` is the store and `foundryControls` the camera controls.

## Credits and licence

Gridfinity Foundry is GPL-3.0 (see `LICENSE`). It builds on:

- [Gridfinity](https://gridfinity.xyz) by Zack Freedman.
- [GridFlock](https://github.com/yawkat/gridflock) by Jonas Konrad (MIT / CC-BY 4.0), with
  [gridfinity-rebuilt-openscad](https://github.com/kennetek/gridfinity-rebuilt-openscad) (MIT): the baseplates.
- [Gridfinity Extended](https://github.com/ostat/gridfinity_extended_openscad) by ostat (GPL-3.0): the bins.
- [Cullenect labels](https://github.com/CullenJWebb/Cullenect-Labels) by Cullen J Webb (MIT): the label socket.
- [Bambu Studio](https://github.com/bambulab/BambuStudio) (AGPL-3.0): printer profiles and filament colours, read at
  build time.
