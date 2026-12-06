const plugin = require("tailwindcss/plugin")

// min-h-* et min-w-* gardent leur effet habituel et publient en plus la taille demandée : le plancher
// tactile de index.css (min-height en !important) peut ainsi ne jamais rabaisser un élément plus grand.
const declaredMinSize = plugin(({ matchUtilities, theme }) => {
  matchUtilities(
    { "min-h": (value) => ({ "min-height": value, "--declared-min-h": value }) },
    { values: theme("minHeight") }
  )
  matchUtilities(
    { "min-w": (value) => ({ "min-width": value, "--declared-min-w": value }) },
    { values: theme("minWidth") }
  )
})

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  // Remplacés par declaredMinSize ci-dessus.
  corePlugins: { minHeight: false, minWidth: false },
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        present: { DEFAULT: "#16a34a", light: "#f0fdf4", border: "#bbf7d0" },
        absent: { DEFAULT: "#dc2626", light: "#fef2f2", border: "#fecaca" },
        late: { DEFAULT: "#d97706", light: "#fffbeb", border: "#fde68a" },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
        // Espace professeur (refonte mobile)
        band: { DEFAULT: "hsl(var(--band))", foreground: "hsl(var(--band-foreground))", muted: "hsl(var(--band-muted))" },
        grey: { DEFAULT: "hsl(var(--grey))" },
        brand: { strong: "hsl(var(--brand-strong))", soft: "hsl(var(--brand-soft))", tint: "hsl(var(--brand-tint))" },
        "success-soft": { DEFAULT: "hsl(var(--success-soft))", foreground: "hsl(var(--success-soft-foreground))" },
        "danger-strong": "hsl(var(--danger-strong))",
        "danger-soft": "hsl(var(--danger-soft))",
        "field-disabled": "hsl(var(--field-disabled))",
        ink: { DEFAULT: "hsl(var(--ink))", foreground: "hsl(var(--ink-foreground))" },
        "alert-dot": "hsl(var(--alert-dot))",
        // Portail parent : pastilles de statut, teintes de cartes, pastilles pleines des timelines
        "warning-soft": "hsl(var(--warning-soft))",
        "warning-strong": "hsl(var(--warning-strong))",
        "warning-tint": "hsl(var(--warning-tint))",
        "warning-border": "hsl(var(--warning-border))",
        "neutral-soft": "hsl(var(--neutral-soft))",
        "neutral-strong": "hsl(var(--neutral-strong))",
        "success-tint": "hsl(var(--success-tint))",
        "success-border": "hsl(var(--success-border))",
        "danger-tint": "hsl(var(--danger-tint))",
        "danger-border": "hsl(var(--danger-border))",
        "info-tint": "hsl(var(--info-tint))",
        "info-border": "hsl(var(--info-border))",
        status: {
          present: "hsl(var(--status-present))",
          absent: "hsl(var(--status-absent))",
          upcoming: "hsl(var(--status-upcoming))",
          neutral: "hsl(var(--status-neutral))"
        }
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        card: "var(--radius-card)",
        field: "var(--radius-field)",
        button: "var(--radius-button)",
        band: "var(--radius-band)",
        nav: "var(--radius-nav)"
      },
      // Échelle typographique de l'espace professeur (maquettes mobiles) : titre d'écran, section, élément de liste, chiffre clé.
      fontSize: {
        // Plancher de lisibilité (audit UI du 06/12, 2.3) : l'échelle mobile à 90 % (index.css) ramenait text-xs
        // à 10,8 px. max() le garde à 12 px sur téléphone ; ailleurs 0,75rem vaut déjà 12 px.
        xs: ["max(0.75rem, 12px)", { lineHeight: "max(1rem, 16px)" }],
        "screen-title": ["1.75rem", { lineHeight: "2.125rem", letterSpacing: "-0.02em" }],
        section: ["1.0625rem", { lineHeight: "1.5rem" }],
        item: ["0.9375rem", { lineHeight: "1.375rem" }],
        stat: ["1.375rem", { lineHeight: "1.75rem" }],
        // Portail parent : grand chiffre (40 px), chiffre de carte de bulletin (34 px) et son unité (20 px)
        figure: ["2.5rem", { lineHeight: "2.75rem", letterSpacing: "-0.02em" }],
        "figure-md": ["2.125rem", { lineHeight: "2.5rem", letterSpacing: "-0.02em" }],
        "figure-unit": ["1.25rem", { lineHeight: "1.75rem" }]
      },
      fontFamily: {
        sans: ["Inter Variable", "Inter", "system-ui", "-apple-system", "sans-serif"]
      },
      boxShadow: {
        soft: "var(--shadow-soft)",
        nav: "var(--shadow-nav)",
        card: "0 1px 3px 0 rgb(0 0 0 / 0.06), 0 1px 2px -1px rgb(0 0 0 / 0.06)",
        "card-lg": "0 4px 6px -1px rgb(0 0 0 / 0.06), 0 2px 4px -2px rgb(0 0 0 / 0.06)",
        "card-hover": "0 8px 16px -4px rgb(0 0 0 / 0.08), 0 4px 6px -2px rgb(0 0 0 / 0.06)",
        focus: "0 0 0 3px rgb(59 130 246 / 0.12)"
      },
      transitionDuration: {
        DEFAULT: "150ms",
        fast: "100ms",
        220: "220ms",
        slow: "300ms"
      },
      transitionTimingFunction: {
        DEFAULT: "cubic-bezier(0.25, 1, 0.5, 1)",
        out: "cubic-bezier(0.25, 1, 0.5, 1)",
        "out-quint": "cubic-bezier(0.22, 1, 0.36, 1)",
        "out-expo": "cubic-bezier(0.16, 1, 0.3, 1)"
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" }
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" }
        },
        "slide-down": {
          from: { opacity: "0", transform: "translateY(-4px)" },
          to: { opacity: "1", transform: "translateY(0)" }
        },
        "route-enter": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" }
        },
        "surface-pop": {
          from: { opacity: "0", transform: "translateY(4px) scale(0.985)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" }
        },
        "check-in": {
          from: { opacity: "0", transform: "scale(0.75) rotate(-8deg)" },
          to: { opacity: "1", transform: "scale(1) rotate(0)" }
        },
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" }
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" }
        },
        progress: {
          "0%": { transform: "translateX(-100%)" },
          "50%": { transform: "translateX(0%)" },
          "100%": { transform: "translateX(100%)" }
        }
      },
      animation: {
        "fade-in": "fade-in 150ms cubic-bezier(0.25, 1, 0.5, 1)",
        "slide-up": "slide-up 150ms cubic-bezier(0.25, 1, 0.5, 1)",
        "slide-down": "slide-down 150ms cubic-bezier(0.25, 1, 0.5, 1)",
        "route-enter": "route-enter 220ms cubic-bezier(0.16, 1, 0.3, 1)",
        "surface-pop": "surface-pop 180ms cubic-bezier(0.22, 1, 0.36, 1)",
        "check-in": "check-in 140ms cubic-bezier(0.22, 1, 0.36, 1)",
        "accordion-down": "accordion-down 0.2s cubic-bezier(0.25, 1, 0.5, 1)",
        "accordion-up": "accordion-up 0.16s cubic-bezier(0.25, 1, 0.5, 1)",
        progress: "progress 1.5s ease-in-out infinite"
      }
    }
  },
  plugins: [require("tailwindcss-animate"), declaredMinSize]
}
