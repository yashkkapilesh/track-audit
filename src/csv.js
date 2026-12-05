// RFC 4180 CSV parser (quoted fields, embedded commas, quotes and newlines).

/**
 * @param {string} source
 * @returns {{ cells: string[], line: number }[]}
 */
export function parseCsv(source) {
  const s = String(source).replace(/^﻿/, '');
  /** @type {{ cells: string[], line: number }[]} */
  const rows = [];
  let row = [];
  let cur = '';
  let q = false;
  let line = 1;
  let rowLine = 1;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else {
        if (c === '\n') line++;
        if (c !== '\r') cur += c;
      }
      continue;
    }
    if (c === '"' && cur === '') q = true;
    else if (c === ',') {
      row.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cur);
      if (row.some((x) => x.trim())) rows.push({ cells: row, line: rowLine });
      row = [];
      cur = '';
      line++;
      rowLine = line;
    } else cur += c;
  }
  row.push(cur);
  if (row.some((x) => x.trim())) rows.push({ cells: row, line: rowLine });
  return rows;
}
