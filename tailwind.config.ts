import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: {
        DEFAULT: "1rem",
        sm: "1.5rem",
        lg: "2rem",
      },
      // 72rem (1152px) of content plus the 32px desktop gutter on each side.
      screens: {
        xl: "1216px",
      },
    },
    fontSize: {
      // Paper Ledger type scale (docs/revamp/ui-direction-paper-ledger.md section 2).
      display: ["clamp(2.5rem, 5vw, 3.75rem)", { lineHeight: "1.04", letterSpacing: "-0.032em" }],
      h1: ["2.25rem", { lineHeight: "1.1", letterSpacing: "-0.022em" }],
      h2: ["1.75rem", { lineHeight: "1.15", letterSpacing: "-0.02em" }],
      h3: ["1.25rem", { lineHeight: "1.3", letterSpacing: "-0.012em" }],
      h4: ["1.0625rem", { lineHeight: "1.4", letterSpacing: "-0.005em" }],
      "body-lg": ["1.125rem", { lineHeight: "1.6" }],
      body: ["1rem", { lineHeight: "1.6" }],
      ui: ["0.875rem", { lineHeight: "1.45" }],
      meta: ["0.8125rem", { lineHeight: "1.45", letterSpacing: "0.002em" }],
      "data-label": ["0.6875rem", { lineHeight: "1.3", letterSpacing: "0.06em" }],
      // Tailwind defaults kept so existing text-sm / text-xl etc. keep working.
      xs: ["0.75rem", { lineHeight: "1rem" }],
      sm: ["0.875rem", { lineHeight: "1.25rem" }],
      base: ["1rem", { lineHeight: "1.5rem" }],
      lg: ["1.125rem", { lineHeight: "1.75rem" }],
      xl: ["1.25rem", { lineHeight: "1.75rem" }],
      "2xl": ["1.5rem", { lineHeight: "2rem" }],
      "3xl": ["1.875rem", { lineHeight: "2.25rem" }],
      "4xl": ["2.25rem", { lineHeight: "2.5rem" }],
      "5xl": ["3rem", { lineHeight: "1.05" }],
      "6xl": ["3.75rem", { lineHeight: "1.05" }],
      "7xl": ["4.5rem", { lineHeight: "1" }],
      "8xl": ["6rem", { lineHeight: "1" }],
      "9xl": ["8rem", { lineHeight: "1" }],
    },
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)"],
        display: ["var(--font-display)"],
        // Back-compat alias for existing `font-heading` usages
        heading: ["var(--font-display)"],
        mono: ["var(--font-mono)"],
      },
      letterSpacing: {
        tightest: "-0.025em",
      },
      maxWidth: {
        page: "72rem",
        prose: "68ch",
        auth: "26rem",
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          hover: "hsl(var(--primary-hover))",
          foreground: "hsl(var(--primary-foreground))",
          soft: "hsl(var(--primary-soft))",
        },
        "primary-hover": "hsl(var(--primary-hover))",
        "primary-soft": "hsl(var(--primary-soft))",
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
          soft: "hsl(var(--destructive-soft))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
          soft: "hsl(var(--success-soft))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
          soft: "hsl(var(--warning-soft))",
        },
        premium: {
          DEFAULT: "hsl(var(--premium))",
          foreground: "hsl(var(--premium-foreground))",
          soft: "hsl(var(--premium-soft))",
        },
        info: {
          DEFAULT: "hsl(var(--info))",
          foreground: "hsl(var(--info-foreground))",
          soft: "hsl(var(--info-soft))",
        },
        peach: {
          DEFAULT: "hsl(var(--peach))",
          soft: "hsl(var(--peach-soft))",
        },
        sky: {
          DEFAULT: "hsl(var(--sky))",
          soft: "hsl(var(--sky-soft))",
          ink: "hsl(var(--sky-ink))",
        },
        sand: {
          DEFAULT: "hsl(var(--sand))",
          soft: "hsl(var(--sand-soft))",
        },
        indigo: {
          DEFAULT: "hsl(var(--indigo))",
          foreground: "hsl(var(--indigo-foreground))",
          soft: "hsl(var(--indigo-soft))",
        },
        // `brand` is the old name. brand-soft used to be a light text color on dark;
        // it now maps to the primary ink so existing text-brand-soft stays readable.
        brand: {
          DEFAULT: "hsl(var(--primary))",
          soft: "hsl(var(--primary))",
          coral: "hsl(var(--brand-coral))",
        },
        "brand-coral": "hsl(var(--brand-coral))",
        surface: {
          DEFAULT: "hsl(var(--surface))",
          raised: "hsl(var(--surface-raised))",
          overlay: "hsl(var(--surface-overlay))",
          sunken: "hsl(var(--surface-sunken))",
        },
        "border-strong": "hsl(var(--border-strong))",
        // Modal backdrop. Use with an opacity modifier: bg-scrim/45.
        scrim: "hsl(var(--scrim) / <alpha-value>)",
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        chart: {
          1: "hsl(var(--chart-1))",
          2: "hsl(var(--chart-2))",
          3: "hsl(var(--chart-3))",
          4: "hsl(var(--chart-4))",
          5: "hsl(var(--chart-5))",
        },
      },
      borderRadius: {
        // --radius = 6px. sm 4px (badges, checkboxes), md 6px (buttons, inputs), lg 8px (panels, dialogs).
        // xl/2xl/3xl are clamped to 8px so old markup can't exceed the radius ceiling.
        sm: "calc(var(--radius) - 2px)",
        md: "var(--radius)",
        lg: "calc(var(--radius) + 2px)",
        xl: "calc(var(--radius) + 2px)",
        "2xl": "calc(var(--radius) + 2px)",
        "3xl": "calc(var(--radius) + 2px)",
      },
      boxShadow: {
        border: "var(--shadow-border)",
        sm: "var(--shadow-sm)",
        md: "var(--shadow-md)",
        lg: "var(--shadow-lg)",
        xl: "var(--shadow-lg)",
        "2xl": "var(--shadow-lg)",
        // Old names. Resting surfaces get no shadow; floating ones keep theirs.
        "elev-sm": "none",
        "elev-md": "var(--shadow-md)",
        "elev-lg": "var(--shadow-lg)",
        glow: "none",
      },
      transitionTimingFunction: {
        ledger: "cubic-bezier(0.2, 0, 0, 1)",
        "out-expo": "cubic-bezier(0.2, 0, 0, 1)",
      },
      transitionDuration: {
        DEFAULT: "150ms",
        ring: "400ms",
      },
      height: {
        nav: "var(--nav-height)",
      },
      spacing: {
        nav: "var(--nav-height)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        // Overflow is hidden only while it moves, so focus rings are not clipped once open.
        "collapsible-down": {
          from: { height: "0", overflow: "hidden" },
          to: { height: "var(--radix-collapsible-content-height)", overflow: "hidden" },
        },
        "collapsible-up": {
          from: { height: "var(--radix-collapsible-content-height)", overflow: "hidden" },
          to: { height: "0", overflow: "hidden" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "ch-caret": {
          "0%, 49%": { opacity: "1" },
          "50%, 100%": { opacity: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.15s ease-out",
        "accordion-up": "accordion-up 0.15s ease-out",
        "collapsible-down": "collapsible-down 0.15s ease-out",
        "collapsible-up": "collapsible-up 0.15s ease-out",
        // A 150ms fade for state changes. Reveal-style names are retired no-ops so nothing can
        // sit at partial opacity.
        "fade-in": "fade-in 150ms ease-out",
        // Landing search demo caret.
        "ch-caret": "ch-caret 1s steps(1) infinite",
        "fade-in-up": "none",
        "fade-in-left": "none",
        "fade-in-right": "none",
        "scale-in": "none",
        // Retired decorative loops.
        float: "none",
        "float-slow": "none",
        "pulse-glow": "none",
      },
    },
  },
  plugins: [tailwindcssAnimate],
} satisfies Config;
