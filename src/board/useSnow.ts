import { useEffect, useState } from "react";
import { store } from "@/lib/format";

const KEY = "groupelf:snow";

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

/** Snow is off by default (docs/04 §3) and never runs with reduced motion. */
export function useSnow(defaultOn = false) {
  const reduced = useReducedMotion();
  const [on, setOn] = useState(() => {
    const saved = store.get(KEY);
    return saved === null ? defaultOn : saved === "1";
  });
  const toggle = () =>
    setOn((x) => {
      store.set(KEY, x ? "0" : "1");
      return !x;
    });
  return { on: on && !reduced, toggle, reduced };
}
