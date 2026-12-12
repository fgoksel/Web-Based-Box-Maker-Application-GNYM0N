# Web-Based Box Maker

A browser-based tool that turns a few parameters (box size, material thickness, kerf, dividers, lid) into a **ready-to-cut, finger-jointed laser-cutting layout**. It shows the box in 3D, packs the flat panels onto a sheet, and exports a standard SVG.

Everything runs in the browser. There is no server, no database and no account.

**Author:** Ferhat Göksel

---

## Contents

1. [Features](#features)
2. [Quick start](#quick-start)
3. [Using the application](#using-the-application)
4. [Project structure](#project-structure)
5. [Architecture](#architecture)
6. [How the algorithms work](#how-the-algorithms-work)
7. [Project file format (JSON)](#project-file-format-json)
8. [Validation](#validation)
9. [Testing](#testing)
10. [Development phases](#development-phases)
11. [Known limitations and further work](#known-limitations-and-further-work)

---

## Features

| Area | What it does |
|---|---|
| Parametric box | Width, depth and height, with separate frame, base and divider thicknesses, a kerf value and a fit clearance. |
| Finger joints | Walls, base and lid are cut with tabs and matching slots that fit together. Finger width adapts to the edge length and material thickness. |
| Dividers | A grid of column and row dividers, optionally lower than the walls. The compartments are either equal or have exact sizes that you type in, and the box can be sized to fit them. Dividers cross-halve (interlock) at every crossing. |
| Lid | Optional lid built the same way as the tray, with a clearance tolerance. |
| 3D preview | Rotatable, zoomable model with numbered parts. Wireframe, explode and reset-camera controls. Clicking a part in the list highlights it. |
| Sheet layout | Panels are packed onto A4, A3, A2, A1 or a custom sheet size, with a configurable gap, using one of three packing methods (MaxRects, Skyline, Guillotine). Overflowing panels are reported. Panels can optionally be grouped by material thickness. |
| Layout search | An option that tries many placement orders with every packing method and keeps the tightest layout. It is never worse than packing once, and on 300 random boxes it needs about 5% less sheet. |
| Common-line cutting | An option that spaces the parts by the kerf so that where two parts touch, their cut outlines lie on one another and that line is cut once. On 300 random boxes about 15% of the cut length is cut once and the estimated job time falls by about 14 to 16%. |
| Engraved label | A line of text on any face (front, back, left, right, bottom or the lid top), shown on the 3D model and written to the SVG as a separate engrave layer. |
| Cutting time | The parts are written to the SVG in an order that keeps the laser head's travel short, and each outline starts at its nearest corner. The application shows the cutting length, the travel with and without that ordering, and an estimated time from the speeds you enter. *Tight spacing* sets a small gap between parts. |
| SVG export | One cut path per part, in cutting order, with part numbers, redundant points removed and kerf compensation applied. |
| Save and load | The whole design is saved to and loaded from a JSON file. |
| Live update | Once a box has been generated, changing a value rebuilds the model (and the sheet layout) automatically after a short pause. This can be switched off. |
| Validation | Invalid input is rejected with a message and a highlighted field. |

---

## Quick start

You need **Node.js 20.19 or newer** (or 22.12 or newer), which is what the build tool, Vite 8, requires.

```bash
npm install      # install dependencies (once)
npm run dev      # start the app, then open the printed address (http://localhost:5173)
npm test         # run the automated tests
npm run benchmark  # compare the packing methods, the layout search, the cutting time and shared cut lines on 300 random boxes
npm run build    # type-check and build a static version into dist/
```

The build output in `dist/` is a plain static website that can be hosted anywhere.

---

## Using the application

1. **Enter the parameters** in the left panel: box dimensions, material thicknesses, kerf, joint style, and the optional lid and dividers.
2. **Generate** builds the panels and shows the 3D model.
3. Use **Wireframe**, **Explode** and **Reset Camera** to inspect the model. Click a part in the list on the right to highlight it. If the browser has no WebGL, the 3D view is switched off and the parts list, the sheet layout and the exports still work.
4. Choose a **sheet size** (or *Custom size* with its own width and height) and a gap in the right panel, pick a **packing method**, then run **Bin Packing**. Switch to **Sheet Layout** to see the arrangement and the sheet efficiency.
5. Turn on **Separate by Thickness** if you cut different thicknesses from different sheets.
6. **Export SVG** to get the cut file.
7. **Export JSON** saves the design, as it is on screen, so it can be saved before the first Generate. **Import JSON** loads one back.

**Keyboard.** Tab moves through the fields, the switches and the buttons; Space or Enter turns a switch on or off, Ctrl+Enter runs Generate, and Esc closes the import window. Every field has a label that names it, a field with a wrong value is marked as invalid, and the reason is announced to screen readers.

**Cutting time.** After packing, the *Cutting* section on the right shows the length that will be cut, the travel of the head without cutting for the parts in their listed order and in the optimised order, and an estimated time. The time uses the *Cutting Speed* and *Travel Speed* you type; the starting values (10 and 200 mm/s) are only typical figures, so enter your machine's own. *Optimise cut order* decides the order in the exported SVG. **Tight spacing** next to the packing method sets the gap between parts to twice the kerf, at least 1 mm, which keeps a thin web of material between them; you can type any other gap.

**Common-line cutting.** Switch *Common-line cutting* on in the sheet settings to cut a line once where two parts touch. The parts are then spaced by the kerf (less half the fit clearance) instead of by the gap, so that their cut outlines lie on one another, and *Gap* becomes the margin at the edge of the sheet. The Cutting section shows how much is cut once, and the exported SVG holds the unique cut lines (`cut-1`, `cut-2`, ...) instead of one path per part. If two outlines ever overlap, or nothing can be shared, the file is written as usual and says so in its header comment.

**Engraved label.** Switch *Engrave Text* on, type the text, pick the face and the text height. The text is centred on that face and shown on the model. It is checked against the face: it must fit within 90% of the face width and height, and a label on the top needs the lid.

**Compartment sizes.** With dividers on, leave *Column Widths* and *Row Depths* empty for equal compartments, or type exact sizes such as `40, 30, 50` (columns run left to right, rows back to front). The sizes plus the divider thicknesses must add up to the inside of the box. If they don't, the message says what inside size is needed, and **Fit box size to compartments** sets the box width and depth for you. A small summary under the fields lists the resulting compartment sizes.

Changing a value after the first **Generate** updates the model automatically (switch *Update automatically* off to disable this). **Reset to defaults** restores the starting values. *Finger Width* sets a fixed finger width instead of the automatic one. On a narrow screen the three columns stack and the page scrolls. **Ctrl+Enter** runs **Generate** from anywhere on the page.

All measurements are in millimetres.

Default values: 120 × 90 × 55 mm box, 3 mm material, 0.1 mm kerf, 3 fingers per edge, A3 sheet, 2 mm gap.

---

## Project structure

```
index.html                  UI layout and element IDs
src/
  main.ts                   UI controller: events, validation, orchestration
  models/types.ts           Shared data types (BoxParams, Panel, JointPlan, SheetLayout, ...)
  geometry/
    GeometryEngine.ts       Builds all panels and their joint plans
    JointEngine.ts          Turns joint plans into cut outlines
    outline.ts              Polygon helpers: clean-up, offset, bounds
    compartments.ts         Divider layout: equal or exact compartment sizes
    label.ts                Engraved label: which panel, fit checks
  rendering/BoxRenderer.ts  Three.js 3D preview
  svg/
    BinPacker.ts            Sheet packing and the 2D preview
    packers.ts              The three packing methods (MaxRects, Skyline, Guillotine)
    partSignature.ts        Recognises parts of equal shape and groups them
    layoutSearch.ts         Tries many placement orders and keeps the best layout
    commonLine.ts           Shared cut lines, the unique cutting paths and their order
    rectilinear.ts          Exact rectangle decomposition of outlines and a part-against-part clearance test
    cutting.ts              Cut order, travel and time estimate
    SvgEngine.ts            SVG generation and download
  utils/ProjectIO.ts        Default values, JSON export and import
  utils/limits.ts           The allowed range of every number, used by the page and the importer
  ui/style.css              Styling
  __tests__/                Automated tests
```

---

## Architecture

The application has three layers that talk through plain function calls and shared data structures. The central data type is `Panel`: the 3D renderer, the packer and the SVG engine all consume it.

| Layer | Modules | Role |
|---|---|---|
| User interface | `index.html`, `main.ts`, `style.css` | Collects parameters, validates them, triggers generation. |
| Logic and geometry | `GeometryEngine`, `JointEngine`, `outline`, `BinPacker` | Calculates panels, joints and the sheet layout. |
| Rendering and export | `BoxRenderer`, `SvgEngine`, `ProjectIO` | Draws the 3D model, writes SVG and JSON. |

### Data flow

```mermaid
flowchart TD
  A[index.html inputs] --> B[main.ts: read and validate]
  B --> C[GeometryEngine: buildBoxGeometry]
  C --> D[JointEngine: applyJointToPanel]
  D --> E[BoxRenderer: 3D preview]
  D --> F[BinPacker: packPanels / packPanelsByThickness]
  F --> G[Sheet preview]
  F --> H[SvgEngine: SVG file]
  B --> I[ProjectIO: JSON save and load]
```

1. The controller reads the inputs into a `BoxParams` object and validates it.
2. `buildBoxGeometry` creates the list of panels, each with a plain rectangle, its position in 3D, and a **joint plan** that says which edge mates with which neighbour.
3. `applyJointToPanel` replaces each rectangle with the real cut outline.
4. The same panels feed the 3D renderer and the packer. The packer's layout feeds both the sheet preview and the SVG export.

Panel outlines are ordered 2D points. Any change the joint engine makes to an outline therefore shows up in the 3D model, the sheet preview and the SVG at the same time.

---

## How the algorithms work

### 1. Geometry (`GeometryEngine`)

With external size `W × D × H`, frame thickness `tF` and base thickness `tB`:

- internal width `iW = W − 2·tF`
- internal depth `iD = D − 2·tF`
- internal height `iH = H − tB`

The engine creates these panels, each with a sequence number, group (`tray`, `lid`, `divider`), 3D position and rotation:

| Panel | Size |
|---|---|
| Bottom | `W × D`, thickness `tB` |
| Front and back walls | `iW × iH`, thickness `tF` |
| Left and right walls | `D × iH`, thickness `tF` |
| Lid (optional) | the same five panels, using the lid size and height |
| Column and row dividers (optional) | `iD × h` and `iW × h`, thickness `tD`, where `h` is the divider height |

In 3D, everything sits on a grounded coordinate system: the underside of the bottom panel is at `y = 0`, so toggling the lid or dividers never makes parts float.

### 2. Joints (`JointEngine`)

Each panel carries a **joint plan**: for each of its four edges, whether it gets *tabs* (fingers sticking out), *slots* (notches cut in), *notches* at chosen positions, or stays flat. The geometry engine decides what mates with what; the joint engine decides the finger layout.

- Walls stand on the base plate. Their bottom tabs drop into slots in the plate.
- Front and back walls push tabs through the ends of the left and right walls.
- Dividers cross-halve: where a column and a row divider cross, the column divider is slotted from the top and the row divider from the bottom, each by half the divider height, so they slide together.

**Finger sizing.** An edge is split into `2·count − 1` equal segments, alternating tab, gap, ..., tab. The pattern is symmetric, so two mating edges line up whichever way they are walked. A finger is never narrower than `1.5 × thickness`; if the requested count would make fingers narrower, the count is reduced. A fixed finger width can be given instead of a count.

**Outline building.** The outline is walked counter-clockwise around the panel, adding the tab or slot points for each edge. Duplicate points, zero-width spikes and collinear points are then removed. Finally the outline is moved so its bounding box starts at `(0, 0)`, and the original rectangle is remembered as the panel's `body` so the 3D mesh is centred correctly.

**Joint styles.** `finger` produces finger joints. `none` (shown as *Flat*) leaves plain rectangles, but divider cross slots are kept because the dividers could not fit together without them.

Other joints, such as dovetails, are deliberately not offered. A laser cuts straight through the sheet, so a joint can only be shaped in the plane of the panel. A dovetail on a box corner flares through the thickness of the board, which a 2D cut cannot produce, so the parts would look right on screen and not fit together. Older project files that say `box` (another name for finger joints) are read as `finger` with a note.

### 3. Kerf compensation and fit clearance (`SvgEngine`)

A laser removes about `kerf / 2` of material on each side of the cut line. At export, every cut path is therefore pushed outward by `kerf / 2`: tabs get slightly wider and slots slightly narrower, so that after cutting a tab fits its slot. The **fit clearance** setting then moves every edge in a little, so that a slot ends up exactly that much wider than the tab that goes into it. `0` is an exact fit (a tight press fit on most materials), and `0.1` to `0.2` mm makes the joints easier to assemble. The 3D preview shows the nominal geometry.

### 4. Sheet packing (`BinPacker`, `packers.ts`)

Panels are packed as rectangles (their outline bounding boxes), largest first, each allowed a 90° turn. Every part takes up its own size plus the gap, so neighbours and the sheet edge are always at least one gap apart. Three methods are available (the *Packing Method* setting):

| Method | Idea |
|---|---|
| **MaxRects** (default) | Keeps every maximal free rectangle, so free areas may overlap. A part goes where the smaller leftover side is smallest (best short side fit). After a part is placed, every free rectangle it touches is cut around it and rectangles contained in others are dropped. |
| **Skyline** | Remembers only the top edge of what has been placed. A part goes to the lowest position where it rests, leftmost on a tie. Very fast and good at filling rows. |
| **Guillotine** | Free rectangles that never overlap, split by a straight cut (along the width first or the height first, whichever leaves the larger remainder). The original method of the application. |

A part that fits nowhere is marked `overflow` and is left out of the SVG, with a comment listing it. **Separate by Thickness** packs each thickness group onto its own sheet section. Sheet efficiency is the used panel area divided by the sheet area.

#### Layout search (`layoutSearch.ts`, `partSignature.ts`)

Packing once, largest first, is quick but leaves gains behind, so the *Search for a tighter layout* option tries many placement orders instead and keeps the best result.

- **Equal parts.** Panels of equal shape are recognised from their outlines, not their names (`partSignature.ts`). The signature ignores the vertex an outline starts from, its direction, its position and points on a straight line; it compares coordinates to 0.0001 mm and adds the thickness and any engraved text, so parts that differ in anything that reaches the cutter are never treated as equal. Opposite walls of a box, and the dividers of a grid, form groups. The parts stay separate: each keeps its own number and metadata.
- **Orders.** The first order is what packing once gives. Then, for each of five sort keys (area, longest side, width, height, outline length), the parts are sorted on their own and with equal parts kept together, because lining them up helps on some sheets and not on others. The rest of the budget is seeded shuffles of the groups and of the parts.
- **Methods.** Every order is packed with all three methods, the method you chose first.
- **Choosing.** A layout is better if more material fits on the sheet (the total area of the parts placed, so a big part is not traded for a small one; when every part fits this is the same for all layouts); then if the rectangle from the sheet corner that encloses the parts is smaller; then if the free space is less broken up (one minus the largest free rectangle over all free area). A tie keeps the candidate tried first, so the result never depends on anything but the input. The search therefore never returns a layout worse than packing once with the chosen method.
- **Budget.** *Layouts to try* sets how many orders are tried (default 100, at most 5000). A 2 second limit stops the search on a huge design and says so; that is the only way the result can differ between runs.

The sheet is still a single sheet: parts that do not fit are reported as overflow, as before.

Compared with packing once, on the same 300 random boxes (`npm run benchmark`, 100 orders per box):

| Method | Occupied (cm²) | Best or tied | Fits A3 | Fits A2 | Smallest sheet (cm²) | Time per box |
|---|---|---|---|---|---|---|
| Guillotine | 1439 | 31 | 43.7% | 90.0% | 2142 | 0.05 ms |
| MaxRects | 1573 | 13 | 46.3% | 92.3% | 2044 | 0.03 ms |
| Skyline | 1375 | 33 | 43.7% | 91.0% | 2119 | 0.03 ms |
| **Search (100 orders)** | **1275** | **300** | **50.7%** | **93.7%** | **1950** | 6 ms |

- *Occupied* is the area of the bounding rectangle from the sheet corner on a 420 mm wide strip. It is what the search makes smaller, so it is not an independent measure; it is not the material the parts use, which is less because of the fingers and slots. The fit rates and the smallest sheet are independent of it.
- Against the best method for each measure, the search occupies about 7% less than the best single method, fits 4 more boxes in 100 on an A3 sheet, and needs about 4.6% less sheet area on average (2044 to 1950 cm²).
- Most of the gain comes early: 10 orders give 1294 cm², 30 give 1283, 100 give 1275 and 500 give 1268, at 0.9, 2.1, 6 and 28 ms per box.
- The packers treat parts as rectangles, so the gain comes from better orders and from choosing the best method for each box, not from fitting parts into each other's notches.

#### Why parts are still packed as rectangles

Packing by the real outline, so that a finger of one part could sit in a slot of another, was assessed and not adopted. Every outline here has only horizontal and vertical edges, so `rectilinear.ts` can cut it into rectangles exactly and test two parts for the gap by testing rectangles. With that test a gravity placer was tried against the same placer using bounding rectangles, on 30 of the random boxes (it is a prototype, run once, and is not part of the application):

- The empty space inside the bounding boxes is 3.7% of their area, so that is the most that could ever be gained.
- Outlines did interlock: in 16 of the 30 boxes some pair of parts lay closer than the gap by bounding box but not by outline. But the strip came out *taller* on average with outlines (350.5 mm against 342.3 mm at a 2 mm gap, 346.6 against 333.4 at 0.5 mm), better in 3 to 4 of the 30 boxes and worse in 7 to 8. Using a little pocket space does not make a greedy placer find a better overall arrangement.
- The pockets are finger gaps and slots, of the same width as the fingers that fill them. A finger entering one of them needs the gap on both sides, so only a narrower finger from a wider pocket fits, and the area that can be recovered is a few millimetres deep.

The tested decomposition is kept because shared cut lines need to know where the edges of a part lie.

#### How the methods compare

`npm run benchmark` packs 300 random boxes (the same ones every run: widths 60 to 300 mm, depths 50 to 250 mm, heights 30 to 150 mm, 2 to 6 mm material, about 40% with a lid and half with dividers) with each method and prints this table. The times depend on the computer; the other columns do not.

| Method | Strip use | Best or tied | Fits A3 | Fits A2 | Smallest sheet (cm²) | Time per box |
|---|---|---|---|---|---|---|
| Guillotine | 73.7% | 90 | 43.7% | 90.0% | 2142 | 0.021 ms |
| MaxRects | 70.3% | 102 | **46.3%** | **92.3%** | **2044** | 0.016 ms |
| Skyline | **79.4%** | **260** | 43.7% | 91.0% | 2119 | **0.007 ms** |

- *Strip use* packs onto a 420 mm wide sheet of unlimited length and divides the material area by the rectangle that was used; *Best or tied* counts the boxes for which no other method needed a shorter strip.
- *Fits A3 / A2* is how often every panel fits on that sheet.
- *Smallest sheet* is the smallest standard sheet (A4, A3, A2, A1) that holds every panel, averaged over all boxes.

The methods win different measures. Skyline is best when the sheet length is open and is the fastest. MaxRects is best when the sheet is fixed, which is how the application is used: it fits more boxes on an A3 or A2 sheet and needs a smaller sheet on average (about 5% less area than Guillotine), so it is the default. The tests also check, for every method and every box, that all parts lie inside the sheet, that none overlap, and that the gap is kept.

### 5. Engraved text

The label is stored on the panel of the chosen face, together with which side of the panel is the outside. In the 3D view it is drawn on a thin plane just outside that face, turned so it reads from outside. In the SVG it goes into its own `<g id="engrave">` group, centred on the panel body (not the bounding box, so tabs do not shift it), turned with the panel when the packer rotates it, and moved by the same kerf compensation as the cut path. The part number moves to the bottom of the panel so the two do not overlap. Text is written as SVG `<text>`; some cutter software needs it converted to outlines before engraving. The engraving appears on whichever side of the sheet faces up when cutting, so lay the sheet with the outside face up.

### 6. Cutting order and time (`cutting.ts`)

A laser cuts each closed outline in one go and then moves to the next with the beam off. The length that is cut is fixed by the parts, but the length of those moves, the *travel*, depends on the order the parts are cut in and on the corner each outline is started at. The head is assumed to start at the sheet's origin. Every part here is one closed outline without holes (the slots are notches in the edge), so there is nothing to cut inside a part first.

The order is found in three steps:

1. **Nearest neighbour:** start at the origin and always go to the outline that is nearest to where the head is.
2. **2-opt:** keep reversing stretches of the order while that shortens the travel.
3. **Start corners:** for the final order, choose the corner each outline is started at so that the total travel is as small as possible (dynamic programming over the corners; an outline ends where it starts).

The result is never longer than the listed order. The time is the cutting length divided by the cutting speed plus the travel divided by the travel speed; it ignores acceleration, piercing and engraving.

#### What the ordering and the spacing save

`npm run benchmark` also runs the same 300 random boxes through the cutting figures (a 420 mm wide strip, 10 mm/s cutting, 200 mm/s travel):

| Gap between parts (MaxRects) | Strip use | Travel, listed order | Travel, optimised | Travel saved | Job time | Time saved by the ordering |
|---|---|---|---|---|---|---|
| 2 mm | 70.3% | 1530 mm | 599 mm | 60.9% | 8.0 min | 0.9% |
| 1 mm | 71.7% | 1534 mm | 589 mm | 61.6% | 8.0 min | 0.9% |
| 0.5 mm | 71.7% | 1537 mm | 584 mm | 62.0% | 8.0 min | 0.9% |

- **The ordering cuts the travel by about 60%, but the job time by only about 1%.** A box has about 4.8 m of cut at 10 mm/s, so cutting takes minutes and the head's moves take seconds. The ordering is worth having, but it is not where the time goes.
- **A smaller gap changes little.** The packers already place rectangles against each other, so going from 2 mm to 0.5 mm gains about one percentage point of sheet use and a few millimetres of travel. It helps most on the sheet, not on the time.
- **The packing method matters more than the gap.** At a 1 mm gap, Skyline uses 81.0% of the strip against 71.7% for MaxRects, and Guillotine and Skyline both end with about 575 mm of optimised travel against 589 mm for MaxRects. MaxRects is still the default because it fits more boxes on a fixed sheet (see the packing comparison above).
- **Sharing cut lines is the bigger lever.** With parts touching (a gap of 0), on average 13.7% of the cut length lies exactly on an edge of another part. Cutting such a line once instead of twice could save up to that share of the cutting time, far more than the travel. This is implemented as common-line cutting, described next.

### 7. Common-line cutting (`commonLine.ts`)

When two parts lie side by side, the laser can cut the line between them once instead of once for each part.

**What may be shared.** The outlines used are the paths the laser follows: kerf and fit clearance are already applied and the parts are already on the sheet. A stretch is shared only if an edge of one part and an edge of another lie on the same horizontal or vertical line, overlap, and have the material on opposite sides, so that the line separates the two parts. Parts that are merely close, or touch at a corner, share nothing. This includes the fingers of a finger joint: where the tips of the fingers of one part rest on the flat edge of another, those tips are a shared stretch, and the edge between the fingers is not.

**Why every part keeps its size.** Each outline is moved out by half the kerf, so two parts whose nominal outlines are one kerf apart have cut outlines that coincide. That is why the option spaces the parts by the kerf (`commonLineSpacing`, the kerf less half the fit clearance, or zero when the fit clearance is so large that outlines move in). Cutting the one line removes exactly the strip that cutting it twice would have removed, so nothing about a part changes. A test measures the material left between the cuts for kerfs of 0.1 and 0.3 mm and with a fit clearance, with and without sharing, and finds the same size either way.

**How.** Coordinates closer than 0.000001 mm are one line (they are all snapped to one value first, so afterwards equal means exactly equal). Every edge is cut into the stretches that are shared and those that are not; each shared stretch is kept once. The cut lines then form a graph, and each path starts where an odd number of lines meet and runs to another such point, so a part with no shared line stays one closed loop and a group of touching parts needs half as many paths as there are such points. The paths are ordered greedily from the nearest start, never worse than listed. The part outlines are kept apart from all this: the paths are a second description, so the outlines are still there to check and to identify each part.

**Checks before it is used.** The exact shapes of the cut outlines are compared pairwise (`outlinesOverlap`); if any two overlap, or an outline has an edge that is neither horizontal nor vertical, nothing is shared and the SVG is written with one closed path per part. Edges with the material on the same side that overlap are reported as conflicts and never shared. Both cases are written in the header comment of the file.

#### What it saves

`npm run benchmark` packs the 300 random boxes with a 0.1 mm kerf, once as before (a 2 mm gap, cut with the best order of whole outlines) and once with common-line cutting, both with a 2 mm margin at the edge of the sheet (a 420 mm wide strip, 10 mm/s cutting, 200 mm/s travel):

| Method | Cut length | Cut once | Share | Job time, shared | Job time, today | Time saved | Occupied vs today |
|---|---|---|---|---|---|---|---|
| MaxRects | 4764 mm | 680 mm | 14.3% | 6.89 min | 7.99 min | 13.8% | -2.3% |
| Skyline | 4764 mm | 719 mm | 15.1% | 6.82 min | 7.99 min | 14.6% | -2.1% |
| Guillotine | 4764 mm | 743 mm | 15.6% | 6.78 min | 7.99 min | 15.1% | -2.1% |
| Search (100 orders) | 4764 mm | 767 mm | 16.1% | 6.74 min | 7.98 min | 15.6% | -2.3% |

- *Cut length* is all outlines added up; *Cut once* is the part of it that lies on another outline and is cut once, which is also the saving in length. *Occupied vs today* is the area of the rectangle that holds all parts, smaller because the parts are one kerf apart instead of 2 mm.
- The share is about the same for kerfs of 0 to 0.3 mm (15.2 to 15.3% with MaxRects), because the kerf only sets the spacing: what is shared depends on which edges meet.
- **More starts.** Cutting a shared line once splits the outlines into more paths: about 29 to 31 per box instead of 8.8 parts. Every path is a start of the laser, and the time above does not count that. For MaxRects the saving is about 66 s for about 20 more paths, so it is gone if starting a cut takes more than about 3 s on your machine.
- The saving is measured as estimated time and length on the random boxes. It has not been tried on a laser cutter. Parts held together only by shared lines come loose as the cut is finished, and how the cutter software and the machine handle that, and whether a cut-out part moves before the neighbouring cut is made, is not covered here.

### 8. SVG export (`SvgEngine`)

Each placed outline is rotated if needed, kerf-compensated, started at its planned corner, and written as an SVG path using `H` and `V` commands for straight segments. Collinear points are removed. There is one path per part (`id="part-N"`), written in cutting order, because most cutter software follows the order of the paths in the file. Each part keeps one colour on its path and its number. Each panel also gets its sequence number and name as a label. The comment at the top of the file records the cut length, the travel and the order used. The grouped export stacks the thickness groups in one document, with the cutting order worked out for each sheet.

---

## Project file format (JSON)

```json
{
  "meta": { "app": "Web-Based Box Maker", "version": "1.0.0", "author": "...", "created": "...", "modified": "..." },
  "params": {
    "width": 120, "depth": 90, "height": 55,
    "material": { "frameThickness": 3, "baseThickness": 3, "dividerThickness": 3, "kerf": 0.1, "fitClearance": 0 },
    "joint":   { "style": "finger", "minTabCount": 3, "tabWidthOverride": 0 },
    "divider": { "enabled": false, "columns": 2, "rows": 2, "columnWidths": [], "rowDepths": [], "heightOverride": 0 },
    "lid":     { "enabled": false, "height": 12, "tolerance": 0.2 },
    "label":   { "enabled": false, "text": "", "face": "front", "fontSize": 8 }
  },
  "sheet": { "size": "A3", "width": 420, "height": 297, "gap": 2, "algorithm": "maxrects", "cutting": { "optimise": true, "cutSpeed": 10, "travelSpeed": 200 }, "search": { "enabled": false, "candidates": 100 }, "commonLine": { "enabled": false } }
}
```

The file contains data only, never code. Importing restores the parameters and the sheet settings.

When a file is imported, every field is checked (see [Validation](#validation)). Only the checked values are copied into the application; unknown fields are ignored and reported.

---

## Validation

The controller rejects a design before generating when:

- width, depth, height or any thickness is not greater than zero
- kerf is negative, or the fit clearance is outside 0 to 1 mm
- the tab count, divider columns or divider rows are not whole numbers of at least 1
- the walls would leave no interior (width or depth `≤ 2·tF`, or height `≤ tB`)
- the finger width or the divider height override is negative, the lid height is not greater than zero, or the lid tolerance is negative
- the lid is not taller than the base thickness
- an enabled label is empty, too large for its face, or on the top without a lid
- the dividers do not fit (a compartment would have zero or negative size, or typed compartment sizes do not add up to the inside of the box) or are taller than the interior

The sheet and cutting settings are checked as well. A design is also rejected when:

- the gap between parts is negative, or a custom sheet has a width or height that is not greater than zero
- the cutting speed or the travel speed is not greater than zero
- *Layouts to try* is not a whole number from 1 to 5000

Every number also has an upper limit, the same on the page and when a file is imported (the limits are written once, in `src/utils/limits.ts`): box sizes and the lid height up to 10000 mm, thicknesses up to 100 mm, kerf up to 5 mm, finger width up to 1000 mm, 1 to 99 fingers per edge, up to 50 divider columns and rows, at most 50 typed compartment sizes in a list and each up to 10000 mm, divider height up to 10000 mm, lid tolerance up to 50 mm, label text height up to 500 mm, gap up to 100 mm, a custom sheet up to 100000 mm on a side, and speeds up to 5000 mm/s. A design that the page accepts can therefore always be saved and loaded again. Typed compartment sizes are only used, checked and saved while the dividers are on.

Invalid fields are highlighted and the reason is shown.

### Importing a JSON file

An imported file is validated field by field before anything is applied. All problems are collected and listed together, each naming the exact field, for example `params.material.kerf is missing` or `params.joint.style must be one of finger, none (got "zigzag")`.

- **Structure:** the file must be a JSON object with a `params` object. Empty, broken or oversized input (over 1 MB) is rejected.
- **Types:** numbers must be real numbers (JSON `null`, text and `NaN`-like values are rejected), flags must be `true` or `false`, and each section must be an object.
- **Ranges:** dimensions and thicknesses must be greater than zero and not absurdly large, kerf and tolerance cannot be negative, counts must be whole numbers, and the joint style, label face and sheet size must be known values.
- **Buildable:** the walls must leave room inside the box, a lid must be taller than the base thickness, and divider grids must fit.
- **Missing optional sections** (`joint`, `divider`, `lid`, `label`, `sheet`) fall back to the default values, with a note. Fields that are not used are ignored, with a note.

---

## Testing

```bash
npm test             # all tests
npm run benchmark    # only the four benchmarks (packing, cutting, layout search, shared cuts), with their tables printed
```

There are about 310 automated tests. They cover:

- **Geometry:** internal dimensions, panel list, lid panels, grounding of the bottom and walls, dividers on the floor, and divider positions for equal and exact compartment sizes.
- **Joints:** tab sizing and minimum finger width, outlines without invalid numbers, normalisation, repeatable results, flat style, outline helpers, and the divider slot sizes.
- **Assembly:** the generated panels are placed in 3D and the whole volume is sampled. Every point of nominal material must be covered by exactly one panel, with no overlap, no gap and no stray tab. This is checked for the default box, different frame and base thicknesses, the lid, divider grids, lower dividers and exact compartment sizes.
- **Compartments and labels:** the layout maths, parsing of typed sizes, which panel carries a label on each face, the fit rules, and how the text is placed and turned in the SVG.
- **Fit clearance:** a slot ends up exactly the clearance wider than its tab once the laser kerf is removed.
- **Project files:** valid files round-trip exactly, and unreadable input, wrong types, out-of-range values, boxes that cannot be built, unknown fields and a `__proto__` key are all handled.
- **Packing:** each of the three methods keeps every part inside the sheet, without overlaps and with the gap, on random parts and on random boxes. The benchmark table is printed by `npm run benchmark`.
- **Cutting:** the length of an outline, travel for hand-made cases with known answers, start corners checked against a brute-force search, the guarantee that the optimised order never needs more travel than the listed one (on 150 random sets of parts), the time arithmetic, and shared edges. The SVG is checked to hold one path per part in the planned order, started at the planned corner, with the same total cut length either way, and with matching colours.
- **Equal parts:** the same shape from a different starting vertex, direction or position gives the same signature; a 0.01 mm difference, another thickness or different engraving does not; quarter turns, half turns and mirror images only match when allowed and never for engraved parts; and on the default, lid, divider and 30 random boxes every panel is in exactly one group, whatever order the panels are given in.
- **Layout search:** the scoring on small cases with known answers; the candidate orders (the first is packing once, no repeats, only permutations, the budget is respected, the same every time); and, for the default, lid and divider boxes with each method on A4, A3 and A2, on sheets with another gap, on a sheet that is too small, on each thickness group and on 25 random boxes, that the result is never worse than packing once, keeps the margins and the gap, lists every panel, and is the same on every run. It also checks that the time limit still gives a valid layout and that the search finds a fit that packing once misses.
- **Rectangle decomposition:** a rectangle stays one rectangle, an L and a U are cut exactly, the result does not depend on the start vertex, direction or position of the outline, spikes and repeated points are ignored, outlines with a slanted edge are refused, and for 150 random column-shaped outlines and every panel of 120 random boxes the rectangles have the same area as the outline, do not overlap and agree with the outline at sample points. Turning and mirroring keep the area; the clearance test accepts exactly one gap apart, rejects less, is symmetric, agrees with a brute-force check, and lets a thin part into the slot of a real divider.
- **Common-line cutting:** two touching squares share one side and need one path; only the overlapping stretch of two squares is shared, and a short one too; corner contact, a gap, a gap just above the tolerance and parts that overlap share nothing; outlines walked either way or started anywhere give the same result; fingers resting on a flat edge share their tips only; slanted edges are kept whole; on 60 random partitions of a rectangle every cut line is written exactly once, the length matches a formula, no path jumps, and the number of paths is as small as the junctions allow; the order never needs more travel than the listed one. At the layout level: the spacing is the kerf less half the fit clearance, parts keep that spacing and the margin, no two cut outlines overlap (on every method, on boxes with a lid, dividers, larger kerf and fit clearance, on 40 random boxes, with the layout search and with thickness groups); the material left between cuts has the same size with and without sharing; the SVG writes every line once and covers exactly the outlines; and the file falls back to one path per part when outlines overlap or nothing can be shared.
- **SVG:** a valid document with paths, and the overflow comment.

### Random-box tests

Hand-picked examples only show that the cases someone thought of work, so a second group of tests runs hundreds of random boxes through the whole pipeline. The generator is seeded, so a failure names a box that can be reproduced. It draws sizes, materials, lid, dividers (equal or exact sizes), an engraved label, kerf, fit clearance and joint settings, and skips combinations the application would refuse.

- **Geometry (300 boxes):** every panel has finite numbers, unique names and sequence numbers, an outline that starts at `(0, 0)`, only axis-aligned edges and no self-crossing, and a label appears on exactly one panel when there is one.
- **SVG (80 boxes, any packing method):** well-formed tags, valid path data, no `NaN` or `undefined`, and escaped text.
- **Project files (300 boxes):** every box exports and imports back to exactly the same settings.
- **Mangled files:** thousands of damaged files (cut short, a character changed, a value replaced by the wrong type, a field removed) must never crash the importer, and anything it does accept must be buildable. This found no gaps in the checks.
- **Assembly (6 boxes):** the 3D sampling check on random boxes.

The assembly and random-box tests take a while because they sample the box volume; the whole suite takes under a minute on an ordinary computer.

---

## Development phases

1. Project setup and architecture (Vite, TypeScript, folder structure, core types)
2. Geometry engine (parametric panels, thickness handling)
3. Finger joints and dividers
4. 3D rendering with Three.js
5. SVG generation
6. SVG optimisation and sheet layout
7. JSON import and export
8. UI refinement and parameter validation
9. Testing and edge cases
10. Performance optimisation
11. Final integration and stability review
12. Documentation

After the first version the work continued in separate steps, each developed on its own branch and merged into `main`:

- The joints were reworked so that mating edges are complementary and verified by the assembly tests, and the dividers were made to interlock.
- Imported project files are validated field by field.
- Interface: custom sheet size, finger width, live update, reset to defaults and a narrow-screen layout.
- Dividers take exact compartment sizes; the unused inset panels were removed.
- Joint styles that cannot be laser cut were removed, and the fit clearance was added.
- Engraved text labels.
- The MaxRects and Skyline packing methods with a benchmark, and random-box tests.
- A cutting-order optimiser and a cutting-time estimate.
- Recognising and grouping equal parts, and the layout search.
- Exact rectangle decomposition of outlines (packing by the true outline was assessed and not adopted).
- Common-line cutting.

---

## Known limitations and further work

- Dividers interlock with each other but are not fixed to the walls or the base plate, which would need slots in the middle of those panels.
- Engraved text is one line, centred on its face. Several lines, images and free positioning are not supported.
- Packing uses heuristics and is not guaranteed to be optimal, and parts are packed as their bounding rectangles, so a part's notches are not filled with smaller parts. The layout search improves the order and the choice of method, not that.
- The sheet is a single sheet: parts that do not fit are reported, and no second sheet is laid out.
- Common-line cutting is measured as estimated time and length only. It has not been tried on a laser cutter, it adds starts of the laser that the time estimate does not count, and the order of the paths is greedy, not optimal. Only the sides that two parts happen to share are cut once: the layout is not arranged to share more, and the layout search does not look at shared length.
- The time estimate uses the speeds you enter and ignores acceleration, piercing and engraving, and the head is assumed to start at the sheet's origin. The cutting order is only followed if the cutter software cuts paths in file order.
- Only rectangular boxes are supported.

---

## Technology

TypeScript, Vite, Three.js (3D), Vitest (tests). The interface is plain HTML and CSS. The geometry, joint, packing and SVG algorithms are written from scratch, with no CAD or SVG library.
