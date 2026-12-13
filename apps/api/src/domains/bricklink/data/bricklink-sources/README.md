# BrickLink crosswalk evidence and regeneration

`../bricklink-mappings.json` version `bricklink-20261117-v6-long-basic` is an offline, explicit
Rebrickable-to-BrickLink crosswalk. Array values preserve multiple candidates;
consumers must report ambiguity rather than selecting the first candidate.
Missing entries cannot be exported. No numeric equality, RGB similarity,
or display-name fallback is used.

Printed identities come from the official LDraw files selected by the catalog's
existing reviewed RB/LDraw registry. Both catalog identifiers must appear in the
same file's `!KEYWORDS`. These are source identity hints, not independent proof
that an ID is a current BrickLink catalog Item No. Each entry records the original
file SHA-256, URL, author, license, relevant keyword lines, and raw
`source_bricklink_ids`. Credit the **LDraw Parts Library**
and those individual authors under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The underlying model geometry is not copied into this crosswalk.

`catalog-ids-reviewed.json` records six exact printed identities checked on
official BrickLink catalog pages on 2026-11-16 against the selected LDraw file
and local Rebrickable snapshot. These reviews replace the rejected source hints
`2431pb366`, `2431pb415`, `2431pb490`, `2431pb502`, `2431pb537`, and `2431pb593`
with their individually verified catalog Item Nos. The
[BrickLink XML contract](https://www.bricklink.com/help.asp?helpID=207) requires
the catalog Item No.; the builder never pads IDs as a general rule. It also
records four independently confirmed round/roof part identities with explicit
LDraw BrickLink keywords, checked on 2026-11-17: `3941`, `6141` to `4073`,
`4032a` to `4032`, and `3040b` to `3040`.

The entire shipped mapping was audited for the same shortened `2431pb` pattern:
61 source mappings have fewer than four numeric digits (including `pb043` and
`pb004`). Six have exact reviews; the other 55 parts (57 ready part/color pairs)
are excluded from export until reviewed. Their hints and unresolved status remain
in provenance and `unmapped_parts`. Full XML export reports these omissions and
requires existing explicit partial-export consent to download the mapped rows.

Every retained part's `catalog_validation` distinguishes a `reviewed` catalog
identity from `not-independently-checked` source crosswalk evidence. The 681
remaining LDraw-only mappings retain their prior trust level; this release does
not independently validate the whole catalog. Other families' unpadded IDs and
suffixes remain exact, including `3070pb144` and `3069pb0461R`. Catalog identity
review does not establish stock or availability.

Three plain tile mappings are explicit LDraw keywords: RB `3068b`, `3069b`,
`3070b` to BL `3068`, `3069`, `3070`. The other 54 plain parts are individually
reviewed in `solid-parts-reviewed.json`. Each review identifies its exact
BrickLink item URL, physical dimensions, and mold distinctions. The existing
LDraw model verifies the placement envelope; it does not establish every
underside mold detail. For example, RB `3002a` and BL `3002old` separately
identify the brick without cross supports. Standard RB `3002` maps to standard
BL `3002`; the current LDraw placement model lacks those internal supports.

All 37 supported round, corner, wedge, jumper, roof and curved slope identities
were audited against official BrickLink catalog descriptions, dimensions and
mold distinctions on 2026-11-17. Per-part reviews retain the catalog URL,
check date, selected LDraw model and attachment envelope. Catalog axes and
packing measurements are recorded separately from the placement contract.
The 33 new identities without explicit LDraw BrickLink keywords are in the
solid-part review; the other four are in the catalog-ID review above.
`3794a`, `3794b`, `15573`, `4150` and `14769` retain their exact mold identities.
RB `3040a` maps to BL `3040old`, as confirmed by its catalog alternate number
and the [official 2026-05-22 rename](https://www.bricklink.com/catalogReqList.asp?nID=453853&viewDate=Y&viewMonth=5&viewStatus=A&viewType=E&viewYear=2026).
The `3062a` direct page returned a general server error; its exact identity and
dimensions were checked in the indexed official catalog result, as recorded
in its review. No account access or number fallback was used. Official models
`30503` and `87580` offer both CC BY 2.0 and CC BY 4.0; the crosswalk uses the
CC BY 4.0 option and records their individual authors.

Colors come from [TabOtter's published explicit crosswalk](https://tabotter.com/lego-color-names/).
The original source JSON is available at
<https://tabotter.com/data/lego-color-names.json>, SHA-256
`fbe57f834deae9e8f0e379db4ff14710e70b179471fbb00b7f50a7abedafb398`.
It was published on 2026-10-18 and retrieved on 2026-11-16. Its author states
that the IDs came from Rebrickable API `external_ids` on 2026-08-05. That API
response was not independently retrieved for this release. Black `11`, White
`1`, and Tan `2` were independently checked against the
[BrickLink color guide](https://www.bricklink.com/catalogColors.asp).
TabOtter declares CC BY 4.0 and credits Rebrickable (CC BY 4.0) and LDraw
(CC BY 2.0). These are the publisher's attribution and license claims; this
project does not assert an additional license over either upstream database.
Only the derived ID mapping and attribution metadata are shipped, not the full
third-party color dataset.

To regenerate, use the same local catalog, official LDraw library and original
TabOtter JSON. The builder performs no network access. Run from `apps/api`:

```sh
bun src/domains/bricklink/build-mappings.ts \
  --catalog /path/to/catalog-collections-20261117-v6-long-basic.sqlite \
  --ldraw-library /path/to/ldraw \
  --color-crosswalk /path/to/tabotter-colors-20261018.json \
  --version bricklink-20261117-v6-long-basic
```

Source SHA-256 values and the catalog revision are embedded in the output.
Retain that release's inputs to reproduce its bytes; a source update requires
a new version and review. Unsupported keyword syntax fails the build rather
than truncating to a convenient first ID.

Coverage against the preceding v5 catalog: **745 of 814 supported parts** (all 61 plain
parts, 684 printed parts) and **215 colors**. Of **3,778 ready part/color
pairs**, **3,706** have unique mappings (2,943 plain and 763 printed).
The 69 previously unresolved
part identities remain unresolved; all previous part mappings and every color
mapping are preserved. Fourteen ready printed pairs have no explicit BL keyword
crosswalk, and the 57 shortened-ID pairs above are quarantined. One plain
pair uses RB color `1143` (Glitter Milky White), for which the published source
explicitly has no BrickLink ID. These remain unresolved.

The v6 long-basic snapshot ships mappings for **764 of 833 supported parts**
(all 80 plain parts and 684 printed parts) and **215 colors**.
