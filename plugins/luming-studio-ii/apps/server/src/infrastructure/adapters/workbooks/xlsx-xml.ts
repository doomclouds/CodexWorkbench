export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function escapeSpreadsheetText(value: string): string {
  return value.replaceAll(/_(?=x[0-9a-fA-F]{4}_)/gu, '_x005F_').replaceAll('\r', '_x000D_');
}

export function excelFormula(expression: string): string {
  return expression
    .replace(/^=/u, '')
    .replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'/gu, (token, offset: number, formula: string) => {
      if (formula[offset + token.length] !== '!') {
        return token;
      }

      const identifier = /^'([\p{L}_][\p{L}\p{N}_]*)'$/u.exec(token);
      return identifier?.[1] ?? token;
    });
}

export function cellAddress(row: number, column: number, absolute = false): string {
  let letters = '';
  for (let remaining = column + 1; remaining > 0; remaining = Math.floor((remaining - 1) / 26)) {
    letters = String.fromCharCode(65 + ((remaining - 1) % 26)) + letters;
  }

  return absolute ? '$' + letters + '$' + String(row + 1) : letters + String(row + 1);
}

export function worksheetReference(
  sheetName: string,
  startRow: number,
  endRow: number,
  column: number,
) {
  const first = cellAddress(startRow, column, true);
  const last = cellAddress(endRow, column, true);
  const range = first === last ? first : first + ':' + last;

  return escapeXml("'" + escapeSpreadsheetText(sheetName).replaceAll("'", "''") + "'!" + range);
}
