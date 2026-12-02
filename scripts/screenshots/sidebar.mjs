import assert from "node:assert/strict";
import { github, openGithubPage } from "./browser.mjs";

const repository = "/example-labs/sidebar";
const pull = repository + "/pull/1";
const pullPage = `<!doctype html><meta charset="utf-8"><title>Open pull request</title>
<meta name="user-login" content="fixture-user">
<span data-testid="header-state" data-status="pullOpened">Open</span>
<section data-overview-sidebar-item>
  <button data-telemetry-action="pull_requests.reviewers.open" aria-haspopup="dialog">Manage reviewers</button>
</section>`;

export async function verifyReviewerPresets(page) {
  await page.route(github + repository + "/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === pull) {
      return route.fulfill({ contentType: "text/html; charset=utf-8", body: pullPage });
    }
    if (pathname === pull + "/page_data/reviewers") {
      return route.fulfill({
        json: {
          availableReviewers: [{ reviewerType: "User", displayLogin: "fixture-reviewer" }],
        },
      });
    }
    return route.abort();
  });
  await openGithubPage(page, pull);
  const presets = page.getByRole("region", { name: "Reviewer presets" });
  const add = presets.getByRole("button", { name: "Add preset" });
  const list = presets.locator(".saved-presets");
  const form = presets.locator("form");
  const animationName = (element) => getComputedStyle(element).animationName;
  await presets.getByText("No saved presets.").waitFor();
  assert.equal(await list.evaluate(animationName), "none");
  await add.click();
  await form.waitFor();
  assert.notEqual(await form.evaluate(animationName), "none", "The preset editor must fade in");
  await form.getByRole("textbox", { name: "Preset name" }).fill("Review team");
  await form.getByRole("checkbox", { name: "@fixture-reviewer" }).check();
  await form.getByRole("button", { name: "Save preset" }).click();
  const edit = presets.getByRole("button", { name: "Edit Review team" });
  await edit.waitFor();
  assert.notEqual(await list.evaluate(animationName), "none", "The preset list must fade back in");

  await page.emulateMedia({ reducedMotion: "reduce" });
  try {
    await edit.click();
    await form.waitFor();
    assert.equal(await form.evaluate(animationName), "none");
    await form.getByRole("button", { name: "Cancel" }).click();
    await edit.waitFor();
    assert.equal(await list.evaluate(animationName), "none");
  } finally {
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }
}

export async function verifyMilestoneCalendar(page) {
  const repo = "/example-labs/calendar";
  const path = repo + "/pull/1";
  const picker = `<!doctype html><meta charset="utf-8"><title>Milestone picker</title>
<meta name="user-login" content="fixture-user">
<section data-overview-sidebar-item>
  <button aria-label="Manage milestone" onclick="document.querySelector('#picker').append(document.querySelector('template').content.cloneNode(true))">Milestone</button>
</section>
<div id="picker"></div>
<template>
  <div role="dialog" aria-label="Set milestone">
    <div><input placeholder="Filter milestones"></div>
    <div role="listbox" aria-label="Milestone results"><div role="option">No milestone</div></div>
  </div>
</template>`;
  const milestones = { nameWithOwner: repo.slice(1), milestones: { edges: [], totalCount: 0 } };
  const payload = { milestonesRoute: { data: { repository: milestones } } };
  await page.route(github + repo + "/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === path) {
      return route.fulfill({ contentType: "text/html; charset=utf-8", body: picker });
    }
    if (pathname === repo + "/milestones") {
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: `<script type="application/json" data-target="react-app.embeddedData">${JSON.stringify({ payload })}</script>`,
      });
    }
    return route.abort();
  });
  await page.clock.setFixedTime(new Date("2026-12-02T12:00:00Z"));
  await openGithubPage(page, path);
  await page.getByRole("button", { name: "Manage milestone" }).click();
  const calendar = page.getByRole("tab", { name: "Calendar" });
  const list = page.getByRole("tab", { name: "List" });
  const panel = page.getByRole("tabpanel", { name: "Calendar" });
  const results = page.getByRole("listbox", { name: "Milestone results" });
  const next = panel.getByRole("button", { name: "Next month" });
  const previous = panel.getByRole("button", { name: "Previous month" });
  async function tabFades(tab) {
    return tab.evaluate(async (button) => {
      const view = document.getElementById(button.getAttribute("aria-controls"));
      button.click();
      await new Promise(requestAnimationFrame);
      return view
        .getAnimations()
        .some((animation) => Number(animation.effect.getKeyframes()[0].opacity) < 1);
    });
  }
  async function moveMonth(button) {
    return button.evaluate(async (trigger) => {
      const days = trigger.closest(".repofit-ms-calendar").querySelector(".repofit-ms-days");
      trigger.click();
      await new Promise(requestAnimationFrame);
      return days.getAnimations()[0]?.effect.getKeyframes()[0]?.translate ?? null;
    });
  }

  await results.waitFor();
  assert.ok(await tabFades(calendar), "The calendar must fade in");
  await panel.getByText("No open milestones in this repository.").waitFor();
  await panel.getByRole("heading", { name: "December 2026" }).waitFor();
  assert.ok(
    Number.parseFloat(await moveMonth(next)) > 0,
    "The next month should enter from the right",
  );
  await panel.getByRole("heading", { name: "January 2027" }).waitFor();
  assert.ok(
    Number.parseFloat(await moveMonth(previous)) < 0,
    "The previous month should enter from the left",
  );
  await panel.getByRole("heading", { name: "December 2026" }).waitFor();
  assert.ok(await tabFades(list), "The list must fade back in");
  await results.waitFor();

  await page.emulateMedia({ reducedMotion: "reduce" });
  try {
    assert.equal(await tabFades(calendar), false);
    await panel.waitFor();
    assert.equal(await moveMonth(next), null);
    await panel.getByRole("heading", { name: "January 2027" }).waitFor();
  } finally {
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }
}
