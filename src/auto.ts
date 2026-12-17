import { init, type ScannerOptions, trackClickListeners } from "./index";

export * from "./index";

const readOptions = (): ScannerOptions =>
  (window as unknown as { accessibilityResolverOptions?: ScannerOptions })
    .accessibilityResolverOptions ?? {};

const start = (): void => {
  init(readOptions());
};

if (typeof document !== "undefined") {
  if (readOptions().trackListeners !== false) trackClickListeners();
  if (
    document.readyState === "complete" ||
    document.readyState === "interactive"
  ) {
    setTimeout(start, 0);
  } else {
    document.addEventListener("DOMContentLoaded", start);
  }
}
