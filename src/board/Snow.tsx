import { useEffect, useRef } from "react";

export function SnowToggle({ on, toggle, reduced }: { on: boolean; toggle: () => void; reduced: boolean }) {
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={reduced}
      aria-pressed={on}
      title={reduced ? "Snow is off because your device asks for reduced motion" : on ? "Turn snow off" : "Turn snow on"}
      className="inline-flex min-h-10 items-center rounded-full px-3 text-sm text-sub transition-colors hover:bg-surface hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink disabled:opacity-40 aria-pressed:bg-surface aria-pressed:text-ink"
    >
      <span aria-hidden>❄︎</span> Snow
    </button>
  );
}

/** A light canvas of falling flakes behind everything; clicks pass through. */
export function SnowLayer() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);
    const flakes = Array.from({ length: Math.round(Math.min(90, w / 6)) }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.8 + Math.random() * 2.2,
      vy: 0.3 + Math.random() * 0.9,
      phase: Math.random() * Math.PI * 2,
    }));
    let frame = 0;
    const tick = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "rgba(148, 163, 184, 0.55)";
      for (const f of flakes) {
        f.y += f.vy;
        const x = f.x + Math.sin(t / 1600 + f.phase) * 12;
        if (f.y > h + 4) {
          f.y = -4;
          f.x = Math.random() * w;
        }
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-50 h-full w-full" />;
}
