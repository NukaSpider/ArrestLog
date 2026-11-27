export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  const source = String(text || "").replace(/^\uFEFF/, "");

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

export function classAbbr(classification) {
  const value = classification.toLowerCase();
  if (value.startsWith("felon")) return "F";
  if (value.startsWith("misd")) return "M";
  if (value.startsWith("infr")) return "I";
  if (!classification) return "";
  return classification.slice(0, 1).toUpperCase();
}

function clean(value) {
  return String(value || "")
    .replace(/\u00a0/g, " ")
    .replace(/[\u200b\ufeff]/g, "")
    .replace(/\r/g, "")
    .trim();
}

function normalizeCode(value) {
  return clean(value).replace(/§/g, "").replace(/\s+/g, "");
}

function normalizeName(value) {
  return clean(value).replace(/\s+/g, " ");
}

function normalizeDescription(value) {
  return clean(value)
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function columnMap(row) {
  const map = {};
  row.forEach((cell, index) => {
    const key = clean(cell).toLowerCase();
    if (key === "code") map.code = index;
    else if (key === "offense" || key === "offence") map.name = index;
    else if (key === "classification") map.classification = index;
    else if (key === "description") map.description = index;
  });
  return map;
}

/**
 * Reject a refresh that is empty, too small to be the legal code,
 * or a sharp drop from the list already in use.
 */
export function shouldAccept(previousCount, nextCount) {
  if (!Number.isInteger(nextCount) || nextCount < 20) return false;
  if (previousCount > 0 && nextCount < previousCount * 0.5) return false;
  return true;
}

export function parseCharges(csvText) {
  const rows = parseCsv(csvText);
  let columns = null;
  let start = 0;

  for (let i = 0; i < Math.min(rows.length, 15); i += 1) {
    const map = columnMap(rows[i]);
    if (map.code !== undefined && map.name !== undefined) {
      columns = map;
      start = i + 1;
      break;
    }
  }

  const warnings = [];
  if (!columns) {
    columns = { code: 0, name: 1, classification: 2, description: 4 };
    warnings.push("No header row found; assumed code, offense, and classification columns.");
  }

  const titles = [];
  const titleIds = new Set();
  const seen = new Set();
  const charges = [];
  let currentTitle = "";

  const rememberTitle = (id, label) => {
    const cleaned = normalizeName(label).replace(/^STATE OF CONCORD\s+/i, "");
    if (!titleIds.has(id)) {
      titleIds.add(id);
      titles.push({ id, label: cleaned });
    }
    return id;
  };

  for (let i = start; i < rows.length; i += 1) {
    const row = rows[i];
    const first = clean(row[columns.code] ?? row[0]);
    if (!first) continue;

    if (/^TITLE\b/i.test(first)) {
      const match = first.match(/^TITLE\s+(\d+)\.\s*(.+)$/i);
      currentTitle = match ? rememberTitle(match[1], match[2]) : rememberTitle(first, first);
      continue;
    }

    const code = normalizeCode(first);
    if (!/^\d+-\d+-\d+$/.test(code)) continue;

    const name = normalizeName(row[columns.name] ?? "");
    if (!name) continue;
    if (seen.has(code)) {
      warnings.push(`Duplicate code ${code} ignored.`);
      continue;
    }

    const classification = normalizeName(row[columns.classification] ?? "");
    const description = columns.description === undefined
      ? ""
      : normalizeDescription(row[columns.description] ?? "");
    seen.add(code);
    charges.push({
      code,
      name,
      classification,
      abbr: classAbbr(classification),
      title: currentTitle,
      description,
    });
  }

  return { charges, titles, warnings };
}
