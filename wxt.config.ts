import { defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "RepoFit",
    description: "Recognize GitHub issues and pull requests and reuse reviewer presets.",
    action: { default_icon: { 16: "icon-16.png", 32: "icon-32.png" } },
    permissions: ["storage"],
  },
});
