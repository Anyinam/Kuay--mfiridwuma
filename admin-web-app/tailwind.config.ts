import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{js,ts,jsx,tsx}"],
  theme: { extend: { colors: { forest: "#166534" } } },
  plugins: []
} satisfies Config;
