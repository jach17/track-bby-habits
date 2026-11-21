export type CsvCell = string | number | null;

/**
 * Serializa filas a CSV (RFC 4180: comas, CRLF, comillas dobles escapadas).
 * Los textos que empiezan con = + - @ se prefijan con ' para evitar inyección de fórmulas en hojas de cálculo.
 */
export function toCsv(rows: ReadonlyArray<ReadonlyArray<CsvCell>>): string {
  return rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

function cell(value: CsvCell): string {
  if (value === null) return '';
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
