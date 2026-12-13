export const identities = {
  id: "bricklink-catalog-id-review",
  license: "No license asserted; identifiers and factual descriptions only.",
  name: "Reviewed BrickLink canonical part identities",
  url: "https://www.bricklink.com/catalog.asp",
};

export const ldraw = {
  attribution: "LDraw Parts Library; individual authors recorded per part.",
  id: "ldraw-official-keywords",
  license: "CC BY 4.0",
  license_url: "https://creativecommons.org/licenses/by/4.0/",
  method: "Explicit BrickLink and Rebrickable !KEYWORDS in official part files.",
  name: "Official LDraw Parts Library explicit keywords",
  retrieved_at: "2026-11-16",
  url: "https://library.ldraw.org/",
};

export const solids = {
  id: "bricklink-catalog-solid-review",
  license: "No license asserted; recorded identifiers and factual dimensions only.",
  name: "Reviewed BrickLink solid-part catalog identities",
  url: "https://www.bricklink.com/catalog.asp",
};

export const colors = {
  documentation_url: "https://tabotter.com/lego-color-names/",
  id: "tabotter-published-color-crosswalk",
  independent_check_url: "https://www.bricklink.com/catalogColors.asp",
  method: "Published explicit Rebrickable ID to BrickLink ID crosswalk.",
  name: "TabOtter published Rebrickable to BrickLink color crosswalk",
  retrieved_at: "2026-11-16",
  url: "https://tabotter.com/data/lego-color-names.json",
  verification:
    "Third-party published crosswalk; upstream API response was not independently retrieved. Black 11, White 1 and Tan 2 checked against BrickLink color guide.",
};

export const catalog = {
  id: "catalog-snapshot",
  license: "Local catalog snapshot; upstream attribution retained in its sources.",
  method: "Existing reviewed RB to LDraw registry selects exact official files.",
  name: "Reviewed local Rebrickable and LDraw catalog snapshot",
  url: "https://rebrickable.com/downloads/",
};
