# Use RepoFit on GitHub

The screenshots below show RepoFit running on its own public repository. Open the linked pages with the extension installed to try the same controls.

## Pin files on the Code tab

Open a file or folder, such as [RepoFit’s package.json](https://github.com/tanaka-takuto/repofit/blob/main/package.json), and choose **Pin path**. Add a short note with the reason you saved it. Use **Pinned paths** to revisit it on the branch, tag, or commit you’re browsing.

![Pinned paths on RepoFit’s Code tab, with a saved note for package.json](screenshots/code-detail.png)

[See the full Code tab](screenshots/code.png).

Use the pencil icon to add, edit, or clear a description. Pins and descriptions stay in your browser, scoped to the GitHub account and repository.

## Share code with its context

On a file page, select source text or line numbers, then choose **Copy code context**. The Markdown includes the full selected lines, the commit SHA, and a permanent link to that range. With no selection, it copies the file link and commit SHA. For a rendered Markdown file, switch to **Code** to select the source.

## Follow an issue or pull request

Open **Dependencies** on [Issue #14](https://github.com/tanaka-takuto/repofit/issues/14), a public demo issue in RepoFit. The center card is the issue you’re viewing. On the left you can see its parent and what blocks it. On the right you can see its sub-issue, the work it blocks, and three related pull requests. Red arrows mark blocking relationships.

![Dependency graph for Issue 14 showing eight cards, including a parent, a blocker, a sub-issue, and three pull requests](screenshots/issue.png)

From [PR #18](https://github.com/tanaka-takuto/repofit/pull/18), the graph shows the two issues it implements and the other PRs linked to Issue #14. Select any card to open that item on GitHub.

On a stacked pull request, use **Copy stack as Markdown** next to GitHub’s stack control beside the PR status. It copies one link per PR from the bottom layer to the top, with the base branch when GitHub provides it. Each line starts with a fixed position label such as `[1]`, so splitting the list into review requests keeps the original stack positions.

![Dependency graph for PR 18 linking it to two issues and showing two sibling pull requests](screenshots/pull-request.png)

Use **Copy Markdown link** to share the page title and URL. Issue and PR tabs have title prefixes and status-colored frames, and wide descriptions give Markdown tables more room on large screens.

Turn on **Show references** to display additional Issue and PR mentions as dashed lines. Public GitHub timelines supplement the references available on the page. On private repositories, RepoFit uses references exposed by the current browser session.

Turn on **Hide closed** to hide related closed issues, closed or merged PRs, and their lines. The issue or PR you are viewing stays visible.

On a pull request, **Copy all comments** and **Copy unresolved comments** are available below the Conversation tabs. To copy one comment, select the copy icon next to **…** in its header. The icon has the tooltip **Copy comment as Markdown**. The clipboard receives Markdown with the original comment links, bodies, and any code locations and diff lines GitHub returns. All comments includes ordinary conversation comments and review summaries with text. The unresolved option copies review threads GitHub marks unresolved, including their replies.

## Plan and review work

| Task                                     | Where to look                                                                                                                |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Find issues mentioned in commit messages | Open the PR’s **Development** picker. **From commits** lists the referenced issues and checks those already linked.          |
| Assign a milestone by date               | Switch the editable **Milestone** picker to **Calendar** to see due dates, overdue milestones, and milestones without dates. |
| Reuse a group of reviewers               | On an open PR with **Manage reviewers**, use **Add preset** to save a group and **Request reviews** to apply it.             |

When CodeRabbit is listed under **Reviewers**, **Review** posts `@coderabbitai review` and **Full review** posts `@coderabbitai full review` to the PR conversation in one click. RepoFit scrolls to the posted comment after GitHub confirms it. Finish or clear an existing comment draft before using either button.

The panel shows **Not started**, **In progress**, or **Complete** based on the CodeRabbit check for the latest commit. It refreshes while the PR tab is visible. If GitHub cannot provide a recognizable check status, the panel shows **Status unavailable**.

The examples use a signed-out browser. GitHub exposes some relationships and editable controls only to viewers with the appropriate access.
