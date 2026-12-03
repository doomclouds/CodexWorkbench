const sectionCaptionFontSize = 17;

export const sectionOverview = {
  fontSize: 14,
  height: 24,
  lift: 7.2,
  edgeLift: 23,
  gap: 4,
  minimumWidth: 35,
};

export interface SectionCaptionLayout {
  readonly width: number;
  readonly lift: number;
}

export const embedCaptionGap = 8;
export const embedCaptionHeight = 24;

export function usesSectionOverview(zoom: number) {
  return zoom < 1 && sectionCaptionFontSize * zoom < sectionOverview.fontSize;
}
