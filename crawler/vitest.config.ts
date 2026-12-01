import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { environment: "node", include: ["crawler/test/**/*.test.ts"], root: new URL("..", import.meta.url).pathname, testTimeout: 20000 },
});
