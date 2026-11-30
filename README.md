# RepoFit

**Pick up where you left off on GitHub.**

The context for a change is often spread across files, code, issues, and pull requests. RepoFit is a Chrome extension that helps you find your way back to that context and share it right from GitHub.

[**Try it in Chrome**](#install-in-chrome) · [See RepoFit in action](docs/screenshots.md)

![Illustration of a continuous thread connecting files, highlighted lines of code, an issue, and a pull request](docs/images/repofit-context.jpg)

| Your task          | In RepoFit                                                                         |
| ------------------ | ---------------------------------------------------------------------------------- |
| Revisit a file     | [Pin the path with a note](docs/screenshots.md#pin-files-on-the-code-tab)          |
| Share exact lines  | [Copy code with a permanent link](docs/screenshots.md#share-code-with-its-context) |
| Trace related work | [Open the dependency graph](docs/screenshots.md#follow-an-issue-or-pull-request)   |

## Install in Chrome

**You’ll need Chrome and Node.js 24.** Clone and build the extension:

```sh
git clone https://github.com/tanaka-takuto/repofit.git
cd repofit
npm ci
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and select `.output/chrome-mv3` from the cloned repository.
3. Open a file, issue, or pull request on GitHub and try the controls in the [feature guide](docs/screenshots.md).

[Explore all features](docs/screenshots.md) · [Report a bug or request a feature](https://github.com/tanaka-takuto/repofit/issues) · [Contribute](CONTRIBUTING.md)
