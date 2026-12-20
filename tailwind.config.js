/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "selector",
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  safelist: ["dark"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        sm: "1000px",
      },
    },
    extend: {
      colors: {
        // docs/04 §3 tokens: a light, quiet base; festive colour only where it means something
        canvas: "#FFF8EE", // page background (snowdrift)
        surface: "#FFFFFF", // cards, chat, panels
        line: "#EADCC6", // soft borders and dividers
        ink: "#17130F", // text, bold outlines, hard shadows
        sub: "#6B6257", // secondary text
        spruce: "#0E3B2E", // hero and privacy cards
        imsg: "#0A84FF", // iMessage bubble blue
        holly: "#E11D48", // the gift-tag string, claims
        pine: "#15803D", // bought, owed, in stock
        gold: "#FFC83D", // highlight word, primary button, price-drop chip
        // legacy dark tokens (Wrapped card overlay)
        night: { DEFAULT: "#0F172A", 800: "#1E293B", 700: "#334155" },
        cream: { DEFAULT: "#FBF5E9", 200: "#F3E8D2" },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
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
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        display: ["Bricolage Grotesque", "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      keyframes: {
        glow: {
          from: { boxShadow: "0 0 0 3px rgb(10 132 255 / 0.45)" },
          to: { boxShadow: "0 0 0 3px rgb(10 132 255 / 0)" },
        },
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        glow: "glow 2.4s ease-out forwards",
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};
