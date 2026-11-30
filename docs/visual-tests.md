# Screenshot and visual checks

[Quality checks](https://github.com/tanaka-takuto/repofit/actions/workflows/quality.yml) runs the **Visual regression** job on PRs and pushes to `main`. The job builds the extension, takes seven screenshots, and fails when the rendered images differ from the Git-tracked baselines.

| Screen             | What the screenshot covers                                                   |
| ------------------ | ---------------------------------------------------------------------------- |
| Code               | Saved paths and descriptions, plus the description editor at 390 px          |
| Issue #37          | Completed issue frame, Markdown link button, and the graph linking to PR #38 |
| PR #38             | Merged PR frame, Markdown link button, and the graph linking to Issue #37    |
| PR review comments | Comment copy controls beside the native options menu                         |
| PR stack           | Sibling PR arrows to cards both inside and outside the stack                 |

The browser runs the built extension on fixed HTML and relationship responses. The Issue and PR fixtures use the public titles, states, and relationship from RepoFit. Fixed inputs make the comparison independent of live GitHub refreshes and network availability.

## Review a failed run

Download **visual-regression** from the Actions run. The current images are in `actual/`. The matching baseline and a highlighted pixel diff are in `differences/` when a comparison fails. A size change produces the current and baseline images for side-by-side review.

If the new rendering is intentional, recapture in the pinned Playwright Linux ARM64 image used by CI, review the result, and replace the corresponding files in `scripts/screenshots/baselines/`. Include the approved baseline changes in the same PR. The comparison never rewrites a baseline.

## Refresh the user gallery

[Documentation screenshots](https://github.com/tanaka-takuto/repofit/actions/workflows/screenshots.yml) opens the live Code page, Issue #14, and PR #18 on pushes to `main` and manual runs, with a fresh signed-out browser. Download **documentation-screenshots**, review the actual GitHub pages, and copy the approved PNGs into `docs/screenshots/` for the [feature guide](screenshots.md).

To capture live pages from a local build, run:

```sh
npm ci
npm run build
npx playwright install --no-shell chromium
npm run screenshots:live
```

The live images are written to `artifacts/screenshots/live/`. For regression fixtures, run `npm run screenshots` followed by `npm run screenshots:compare` in the same Linux ARM64 environment as CI.
