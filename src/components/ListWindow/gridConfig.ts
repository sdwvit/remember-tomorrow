import {
  ClientSideRowModelModule,
  ColumnAutoSizeModule,
  GridStateModule,
  RowStyleModule,
  ScrollApiModule,
  TooltipModule,
  themeQuartz,
  type AutoSizeStrategy,
  type GridOptions,
} from "ag-grid-community";

// The AG Grid setup every table of the game shares (the economy's planet list and spaceport, the after-battle report).
export const GRID_MODULES = [
  ClientSideRowModelModule,
  RowStyleModule,
  ColumnAutoSizeModule,
  GridStateModule,
  ScrollApiModule,
  TooltipModule,
];
// no horizontal scroll: the columns share the window's width (like the battle report's); redone when the window size changes
export const AUTO_SIZE: AutoSizeStrategy = { type: "fitGridWidth", defaultMinWidth: 56 };
export const ROW_H = 26; // px, one table row
// the bronze/dark look of the windows, given to the grid's theme (a prop of its own: given through gridOptions the grid is drawn unstyled)
export const gridTheme = themeQuartz.withParams({
  backgroundColor: "rgba(8, 12, 18, 0.88)",
  foregroundColor: "#e6eeeb",
  headerBackgroundColor: "#2a2a2d",
  headerTextColor: "#6e9bb4",
  headerFontWeight: 700,
  borderColor: "#5a4b40",
  rowHoverColor: "rgba(217, 222, 222, 0.08)",
  accentColor: "#6e9bb4",
  fontFamily: "inherit",
  fontSize: 13,
  rowHeight: ROW_H,
  headerHeight: ROW_H,
  spacing: 4,
  wrapperBorderRadius: 0,
  wrapperBorder: { color: "#1d1b1d" },
});
// the options every table shares; each table adds its columns, rows and row ids
export const tableOptions = <T>(): GridOptions<T> => ({
  autoSizeStrategy: AUTO_SIZE,
  defaultColDef: { minWidth: 40, sortable: false, resizable: false },
  suppressCellFocus: true,
  suppressDragLeaveHidesColumns: true,
});
