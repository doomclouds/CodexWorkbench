const sectionCaptionFontSize = 17;

export const sectionOverview = { fontSize: 14, height: 18, gap: 4, minimumWidth: 35 };
export const embedCaptionGap = 8;
export const embedCaptionHeight = 24;

export function usesSectionOverview(zoom: number) {
  return zoom < 1 && sectionCaptionFontSize * zoom < sectionOverview.fontSize;
}
