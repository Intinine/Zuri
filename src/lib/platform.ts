/** True inside the macOS app (WKWebView reports "Macintosh"). */
export const isMac: boolean =
  typeof navigator !== "undefined" && /Macintosh|Mac OS X/.test(navigator.userAgent);

if (isMac && typeof document !== "undefined") {
  document.documentElement.dataset.platform = "macos";
}
