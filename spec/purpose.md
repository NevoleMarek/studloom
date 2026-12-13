# Purpose

## Problem

People want a LEGO-style picture (mosaic) from a photo or image, constrained to real piece types and a finite baseplate grid.

## User story

1. A user opens the website and uploads an image.
2. The image is downscaled to the resolution of a chosen LEGO baseplate (grid of studs).
3. The image is covered by catalog piece/color placements, each spanning one or more studs.
4. The user can search the catalog and select which compatible piece/color entries are allowed for the mapping.

## Success criteria (product)

- Clear upload path and feedback when processing fails.
- Mapping respects user-enabled/disabled pieces where the pipeline supports it.
- API and UI stay consistent on baseplate dimensions and catalog identifiers.
- Catalog browsing distinguishes measured size eligibility from supported mosaic placement.

## Non-goals (initial scaffold)

- Full bricklink-style inventory or purchase flows.
- Account system, billing, or long-lived cloud storage (can be added later).
- Pixel-perfect LEGO CAD export (optional future work).
