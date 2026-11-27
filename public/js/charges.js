function tokensFrom(query) {
  return query
    .toLowerCase()
    .replace(/§/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function appendHighlighted(parent, text, tokens) {
  const useful = tokens.filter((token) => token.length >= 2);
  if (!useful.length) {
    parent.append(text);
    return;
  }

  const lower = text.toLowerCase();
  const ranges = [];
  for (const token of useful) {
    let from = 0;
    while (from < lower.length) {
      const at = lower.indexOf(token, from);
      if (at === -1) break;
      ranges.push([at, at + token.length]);
      from = at + Math.max(token.length, 1);
    }
  }

  if (!ranges.length) {
    parent.append(text);
    return;
  }

  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (end <= cursor) continue;
    const from = Math.max(start, cursor);
    if (from > cursor) parent.append(text.slice(cursor, from));
    const mark = document.createElement("mark");
    mark.textContent = text.slice(from, end);
    parent.append(mark);
    cursor = end;
  }
  if (cursor < text.length) parent.append(text.slice(cursor));
}

function infoIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  const ring = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  ring.setAttribute("cx", "8");
  ring.setAttribute("cy", "8");
  ring.setAttribute("r", "6.25");
  ring.setAttribute("fill", "none");
  ring.setAttribute("stroke", "currentColor");
  ring.setAttribute("stroke-width", "1.25");
  const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  dot.setAttribute("cx", "8");
  dot.setAttribute("cy", "5.15");
  dot.setAttribute("r", "0.9");
  dot.setAttribute("fill", "currentColor");
  const stem = document.createElementNS("http://www.w3.org/2000/svg", "path");
  stem.setAttribute("d", "M8 7.35v3.7");
  stem.setAttribute("fill", "none");
  stem.setAttribute("stroke", "currentColor");
  stem.setAttribute("stroke-width", "1.25");
  stem.setAttribute("stroke-linecap", "round");
  svg.append(ring, dot, stem);
  return svg;
}

const infoTemplate = infoIcon();

export function createChargeSelector({ search, clear, chips, results, onChange, onRetry }) {
  let catalog = [];
  let byCode = new Map();
  let selected = [];
  let flat = [];
  let active = -1;
  let query = "";
  let pinnedNote = false;

  const note = document.createElement("div");
  note.className = "charge-note";
  note.hidden = true;
  note.setAttribute("role", "tooltip");
  document.body.append(note);

  function hideNote() {
    note.hidden = true;
    note.replaceChildren();
    pinnedNote = false;
    results.querySelectorAll(".charge-info[aria-expanded='true']").forEach((button) => {
      button.setAttribute("aria-expanded", "false");
    });
  }

  function placeNote(anchor) {
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(340, window.innerWidth - 16);
    note.style.width = `${width}px`;
    const height = note.getBoundingClientRect().height;
    let left = rect.right - width;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - 8) top = rect.top - height - 6;
    if (top < 8) top = 8;
    note.style.left = `${left}px`;
    note.style.top = `${top}px`;
  }

  function showNote(button, pin) {
    const charge = byCode.get(button.dataset.code);
    if (!charge?.description) return;
    results.querySelectorAll(".charge-info[aria-expanded='true']").forEach((open) => {
      if (open !== button) open.setAttribute("aria-expanded", "false");
    });
    button.setAttribute("aria-expanded", "true");
    pinnedNote = pin;
    note.replaceChildren();
    const title = document.createElement("p");
    title.className = "charge-note-title";
    title.textContent = charge.abbr ? `${charge.code}  ${charge.name} (${charge.abbr})` : `${charge.code}  ${charge.name}`;
    const body = document.createElement("p");
    body.className = "charge-note-body";
    body.textContent = charge.description;
    note.append(title, body);
    note.hidden = false;
    placeNote(button);
  }

  function emit() {
    onChange(selected.map((code) => byCode.get(code)).filter(Boolean));
  }

  function renderChips() {
    chips.replaceChildren();
    for (const code of selected) {
      const charge = byCode.get(code);
      if (!charge) continue;
      const chip = document.createElement("span");
      chip.className = "chip";

      const codeEl = document.createElement("span");
      codeEl.className = "chip-code";
      codeEl.textContent = charge.code;

      const nameEl = document.createElement("span");
      nameEl.className = "chip-name";
      nameEl.textContent = charge.abbr ? `${charge.name} (${charge.abbr})` : charge.name;
      nameEl.title = nameEl.textContent;

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "chip-remove";
      remove.dataset.code = charge.code;
      remove.setAttribute("aria-label", `Remove ${charge.name}`);
      remove.textContent = "×";

      chip.append(codeEl, nameEl, remove);
      chips.append(chip);
    }
  }

  function paintActive(scroll) {
    const rows = results.querySelectorAll(".charge");
    rows.forEach((row, index) => {
      row.classList.toggle("is-active", index === active);
    });
    const current = flat[active];
    if (current) search.setAttribute("aria-activedescendant", `charge-opt-${current.code}`);
    else search.setAttribute("aria-activedescendant", "");
    if (scroll && current) {
      results.querySelector(".charge.is-active")?.scrollIntoView({ block: "nearest" });
    }
  }

  function renderList(scrollTop) {
    hideNote();
    const tokens = tokensFrom(query);
    const matches = tokens.length
      ? catalog.filter((charge) => tokens.every((token) => charge.search.includes(token)))
      : catalog;

    const previous = flat[active]?.code;
    flat = matches;
    results.classList.remove("is-loading");
    results.setAttribute("aria-busy", "false");
    results.replaceChildren();

    if (!matches.length) {
      active = -1;
      const message = document.createElement("p");
      message.className = "results-message";
      message.textContent = "No charges match that search.";
      results.append(message);
      paintActive(false);
      return;
    }

    const fragment = document.createDocumentFragment();
    let lastTitle = null;
    for (const charge of matches) {
      if (charge.titleId !== lastTitle) {
        lastTitle = charge.titleId;
        const head = document.createElement("div");
        head.className = "title-row";
        const num = document.createElement("span");
        num.className = "title-num";
        num.textContent = /^\d+$/.test(charge.titleId) ? charge.titleId.padStart(2, "0") : "";
        const label = document.createElement("span");
        label.className = "title-label";
        label.textContent = charge.titleLabel;
        label.title = charge.titleLabel;
        head.append(num, label);
        fragment.append(head);
      }

      const line = document.createElement("div");
      line.className = "charge-line";

      const row = document.createElement("button");
      row.type = "button";
      row.className = "charge";
      row.dataset.code = charge.code;
      row.id = `charge-opt-${charge.code}`;
      row.setAttribute("role", "option");
      const on = selected.includes(charge.code);
      row.setAttribute("aria-selected", on ? "true" : "false");
      if (on) row.classList.add("is-selected");

      const codeEl = document.createElement("span");
      codeEl.className = "charge-code";
      appendHighlighted(codeEl, charge.code, tokens);

      const nameEl = document.createElement("span");
      nameEl.className = "charge-name";
      nameEl.title = charge.name;
      appendHighlighted(nameEl, charge.name, tokens);

      const classEl = document.createElement("span");
      classEl.className = "charge-class";
      classEl.textContent = charge.abbr || "";
      classEl.title = charge.classification || "";

      row.append(codeEl, nameEl, classEl);
      line.append(row);

      if (charge.description) {
        const info = document.createElement("button");
        info.type = "button";
        info.className = "charge-info";
        info.dataset.code = charge.code;
        info.setAttribute("aria-label", `Description of ${charge.name}`);
        info.setAttribute("aria-expanded", "false");
        info.append(infoTemplate.cloneNode(true));
        line.append(info);
      }

      fragment.append(line);
    }

    results.append(fragment);
    const keep = matches.findIndex((charge) => charge.code === previous);
    if (query && matches.length) active = keep >= 0 ? keep : 0;
    else active = keep;
    paintActive(false);
    if (scrollTop) results.scrollTop = 0;
  }

  function toggle(code) {
    if (!byCode.has(code)) return;
    const index = selected.indexOf(code);
    if (index === -1) selected.push(code);
    else selected.splice(index, 1);

    const row = results.querySelector(`.charge[data-code="${CSS.escape(code)}"]`);
    if (row) {
      const on = selected.includes(code);
      row.classList.toggle("is-selected", on);
      row.setAttribute("aria-selected", on ? "true" : "false");
    }
    renderChips();
    emit();
  }

  function move(delta) {
    if (!flat.length) return;
    if (active === -1) active = delta > 0 ? 0 : flat.length - 1;
    else active = (active + delta + flat.length) % flat.length;
    paintActive(true);
  }

  function showMessage(kind) {
    flat = [];
    active = -1;
    results.classList.toggle("is-loading", kind === "loading");
    results.setAttribute("aria-busy", kind === "loading" ? "true" : "false");
    results.replaceChildren();
    const wrap = document.createElement("div");
    wrap.className = "results-message";
    const text = document.createElement("p");
    text.textContent = kind === "loading"
      ? "Loading the legal code."
      : "Charges are unavailable. The rest of the log can still be filled in.";
    wrap.append(text);
    if (kind === "unavailable") {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "text-btn";
      button.textContent = "Retry";
      button.addEventListener("click", () => onRetry());
      wrap.append(button);
    }
    results.append(wrap);
    search.setAttribute("aria-activedescendant", "");
  }

  search.addEventListener("input", () => {
    query = search.value;
    clear.hidden = query.length === 0;
    renderList(true);
  });

  search.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const code = flat[active]?.code || flat[0]?.code;
      if (code) toggle(code);
    } else if (event.key === "Escape" && !note.hidden) {
      event.preventDefault();
      hideNote();
    } else if (event.key === "Escape" && query) {
      event.preventDefault();
      search.value = "";
      query = "";
      clear.hidden = true;
      renderList(true);
    }
  });

  clear.addEventListener("mousedown", (event) => event.preventDefault());
  clear.addEventListener("click", () => {
    search.value = "";
    query = "";
    clear.hidden = true;
    renderList(true);
    search.focus();
  });

  results.addEventListener("mousedown", (event) => {
    if (event.target.closest(".charge-info")) return;
    const row = event.target.closest(".charge");
    if (!row) return;
    event.preventDefault();
    toggle(row.dataset.code);
  });

  results.addEventListener("click", (event) => {
    const button = event.target.closest(".charge-info");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const open = button.getAttribute("aria-expanded") === "true" && pinnedNote;
    if (open) hideNote();
    else showNote(button, true);
  });

  results.addEventListener("mouseover", (event) => {
    const button = event.target.closest(".charge-info");
    if (!button || pinnedNote) return;
    showNote(button, false);
  });

  results.addEventListener("mouseout", (event) => {
    const button = event.target.closest(".charge-info");
    if (!button || button.contains(event.relatedTarget)) return;
    hideNote();
  });

  results.addEventListener("focusin", (event) => {
    const button = event.target.closest(".charge-info");
    if (button) showNote(button, false);
  });

  results.addEventListener("scroll", () => {
    if (!note.hidden) hideNote();
  });

  document.addEventListener("mousedown", (event) => {
    if (note.hidden) return;
    if (event.target.closest(".charge-info") || event.target.closest(".charge-note")) return;
    hideNote();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !note.hidden) hideNote();
  });

  chips.addEventListener("click", (event) => {
    const button = event.target.closest(".chip-remove");
    if (!button) return;
    toggle(button.dataset.code);
  });

  return {
    hasCatalog() {
      return catalog.length > 0;
    },
    setCatalog(list) {
      catalog = list;
      byCode = new Map(list.map((charge) => [charge.code, charge]));
      const next = selected.filter((code) => byCode.has(code));
      const changed = next.length !== selected.length;
      selected = next;
      renderList(false);
      renderChips();
      if (changed) emit();
    },
    clear() {
      selected = [];
      search.value = "";
      query = "";
      clear.hidden = true;
      active = -1;
      renderChips();
      if (catalog.length) renderList(true);
      emit();
    },
    setView(kind) {
      if (kind === "ready") {
        renderList(false);
        return;
      }
      if (kind === "loading" && catalog.length) return;
      showMessage(kind);
    },
  };
}
