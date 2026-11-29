# RepoFit

RepoFit is a browser extension project for making GitHub easier to read and navigate.

## Using RepoFit

- On the **Code** tab, choose **Pin path** on a file or folder to save it to **Pinned paths**. Add an optional description, or use the pencil icon to edit it later. The menu opens saved paths at the current branch, tag, or commit. Pins and descriptions are stored in the browser per GitHub account and repository.
- On a file page, highlight source text or select line numbers, then choose **Copy code context** to copy the full selected lines in a Markdown code block with the path, commit SHA, and permanent line link. Without a line selection, it copies the file link and commit SHA. For rendered Markdown, switch to **Code** to select source lines.
- Issue and pull request pages have a translucent frame based on their GitHub status. The icon in the lower-left corner identifies the page type.
- Browser tab titles begin with `[Issue]` or `[PR]` on the corresponding GitHub detail pages.
- Issue and pull request descriptions automatically use more of the available width in wide browser windows, giving Markdown tables more room.
- Use the **Copy Markdown link** icon in the issue or pull request header to copy its title and canonical URL.
- The **Dependencies** panel below the status row shows related issues and pull requests. Select the panel heading to collapse or expand it, or select a card to open that item on GitHub.
- In a pull request's **Development** issue picker, **From commits** suggests issues referenced by number in commit messages. Check an issue to select it for linking in GitHub's picker.
- Open the **Milestone** picker on an editable issue or pull request to switch between **List** and **Calendar**. RepoFit remembers your last view. A date with one open milestone assigns it directly. A date with multiple milestones opens the candidate list. The calendar also lists overdue milestones and milestones with no due date. Use **Remove milestone** below the calendar to clear an assignment.
- On an open pull request, use **Add preset** below **Reviewers** to name a group and select eligible users. Use **Request reviews** on a saved preset to apply it. Presets are stored in the browser for the current GitHub account and repository.
- Reviewer presets use the signed-in GitHub page and its reviewer picker. They require the **Manage reviewers** control on GitHub's pull request overview.

The dependency graph reads the GitHub page and its relationship data with the current browser session. An issue shows its direct parent, sub-issues, blocking relationships, and linked pull requests. A pull request shows its linked issues, pull requests that share those issues, and every available layer of its GitHub stack. Results depend on which data and repositories GitHub exposes to the session.

## Development setup

Use Node.js 24 and npm. Run these commands from the repository root after cloning.

```sh
npm ci
npm run setup
```

`npm run setup` enables the repository's Git hooks for the clone. Use `npm run check` for Oxfmt formatting, Oxlint linting, and tests. Use `npm run format` to apply formatting fixes.

Run `npm run dev` for WXT development. To try a production build, run `npm run build`, open `chrome://extensions`, and use **Load unpacked** with `.output/chrome-mv3`.

Keep asynchronous UI stable. Render the controls and reserve the result area's space before fetching. Show loading, results, empty states, and errors in that space, and scroll long results within it so surrounding GitHub content and controls stay in place.

## Git and pull requests

1. Create a GitHub Issue and work on a branch such as `issue/#123` or `issue/#123-extension-action`. Quote names containing `#` in shell commands.
2. Use an Issue-numbered, single-line Conventional Commit such as `fix(#123): Improve the review header`. The commit hook checks the message and runs format and lint checks against staged files. Before a branch push, the hooks check the destination name and test the commit being pushed.
3. Open a pull request and link every same-repository Issue cited by its new commits in **Development**. The **Git policy** job fails if Development has no Issue from this repository or if any cited Issue is missing. Use `Closes #123` in the PR description for an Issue the PR completes.
4. Review both CI results before merging. For a squash merge, use an Issue-numbered subject and leave the commit body empty. The workflow also checks commits added to `main`, including any commit GitHub creates during a merge.

GitHub Actions reports policy failures on pull requests and pushes to `main`. In this repository, merging relies on checking those results.

GitHub Actions has no dedicated trigger for adding or removing a link in the Development sidebar. After changing links there, rerun **Git policy** from the latest PR workflow run, even if it previously passed. To rerun that job from the command line, use `gh run rerun --job JOB_ID` with the ID at the end of the job URL. The job reads the current links from GitHub again. Changes to closing keywords in the PR description trigger the existing `pull_request.edited` workflow.
