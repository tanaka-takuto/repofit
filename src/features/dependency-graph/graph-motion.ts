import type { Relation } from "./load-graph";

export type GraphLink = {
  id: string;
  kind: Relation;
  from: string;
  to: string;
  label: string;
  compactLabel: string;
  port: number;
};

type CardPosition = {
  element: HTMLElement;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
};

type EdgePosition = GraphLink & { opacity: number };

export type GraphScene = {
  cards: Map<string, CardPosition>;
  links: EdgePosition[];
  height: number;
  compact: boolean;
  origin: { x: number; y: number };
};

export function cardKey(card: HTMLElement) {
  if (card.hasAttribute("aria-current")) return "focus";
  const lane = card.closest(".upstream, .downstream, .siblings, .stack, .standalone")?.className;
  return `${lane}:${card.dataset.nodeId}`;
}

export function measureScene(
  layout: HTMLElement,
  cards: HTMLElement[],
  links: GraphLink[],
): GraphScene {
  const origin = layout.getBoundingClientRect();
  const panel = layout.closest(".graph-content")?.getBoundingClientRect() ?? origin;
  return {
    cards: new Map(
      cards.map((element) => {
        const rect = element.getBoundingClientRect();
        return [
          cardKey(element),
          {
            element,
            x: rect.left - origin.left,
            y: rect.top - origin.top,
            width: rect.width,
            height: rect.height,
            opacity: 1,
          },
        ];
      }),
    ),
    links: links.map((link) => ({ ...link, opacity: 1 })),
    height: origin.height,
    compact: getComputedStyle(layout).getPropertyValue("--edge-direction") === "compact",
    origin: { x: origin.left - panel.left, y: origin.top - panel.top },
  };
}

export function renderEdges(scene: GraphScene) {
  return scene.links.flatMap(({ from, to, port, compactLabel, ...link }) => {
    const start = scene.cards.get(from);
    const end = scene.cards.get(to);
    if (!start || !end) return [];
    if (scene.compact) {
      const rail =
        link.kind === "references"
          ? 65
          : link.kind === "blockedBy" || link.kind === "blocking"
            ? 18
            : 42;
      const y1 = start.y + start.height / 2;
      const y2 = end.y + end.height * port;
      const turn = Math.sign(y2 - y1) * Math.min(12, Math.abs(y2 - y1) / 2);
      return [
        {
          ...link,
          label: compactLabel,
          path: `M ${start.x} ${y1} Q ${rail} ${y1}, ${rail} ${y1 + turn} L ${rail} ${y2 - turn} Q ${rail} ${y2}, ${end.x} ${y2}`,
          labelX: 43,
          labelY: end.element.hasAttribute("aria-current") ? y1 - 10 : y2 - 10,
        },
      ];
    }
    const x1 = start.x + start.width;
    const x2 = end.x;
    const y1 = start.y + start.height / 2;
    const y2 = end.y + end.height * port;
    const middle = (x1 + x2) / 2;
    return [
      {
        ...link,
        path: `M ${x1} ${y1} C ${middle} ${y1}, ${middle} ${y2}, ${x2} ${y2}`,
        labelX: middle,
        labelY: (y1 + y2) / 2,
      },
    ];
  });
}

const mix = (before: number, after: number, progress: number) =>
  before + (after - before) * progress;

export function animateScene(
  layout: HTMLElement,
  before: GraphScene,
  after: GraphScene,
  draw: (scene: GraphScene) => void,
  finish: () => void,
  stagger: boolean,
) {
  const canvas = layout.parentElement;
  const oldCards = new Map(
    [...before.cards].map(([key, card]) => [
      key,
      {
        ...card,
        x: card.x + before.origin.x - after.origin.x,
        y: card.y + before.origin.y - after.origin.y,
      },
    ]),
  );
  const tracks = [...after.cards].map(([key, end]) => ({
    key,
    start: oldCards.get(key) ?? { ...end, y: end.y + 4, opacity: 0 },
    end,
  }));
  const exits = document.createElement("div");
  exits.className = "graph-exit";
  exits.inert = true;
  exits.setAttribute("aria-hidden", "true");
  for (const [key, start] of oldCards) {
    if (after.cards.has(key)) continue;
    const element = document.createElement("div");
    element.className = "node";
    element.dataset.state = start.element.dataset.state;
    element.replaceChildren(...[...start.element.childNodes].map((node) => node.cloneNode(true)));
    Object.assign(element.style, {
      left: `${start.x}px`,
      top: `${start.y}px`,
      width: `${start.width}px`,
      height: `${start.height}px`,
    });
    exits.append(element);
    tracks.push({ key, start, end: { ...start, element, y: start.y - 4, opacity: 0 } });
  }
  layout.append(exits);
  const oldLinks = new Map(before.links.map((link) => [link.id, link]));
  const nextIds = new Set(after.links.map(({ id }) => id));
  const edgeTracks = [
    ...after.links,
    ...before.links.filter(({ id }) => !nextIds.has(id)).map((link) => ({ ...link, opacity: 0 })),
  ];

  const first = after.cards.get("focus");
  const distance = ({ x, y }: CardPosition) =>
    Math.abs(x - (first?.x ?? 0)) + Math.abs(y - (first?.y ?? 0));
  const entering = stagger
    ? tracks
        .filter(({ start, end }) => start.opacity === 0 && end.opacity === 1)
        .sort((a, b) => distance(a.end) - distance(b.end))
    : [];
  const gap = Math.min(45, 235 / Math.max(1, entering.length - 1));
  const delays = new Map(entering.map(({ key }, i) => [key, i * gap]));
  const duration = 190;
  const total = duration + Math.max(0, entering.length - 1) * gap;
  const eased = (elapsed: number) => 1 - (1 - Math.min(1, Math.max(0, elapsed / duration))) ** 3;
  let request = 0;
  const started = performance.now();
  function paint(elapsed: number) {
    const progress = eased(elapsed);
    const height = mix(before.height, after.height, progress);
    if (canvas) canvas.style.blockSize = `${height}px`;
    const cards = new Map<string, CardPosition>();
    for (const { key, start, end } of tracks) {
      const progress = eased(elapsed - (delays.get(key) ?? 0));
      const x = mix(start.x, end.x, progress);
      const y = mix(start.y, end.y, progress);
      const width = mix(start.width, end.width, progress);
      const height = mix(start.height, end.height, progress);
      const opacity = mix(start.opacity, end.opacity, progress);
      const restingY = end.opacity === 0 ? start.y : end.y;
      end.element.style.transformOrigin = "top left";
      end.element.style.transform = `translate(${x - end.x}px, ${y - restingY}px) scale(${width / (end.width || 1)}, ${height / (end.height || 1)})`;
      end.element.style.setProperty("opacity", String(opacity), "important");
      cards.set(key, { element: end.element, x, y, width, height, opacity });
    }
    const links = edgeTracks.map((link) => {
      const old = oldLinks.get(link.id);
      return {
        ...link,
        opacity: Math.min(
          mix(old?.opacity ?? 0, link.opacity, progress),
          cards.get(link.from)?.opacity ?? 0,
          cards.get(link.to)?.opacity ?? 0,
        ),
        port: mix(old?.port ?? link.port, link.port, progress),
      };
    });
    draw({ ...after, cards, links, height });
  }

  function stop() {
    cancelAnimationFrame(request);
    for (const { end } of tracks) {
      end.element.style.removeProperty("transform-origin");
      end.element.style.removeProperty("transform");
      end.element.style.removeProperty("opacity");
    }
    exits.remove();
    canvas?.style.removeProperty("block-size");
    layout.removeAttribute("data-animating");
  }

  function step(now: number) {
    const elapsed = now - started;
    if (elapsed >= total) {
      stop();
      finish();
      return;
    }
    paint(elapsed);
    request = requestAnimationFrame(step);
  }
  layout.dataset.animating = stagger ? "entrance" : "filter";
  paint(0);
  request = requestAnimationFrame(step);
  return stop;
}
