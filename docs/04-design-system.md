# 04 — Design System

Escapade uses a custom design system defined in `src/app/globals.css`, using CSS custom properties (variables) as the single source of truth. Tailwind CSS is used for layout and spacing; semantic classes handle reusable component styles.

---

## Typography

**Font:** Inter (loaded via `next/font/google` in `layout.tsx`)  
Inter is the standard choice for modern product UIs — used by Linear, Vercel, Notion, and others. It has exceptional legibility at small sizes and a clean, neutral personality.

```css
font-family: 'Inter', 'system-ui', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
```

**Scale:**

| Level | Size | Weight | Usage |
|-------|------|--------|-------|
| h1 | 1.75rem | 600 | Page titles |
| h2 | 1.375rem | 600 | Section headings |
| h3 | 1.125rem | 600 | Card titles |
| body | 1rem (16px) | 400 | Default text |
| small | 0.875rem (14px) | 400–500 | Form labels, secondary content |
| micro | 0.6875rem (11px) | 600 | Chips, badges, section labels |

**Letter spacing:**
- Headings: `-0.02em` (tight, modern feel)
- Uppercase labels (`.section-title`): `+0.06em` (standard for all-caps)
- Body: `0` (default)

---

## Color system

### Brand

| Token | Value | Usage |
|-------|-------|-------|
| `--color-primary` | `#1a73e8` | CTAs, active states, links |
| `--color-primary-light` | `#e8f0fe` | Chip backgrounds, soft highlights |
| `--color-primary-dark` | `#1557b0` | Button hover states |
| `--gradient-brand` | Blue → Deep blue | Auth panels, hero elements |

### Neutrals

| Token | Light | Dark | Usage |
|-------|-------|------|-------|
| `--color-surface` | `#ffffff` | `#1c1c2e` | Cards, modals, navbar |
| `--color-bg` | `#f8f9fa` | `#12121e` | Page background |
| `--color-bg-alt` | `#f1f3f4` | `#252535` | Input backgrounds, hover states |
| `--color-border` | `#e0e0e0` | `#35354a` | Card borders, dividers |
| `--color-text-primary` | `#1c1c1e` | `#f0f0f5` | Main text |
| `--color-text-secondary` | `#5f6368` | `#9898b0` | Labels, subtitles |
| `--color-text-muted` | `#9aa0a6` | `#5c5c7a` | Timestamps, helper text |

### Category colors (event coding)

Each event category has a dedicated color used consistently across chips, left-accent bars, and icon backgrounds.

| Category | Color |
|----------|-------|
| Music | `#e91e63` (pink) |
| Outdoor / Nature | `#2e7d32` (forest green) |
| Sports | `#f57c00` (orange) |
| Social / Community | `#7b1fa2` (purple) |
| Food & Drink | `#e64a19` (deep orange) |
| Arts | `#00838f` (teal) |
| Wellness / Health | `#388e3c` (green) |
| Tech | `#1565c0` (blue) |
| Family | `#f9a825` (amber) |
| Other | `#546e7a` (blue-grey) |

The category color is used in three ways:
1. As the chip text color with a 10% opacity background (`.chip-music`, etc.)
2. As the left-accent bar on `.event-card` (via `--event-color` CSS variable)
3. As the icon color with a 15% opacity icon background

---

## Shadows and elevation

The shadow system uses layered, realistic shadows rather than single-layer blurs:

| Token | Usage |
|-------|-------|
| `--shadow-xs` | Default card state |
| `--shadow-sm` | Card hover |
| `--shadow-md` | Popovers, dropdowns |
| `--shadow-lg` | Modals, drawers |
| `--shadow-xl` | Full-screen overlays |
| `--shadow-card-hover` | Interactive card hover (blue-tinted) |
| `--shadow-primary` | Primary button resting state |

---

## Border radius scale

| Token | Value | Usage |
|-------|-------|-------|
| `--radius-xs` | 4px | Small badges, thin bars |
| `--radius-sm` | 8px | Compact inputs, tags |
| `--radius-md` | 12px | Standard inputs, buttons |
| `--radius-lg` | 16px | Cards, panels |
| `--radius-xl` | 20px | Modals, large cards |
| `--radius-2xl` | 24px | Hero elements |
| `--radius-pill` | 999px | Chip, pill buttons, nav active state |

---

## Component classes

### Cards

```css
.card                /* Standard card: surface bg, lg border-radius, xs shadow */
.card-interactive    /* Adds cursor:pointer and hover: lift + colored shadow */
.event-card          /* Adds a 3px left accent bar using --event-color variable */
```

**How to use:**
```html
<!-- Static card -->
<div class="card p-4">...</div>

<!-- Clickable card -->
<div class="card card-interactive p-4" onClick={...}>...</div>

<!-- Event card with color accent -->
<div class="event-card card card-interactive p-4"
     style="--event-color: #e91e63">...</div>
```

### Buttons

```css
.btn-primary    /* Blue background, white text, blue shadow, hover: lift */
.btn-ghost      /* Transparent, blue text, hover: light blue background */
```

Buttons include `transform: translateY(-1px)` on hover and reset on `:active` for a tactile feel.

### Navigation items

```css
.nav-item        /* Sidebar nav link: pill shape, left-flush, right-rounded */
.nav-item.active /* Blue background + blue text */
```

### Chips and badges

```css
.event-chip      /* Category pill: 11px text, font-weight 600, pill radius */
.chip-music      /* Category-specific: background + text color pair */
.chip-outdoor
/* ... all categories */

.badge           /* Generic pill badge */
.badge-primary   /* Blue tint */
```

---

## Auth split layout

```css
.auth-layout        /* Full-screen flex container */
.auth-brand-panel   /* Left: gradient brand panel with decorative circles (hidden on mobile) */
.auth-form-panel    /* Right: centered form, neutral background */
```

On screens narrower than 1024px, `.auth-brand-panel` is hidden (`display: none`). The form panel stretches to fill the full width.

---

## Animations

| Class | Effect | Duration |
|-------|--------|----------|
| `.animate-fade-up` | Fade in + slide up | 350ms |
| `.animate-fade-in` | Opacity fade only | 250ms |
| `.animate-scale-in` | Scale from 95% + fade | 250ms |
| `.animate-float` | Gentle bob up/down | 3.5s loop |
| `.skeleton` | Shimmer loading state | 1.5s loop |

Stagger classes delay animations:

```
.animate-stagger-1 → 50ms delay
.animate-stagger-2 → 100ms delay
.animate-stagger-3 → 150ms delay
.animate-stagger-4 → 200ms delay
.animate-stagger-5 → 250ms delay
```

**Easing:**
- Layout transitions: `cubic-bezier(0.16, 1, 0.3, 1)` (ease-out-expo — fast at first, smooth at end)
- Interactive elements: `cubic-bezier(0.34, 1.56, 0.64, 1)` (slight spring overshoot)

---

## Dark mode

Dark mode is controlled by the `data-theme="dark"` attribute on `<html>`. Every CSS variable has a dark override in the `[data-theme="dark"]` block.

Key dark-mode color decisions:
- Background uses a deep blue-gray (`#12121e`) rather than pure black — reduces eye strain
- Surface (`#1c1c2e`) is visually distinct from background without being harsh
- Text uses a warm off-white (`#f0f0f5`) rather than pure white
- Category chip backgrounds use low-opacity versions of their colors (e.g., `rgba(233,30,99,.15)`)
- Primary blue is brightened slightly (`#4d8ef8`) since blue reads differently on dark backgrounds

---

## Design principles in practice

**Depth without noise.** Cards have a 1px border and a very faint shadow (not both competing). On hover, the shadow lifts and the border gains a blue tint — signaling interactivity without being distracting.

**Color = information.** Every category color is used consistently across the app. If you see pink, it's music. If you see orange, it's sports. This creates a visual vocabulary users learn quickly.

**Text hierarchy.** Three levels of text color (`--color-text-primary`, `--color-text-secondary`, `--color-text-muted`) create natural reading hierarchy without needing font-weight variation on every element.

**Motion with purpose.** Animations only exist where they communicate something: `fadeUp` on page load shows content arriving; `scaleIn` on error banners draws attention without being alarming; card `translateY(-2px)` on hover tells the user something is clickable.
