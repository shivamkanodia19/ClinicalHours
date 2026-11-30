# ClinicalHours design system

Read this before you build a page. Use these tokens and primitives everywhere. Do not hard-code hex colors, `bg-black` or `text-white`, and do not hand-roll page frames or spinners.

The source files are:
- `src/index.css`: tokens, base styles, utility classes
- `tailwind.config.ts`: maps the tokens to Tailwind classes
- `src/lib/motion.ts` and `src/components/layout/Reveal.tsx`: motion
- `src/components/layout/*`: page primitives
- `src/components/SEO.tsx` and `src/lib/site.ts`: head tags
- `src/components/ui/*`: shadcn primitives (restyled; APIs unchanged)

## Principles
- **Dark only.** The theme is forced dark (`next-themes forcedTheme="dark"`), and `:root` and `.dark` share one palette. Never add `dark:` variants.
- **Calm.** Near-black ink with faint coral/violet aurora glows, 1px hairline borders, and soft shadows. Use glass (`.glass`) only on nav bars and overlays.
- **One accent.** Coral (from the logo) is the brand. Use violet (`--indigo` token) sparingly, for a second data series or a gradient end. Amber (`premium`) is only for paid features.
- **Mobile-first.** Use a 16px gutter (`container`). Touch targets are opt-in with `.touch-target`; there is no global 44px rule. Use `min-h-dvh`/`svh`, never `h-screen`, for full-height blocks.

## Color tokens
Each token is an HSL triplet. Use it through Tailwind, and opacity modifiers work (`bg-primary/10`).

| Token | Tailwind | Use |
|---|---|---|
| `--background` 222 22% 5% | `bg-background` | page ink |
| `--foreground` | `text-foreground` | primary text |
| `--muted-foreground` | `text-muted-foreground` | secondary text (AA on ink) |
| `--surface` / `--card` | `bg-surface`, `bg-card` | cards, panels |
| `--surface-raised` | `bg-surface-raised` | hovered cards, inputs, popovers |
| `--surface-overlay` | `bg-surface-overlay` | menus, active tabs, tooltips |
| `--border` (≈ white/8%) | `border-border` (default border) | hairlines |
| `--border-strong` (≈ white/14%) | `border-border-strong` | inputs, outline buttons, dialogs |
| `--primary` 4 50% 62% (logo coral) | `bg-primary`, `text-primary` | CTAs, focus ring, key data |
| `--primary-soft` 10 62% 76% | `text-brand-soft` | accent text and icons on dark |
| `--indigo` 272 22% 72% (logo violet) | `text-indigo`, `bg-indigo/10` | secondary accent (sparingly) |
| `--peach` 18 52% 74% / `--sky` 199 34% 78% | `text-peach`, `text-sky` | logo sweep, gradients, second chart series |
| `--success` / `--warning` / `--destructive` / `--info` | `text-success`, `bg-warning/10`… | status |
| `--premium` (amber) | `text-premium`, `border-premium/30` | premium badges and gates only |
| `--ring` | `ring-ring` | focus |

Patterns:
- Tinted chip: `border border-primary/25 bg-primary/10 text-brand-soft`, or `<Badge variant="soft">`.
- Hero emphasis: `<span className="text-gradient-brand">clinical hours</span>`. Use it once per hero at most.

## Type
- UI font: **Inter Variable** (`font-sans`, the body default).
- Headings: **Plus Jakarta Sans Variable** (`font-display`). `h1`–`h6` get it automatically, with tight tracking and `text-wrap: balance`.
- Both fonts are self-hosted and latin-only. Do not use any other family: no mono headlines, Times, Playfair or DM Sans. `font-mono` is the system mono stack, for code and IDs only.
- Scale: hero h1 `text-4xl sm:text-5xl md:text-6xl tracking-tightest`; page h1 `text-3xl sm:text-4xl`; section h2 `text-2xl sm:text-3xl md:text-4xl`; card title `text-lg`; body `text-base`; meta `text-sm text-muted-foreground`.
- `.eyebrow` is the small uppercase teal label above a heading.
- Use `tabular-nums` for counters and stats.

## Radius, elevation, utilities
- `--radius: 0.75rem`.
  - `rounded-lg` 12px, `rounded-md` 10px, `rounded-sm` 8px.
  - Cards use **`rounded-2xl`** (16px).
  - Buttons and inputs use 10px (`rounded-[0.625rem]`, built in).
  - Pills use `rounded-full`.
- Shadows: `shadow-elev-sm | elev-md | elev-lg` (soft shadow plus inner top highlight), and `shadow-glow` (teal ring glow, for a primary focal element only).
- Classes:
  - `.surface` / `.surface-raised`: bordered panel.
  - `.glass`: blurred translucent; nav and overlays only.
  - `.bg-grid`: fine grid texture.
  - `.mask-radial` / `.mask-fade-b`: fade masks.
  - `.skeleton-shimmer`: shimmer placeholder.
  - `.scrollbar-none`: hides the scrollbar.
  - `.touch-target`: 44px minimum touch target.
  - `.hover-lift`: 2px lift, only on hover-capable devices.
- Layout: `--nav-height: 4rem`, exposed as Tailwind `h-nav`, `pt-nav` and so on. **The fixed top nav must be exactly `h-nav` tall.** PageShell offsets content by this value.

## Motion (`src/lib/motion.ts`, `@/components/layout/Reveal`)
- Presets:
  - `fadeUp` (12px), `fadeUpBy(y)`, `fadeIn`, `scaleIn`
  - `stagger(gap)`
  - `VIEWPORT` (once, 15%)
  - `EASE_OUT` = [0.22, 1, 0.36, 1], `DURATION`
- Durations stay within 0.2–0.6s. Offsets stay within 8–16px. No bounce or overshoot. Nothing loops except skeleton shimmer.
- Content is never stuck invisible. `<Reveal>` renders static, visible markup under `prefers-reduced-motion` or when `IntersectionObserver` is missing. A global reduced-motion rule also collapses CSS animations.

```tsx
import { Reveal, RevealGroup, RevealItem } from "@/components/layout/Reveal";

<Reveal immediate>{/* above the fold: animates on mount */}</Reveal>
<Reveal delay={0.1}>{/* reveals once on scroll */}</Reveal>

<RevealGroup className="grid gap-4 md:grid-cols-3" gap={0.06}>
  {items.map((i) => <RevealItem key={i.id}><Card>…</Card></RevealItem>)}
</RevealGroup>
```

For custom motion: `import { motion } from "motion/react"; import { fadeUp, VIEWPORT } from "@/lib/motion";`.

Legacy `.animate-fade-in-up`, `.animate-stagger-N` and similar classes still exist. They are now a subtle 12px fade and are always visible at rest. Do not use them in new code. Never write `inView ? "animate-…" : "opacity-0"`.

## Page primitives (`@/components/layout`)

**PageShell** renders Navigation, `<main>` (with nav offset, container and mobile tab-bar padding) and Footer, over an aurora background.
```tsx
<PageShell>                                 {/* defaults: nav, footer, contained, aurora-subtle */}
<PageShell background="aurora" contained={false} offsetNav={false}>  {/* full-bleed marketing hero */}
```
Props: `footer`, `nav`, `background: "aurora" | "aurora-subtle" | "plain"`, `contained`, `offsetNav`, `className`, `mainClassName`.

**PageHeader** is the page's single h1.
```tsx
<PageHeader eyebrow="Explore" title="Clinical opportunities" description="9,516 listings…"
  actions={<Button>Save search</Button>} breadcrumbs={<Breadcrumbs …/>} />
<PageHeader size="hero" align="center" title={<>Find <span className="text-gradient-brand">clinical hours</span></>} />
```

**Section** and **SectionHeading** give consistent vertical rhythm and h2 styling.
```tsx
<Section spacing="md" divider aria-labelledby="faq">
  <SectionHeading id="faq" eyebrow="FAQ" title="Questions" description="…" action={<Link…>View all</Link>} />
  …
</Section>
```
Section spacing options are `none | sm | md (default) | lg`. Pass `contained` when the Section is used outside a contained PageShell.

**EmptyState** is for no data or no results. Always give it an action.
```tsx
<EmptyState icon={SearchX} title="No matches" description="Try a wider radius."
  action={<Button variant="outline" onClick={reset}>Clear filters</Button>} />
```

**AuroraBackground** is pure CSS radial gradients: no canvas, blur or animation.
```tsx
<div className="relative isolate overflow-hidden"><AuroraBackground variant="section" grid />…</div>
```

**Skeletons** (`@/components/layout/Skeletons`) replace spinners for page and section loading:
- `PageSkeleton variant="grid|list|detail"`: full-page frame. This is the route Suspense fallback and is used by StudentOnlyRoute.
- `NavSkeleton`, `PageHeaderSkeleton`
- `CardSkeleton media?`, `CardGridSkeleton count`
- `ListSkeleton rows`, `TableSkeleton rows cols`, `StatSkeleton count`
- Primitive: `<Skeleton className="h-4 w-32" />` from `@/components/ui/skeleton` (shimmer).

`LoadingSpinner` is only for inline action progress, such as a button that is submitting.

## UI primitive variants (restyled)
- **Button:**
  - variants: `default` (teal, inner highlight), `outline` (hairline on surface), `secondary`, `ghost` (muted to foreground on hover), `destructive`, `link` (brand-soft)
  - sizes: `sm` h-9, `default` h-10, `lg` h-11, `icon`
- **Badge:** `default | secondary | outline | destructive | soft | success | warning | premium | indigo`.
- **Card:** `rounded-2xl`, hairline border, `shadow-elev-sm`. `CardTitle` is display `text-lg`.
- **Input / Textarea / Select:** `bg-surface`, a 10px radius, and a teal focus ring.
- **Dialog / AlertDialog / Sheet:** `bg-surface`, `rounded-2xl`, `border-strong`, with a blurred ink overlay.
- **Tabs:** a segmented control on surface; the active tab uses `surface-overlay`.
- **Menus, popovers and tooltips:** `rounded-xl`, `border-strong`, `shadow-elev-lg`.

## SEO (`@/components/SEO`, `@/lib/site`)
Put one `<SEO>` on each route. `SITE_URL` is `https://clinicalhours.org`; it has no www and no trailing slash.
```tsx
import { SEO } from "@/components/SEO";
<SEO title="Clinical volunteering in Texas" description="…" path="/clinical-volunteering/texas"
     jsonLd={[{ "@context": "https://schema.org", "@type": "BreadcrumbList", … }]} />
<SEO title="Dashboard" noindex />
```
It emits the title (with ` | ClinicalHours`), description, canonical (`absoluteUrl(path)`), robots, og:* and twitter:* tags, and JSON-LD. `HelmetProvider` is mounted in `App.tsx`.

## Routing notes (src/App.tsx)
- `/opportunities` and `/opportunities/:slug` are **public**: `<StudentOnlyRoute allowPublic>` only redirects hospital members. Pages must gate save, apply and review in-page.
- `/admin` redirects to `/analytics` (admin only). The legacy ops console (AdminDashboard) is at `/admin/ops`.
- These are new lazy routes with placeholder pages; their owners replace the placeholders:
  - `/tools`
  - `/clinical-hours-tracker`
  - `/guides`, `/guides/:slug`
  - `/clinical-volunteering`, `/clinical-volunteering/:state`, `/clinical-volunteering/:state/:city`
  - `/data`
- The placeholders ship `noindex`. Remove it when you add real content.
- `lazyRetry` reloads once on a chunk-load failure and clears its flag after any successful load.
