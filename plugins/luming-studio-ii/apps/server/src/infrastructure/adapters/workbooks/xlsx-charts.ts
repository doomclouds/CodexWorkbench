import type {
  WorkbookCell,
  WorkbookChart,
  WorkbookSheet,
} from '../../../modules/workbooks/domain/index.js';
import { cellAddress, escapeSpreadsheetText, escapeXml, worksheetReference } from './xlsx-xml.js';

const chartNamespace = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const drawNamespace = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const chartContentType = 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml';
const emuPerPixel = 9_525;
const categoryAxis = '100000';
const valueAxis = '100001';
const seriesColors = ['2A5C58', 'E48A17', '7199B7', '688F73', '9383BD', 'CC6057'];

type ChartType = WorkbookChart['type'];
type Scalar = string | number | boolean | null;

interface ChartSeries {
  readonly title: string;
  readonly titleReference: string;
  readonly categories: readonly string[];
  readonly categoryReference: string | undefined;
  readonly values: readonly Scalar[];
  readonly valuesReference: string;
}

function scalar(cell: WorkbookCell | undefined): Scalar {
  return cell && typeof cell === 'object' ? cell.value : (cell ?? null);
}

function sheetCell(sheet: WorkbookSheet, row: number, column: number): Scalar {
  if (row === 0) {
    return sheet.columns[column]?.name ?? null;
  }

  return scalar(sheet.rows[row - 1]?.values[column]);
}

function spreadsheetString(value: string) {
  return escapeXml(escapeSpreadsheetText(value));
}

function getChartSeries({ source, type }: WorkbookChart, sheet: WorkbookSheet): ChartSeries[] {
  const { startRow, endRow, startColumn, endColumn } = source;
  const dataStart = startRow + 1;
  const hasLabels = startColumn < endColumn;
  const categoryReference = hasLabels
    ? worksheetReference(sheet.name, dataStart, endRow, startColumn)
    : undefined;
  const categories = Array.from({ length: endRow - startRow }, (_, index) =>
    hasLabels ? String(sheetCell(sheet, dataStart + index, startColumn) ?? '') : String(index + 1),
  );

  const result = [];
  for (let column = Number(hasLabels) + startColumn; column <= endColumn; column += 1) {
    const values = categories.map((_, index) => sheetCell(sheet, dataStart + index, column));
    if (!values.some((value) => typeof value === 'number' && Number.isFinite(value))) {
      continue;
    }

    result.push({
      title: String(sheetCell(sheet, startRow, column) ?? cellAddress(startRow, column)),
      titleReference: worksheetReference(sheet.name, startRow, startRow, column),
      categories,
      categoryReference,
      values,
      valuesReference: worksheetReference(sheet.name, dataStart, endRow, column),
    });

    if (type === 'pie') {
      break;
    }
  }

  return result;
}

function points<T>(values: readonly T[], format: (value: T) => string | undefined) {
  const items = values.map((value, index) => {
    const text = format(value);
    return text === undefined ? '' : `<c:pt idx="${index}"><c:v>${text}</c:v></c:pt>`;
  });

  return `<c:ptCount val="${values.length}"/>${items.join('')}`;
}

function stringReference(reference: string | undefined, labels: readonly string[]) {
  const cache = points(labels, spreadsheetString);
  if (!reference) {
    return `<c:strLit>${cache}</c:strLit>`;
  }

  return `<c:strRef><c:f>${reference}</c:f><c:strCache>${cache}</c:strCache></c:strRef>`;
}

function numberReference(reference: string, values: readonly Scalar[]) {
  return (
    `<c:numRef><c:f>${reference}</c:f><c:numCache>` +
    '<c:formatCode>General</c:formatCode>' +
    points(values, (value) =>
      typeof value === 'number' && Number.isFinite(value) ? String(value) : undefined,
    ) +
    '</c:numCache></c:numRef>'
  );
}

function chartFill(color: string) {
  return `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`;
}

function seriesStyle(type: ChartType, index: number, segments: number) {
  if (type === 'pie') {
    return seriesColors
      .slice(0, segments)
      .map(
        (color, point) =>
          `<c:dPt><c:idx val="${point}"/><c:spPr>${chartFill(color)}</c:spPr></c:dPt>`,
      )
      .join('');
  }

  const fill = chartFill(seriesColors[index % seriesColors.length]!);
  const shape = `<c:spPr>${fill}</c:spPr>`;
  if (type === 'line') {
    return (
      `<c:spPr><a:ln w="25400">${fill}</a:ln></c:spPr>` +
      `<c:marker><c:symbol val="circle"/><c:size val="5"/>${shape}</c:marker>`
    );
  }

  return shape;
}

function seriesXml(series: ChartSeries, type: ChartType, index: number) {
  const title = stringReference(series.titleReference, [series.title]);
  const labels = stringReference(series.categoryReference, series.categories);
  const values = numberReference(series.valuesReference, series.values);

  return (
    `<c:ser><c:idx val="${index}"/><c:order val="${index}"/><c:tx>${title}</c:tx>` +
    seriesStyle(type, index, series.values.length) +
    `<c:cat>${labels}</c:cat><c:val>${values}</c:val></c:ser>`
  );
}

function axis(id: string, position: string, crossId: string, grid = '') {
  return (
    `<c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling>` +
    `<c:delete val="0"/><c:axPos val="${position}"/>${grid}` +
    `<c:tickLblPos val="nextTo"/><c:crossAx val="${crossId}"/><c:crosses val="autoZero"/>`
  );
}

function axesXml(type: ChartType) {
  const horizontal = type === 'bar';
  const grid = '<c:majorGridlines/><c:numFmt formatCode="General" sourceLinked="1"/>';
  return (
    '<c:catAx>' +
    axis(categoryAxis, horizontal ? 'l' : 'b', valueAxis) +
    '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx>' +
    '<c:valAx>' +
    axis(valueAxis, horizontal ? 'b' : 'l', categoryAxis, grid) +
    '<c:crossBetween val="between"/></c:valAx>'
  );
}

function chartPlot(type: ChartType, content: string) {
  if (type === 'pie') {
    return `<c:pieChart><c:varyColors val="1"/>${content}</c:pieChart>`;
  }

  const line = type === 'line';
  const chart = line ? 'lineChart' : 'barChart';
  const direction = type === 'column' ? 'col' : 'bar';
  const grouping = line
    ? '<c:grouping val="standard"/>'
    : `<c:barDir val="${direction}"/><c:grouping val="clustered"/>`;
  const style = line ? '<c:marker val="1"/>' : '<c:gapWidth val="90"/>';

  return (
    `<c:${chart}>${grouping}<c:varyColors val="0"/>${content}${style}` +
    `<c:axId val="${categoryAxis}"/><c:axId val="${valueAxis}"/></c:${chart}>` +
    axesXml(type)
  );
}

function chartTitle(title: string) {
  return (
    '<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>' +
    spreadsheetString(title) +
    '</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>'
  );
}

function chartXml(chart: WorkbookChart, sheet: WorkbookSheet) {
  const allSeries = getChartSeries(chart, sheet);
  const content = allSeries.map((series, index) => seriesXml(series, chart.type, index)).join('');
  const legend =
    allSeries.length > 1 || chart.type === 'pie'
      ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>'
      : '';

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<c:chartSpace xmlns:c="${chartNamespace}" xmlns:a="${drawNamespace}" xmlns:r="${relationships}">` +
    '<c:lang val="zh-CN"/><c:chart>' +
    chartTitle(chart.title) +
    '<c:plotArea><c:layout/>' +
    chartPlot(chart.type, content) +
    '</c:plotArea>' +
    legend +
    '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/>' +
    '</c:chart></c:chartSpace>'
  );
}

const chartNamespaces = `xmlns:c="${chartNamespace}" xmlns:r="${relationships}"`;

function chartAnchor({ title, position }: WorkbookChart, index: number) {
  const id = index + 1;
  const columnOffset = Math.round((position.offsetX ?? 0) * emuPerPixel);
  const rowOffset = Math.round((position.offsetY ?? 0) * emuPerPixel);
  return (
    '<xdr:oneCellAnchor><xdr:from>' +
    `<xdr:col>${position.column}</xdr:col><xdr:colOff>${columnOffset}</xdr:colOff>` +
    `<xdr:row>${position.row}</xdr:row><xdr:rowOff>${rowOffset}</xdr:rowOff>` +
    '</xdr:from><xdr:ext cx="3429000" cy="2333625"/>' +
    '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr>' +
    `<xdr:cNvPr id="${id}" name="${spreadsheetString(title)}"/>` +
    '<xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>' +
    '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic>' +
    `<a:graphicData uri="${chartNamespace}"><c:chart ${chartNamespaces} r:id="rId${id}"/>` +
    '</a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>'
  );
}

export function nativeCharts(sheets: readonly WorkbookSheet[]) {
  const bySheet = sheets.map((sheet, sheetIndex) =>
    (sheet.charts ?? []).map((chart, index) => ({
      chart,
      sheet,
      file: `chart${sheetIndex + 1}_${index + 1}.xml`,
    })),
  );
  const all = bySheet.flat();
  return {
    contentTypes: all
      .map(
        ({ file }) =>
          '<Override PartName="/xl/charts/' + file + '" ContentType="' + chartContentType + '"/>',
      )
      .join(''),
    drawing(sheetIndex: number) {
      return (bySheet[sheetIndex] ?? [])
        .map(({ chart }, index) => chartAnchor(chart, index))
        .join('');
    },
    drawingRelationships(sheetIndex: number) {
      return (bySheet[sheetIndex] ?? [])
        .map(
          ({ file }, index) =>
            `<Relationship Id="rId${index + 1}" Type="${relationships}/chart" Target="../charts/${file}"/>`,
        )
        .join('');
    },
    files() {
      return Object.fromEntries(
        all.map(({ file, chart, sheet }) => ['xl/charts/' + file, chartXml(chart, sheet)]),
      );
    },
  };
}
