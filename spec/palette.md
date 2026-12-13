# Hybrid RGB palette, revision 1

Rebrickable supplies inventory identities and the default RGB. The [runtime override table](../packages/shared/src/palette-overrides.json) keys each reviewed change by Rebrickable color ID and records the original RGB, effective RGB, mapped LDraw code and evidence rule. A row applies only while the imported RGB matches the reviewed original. Resolution happens offline when reading catalog data, so existing SQLite imports can use the palette immediately.

## Chart comparison (2016-rgb)

The [chart audit](palette-audit-v1.csv) records the November 2026 snapshot of 124 generation-ready colors, including original values and fallback reasons. The audit used explicit Rebrickable, LEGO and LDraw ID mappings. For ordinary opaque colors it sampled the flat digital fill labeled with the mapped LEGO ID and compared it with Rebrickable’s RGB and the solid color VALUE from LDraw’s 2026-11-09 LDConfig.ldr. The chart approximates physical appearance. [LEGO 2016 Moulding Colour Palette](https://www.thebrickfan.com/wp-content/uploads/2016/05/LEGO-Color-Palette-2016.pdf) · [LDraw color definitions](https://ldraw.org/article/547.html)

For each of the 39 matches, the rule minimizes Euclidean distance in 8-bit RGB to the chart, retaining Rebrickable on a tie. LDraw wins 21 comparisons and Rebrickable wins 16, with two ties. Median distances to the chart are 26.9 for Rebrickable, 22.5 for LDraw and 18.2 for the selected swatches. The audit also records ΔE76 distances, computed by linearizing sRGB, converting to CIELAB with a D65 white point and taking Euclidean distance in Lab. That metric changes the winner for 12 of the 39 matches.

## Physical evidence (coral-scan)

The chart audit records its strict fallback for Vibrant Coral. For this one color, LDraw’s author sampled a scan of a real Coral part. Revision 1 therefore uses LDraw 353 (`FF6D77`) for Rebrickable 1050 (`FF698F`). With the 21 chart picks, this changes 22 of the 124 audited swatches. Other colors without a matched reference retain the imported RGB, including material effects and transparent colors. [Author’s Coral scan and color definition](https://forums.ldraw.org/thread-23341-post-31512.html#pid31512)

## Data credits

Rebrickable supplies the catalog colors. LDraw.org supplies the solid color values in the November 9, 2026 LDConfig.ldr. [Rebrickable downloads](https://rebrickable.com/downloads/) · [Rebrickable terms](https://rebrickable.com/terms/) · [LDraw configuration file](https://library.ldraw.org/library/official/LDConfig.ldr)

The ID mappings use TabOtter's October 18, 2026 crosswalk. TabOtter declares the crosswalk under CC BY 4.0 and credits its Rebrickable input under CC BY 4.0 and its LDraw input under CC BY 2.0. [TabOtter color crosswalk](https://tabotter.com/lego-color-names/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)
