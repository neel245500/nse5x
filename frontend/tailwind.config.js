export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "#070a0f",
        panel: "#0d121a",
        line: "#1b2432",
        muted: "#7c8b9e",
        up: "#10b981",
        down: "#f43f5e",
        accent: "#3b82f6",
        warn: "#f59e0b",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
    },
  },
  plugins: [],
};
