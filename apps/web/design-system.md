# Design system

Files: [src/components/ui](src/components/ui), [components.json](components.json), [src/lib/utils.ts](src/lib/utils.ts). "Pages" are everything outside `components/ui`: routes in `app/` and feature components.

## Rules

- Components own their appearance; pages choose only `variant` and `size`.
- Pages own composition and layout: they arrange components and set grids and the spacing between sections.
- Pages pass only layout classes to a component (margin, width, flex and grid placement).
- Every component takes `className` for placement only and merges it with `cn`.
- Use only the semantic colours and radii from [src/index.css](src/index.css); use Tailwind's spacing scale for spacing and sizes.
- Keep `--color-*: initial` in `@theme inline`, so only semantic colours exist.
- Write each colour once, in `@theme inline`, as `light-dark(<light>, <dark>)`; never as a `:root` variable.
- Force a theme on a subtree with the `.light` or `.dark` class.
- Use `Button`, `Input` and `TextLink` instead of `<button>`, `<input>` and `<a>` outside `components/ui`.
- Import CSS only in the entry files (`src/main.tsx` and the gallery's `main.tsx`), and only `src/index.css`.
- Keep [src/components/ui](src/components/ui) the same as in the other web apps of the templates repository, so it can be copied between them.
- Check a component change in the gallery: `bun run dev`, then http://localhost:3000/gallery (every component in every variant and state, light and dark). Keep the gallery ([gallery.html](gallery.html), [gallery/](src/components/ui/gallery)) out of the production build.

## To add

- **A token** (a colour or radius with a role no token covers, used by more than one component): add `--color-<name>: light-dark(<light>, <dark>)` to `@theme inline` in [src/index.css](src/index.css).
- **A variant or size** (a page needs another look or size of an existing component for the same job): add it to the component's `cva` call and show it in the gallery.
- **A component** (a page needs markup or a look no component covers): add one file in `components/ui` with only what the features use, add it to the gallery, and add a test when it has behaviour (like `button.test.tsx`).
- **A contract** (a page needs more than layout on a component and no variant or size fits): don't add it; propose it with its reason, and the user decides. Once approved, add `{ "pattern": "^Name$", "allow": ["layout", "<category>"] }` with the narrowest category to `shadcn/no-restyle` in `.oxlintrc.json`, and list it with its reason below.

Contracts: none.

## Don't (lint does not catch these)

- Don't use more spacing steps than you need; lint accepts any step of Tailwind's scale.
- Don't use raw HTML elements where a component exists; add `<select>` or `<textarea>` as components when a page needs them.
- Don't put more than one primary action in a dialog.
- Don't restyle a component through a raw parent (`<div className="[&_button]:bg-primary">`, `*:bg-primary`).
- Don't use a token for another role (`text-destructive` on neutral text).
- Don't use the variable form (`bg-(--my-var)`, `w-(--x)`) on a raw element or a component.
- Don't set raw size or opacity attributes on SVG and DOM elements (`width="200"`, `opacity="0.5"`).
- Don't pass `style` through `createElement(..., { style })`.
