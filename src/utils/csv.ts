export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field.trim()); field = ''; }
    else if (c === '\n') { row.push(field.trim()); rows.push(row); row = []; field = ''; }
    else if (c === '\r') { /* skip */ }
    else field += c;
  }
  if (field.length > 0 || row.length > 0) { row.push(field.trim()); rows.push(row); }
  return rows.filter((r) => r.some((cell) => cell !== ''));
}

export const CSV_TEMPLATE_HEADERS = ['Roll Number', 'Student Name', 'Class', 'Section', 'Parent Name', 'Parent Phone'];

export function downloadCsvTemplate() {
  const sample = [
    CSV_TEMPLATE_HEADERS,
    ['201', 'Aarav Sharma', 'Grade 6', 'A', 'Mr. Rajesh Sharma', '+1 (555) 310-2210'],
    ['202', 'Maya Johnson', 'Grade 7', 'B', '', ''],
  ];
  const csv = sample.map((r) => r.map((c) => (c.includes(',') ? `"${c}"` : c)).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'academyflow-student-import-template.csv';
  a.click();
  URL.revokeObjectURL(url);
}
