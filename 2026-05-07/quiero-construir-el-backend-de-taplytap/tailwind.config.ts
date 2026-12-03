import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        brand: "#006DFF",
        brandHover: "#005BE0",
        brandSoft: "#EEF6FF",
        brandBorder: "#B8D7FF",
        ink: "#0B1220",
        slateText: "#5B6779",
        line: "#E6EAF0",
        success: "#10B981",
        error: "#EF4444",
        mint: "#006DFF",
        coral: "#EF4444",
        proLima: "#D2FF3A",
        proTinta: "#0A0A0A",
        tinta: "var(--tt-tinta)",
        papel: "var(--tt-papel)",
        lima: "var(--tt-lima)",
        humo: "var(--tt-humo)",
        noche: "var(--tt-noche)",
        placa: "var(--tt-placa)"
      },
      fontFamily: {
        sans: ["Geist", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        logo: ["Poppins", "Geist", "system-ui", "sans-serif"],
        proDisplay: ["Cal Sans", "Geist", "system-ui", "sans-serif"],
        display: ["var(--font-display)"],
        texto: ["var(--font-texto)"]
      },
      boxShadow: {
        card: "0 1px 2px rgba(11,18,32,0.04), 0 8px 24px -12px rgba(11,18,32,0.10)",
        lift: "0 2px 4px rgba(11,18,32,0.04), 0 18px 40px -18px rgba(11,18,32,0.18)",
        overlay: "0 24px 64px -16px rgba(11,18,32,0.32)",
        brand: "0 1px 2px rgba(0,60,160,0.20), 0 8px 20px -8px rgba(0,109,255,0.45)"
      },
      // Mismas curvas que --tt-suave y --tt-rebote de Pro, escritas en claro para que sirvan fuera de .tt-pro.
      transitionTimingFunction: {
        suave: "cubic-bezier(0.32, 0.72, 0, 1)",
        rebote: "cubic-bezier(0.34, 1.56, 0.64, 1)"
      }
    }
  },
  plugins: []
};

export default config;
