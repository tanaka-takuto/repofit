import { defineConfig } from "wxt";
import { extensionVersion } from "./scripts/extension-version.ts";

const version = extensionVersion();

export default defineConfig({
  srcDir: "src",
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "RepoFit",
    description: "Recognize GitHub issues and pull requests and reuse reviewer presets.",
    version,
    action: { default_icon: { 16: "icon-16.png", 32: "icon-32.png" } },
    permissions: ["storage"],
  },
});
