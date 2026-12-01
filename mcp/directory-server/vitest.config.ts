import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { environment: "node", include: ["mcp/directory-server/test/**/*.test.ts"], root: new URL("../..", import.meta.url).pathname, testTimeout: 20000, env: { MCP_LOG: "off" } },
});
