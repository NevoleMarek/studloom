# Agent context

## Reading order

1. [AGENTS.md](../AGENTS.md) — repo map and verification contract
2. [purpose.md](purpose.md) — intent and non-goals
3. [architecture.md](architecture.md) — boundaries and flows
4. [domain.md](domain.md) — vocabulary for baseplate, palette, catalog

## Glossary

| Term         | Meaning                                       |
| ------------ | --------------------------------------------- |
| Baseplate    | Logical grid of stud positions for the mosaic |
| Stud         | One cell on the baseplate grid                |
| Catalog      | Set of LEGO pieces/colors the mapper may use  |
| Quantization | Reducing image colors to the allowed palette  |

## Verification skills

- **Frontend:** `.cursor/skills/lego-art-frontend/SKILL.md`
- **Backend:** `.cursor/skills/lego-art-backend/SKILL.md`

Run the full sequence for the side you changed before finishing a task.

## Runtime

Use root Bun workspace commands to keep the web app, API and shared types in sync. During development, Vite proxies API calls. The container serves both from the same origin.
