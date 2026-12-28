export type CsvCell = string | number | boolean | null | undefined

function escapeCell(value: CsvCell): string {
    let text = value == null ? '' : String(value)
    if (/^[=+\-@\t\r]/.test(text) || /^[ \n]+[=+\-@\t\r]/.test(text)) {
        text = `'${text}`
    }
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(rows: readonly (readonly CsvCell[])[]): string {
    return '\uFEFF' + rows.map((row) => row.map(escapeCell).join(',')).join('\r\n') + '\r\n'
}
