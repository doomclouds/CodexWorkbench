export function readViewingInk(page) {
  const selector = ".whiteboard-viewing__ink path";

  return page.locator(selector).evaluateAll((paths) => ({
    count: paths.length,
    drawing: paths.filter((path) => path.matches("[data-drawing]")).length,
    fading: paths.filter((path) => path.matches("[data-fading]")).length,
  }));
}
