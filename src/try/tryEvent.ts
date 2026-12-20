/** Other parts of the page can put an example into the try-it chat box (it is not sent). */
export const TRY_EVENT = "groupelf:try";

export function tryExample(text: string) {
  window.dispatchEvent(new CustomEvent(TRY_EVENT, { detail: text }));
  document.getElementById("try")?.scrollIntoView({ behavior: "smooth", block: "start" });
}
