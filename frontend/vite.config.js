import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  worker: { format: "es" },
  test: {
    environment: "jsdom",
    include: ["src/**/*.ui.test.jsx"],
  },
  server: {
    proxy: {
      "/api": "http://localhost:5000",
    },
  },
});
