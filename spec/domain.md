# Domain

## Baseplate

- A **baseplate** is a rectangular grid of **studs** (columns × rows).
- The uploaded image is downscaled to one pixel per stud cell.
- Generated mosaics combine 1–3 baseplates per axis, each either 32×32 or 48×48 studs, up to 144×144 studs overall. For each pair of edge-adjacent baseplates, generation aims to bridge at least 50% of their shared joint. A one-stud segment counts when one piece owns the cells on both sides and its shape fills its rectangular footprint. Plain and printed rectangles and full rectangular slopes qualify. Pieces with cutaways or through-holes receive no coverage credit because their attachment across the seam is uncertain. Pieces that cross both axes contribute to each joint they span. The mapper seeks distributed bridges where pieces give close image matches. Image detail, painting constraints and the available pieces can leave a joint below target. The fewer-pieces and fewer-1×1 strategies can accept lower coverage for a better requested count, provided every joint connected by the balanced layout still has at least one bridge. Saved layouts keep their existing placements until regenerated.
- All physical baseplates in a layout share one color: white (Rebrickable 15, `F4F4F4`) or green (2, `00852B`) for 32-stud plates, and light bluish gray (71, `A0A5A9`) for 48-stud plates. The 32-stud choice defaults to white and is retained while using 48-stud plates. Generated responses snapshot the color for matching exposed areas and rendering; uploaded transparency still composites onto white. Baseplates are excluded from the parts list and BrickLink export.
- Each newly uploaded image starts with its largest centered crop matching the combined mosaic aspect ratio. Users can move or resize the crop; crop coordinates refer to the source after EXIF orientation.

## Palette

- LEGO builds use a finite **color palette**, constrained to observed part/color pairs in the imported catalog.
- Users start with an empty selection. Basic families start with all sizes unchecked. Regular colors and opaque glitter or speckled colors are checked by default. Light, Medium, and Dark shades are opt-in, as are translucent, metallic, chrome, pearl, and glow-in-the-dark colors. Specialty finishes retain their own groups. Other colors use the first Light, Medium, or Dark word in the catalog name, when present. Swatches within a group and inventories in the PDF guide use color families, with shades ordered from light to dark. Each checked size selects every observed, generation-ready part/color combination in its chosen colors across all catalog pages. Each color group checkbox selects or clears its family’s colors in that group. Translucent includes transparent glitter, opal, and glow colors. Each family retains its independent size and color preferences through family and theme switches and closing Collections. Selected summarizes Basic families with Edit and Clear controls; clearing a family or the Basic origin resets its sizes while retaining color preferences.
- Named themes expose printed or decorated generation-ready part/color cards. More results load as you scroll. Select All and Clear matching affect the current theme’s search results across every page, preserving selections outside that scope. Selected Clear matching affects decorated picks only; Basic picks use family controls. Each new pick retains its originating collection (all Basic families share Basic); shared pairs already selected keep their first owner and count once. Clearing an origin removes all its owned picks across filters and pages, while direct decorated card deselection removes the pair globally. Closing Collections preserves selection, preferences, and origin metadata. Undo and redo retain the last 50 collection changes during the editing session. Each change includes both the selected pairs and their family preferences.
- A theme collection means the exact part/color pair was observed in an inventory of a set in that theme or its descendants. It does not imply exclusive theme ownership. Overlapping collections count a pair once; empty collections cannot generate.
- Fresh generation, collection swatches, and baseplates use the [reviewed hybrid palette](palette.md). The mapper compares image RGB values with effective catalog RGB values without dithering. Printed tiles use their stored artwork and matching spatial samples. Mosaics and build guides render the saved appearance until the user regenerates. See the [API contract](../apps/api/README.md#mosaic-api).

## Piece catalog

Each catalog entry identifies an observed part/color pair. Imported records retain category, element IDs, evidence, and observed set years when supplied. Observed years do not establish production dates, retirement, or current availability.

Part identities without a known observed color remain searchable in the design catalog. They have no part/color selection key and cannot be selected for generation. Design counts and part/color combination counts describe different catalog units.

Geometry is resolved through explicit Rebrickable-to-LDraw mappings and recursively transformed LDraw geometry. A verified horizontal envelope of at most 80×80 LDU (4×4 studs), or an explicitly reviewed nonprinted rectangular Basic part up to 40×240 LDU (2×12 studs), is size-eligible; there is no height cap for catalog eligibility. Missing mappings or geometry remain visible for review. Size eligibility does not prove that a part can cover or attach to the mosaic.

**Placement compatibility** is separate: supported tiles, plates, bricks, and slopes have reviewed attachment envelopes and physical top profiles. Printed flat tiles also require verified top-face artwork, whose spatial samples are matched to the uploaded image. Round, corner, wedge, offset-stud, and sloped pieces use explicit reviewed profiles; other catalog parts remain searchable but cannot be selected for automatic placement.

## Mapper

The mapper covers the baseplate with non-overlapping rectangular **placements** from the allowed part/color entries, using 0° or 90° rotations for plain rectangular parts and all four quarter-turn orientations for printed tiles and shaped pieces. Each placement reserves an exclusive rectangular attachment envelope. Physical outlines and true holes expose the baseplate within that envelope; other pieces cannot interlock into those reserved spaces. Shape matching scores that visible baseplate as well as the material color. Each row-major cell refers to the placement reserving it; piece count counts placements, not studs.

An optional repetition cap limits the total physical placements of each exact part number and color across the whole mosaic. Rotations share that count; colors and printed identities remain separate. Unlimited copies is the default. A capped selection that cannot cover the board returns an error without a partial mosaic.

Every placement attaches directly to the baseplate at `z=0`. Tiles and plates generally have nominal height 8 LDU; bricks generally have nominal height 24 LDU. Reviewed slopes may have other measured heights, including 16 LDU. Mixing these heights creates relief in a single layer. Arbitrary unreviewed geometry and stacking are outside the current mapper.

The generated parts list groups physical placements by exact part number and color, combining rotations while preserving printed identities. It sorts naturally by part number, then color ID; quantities count pieces rather than covered studs. The Buying List also offers alphabetical sorting by catalog color name. Identical names are ordered by color ID, and colors without a name come last. Within each exact color, parts are ordered naturally by catalog part name.

## Extra pieces

The Mosaic tab also holds optional pieces for hand placement on the finished mosaic. Each extra is an exact catalog part/color pair and a quantity. The mapper, repetition cap, and numbered build steps use only generated placements. The PDF lists extras on illustrated pages immediately after the mosaic parts inventory. The buying list and BrickLink export combine quantities when a part/color appears in both. Project files include the extra quantities and their printable artwork.

## Local project recovery

After an edit, the browser saves one recovery copy on this device. It holds the original photo, settings, collection, brush mask, and current mosaic. Reopening the editor with a saved copy pauses recovery and offers to restore the previous project or keep the current project as its replacement. Turning recovery off in Advanced settings deletes the copy and keeps automatic saving disabled until re-enabled. Separate tabs detect changes to the saved copy before replacing it. The Save action downloads a portable `.legoart` file with embedded print artwork. Local recovery retains catalog artwork references and any artwork already embedded in an opened file.

## PDF build guide

The default starting stud is the upper-left stud of plate A1. Saved and manually selected starts are honored. The first numbered step begins with the placement covering the chosen starting stud. Each later step begins on an edge of the installed mosaic. Within a step, each added piece shares at least one stud edge with a piece already added in that step. These edges come from the rectangular footprints in the ownership grid, including for round or cutaway shapes. Diagonal contact alone cannot connect pieces.

Each step introduces up to six exact part/color pairs. Copies and rotations of the same pair share a tray slot, and the illustrated tray gives the physical quantity. A group can extend across a whole baseplate or two edge-adjacent baseplates, horizontally or vertically. A seam-spanning placement appears whole exactly once. A single piece crossing the junction of four baseplates gets its own step and a window showing all four plates. Pieces spanning three or more plates along one axis prevent guide export. Full inventory pages hold ten columns and six rows of part/color pairs.

A numbered page normally covers at most 192 newly placed studs and 64 physical pieces. Each stud counts as one unit of work and each pickup adds two units, with a combined limit of 216. Eight 2×10 pieces covering 160 studs fit on one page. The planner counts each placement's owned cells in the row-major mosaic grid. Previously installed context contributes no work. An indivisible placement over the stud limit gets its own page.

The planner aims for at least 16 studs and four pieces per page. It transfers neighboring pieces and merges connected trays when their combined inventory and workload fit. The lower bounds are targets. A small build, the available six tray slots, a seam, or a lack of suitable connected pieces can leave a shorter step.

The planner compares connected ways to group work and counts one numbered page per step plus one preview per window when the book uses multiple windows. A later window can revisit a baseplate to reach work beyond a seam. The search uses a bounded set of candidates, so busy mosaics can admit shorter guides.

The front cover shows the complete mosaic. The back cover shows the finished mosaic at four times the front cover’s scale, centered on the selected starting stud where possible and clamped to the artwork at its edges. Both covers use cream paper with the optional artwork name centered below the image in uppercase Archivo Black. Long names wrap, with an ellipsis when they exceed the available space. An empty name leaves the mosaic centered on its own. Saved projects and PDF metadata retain the entered capitalization.

The first numbered page in each window shows the entire window. A blue outline identifies the first piece, with matching marks along the physical plate edges for the rows and columns it occupies. Each edge mark aligns with one stud. Subsequent pages can enlarge the work while keeping the whole step and a physical plate corner in view. A wordless overview shows the location of the window or enlarged area within the mosaic.

Single-page inventories are titled “Parts” and “Extra pieces”. When an inventory spans several pages, its headings use Roman numerals starting at I for that section (“Part I”, “Part II” or “Extra pieces I”, “Extra pieces II”).
