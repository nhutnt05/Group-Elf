// Three routes don't need a router dependency (docs/04 §1): read the path,
// follow history changes.
import { useEffect, useState } from "react";

export type Route =
  | { page: "landing" }
  | { page: "board"; shareToken: string }
  | { page: "santa"; revealToken: string }
  | { page: "notFound" };

export function parseRoute(pathname: string): Route {
  const parts = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (parts.length === 0) return { page: "landing" };
  if (parts.length === 2 && parts[0] === "g") return { page: "board", shareToken: parts[1] };
  if (parts.length === 2 && parts[0] === "santa") return { page: "santa", revealToken: parts[1] };
  return { page: "notFound" };
}

export function useRoute(): Route {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return parseRoute(path);
}

/** Reads and writes one query param without reloading (the "?me=" picker). */
export function getParam(name: string): string | null {
  return new URLSearchParams(window.location.search).get(name);
}

export function setParam(name: string, value: string | null) {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(name, value);
  else url.searchParams.delete(name);
  window.history.replaceState(null, "", url);
}
