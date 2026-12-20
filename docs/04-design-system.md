# 04 — Design System

Everything lives in `src/app/globals.css`: tokens first, then component classes inside `@layer components`, so a Tailwind utility on an element always wins over the class. The look is "the evening ahead": plum neutrals, raspberry actions, and a sunset made of plain rings.

## Rules

1. **Take every text and panel colour from a token** (`text-[var(--color-text-primary)]`). Never `bg-white`, `text-red-600` or a hex value in a component. `tests/theme-contrast.test.mjs` fails if one appears.
2. **Text on a primary fill uses `--color-primary-button-text`**, not white. In dark mode the fill is light pink and the text is dark.
3. **Colour by category with `categoryColor()` or `toneStyle()`** from `src/lib/category-color.ts`.
4. **Nothing smaller than 12px.** Headings are sentence case.

## Type

Gabarito for headings (`font-display`), Figtree for everything else. Both load through `next/font/google`, which downloads them at build time and serves them from our own domain.

## Colours

| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-primary` | `#b8144f` | `#ff86b0` | Actions, links, active states |
| `--color-primary-light` | `#fde7ef` | `#47203a` | Selected and highlighted backgrounds |
| `--color-sun` | `#ffd23f` | same | Saved stars, the button on a sunset |
| `--color-bg` | `#fbf7fa` | `#17111e` | Page |
| `--color-surface` | `#ffffff` | `#221a2b` | Cards, dialogs, fields |
| `--color-text-primary` | `#2b1427` | `#f8f1f6` | Main text |
| `--color-text-secondary` | `#5c4656` | `#cdbfd2` | Supporting text |

`--color-success`, `--color-warning` and `--color-error` fill bars and dots. For words use `--color-text-success`, `--color-text-warning` and `--color-text-error`.

Category tokens: `music`, `outdoor`, `sports`, `social`, `food`, `arts`, `wellness`, `tech`, `family`, `other`.

## Classes

| Class | Use |
|---|---|
| `card`, `card-interactive` | Panel; panel that lifts on hover because it opens something |
| `dialog-backdrop`, `dialog-panel` | Dialogs |
| `btn-primary`, `btn-secondary`, `btn-ghost`, `btn-icon` | Buttons |
| `pill` | Choices such as filters. The selected look follows `aria-pressed` |
| `input-field`, `field-label`, `field-error` | Form fields. The error look follows `aria-invalid` |
| `chip tone` with `toneStyle(category)` | Category label |
| `alert alert-error` (`-success`, `-warning`, `-info`) | Messages |
| `meter` | Progress bar; its child sets width and colour |
| `sunset` | Brand panel with white text; keep text near the top, above the rings |
| `sunset-tone` | Stand-in for a missing event photo (use `EventArt`) |
| `page-header`, `page-subtitle`, `section-title`, `link` | Text roles |

## Dark mode

`data-theme` on `<html>` decides the theme. A small script in `layout.tsx` sets it before the first paint from the saved choice or the system setting, and `DarkModeToggle` changes it later. Tailwind's `dark:` variant follows the same attribute.
