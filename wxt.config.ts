import { defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "RepoFit",
    description: "Recognize GitHub issues and pull requests and reuse reviewer presets.",
    permissions: ["storage"],
  },
});
