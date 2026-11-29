export type Preset = { name: string; reviewers: string[] };

export function newPreset(name: string, selected: string[]): Preset | null {
  const reviewers = new Map<string, string>();
  for (const login of selected) {
    if (!reviewers.has(login.toLowerCase())) reviewers.set(login.toLowerCase(), login);
  }
  const title = name.trim();
  return title && reviewers.size ? { name: title, reviewers: [...reviewers.values()] } : null;
}

export function planReviewRequests(selected: string[], eligible: string[], current: string[]) {
  const available = new Map(eligible.map((name) => [name.toLowerCase(), name]));
  const assigned = new Set(current.map((name) => name.toLowerCase()));
  const add: string[] = [];
  const unavailable: string[] = [];
  for (const login of new Set(selected.map((name) => name.toLowerCase()))) {
    if (assigned.has(login)) continue;
    const candidate = available.get(login);
    if (candidate) add.push(candidate);
    else unavailable.push(selected.find((name) => name.toLowerCase() === login) ?? login);
  }
  return { add, unavailable };
}
