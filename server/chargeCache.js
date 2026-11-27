import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCharges, shouldAccept } from "./chargeParser.js";
import { fetchSheetCsv, sheetCsvUrl } from "./googleSheetsService.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cachePath = path.join(root, "data", "charges.json");
const CACHE_VERSION = 2;
const MIN_MANUAL_GAP_MS = 30_000;
const BACKOFF_MS = [5, 15, 60, 180].map((minutes) => minutes * 60 * 1000);

let cache = null;
let lastError = null;
let lastAttemptAt = 0;
let failureCount = 0;
let refreshing = false;
let inflight = null;
let timer = null;

function refreshIntervalMs() {
  const hours = Number(process.env.CHARGE_REFRESH_HOURS || 24);
  if (!Number.isFinite(hours) || hours <= 0) return 24 * 60 * 60 * 1000;
  return hours * 60 * 60 * 1000;
}

function log(message) {
  console.log(`${new Date().toISOString()} [charges] ${message}`);
}

function logError(message) {
  console.error(`${new Date().toISOString()} [charges] ${message}`);
}

function sheetIdentity() {
  const url = new URL(sheetCsvUrl());
  const parts = url.pathname.split("/");
  const id = parts[parts.indexOf("d") + 1] || "";
  return { id: decodeURIComponent(id), gid: url.searchParams.get("gid") || "" };
}

function isStoredCache(value, identity) {
  if (!value || value.version !== CACHE_VERSION) return false;
  if (!Array.isArray(value.charges) || !Array.isArray(value.titles)) return false;
  if (!shouldAccept(0, value.charges.length)) return false;
  if (typeof value.updatedAt !== "string") return false;
  if (value.sheetId !== identity.id || value.gid !== identity.gid) return false;
  return value.charges.every((charge) => charge && charge.code && charge.name);
}

async function readDisk() {
  try {
    const parsed = JSON.parse(await readFile(cachePath, "utf8"));
    const identity = sheetIdentity();
    if (!isStoredCache(parsed, identity)) {
      log("Disk cache was missing, mismatched, or unusable. Ignoring it.");
      return null;
    }
    return {
      charges: parsed.charges,
      titles: parsed.titles,
      updatedAt: parsed.updatedAt,
      source: "cache",
    };
  } catch (error) {
    if (error?.code !== "ENOENT") logError(`Could not read the charge cache: ${error.message}`);
    return null;
  }
}

async function writeDisk(next) {
  const identity = sheetIdentity();
  const body = JSON.stringify({
    version: CACHE_VERSION,
    sheetId: identity.id,
    gid: identity.gid,
    updatedAt: next.updatedAt,
    titles: next.titles,
    charges: next.charges,
  });
  await mkdir(path.dirname(cachePath), { recursive: true });
  const temporary = `${cachePath}.tmp`;
  await writeFile(temporary, body);
  try {
    await unlink(cachePath);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  await rename(temporary, cachePath);
}

function arm(delay) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    void refresh({ reason: "interval" });
  }, delay);
}

function retryDelay() {
  const index = Math.min(Math.max(failureCount - 1, 0), BACKOFF_MS.length - 1);
  return BACKOFF_MS[index];
}

async function refreshNow() {
  refreshing = true;
  lastAttemptAt = Date.now();
  try {
    const csv = await fetchSheetCsv();
    const parsed = parseCharges(csv);
    const previousCount = cache?.charges.length || 0;
    if (!shouldAccept(previousCount, parsed.charges.length)) {
      throw new Error(
        previousCount
          ? `Refusing to replace ${previousCount} charges with ${parsed.charges.length}`
          : `Spreadsheet parsed to ${parsed.charges.length} charges`,
      );
    }

    const next = {
      charges: parsed.charges,
      titles: parsed.titles,
      updatedAt: new Date().toISOString(),
      source: "live",
    };
    cache = next;
    lastError = null;
    failureCount = 0;
    try {
      await writeDisk(next);
    } catch (error) {
      logError(`Could not save the charge cache: ${error.message}`);
    }
    if (parsed.warnings.length) {
      log(`Parser notes: ${parsed.warnings.slice(0, 5).join(" ")}`);
    }
    log(`Updated ${next.charges.length} charges across ${next.titles.length} titles.`);
    arm(refreshIntervalMs());
  } catch (error) {
    failureCount += 1;
    lastError = String(error?.message || "Refresh failed").slice(0, 180);
    logError(`Refresh failed: ${lastError}`);
    if (cache) cache = { ...cache, source: "cache" };
    arm(retryDelay());
  } finally {
    refreshing = false;
  }
}

export function getChargePayload() {
  if (!cache) {
    return {
      charges: [],
      titles: [],
      meta: {
        updatedAt: null,
        count: 0,
        state: refreshing ? "loading" : "unavailable",
        refreshing,
        error: lastError,
      },
    };
  }

  return {
    charges: cache.charges,
    titles: cache.titles,
    meta: {
      updatedAt: cache.updatedAt,
      count: cache.charges.length,
      state: lastError ? "cached" : "current",
      refreshing,
      error: lastError,
    },
  };
}

export function refresh({ reason = "manual" } = {}) {
  if (inflight) return inflight;

  const sinceLast = Date.now() - lastAttemptAt;
  if (reason === "manual" && lastAttemptAt && sinceLast < MIN_MANUAL_GAP_MS) {
    return Promise.resolve(getChargePayload());
  }

  inflight = refreshNow().finally(() => {
    inflight = null;
  });
  return inflight.then(() => getChargePayload());
}

export async function startChargeCache() {
  cache = await readDisk();
  if (cache) log(`Loaded ${cache.charges.length} cached charges. Refreshing in the background.`);
  void refresh({ reason: "startup" });
}
