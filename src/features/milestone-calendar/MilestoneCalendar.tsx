import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "@primer/octicons-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { storage } from "wxt/utils/storage";
import type { GithubPage } from "../../github/page";
import { calendarDays, initialMonth, localDate, shiftMonth, type Milestone } from "./calendar";
import {
  currentMilestone,
  fetchMilestones,
  milestoneControl,
  milestonePicker,
  setMilestone,
} from "./github-milestones";

const monthFormat = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const monthAbbreviation = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
const modes = ["list", "calendar"] as const;
type Mode = (typeof modes)[number];
type Picker = NonNullable<ReturnType<typeof milestonePicker>> & { host: HTMLElement };

function animateCalendarChange(element: HTMLElement | null | undefined, offset = 0) {
  if (!element) return;
  const id = "repofit-milestone-motion";
  element
    .getAnimations()
    .find((animation) => animation.id === id)
    ?.cancel();
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const from: Keyframe = { opacity: 0.6 };
  const to: Keyframe = { opacity: 1 };
  if (offset) {
    from.translate = `${offset}px`;
    to.translate = "0px";
  }
  element.animate([from, to], { id, duration: 160, easing: "ease-out" });
}

function dateFor(day: string) {
  return new Date(day + "T00:00:00Z");
}

function nativeBranch(node: HTMLElement, body: HTMLElement): HTMLElement {
  let branch = node;
  while (branch.parentElement && branch.parentElement !== body) branch = branch.parentElement;
  return branch;
}

export function MilestoneCalendar({
  page,
  login,
  section,
}: {
  page: GithubPage;
  login: string;
  section: Element;
}) {
  const baseId = useId();
  const calendarTab = useRef<HTMLButtonElement>(null);
  const listTab = useRef<HTMLButtonElement>(null);
  const calendarPanel = useRef<HTMLDivElement>(null);
  const monthGrid = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController>(null);
  const restorePopup = useRef(false);
  const changedMode = useRef(false);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  const today = localDate();
  const storageKey = `local:milestone-calendar-mode:${login}` as const;
  const [popup, setPopup] = useState<Picker | null>(null);
  const [mode, setMode] = useState<Mode>("list");
  const [viewedMonth, setViewedMonth] = useState<string | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [assigned, setAssigned] = useState(() => currentMilestone(section, page.repository));
  const active = assigned?.number ?? null;
  const [items, setItems] = useState<Milestone[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<"assign" | "remove" | null>(null);
  const saving = pending !== null;

  useEffect(() => {
    if (popup) setAssigned(currentMilestone(section, page.repository));
  }, [popup, page.repository, section]);

  useEffect(() => {
    let active = true;
    void storage
      .getItem<Mode>(storageKey)
      .then((previous) => {
        if (active && !changedMode.current && previous === "calendar") setMode(previous);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [storageKey]);

  useEffect(() => {
    let previous: Picker | null = null;
    let frame = 0;
    function sync() {
      frame = 0;
      const current = milestonePicker();
      if (
        current?.body === previous?.body &&
        current?.field === previous?.field &&
        current?.list === previous?.list
      )
        return;
      if (!current) {
        previous?.host.remove();
        previous = null;
        setPopup(null);
        return;
      }
      if (current.body !== previous?.body) {
        previous?.host.remove();
        if (!restorePopup.current) {
          setItems(null);
          setViewedMonth(null);
          setChoice(null);
          setLoadError("");
          setSaveError("");
        }
        restorePopup.current = false;
      }
      const host = current.body === previous?.body ? previous.host : document.createElement("div");
      host.className = "repofit-milestone-picker";
      if (host.parentElement !== current.body) current.body.prepend(host);
      previous = { ...current, host };
      setPopup(previous);
    }
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(sync);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    sync();
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      previous?.host.remove();
    };
  }, []);

  useLayoutEffect(() => {
    if (!popup) return;
    const { body, field, list } = popup;
    if (!list.id) list.id = baseId + "-native-list";
    if (mode !== "calendar") return;
    const branches = new Set([nativeBranch(field, body), nativeBranch(list, body)]);
    for (const branch of branches) branch.dataset.repofitMilestoneHidden = "";
    if (!request.current) calendarTab.current?.focus({ preventScroll: true });
    return () => {
      for (const branch of branches) delete branch.dataset.repofitMilestoneHidden;
    };
  }, [baseId, mode, popup]);

  useEffect(() => {
    if (!popup || mode !== "calendar" || items) return;
    const controller = new AbortController();
    void fetchMilestones(page.repository, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        const selected = currentMilestone(section, page.repository);
        setItems(data);
        setAssigned(selected);
      },
      () => {
        if (!controller.signal.aborted) setLoadError("Could not load milestones from GitHub.");
      },
    );
    return () => controller.abort();
  }, [popup, mode, items, page.repository, section, today, attempt]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!saving && popup && saveError) errorMessage.current?.focus();
  }, [popup, saveError, saving]);

  function switchMode(next: Mode) {
    if (next === mode || saving) return;
    changedMode.current = true;
    setMode(next);
    animateCalendarChange(next === "calendar" ? calendarPanel.current : popup?.list);
    void storage.setItem(storageKey, next).catch(() => {});
    if (next === "list") listTab.current?.focus({ preventScroll: true });
  }

  async function choose(milestone: Milestone | null) {
    if (request.current || (milestone?.number ?? null) === active) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(milestone ? "assign" : "remove");
    setSaveError("");
    try {
      await setMilestone(page, login, milestone, controller.signal);
      if (controller.signal.aborted) return;
      setAssigned(milestone);
    } catch (error) {
      if (controller.signal.aborted) return;
      setSaveError(error instanceof Error ? error.message : "Could not set the milestone.");
      if (!milestonePicker()) {
        restorePopup.current = true;
        milestoneControl(page.kind)?.button.click();
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending(null);
    }
  }

  function moveMonth(next: string) {
    setViewedMonth(next);
    setChoice(null);
    if (next !== month) animateCalendarChange(monthGrid.current, next > month ? 6 : -6);
  }

  function milestoneButton(milestone: Milestone, showDate: boolean) {
    const selected = milestone.number === active;
    return (
      <button
        type="button"
        className="repofit-ms-option"
        disabled={saving || selected}
        onClick={() => void choose(milestone)}
      >
        <span>{milestone.title}</span>
        {selected ? (
          <small>Selected</small>
        ) : showDate && milestone.due ? (
          <small>{shortDate.format(dateFor(milestone.due))}</small>
        ) : null}
      </button>
    );
  }

  const dates = new Map<string, Milestone[]>();
  for (const milestone of items ?? []) {
    if (!milestone.due) continue;
    const existing = dates.get(milestone.due);
    if (existing) existing.push(milestone);
    else dates.set(milestone.due, [milestone]);
  }
  const undated = items?.filter(({ due }) => !due) ?? [];
  const overdue = (items?.filter(({ due }) => due && due < today) ?? []).sort((a, b) =>
    (b.due ?? "").localeCompare(a.due ?? ""),
  );
  const candidates =
    choice === "undated"
      ? undated
      : choice === "overdue"
        ? overdue
        : (dates.get(choice ?? "") ?? []);
  const choiceLabel =
    choice === "undated"
      ? "No due date"
      : choice === "overdue"
        ? "Overdue"
        : choice
          ? dateFormat.format(dateFor(choice))
          : "";
  const month = viewedMonth ?? initialMonth(items ?? [], today, active);
  const days = calendarDays(month);
  const anyVisibleDeadlines = days.some((day) => dates.has(day));
  const loading = !items && !loadError;
  let status = "No deadlines on the displayed dates.";
  if (pending === "remove") status = "Removing milestone…";
  else if (pending === "assign") status = "Setting milestone…";
  else if (loading) status = "Loading milestones…";
  else if (!items?.length) status = "No open milestones in this repository.";
  else if (anyVisibleDeadlines) status = "Select a date to choose a milestone.";

  return (
    <>
      {popup &&
        createPortal(
          <>
            <div
              className="repofit-ms-tabs"
              role="tablist"
              aria-label="Milestone picker view"
              onKeyDown={(event) => {
                if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
                  event.preventDefault();
                  event.stopPropagation();
                  switchMode(
                    event.key === "Home"
                      ? "list"
                      : event.key === "End"
                        ? "calendar"
                        : mode === "list"
                          ? "calendar"
                          : "list",
                  );
                }
              }}
            >
              {modes.map((tab) => (
                <button
                  type="button"
                  key={tab}
                  role="tab"
                  id={baseId + "-" + tab + "-tab"}
                  aria-selected={tab === mode}
                  tabIndex={tab === mode ? 0 : -1}
                  aria-controls={
                    tab === "calendar"
                      ? baseId + "-calendar"
                      : popup.list.id || baseId + "-native-list"
                  }
                  ref={tab === "calendar" ? calendarTab : listTab}
                  onClick={() => switchMode(tab)}
                >
                  {tab === "list" ? (
                    "List"
                  ) : (
                    <>
                      <CalendarIcon size={13} aria-hidden="true" /> Calendar
                    </>
                  )}
                </button>
              ))}
            </div>
            <div
              ref={calendarPanel}
              hidden={mode !== "calendar"}
              className="repofit-ms-calendar"
              role="tabpanel"
              id={baseId + "-calendar"}
              aria-labelledby={baseId + "-calendar-tab"}
              onKeyDown={(event) => {
                if (
                  ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(
                    event.key,
                  )
                )
                  event.stopPropagation();
              }}
            >
              <div className="repofit-ms-month">
                <button
                  type="button"
                  className="repofit-ms-icon"
                  aria-label="Previous month"
                  onClick={() => moveMonth(shiftMonth(month, -1))}
                >
                  <ChevronLeftIcon size={16} aria-hidden="true" />
                </button>
                <h3 aria-live="polite">{monthFormat.format(dateFor(month + "-01"))}</h3>
                <button
                  type="button"
                  className="repofit-ms-icon"
                  aria-label="Next month"
                  onClick={() => moveMonth(shiftMonth(month, 1))}
                >
                  <ChevronRightIcon size={16} aria-hidden="true" />
                </button>
              </div>
              <div className="repofit-ms-status">
                {loadError && !saveError && !pending ? (
                  <>
                    <p role="alert">{loadError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setLoadError("");
                        setAttempt(attempt + 1);
                      }}
                    >
                      Retry
                    </button>
                  </>
                ) : saveError ? (
                  <p className="repofit-ms-error" role="alert" tabIndex={-1} ref={errorMessage}>
                    {saveError}
                  </p>
                ) : (
                  <p role="status">{status}</p>
                )}
              </div>
              <div
                ref={monthGrid}
                className="repofit-ms-days"
                aria-busy={loading || saving || undefined}
              >
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((name) => (
                  <span className="repofit-ms-weekday" key={name}>
                    {name}
                  </span>
                ))}
                {days.map((day) => {
                  const matches = dates.get(day) ?? [];
                  const single = matches.length === 1 ? matches[0] : undefined;
                  const number = Number(day.slice(8));
                  const current = day === today;
                  const outside = !day.startsWith(month);
                  const label = dateFormat.format(dateFor(day));
                  const mark = current
                    ? "Today"
                    : outside && number === 1
                      ? monthAbbreviation.format(dateFor(day))
                      : "";
                  const content = (
                    <>
                      <span>{number}</span>
                      {mark && (
                        <span className="repofit-ms-day-mark" aria-hidden="true">
                          {mark}
                        </span>
                      )}
                      {matches.length > 1 && (
                        <span className="repofit-ms-day-count" aria-hidden="true">
                          {matches.length}
                        </span>
                      )}
                    </>
                  );
                  return matches.length ? (
                    <button
                      type="button"
                      className="repofit-ms-day repofit-ms-available"
                      key={day}
                      data-outside-month={outside || undefined}
                      data-day-mark={Boolean(mark) || undefined}
                      disabled={saving}
                      aria-current={current ? "date" : undefined}
                      aria-pressed={choice === day}
                      aria-label={
                        single
                          ? `${label}, ${single.title}`
                          : `${label}, ${matches.length} milestones`
                      }
                      title={single?.title ?? label}
                      onClick={() => {
                        setChoice(day);
                        if (single) void choose(single);
                      }}
                    >
                      {content}
                    </button>
                  ) : (
                    <span
                      className="repofit-ms-day"
                      key={day}
                      title={label}
                      data-outside-month={outside || undefined}
                      data-day-mark={Boolean(mark) || undefined}
                      aria-current={current ? "date" : undefined}
                    >
                      {content}
                    </span>
                  );
                })}
              </div>
              <div className="repofit-ms-filters">
                <button
                  type="button"
                  aria-pressed={choice === "overdue"}
                  disabled={!overdue.length}
                  onClick={() => setChoice("overdue")}
                >
                  Overdue <span>{overdue.length}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={choice === "undated"}
                  disabled={!undated.length}
                  onClick={() => setChoice("undated")}
                >
                  No due date <span>{undated.length}</span>
                </button>
                <button type="button" onClick={() => moveMonth(today.slice(0, 7))}>
                  Today
                </button>
              </div>
              {choiceLabel && (
                <div className="repofit-ms-result">
                  <h3>{choiceLabel}</h3>
                  <ul className="repofit-ms-candidates">
                    {candidates.map((milestone) => (
                      <li key={milestone.id}>{milestoneButton(milestone, choice === "overdue")}</li>
                    ))}
                  </ul>
                </div>
              )}
              {assigned && (
                <div className="repofit-ms-current">
                  <span>
                    Current: <strong>{assigned.title}</strong>
                  </span>
                  <button type="button" disabled={saving} onClick={() => void choose(null)}>
                    Remove milestone
                  </button>
                </div>
              )}
            </div>
          </>,
          popup.host,
        )}
    </>
  );
}
