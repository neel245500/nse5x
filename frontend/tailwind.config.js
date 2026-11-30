export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "#0b0f14", panel: "#121821", line: "#1f2937", muted: "#8b98a9",
        up: "#26a69a", down: "#ef5350", accent: "#4f8cff", warn: "#f5a524",
      },
      fontFamily: { mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"] },
    },
  },
  plugins: [],
};
