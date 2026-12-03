import type { Config } from "tailwindcss";

// Theme: light pink background, maroon text, deeper rose accents.
// Token names are kept (cream / ink / sand / clay) so every component picks the new palette up.
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#5a1a2e", // maroon text
        cream: "#fff6f9", // page background (very light pink)
        sand: "#f8d9e2", // soft pink panels / chips
        clay: { 500: "#c2416f", 600: "#a52e5a", 700: "#841f45" }, // deeper pink accents
      },
      fontFamily: {
        display: ["Georgia", "Cambria", "serif"],
      },
    },
  },
  plugins: [],
};

export default config;
