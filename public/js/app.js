import { agencies, agencyById, defaultAgency, inkFor } from "./agencies.js";
import { readCookie, writeCookie } from "./cookies.js";
import { buildMarkdown, copyBlockReason } from "./markdown.js";
import { createChargeSelector } from "./charges.js";

const DISCORD_LIMIT = 2000;

const els = {
  logo: document.getElementById("brand-logo"),
  brandName: document.getElementById("brand-name"),
  selector: document.getElementById("agency-selector"),
  form: document.getElementById("arrest-form"),
  arrestee: document.getElementById("arrestee"),
  chargeCount: document.getElementById("charge-count"),
  search: document.getElementById("charge-search"),
  clear: document.getElementById("charge-clear"),
  chips: document.getElementById("selected-charges"),
  results: document.getElementById("charge-results"),
  description: document.getElementById("description"),
  preview: document.getElementById("preview"),
  charCount: document.getElementById("char-count"),
  hint: document.getElementById("copy-hint"),
  clearForm: document.getElementById("clear-form"),
  copy: document.getElementById("copy"),
  toast: document.getElementById("toast"),
};

const state = {
  agency: agencyById(readCookie()) || defaultAgency(),
  arrestee: "",
  charges: [],
  description: "",
};

let logoToken = 0;
let copyTimer = 0;
let toastTimer = 0;

const selector = createChargeSelector({
  search: els.search,
  clear: els.clear,
  chips: els.chips,
  results: els.results,
  onChange(charges) {
    state.charges = charges;
    renderPreview();
  },
  onRetry() {
    void loadCharges({ refresh: true });
  },
});

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function hydrate(data) {
  const titles = new Map((data.titles || []).map((title) => [title.id, title.label]));
  return (data.charges || []).map((charge) => {
    const titleLabel = titles.get(charge.title) || "Other";
    return {
      ...charge,
      titleId: charge.title,
      titleLabel,
      search: `${charge.code} ${charge.name} ${charge.classification} ${charge.abbr} ${titleLabel} ${charge.description || ""}`.toLowerCase(),
    };
  });
}

function syncSelector() {
  for (const button of els.selector.querySelectorAll("button")) {
    const on = button.dataset.agency === state.agency.id;
    button.setAttribute("aria-checked", on ? "true" : "false");
    button.tabIndex = on ? 0 : -1;
  }
}

async function swapLogo(src, alt, animate) {
  const token = ++logoToken;
  const current = els.logo.getAttribute("src");
  if (!animate || prefersReducedMotion() || !current || current === src) {
    els.logo.src = src;
    els.logo.alt = alt;
    return;
  }
  els.logo.classList.add("is-out");
  await wait(120);
  if (token !== logoToken) return;
  els.logo.src = src;
  els.logo.alt = alt;
  els.logo.classList.remove("is-out");
}

function applyAgency(agency, animate) {
  state.agency = agency;
  document.documentElement.style.setProperty("--accent", agency.accent);
  document.documentElement.style.setProperty("--accent-ink", inkFor(agency.accent));
  document.documentElement.dataset.agency = agency.id;
  els.brandName.textContent = agency.name;
  document.title = `${agency.shortName} · Arrest Log`;
  const icon = document.querySelector("link[rel='icon']");
  if (icon) icon.href = agency.logo;
  void swapLogo(agency.logo, agency.name, animate);
  syncSelector();
  renderPreview();
  writeCookie(agency.id);
}

function missingHint(missing) {
  const labels = {
    arrestee: "an arrestee",
    charges: "at least one charge",
    description: "a description",
  };
  const parts = missing.map((key) => labels[key]);
  if (parts.length === 1) return `Add ${parts[0]} to copy.`;
  if (parts.length === 2) return `Add ${parts[0]} and ${parts[1]} to copy.`;
  return `Add ${parts[0]}, ${parts[1]}, and ${parts[2]} to copy.`;
}

function currentMarkdown() {
  return buildMarkdown({
    arrestee: state.arrestee,
    agencyFormat: state.agency.discordFormat,
    charges: state.charges,
    description: state.description,
  });
}

function renderPreview() {
  const text = currentMarkdown();
  els.preview.textContent = text;
  const missing = copyBlockReason(state);
  const over = text.length > DISCORD_LIMIT;
  els.copy.disabled = missing.length > 0;
  els.charCount.textContent = `${text.length.toLocaleString()} characters`;
  els.charCount.classList.toggle("is-warn", over);

  if (missing.length) {
    els.hint.textContent = missingHint(missing);
    els.hint.classList.remove("is-warn");
  } else if (over) {
    els.hint.textContent = "Over Discord's 2,000 character limit.";
    els.hint.classList.add("is-warn");
  } else {
    els.hint.textContent = "";
    els.hint.classList.remove("is-warn");
  }

  const count = state.charges.length;
  els.chargeCount.textContent = count ? `${count} selected` : "";
  const dirty = state.arrestee.trim() || state.description.trim() || count || els.search.value.trim();
  els.clearForm.disabled = !dirty;
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("is-on");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => els.toast.classList.remove("is-on"), 1600);
}

function fallbackCopy(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.left = "-9999px";
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

function showCopied() {
  els.copy.classList.add("is-copied");
  els.copy.textContent = "Copied";
  showToast("Copied to clipboard");
  window.clearTimeout(copyTimer);
  copyTimer = window.setTimeout(() => {
    els.copy.classList.remove("is-copied");
    els.copy.textContent = "Copy Markdown";
  }, 1400);
}

async function copyMarkdown() {
  if (copyBlockReason(state).length) return;
  const text = currentMarkdown();
  try {
    await navigator.clipboard.writeText(text);
    showCopied();
  } catch {
    if (fallbackCopy(text)) showCopied();
    else showToast("Could not copy");
  }
}

function buildSelector() {
  for (const agency of agencies) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "radio");
    button.dataset.agency = agency.id;
    button.title = agency.name;
    button.setAttribute("aria-label", agency.name);

    const img = document.createElement("img");
    img.src = agency.logo;
    img.alt = "";

    const name = document.createElement("span");
    name.className = "agency-short";
    name.textContent = agency.shortName;

    button.append(img, name);
    button.addEventListener("click", () => {
      if (state.agency.id === agency.id) return;
      applyAgency(agency, true);
      button.focus();
    });
    els.selector.append(button);
  }

  els.selector.addEventListener("keydown", (event) => {
    if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    const index = agencies.findIndex((agency) => agency.id === state.agency.id);
    const delta = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
    const next = agencies[(index + delta + agencies.length) % agencies.length];
    applyAgency(next, true);
    els.selector.querySelector(`[data-agency="${next.id}"]`)?.focus();
  });
}

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
}

function bind() {
  els.form.addEventListener("submit", (event) => event.preventDefault());

  els.arrestee.addEventListener("input", () => {
    state.arrestee = els.arrestee.value;
    renderPreview();
  });

  els.arrestee.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      els.search.focus();
    }
  });

  els.description.addEventListener("input", () => {
    state.description = els.description.value;
    renderPreview();
  });

  els.search.addEventListener("input", () => {
    renderPreview();
  });

  els.copy.addEventListener("click", () => {
    void copyMarkdown();
  });

  els.clearForm.addEventListener("click", () => {
    state.arrestee = "";
    state.description = "";
    els.arrestee.value = "";
    els.description.value = "";
    selector.clear();
    els.arrestee.focus();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void copyMarkdown();
      return;
    }
    if (event.key === "/" && !isTypingTarget(event.target)) {
      event.preventDefault();
      els.search.focus();
    }
  });
}

async function loadCharges({ refresh = false, attempt = 0 } = {}) {
  if (attempt === 0) {
    if (!selector.hasCatalog()) selector.setView("loading");
  }

  try {
    const response = await fetch(refresh ? "/api/charges/refresh" : "/api/charges", {
      method: refresh ? "POST" : "GET",
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    const data = await response.json();
    const count = data.charges?.length || 0;

    if (count === 0 && data.meta?.state === "loading" && attempt < 20) {
      await wait(600);
      return loadCharges({ refresh: false, attempt: attempt + 1 });
    }

    if (count) selector.setCatalog(hydrate(data));
    else if (!selector.hasCatalog()) selector.setView("unavailable");
  } catch {
    if (attempt < 2 && !refresh) {
      await wait(600);
      return loadCharges({ refresh: false, attempt: attempt + 1 });
    }
    if (!selector.hasCatalog()) selector.setView("unavailable");
  }
}

function init() {
  buildSelector();
  bind();
  applyAgency(state.agency, false);
  document.documentElement.classList.add("is-ready");
  els.arrestee.focus();
  void loadCharges();
}

init();
