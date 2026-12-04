import type { Config } from "tailwindcss";

const withOpacity = (variable: string) => `rgb(var(${variable}) / <alpha-value>)`;

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["General Sans", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["General Sans", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "Geist Mono", "ui-monospace", "monospace"],
      },
      colors: {
        sl: {
          cmd: withOpacity("--sl-cmd"),
          "cmd-surface": withOpacity("--sl-cmd-surface"),
          "cmd-border": withOpacity("--sl-cmd-border"),
          "cmd-mute": withOpacity("--sl-cmd-mute"),
          canvas: withOpacity("--sl-canvas"),
          surface: withOpacity("--sl-surface"),
          recessed: withOpacity("--sl-recessed"),
          plate: withOpacity("--sl-plate"),
          hairline: withOpacity("--sl-hairline"),
          "hairline-strong": withOpacity("--sl-hairline-strong"),
          ink: withOpacity("--sl-ink"),
          secondary: withOpacity("--sl-secondary"),
          mute: withOpacity("--sl-mute"),
          brand: withOpacity("--sl-brand"),
          "brand-hover": withOpacity("--sl-brand-hover"),
          "brand-bright": withOpacity("--sl-brand-bright"),
          "brand-tint": withOpacity("--sl-brand-tint"),
          accent: withOpacity("--sl-accent"),
          "accent-hover": withOpacity("--sl-accent-hover"),
          "accent-tint": withOpacity("--sl-accent-tint"),
          ok: withOpacity("--sl-ok"),
          "ok-tint": withOpacity("--sl-ok-tint"),
          warn: withOpacity("--sl-warn"),
          "warn-tint": withOpacity("--sl-warn-tint"),
          hold: withOpacity("--sl-hold"),
          "hold-tint": withOpacity("--sl-hold-tint"),
        },
      },
      borderRadius: {
        card: "var(--radius-card)",
        inner: "var(--radius-input)",
        pill: "var(--radius-stock)",
        stock: "var(--radius-stock)",
      },
    },
  },
  plugins: [],
};

export default config;
