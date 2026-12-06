// The only colour values in the app. Screens use these names, never raw hex codes.
export const COLORS = {
  // `primary` is for decorative fills, icons and borders (3.30:1 on white). Text and filled-button
  // backgrounds that carry white text use `primaryAction` (5.23:1); text on light fills uses `primaryDark` (>= 4.83:1).
  primary: '#FA542B',
  primaryDark: '#C23614',
  primaryAction: '#C83714',
  primaryLight: '#FFF0E9',
  primaryBorder: '#FFDACA',
  primaryMuted: '#FF9C79',

  background: '#FFFAF6',
  surface: '#FFFFFF',
  inputBackground: '#FAF8F6',

  text: '#211B18',
  textSecondary: '#68605B',
  border: '#ECE7E2',
  // Boundary of form controls (3.31:1 or better on every surface); `border` stays for decorative dividers.
  controlBorder: '#8F887F',

  // `success`, `danger` and `warning` are decorative (fills, icons). The *Text variants are for text
  // and for backgrounds carrying white text (all >= 4.5:1 on white, background and their Light fills).
  success: '#239B66',
  successText: '#187A4E',
  successLight: '#E7F6EE',
  successBorder: '#CEEADD',
  danger: '#D64747',
  dangerText: '#B73A3A',
  dangerLight: '#FDEDEE',
  warning: '#F2A53B',
  warningText: '#9A5B00',
  warningLight: '#FEF3C7',
  warningBorder: '#F6DFB0',
  info: '#3B7DD8',
  infoLight: '#E5F2FF',

  white: '#FFFFFF',
  disabled: '#C9C3BE',
  shadow: '#000000',

  // Illustrated delivery map.
  mapGround: '#F0F0E9',
  mapBlock: '#E1E5DB',
  mapRoad: '#FFFEFA',
  mapRouteGlow: '#FFBB96',
};
