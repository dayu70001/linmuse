import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./config/**/*.{js,ts,jsx,tsx,mdx}",
    "./data/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#111111",
        muted: "#666666",
        gold: "#C8A24A",
        paper: "#F8F6F1",
        line: "#E7E0D5",
        // LINMUSE V2.1 palette
        "lm-surface": "#FAF9F6",
        "lm-bg": "#E7E3DB",
        "lm-bg-alt": "#EFEAE3",
        "lm-ink": "#242622",
        "lm-muted": "#74746F",
        "lm-accent": "#4C5545",
        "lm-line": "#D2D5C9",
      },
      fontFamily: {
        serif: ["Georgia", "Times New Roman", "serif"],
        sans: ["Arial", "Helvetica", "sans-serif"],
      },
      boxShadow: {
        soft: "0 16px 40px rgba(17, 17, 17, 0.08)",
      },
    },
  },
  plugins: [],
};

export default config;
