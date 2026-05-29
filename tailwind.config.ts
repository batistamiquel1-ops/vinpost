import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        ink: "#17202A",
        steel: "#4E697A",
        lane: "#F3F6F8",
        signal: "#0F766E",
        amber: "#B45309"
      }
    }
  },
  plugins: []
};

export default config;
