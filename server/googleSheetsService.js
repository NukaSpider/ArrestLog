function sheetTarget() {
  return {
    id: process.env.SHEET_ID || "1GudoO3n_CAJ9AUGtKVqxh7OT8nw64oVcwQ-gODypsuA",
    gid: process.env.SHEET_GID || "370154790",
  };
}

export function sheetCsvUrl() {
  const { id, gid } = sheetTarget();
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/export?format=csv&gid=${encodeURIComponent(gid)}`;
}

export async function fetchSheetCsv() {
  const url = sheetCsvUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        Accept: "text/csv,text/plain;q=0.9,*/*;q=0.8",
      },
    });

    if (!response.ok) {
      throw new Error(`Google Sheets responded ${response.status}`);
    }

    const text = await response.text();
    if (!text || text.trim().length < 40) {
      throw new Error("Google Sheets returned an empty file");
    }

    const head = text.slice(0, 500).toLowerCase();
    if (head.includes("<!doctype") || head.includes("<html")) {
      throw new Error("Google Sheets returned a web page instead of a spreadsheet");
    }

    return text;
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Google Sheets request timed out");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
