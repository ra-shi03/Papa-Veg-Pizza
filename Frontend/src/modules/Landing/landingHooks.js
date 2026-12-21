import { useEffect, useRef, useState } from "react";

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Adds .is-in to every [data-reveal] and .lp-steps inside the root once it scrolls into view (and again for late content). */
export function useReveal(rootRef, deps = []) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const targets = root.querySelectorAll("[data-reveal], .lp-steps");
    if (reduced() || typeof IntersectionObserver === "undefined") {
      targets.forEach((el) => { el.classList.add("is-in"); el.setAttribute("data-in", ""); });
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add("is-in"); e.target.setAttribute("data-in", ""); io.unobserve(e.target); }
      }),
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );
    targets.forEach((el) => { if (!el.hasAttribute("data-in") && !el.classList.contains("is-in")) io.observe(el); });
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Pointer handlers that feed --mx/--my (spotlight) and optionally --rx/--ry (tilt) to a card. */
export function pointerFx({ tilt = false } = {}) {
  return {
    onMouseMove(e) {
      const el = e.currentTarget;
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      el.style.setProperty("--mx", `${x}px`);
      el.style.setProperty("--my", `${y}px`);
      if (tilt && !reduced()) {
        el.style.setProperty("--ry", `${((x / r.width) - 0.5) * 9}deg`);
        el.style.setProperty("--rx", `${((y / r.height) - 0.5) * -9}deg`);
      }
    },
    onMouseLeave(e) {
      e.currentTarget.style.setProperty("--rx", "0deg");
      e.currentTarget.style.setProperty("--ry", "0deg");
    },
  };
}

/** A button that leans toward the cursor. */
export function magnetic(strength = 0.25) {
  return {
    onMouseMove(e) {
      if (reduced()) return;
      const el = e.currentTarget;
      const r = el.getBoundingClientRect();
      el.style.translate = `${(e.clientX - (r.left + r.width / 2)) * strength}px ${(e.clientY - (r.top + r.height / 2)) * strength}px`;
    },
    onMouseLeave(e) { e.currentTarget.style.translate = ""; },
  };
}

/** Counts up to `value` the first time the element is visible. */
export function useCountUp(value, { decimals = 0, duration = 1400 } = {}) {
  const ref = useRef(null);
  const [shown, setShown] = useState(reduced() ? value : 0);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || typeof IntersectionObserver === "undefined") { setShown(value); return undefined; }
    let raf;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const tick = (now) => {
        const t = Math.min(1, (now - start) / duration);
        setShown(value * (1 - (1 - t) ** 3));
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value, duration]);
  return [ref, Number(shown).toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })];
}

/** Moves children with the cursor over the hero (parallax). Elements opt in with data-depth. */
export function useParallax(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || !window.matchMedia("(hover: hover)").matches) return undefined;
    const move = (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      el.querySelectorAll("[data-depth]").forEach((n) => {
        const d = Number(n.dataset.depth);
        n.style.translate = `${px * d}px ${py * d}px`;
      });
    };
    const leave = () => el.querySelectorAll("[data-depth]").forEach((n) => { n.style.translate = ""; });
    el.addEventListener("mousemove", move);
    el.addEventListener("mouseleave", leave);
    return () => { el.removeEventListener("mousemove", move); el.removeEventListener("mouseleave", leave); };
  }, [ref]);
}
