# Contribute to RepoFit

If you find yourself repeating the same steps on GitHub, bring that workflow to [Issues](https://github.com/tanaka-takuto/repofit/issues). A concrete example helps explain what the extension should make easier.

## Run the extension locally

Use Node.js 24 and npm. Follow [Install in Chrome](README.md#install-in-chrome) to load the extension, then enable the repository’s Git hooks and start WXT:

```sh
npm run setup
npm run dev
```

Before submitting a change, run `npm run check` to check formatting, lint, type-check, test, and build. Use `npm run format` to apply formatting fixes. For UI changes, [review and update the visual baselines](docs/visual-tests.md).

For interfaces that fetch data, reserve space for the result before fetching. Keep loading, empty, and error states in that space, and let long results scroll within it.

## Extension versions

The version in `package.json` is the version Chrome displays. To update a local installation, pull the latest `main`, run `npm ci` and `npm run build`, then reload RepoFit on `chrome://extensions`.

## Send a pull request

1. Create or find an Issue and use a branch such as `'issue/#123-extension-action'`. Quote branch names containing `#`.
2. Write a single-line Conventional Commit with the Issue number, such as `fix(#123): Improve the review header`. The local hooks check the commit message and staged files and test the commit before pushing.
3. In the PR’s **Development** section, link every same-repository Issue cited by the new commits. Add `Closes #123` in the PR description when it completes that Issue.
4. Review the **Format, lint, and tests**, **Git policy**, and **Visual regression** results before merging. Use an Issue-numbered squash commit subject and leave its body empty.

After changing **Development** links, rerun the **Git policy** job from the latest PR run so it checks the current links. To rerun using the CLI, use `gh run rerun --job JOB_ID`, with the ID at the end of the job URL.
