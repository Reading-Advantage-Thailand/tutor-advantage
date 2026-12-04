import { fileURLToPath } from "node:url";
import { defineProject } from "vitest/config";

const appRoot = fileURLToPath(new URL(".", import.meta.url));

export default defineProject({
  root: appRoot,
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@": appRoot } },
  test: {
    name: "storytime",
    environment: "node",
    include: ["__tests__/**/*.test.{ts,tsx}"],
  },
});
