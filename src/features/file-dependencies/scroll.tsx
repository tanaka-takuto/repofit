import { useLayoutEffect, useRef, useState } from "react";

type Axis = "horizontal" | "vertical";

export function useScrollControls(axis: Axis) {
  const ref = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ previous: false, next: false });

  useLayoutEffect(() => {
    const viewport = ref.current;
    if (!viewport) return;
    const update = () => {
      const horizontal = axis === "horizontal";
      const offset = horizontal ? viewport.scrollLeft : viewport.scrollTop;
      const visible = horizontal ? viewport.clientWidth : viewport.clientHeight;
      const total = horizontal ? viewport.scrollWidth : viewport.scrollHeight;
      const previous = visible > 0 && offset > 1;
      const next = visible > 0 && offset + visible < total - 1;
      setBounds((current) =>
        current.previous === previous && current.next === next ? current : { previous, next },
      );
    };
    const resize = new ResizeObserver(update);
    resize.observe(viewport);
    if (viewport.firstElementChild) resize.observe(viewport.firstElementChild);
    viewport.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      resize.disconnect();
      viewport.removeEventListener("scroll", update);
    };
  }, [axis]);

  function page(direction: -1 | 1) {
    const viewport = ref.current;
    if (!viewport) return;
    const distance = (size: number) => direction * Math.max(size - 48, 32);
    if (axis === "horizontal") viewport.scrollBy({ left: distance(viewport.clientWidth) });
    else viewport.scrollBy({ top: distance(viewport.clientHeight) });
  }

  return { ref, ...bounds, page };
}

export function ScrollControls({
  axis,
  viewportId,
  previous,
  next,
  page,
}: {
  axis: Axis;
  viewportId: string;
  previous: boolean;
  next: boolean;
  page: (direction: -1 | 1) => void;
}) {
  if (!previous && !next) return null;
  const horizontal = axis === "horizontal";
  return (
    <div
      className="scroll-controls"
      role="group"
      aria-label={horizontal ? "Graph scrolling" : "Diff scrolling"}
    >
      <button
        type="button"
        aria-controls={viewportId}
        aria-label={horizontal ? "Scroll graph left" : "Scroll diff up"}
        disabled={!previous}
        onClick={() => page(-1)}
      >
        {horizontal ? "← Left" : "↑ Up"}
      </button>
      <button
        type="button"
        aria-controls={viewportId}
        aria-label={horizontal ? "Scroll graph right" : "Scroll diff down"}
        disabled={!next}
        onClick={() => page(1)}
      >
        {horizontal ? "Right →" : "Down ↓"}
      </button>
    </div>
  );
}
