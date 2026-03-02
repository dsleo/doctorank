(function () {
  'use strict';

  const STORAGE_KEY = 'dl_sort_enabled';
  const DEBUG_KEY = 'dl_sort_debug';
  const SORTED_ATTR = 'data-dl-sorted';
  const INDEX_ATTR = 'data-dl-sort-index';
  const PARSED_ATTR = 'data-dl-dates-parsed';
  const COLLECTING_ATTR = 'data-dl-collecting';
  const CONTAINER_CLASS = 'dl-sort-container';

  const COLLECT_CONFIG = {
    enabled: false,
    minParsed: 10,
    minPercent: 0.6
  };

  const SELECTORS = {
    containers: [
      '[data-test="search-results-container"]',
      '[data-test="search-results"]',
      'main [role="list"]',
      'main'
    ],
    cards: [
      '[data-test="search-result"]',
      '[data-test*="search-result"]',
      '[data-testid*="search-result"]'
    ],
    availabilityHints: [
      '[data-test*="availability"]',
      '[data-testid*="availability"]',
      '[data-test-id="availabilities-container"]',
      '[data-testid="availabilities-container"]'
    ]
  };

  const state = {
    // Sorting must be explicitly enabled by the user (via the button).
    enabled: false,
    debug: false,
    currentContainer: null,
    containerObserver: null,
    bodyObserver: null,
    sortTimer: null,
    lastParsedCount: 0,
    lastParsedChange: 0,
    panel: null,
    lastSortAt: null,
    isApplyingSort: false,
    scrollListenerAttached: false,

    // Filter pills bar can be re-rendered by the SPA; we keep our pill pinned/right.
    filtersContainer: null,
    filtersObserver: null,
    filtersWaitObserver: null
  };

  function getParser() {
    return window.DLDateParsing || {};
  }

  function markButtonAsInline(btn) {
    if (!btn) return;
    btn.classList.add('dl-sort-inline');
  }

  function adoptDoctolibPillMarkupAndClasses(container, btn) {
    if (!container || !btn) return { pill: null };

    const refPill = container.querySelector('span[data-design-system-component="Pill"], span.dl-pill');
    const refBtn = container.querySelector(
      'span[data-design-system-component="Pill"] button[type="button"], span.dl-pill button[type="button"], button[type="button"]:not(#dl-sort-btn)'
    );

    // Create (or clone) the outer pill element.
    const pill = refPill ? refPill.cloneNode(false) : null;

    // Copy Doctolib button classes so our button matches size/height.
    // If we can't find any reference, keep a fallback class so our CSS can style it.
    if (refBtn && refBtn.classList && refBtn.classList.length) {
      btn.classList.remove('dl-sort-inline-fallback');
      refBtn.classList.forEach((cls) => btn.classList.add(cls));
    } else {
      btn.classList.add('dl-sort-inline-fallback');
    }

    return { pill };
  }

  function ensureInlinePillStructure(container, wrapper, btn) {
    if (!wrapper || !btn) return;

    // Already has Doctolib pill wrapper span.
    const existingPill = wrapper.querySelector('span[data-design-system-component="Pill"], span.dl-pill');
    if (existingPill) {
      if (!existingPill.contains(btn)) existingPill.appendChild(btn);
      adoptDoctolibPillMarkupAndClasses(container, btn);
      return;
    }

    const { pill } = adoptDoctolibPillMarkupAndClasses(container, btn);
    if (pill) {
      pill.appendChild(btn);
      wrapper.textContent = '';
      wrapper.appendChild(pill);
    } else {
      // Fallback for tests/mocks
      if (btn.parentElement !== wrapper) {
        wrapper.textContent = '';
        wrapper.appendChild(btn);
      }
    }
  }

  function findFiltersPillContainer() {
    // There can be many role=list containers on Doctolib pages (sidebars, modals, etc.).
    // Picking the wrong one is what can make CTAs shift around.
    // We only want the *horizontal filters pill bar* that contains the real “Filtres” CTA.

    const lists = Array.from(document.querySelectorAll('div[role="list"]'));
    const candidates = [];

    for (const el of lists) {
      // Must contain an actual clickable CTA with label exactly "Filtres".
      const hasFiltresBtn = Array.from(el.querySelectorAll('button,[role="button"],a')).some((b) => {
        const t = (b.textContent || '').replace(/\s+/g, ' ').trim();
        return /^Filtres$/i.test(t);
      });
      if (!hasFiltresBtn) continue;

      // Must be horizontally laid out and visible.
      let cs;
      try {
        cs = window.getComputedStyle(el);
      } catch {
        continue;
      }
      if (!cs) continue;

      const display = (cs.display || '').toLowerCase();
      const dir = (cs.flexDirection || '').toLowerCase();
      if (!display.includes('flex')) continue;
      if (dir.includes('column')) continue;
      if (cs.visibility === 'hidden' || display === 'none') continue;

      const childCount = el.children ? el.children.length : 0;

      let top = 0;
      try {
        top = el.getBoundingClientRect().top;
      } catch {
        top = 0;
      }

      // Bonus if it looks scrollable horizontally.
      const overflowX = (cs.overflowX || '').toLowerCase();
      const scrollBonus = overflowX.includes('auto') || overflowX.includes('scroll') ? 1 : 0;

      candidates.push({ el, childCount, top, scrollBonus });
    }

    if (!candidates.length) return null;
    candidates.sort((a, b) => {
      // Prefer scrollable bars first; then more pills; then closer to top.
      if (b.scrollBonus !== a.scrollBonus) return b.scrollBonus - a.scrollBonus;
      if (b.childCount !== a.childCount) return b.childCount - a.childCount;
      return a.top - b.top;
    });
    return candidates[0].el;
  }

  function ensureSortPillIsLast(container) {
    if (!container) return;
    const wrapper = container.querySelector?.('[data-dl-sort-inline-wrapper="true"]');
    if (!wrapper) return;
    if (wrapper.parentElement === container && wrapper !== container.lastElementChild) {
      container.appendChild(wrapper);
    }
  }

  function attachFiltersContainerObserver(container) {
    if (!container) return;

    if (state.filtersObserver && state.filtersContainer === container) {
      ensureSortPillIsLast(container);
      return;
    }

    if (state.filtersObserver) {
      state.filtersObserver.disconnect();
      state.filtersObserver = null;
    }

    state.filtersContainer = container;
    ensureSortPillIsLast(container);

    const observer = new MutationObserver(() => {
      // Container may be replaced during SPA navigations.
      if (!document.contains(container)) {
        observer.disconnect();
        if (state.filtersObserver === observer) {
          state.filtersObserver = null;
          state.filtersContainer = null;
        }
        return;
      }
      ensureSortPillIsLast(container);
    });
    observer.observe(container, { childList: true });
    state.filtersObserver = observer;
  }

  function observeForFiltersPillBar(btn) {
    if (state.filtersWaitObserver) return;
    if (!btn) return;

    const obs = new MutationObserver(() => {
      // Keep attempting inline placement as the SPA renders.
      if (placeSortButtonInline(btn)) {
        obs.disconnect();
        state.filtersWaitObserver = null;
      }
    });

    obs.observe(document.body, { childList: true, subtree: true });
    state.filtersWaitObserver = obs;
  }


  function findResultsContainer() {
    // Primary: Doctolib search results area
    const hcpResults = document.querySelector('[data-test-id="hcp-results"]');
    if (hcpResults) {
      const list = findCardListInHcp(hcpResults);
      if (list) return list;
    }

    // Fallbacks for tests / mock
    const preferredSelectors = ['[data-test="search-results-container"]', '[data-test="search-results"]'];
    for (const selector of preferredSelectors) {
      const el = document.querySelector(selector);
      if (!el) continue;
      const list = findCardListByScoring(el);
      if (list) return list;
      if (hasResultCards(el)) return el;
    }

    const listContainer = document.querySelector('main [role="list"]');
    if (listContainer) {
      const list = findCardListByScoring(listContainer);
      if (list) return list;
      const wrappers = findCardWrappers(listContainer);
      if (wrappers.length) return listContainer;
    }

    for (const selector of SELECTORS.containers) {
      const el = document.querySelector(selector);
      if (!el) continue;
      const list = findCardListByScoring(el);
      if (list) return list;
      if (hasResultCards(el)) return el;
    }
    return null;
  }

  function findCardListInHcp(hcpResults) {
    // Doctolib tends to render a list-like container somewhere under hcp-results.
    // We pick the best candidate based on how many direct children look like cards.
    const list = findCardListByScoring(hcpResults);
    return list;
  }

  function findCardListByScoring(root) {
    if (!root) return null;
    // Consider common patterns plus generic containers.
    const candidates = Array.from(
      root.querySelectorAll(
        'div.flex.flex-1.gap-16.flex-col.w-full, div[role="list"], ul, ol, section, div'
      )
    );

    let best = null;
    let bestScore = 0;
    let bestDepth = -1;
    for (const el of candidates) {
      const wrappers = findCardWrappers(el);
      const directChildren = Array.from(el.children || []);
      if (!directChildren.length) continue;

      const score = wrappers.length;
      if (score < 2) continue;

      const depth = getDomDepth(el);
      // Prefer higher score; if tie, prefer deeper element (usually the actual list).
      if (score > bestScore || (score === bestScore && depth > bestDepth)) {
        best = el;
        bestScore = score;
        bestDepth = depth;
      }
    }
    return best;
  }

  function getDomDepth(el) {
    let d = 0;
    let cur = el;
    while (cur && cur.parentElement) {
      d += 1;
      cur = cur.parentElement;
      if (d > 100) break;
    }
    return d;
  }

  function isValidContainer(container) {
    return findCardWrappers(container).length >= 2;
  }

  function hasResultCards(container) {
    const availabilityNodes = container.querySelectorAll(
      '[data-test-id="availabilities-container"], [data-testid="availabilities-container"]'
    );
    if (availabilityNodes.length) return true;
    for (const selector of SELECTORS.cards) {
      const nodes = container.querySelectorAll(selector);
      if (nodes && nodes.length) return true;
    }
    return false;
  }

  // Returns direct child wrappers that correspond to individual result cards.
  function findCardWrappers(container) {
    if (!container) return [];
    const children = Array.from(container.children || []);
    const wrappers = children.filter((child) => looksLikeCardWrapper(child));
    if (wrappers.length) return wrappers;

    // Fallback for mock/tests where cards are direct children with data-test.
    const directCards = children.filter((child) => child.matches?.('[data-test="search-result"], [data-test*="search-result"]'));
    if (directCards.length) return directCards;

    return [];
  }

  function looksLikeCardWrapper(wrapper) {
    if (!wrapper || !wrapper.querySelector) return false;
    // Doctolib structure: wrapper contains a .dl-card and availability container.
    const hasDlCard = !!wrapper.querySelector('.dl-card');
    const hasAvailability = !!wrapper.querySelector('[data-test-id="availabilities-container"], [data-testid="availabilities-container"]');
    // Titles/links help avoid matching sidebars/filters.
    const hasTitle = !!wrapper.querySelector('h2');
    const hasProfileLink = !!wrapper.querySelector('a[href*="pid="], a[href*="phs=true"]');
    return (hasDlCard && (hasAvailability || (hasTitle && hasProfileLink))) || (hasAvailability && hasTitle && hasProfileLink);
  }

  // Backwards compat with previous naming: "cards" are now wrappers.
  function findResultCards(container) {
    return findCardWrappers(container);
  }

  function findCardsByAvailability(root) {
    const availabilityNodes = Array.from(
      root.querySelectorAll('[data-test-id="availabilities-container"], [data-testid="availabilities-container"]')
    );
    if (!availabilityNodes.length) return [];

    const cards = [];
    const seen = new Set();
    for (const node of availabilityNodes) {
      const card = findCardRootFromAvailability(node);
      if (card && isLikelyCard(card) && !seen.has(card)) {
        seen.add(card);
        cards.push(card);
      }
    }
    return cards;
  }

  function findCardRootFromAvailability(node) {
    let current = node;
    let steps = 0;
    while (current && steps < 20) {
      if (current.tagName && !['BODY', 'MAIN', 'HTML'].includes(current.tagName)) {
        const hasAvailability = current.querySelector('[data-test-id="availabilities-container"], [data-testid="availabilities-container"]');
        const hasTitle = current.querySelector('h2');
        const hasProfileLink = current.querySelector('a[href*="pid="], a[href*="phs=true"]');
        const text = current.innerText || '';
        const looksLikeFilters = /\\bFiltres\\b/i.test(text);
        if (hasAvailability && hasTitle && hasProfileLink && !looksLikeFilters) return current;
      }
      current = current.parentElement;
      steps += 1;
    }
    return null;
  }

  function isLikelyCard(el) {
    if (!el) return false;
    const hasTitle = el.querySelector('h2');
    const hasProfileLink = !!el.querySelector('a[href*="pid="], a[href*="phs=true"]');
    const text = el.innerText || '';
    const hasAvailabilityLabel = /prochaine disponibilit/i.test(text);
    return hasAvailabilityLabel && hasTitle && hasProfileLink;
  }

  function pickCommonParent(cards) {
    if (!cards || !cards.length) return null;
    const counts = new Map();
    for (const card of cards) {
      const parent = card.parentElement;
      if (!parent) continue;
      const text = parent.innerText || '';
      if (/\\bFiltres\\b/i.test(text)) continue;
      counts.set(parent, (counts.get(parent) || 0) + 1);
    }
    let best = null;
    let bestCount = 0;
    for (const [parent, count] of counts.entries()) {
      if (count > bestCount) {
        best = parent;
        bestCount = count;
      }
    }
    return best || (cards[0] ? cards[0].parentElement : null);
  }

  function looksLikeResultCard(el) {
    if (!el || !el.innerText) return false;
    const text = el.innerText.toLowerCase();
    const hasAction = /prendre rendez-vous|rendez-vous|disponibilit|disponible/.test(text);
    const hasMultipleLines = text.split('\n').length >= 2;
    return hasAction && hasMultipleLines;
  }

  function extractAvailabilityText(card) {
    // Be strict: only parse from the official availability container to avoid calendar strips / side text.
    const availabilityContainer = card.querySelector(
      '[data-test-id="availabilities-container"], [data-testid="availabilities-container"]'
    );
    if (!availabilityContainer) return '';

    // Doctolib often includes a calendar strip in this container (weekdays + dates).
    // We want the *sentence* portion (e.g. "Prochaine disponibilité vendredi 12 juin").
    const raw = (availabilityContainer.textContent || availabilityContainer.innerText || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!raw) return '';

    const normalized = raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’']/g, '');

    // Prefer extracting text after these labels.
    const markers = [
      'prochaine disponibilite',
      'prochain rdv',
      'prochain rendez vous',
      'prochain rendez-vous'
    ];

    let bestStart = -1;
    for (const m of markers) {
      const idx = normalized.indexOf(m);
      if (idx !== -1) {
        bestStart = idx;
        break;
      }
    }

    if (bestStart !== -1) {
      // Slice in the original raw string using a rough offset; because raw/normalized differ,
      // we re-find the marker in raw in a best-effort way.
      const rawLower = raw.toLowerCase();
      let rawIdx = -1;
      for (const m of markers) {
        const i = rawLower.indexOf(m);
        if (i !== -1) {
          rawIdx = i;
          break;
        }
      }
      const sliced = (rawIdx !== -1 ? raw.slice(rawIdx) : raw).trim();
      return sliced;
    }

    // Fallback: keep only fragments that look like date sentences (avoid weekday-only strip)
    // We look for month names or numeric dates.
    const fragments = raw
      .split(/(?:(?:\bProchaine\b)|(?:\bProchain\b))/i)
      .map((s) => s.trim())
      .filter(Boolean);
    const monthRegex = /\b(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\b/i;
    const numericRegex = /\b\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?\b/;
    const best = fragments.find((f) => monthRegex.test(f) || numericRegex.test(f));
    return best || raw;
  }

  function extractDate(card) {
    const { parseFrenchDate, extractTime, normalizeText } = getParser();
    if (!parseFrenchDate) return null;

    const now = new Date();
    const availabilityContainer = card.querySelector(
      '[data-test-id="availabilities-container"], [data-testid="availabilities-container"]'
    );

    // 1) If Doctolib renders a table/strip, the container often starts with day labels
    // but the *first actual availability* is the first slot that has a time.
    // We try to compute the earliest slot date-time from DOM structure.
    if (availabilityContainer) {
      const earliest = findEarliestSlotDateFromAvailabilityContainer(
        availabilityContainer,
        card,
        now,
        parseFrenchDate,
        extractTime,
        normalizeText
      );
      if (earliest) return earliest;
    }

    // 2) Fallback: parse from the availability sentence text.
    const text = extractAvailabilityText(card);
    return parseFrenchDate(text, now);
  }

  function findEarliestSlotDateFromAvailabilityContainer(container, idRoot, now, parseFrenchDate, extractTime, normalizeText) {
    const monthRegex = /\b(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\b/i;

    function isUnavailableNode(node, text) {
      if (!node) return true;
      const t = (text || '').replace(/\s+/g, ' ').trim();
      if (!t) return true;
      if (t === '-' || t === '—' || t === '–') return true;
      if (node.disabled) return true;
      const ariaDisabled = node.getAttribute?.('aria-disabled');
      if (ariaDisabled === 'true') return true;
      const dataDisabled = node.getAttribute?.('data-disabled');
      if (dataDisabled === 'true') return true;
      const cls = node.className ? String(node.className).toLowerCase() : '';
      if (cls.includes('disabled') || cls.includes('unavailable')) return true;
      return false;
    }

    function collectHeaderDateAnchors() {
      // Some Doctolib availability grids are not real <table>s. We collect date header nodes
      // ("2 mars", "mardi 3 mars"...) with their X positions to map time-only slots to dates.
      const anchors = [];
      const all = Array.from(container.querySelectorAll('*'));
      const cap = Math.min(all.length, 600);
      for (let i = 0; i < cap; i++) {
        const el = all[i];
        if (!el || !el.getBoundingClientRect) continue;
        if (el.children && el.children.length) continue; // reduce noise
        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!txt || txt.length > 40) continue;
        if (!monthRegex.test(txt) && !/\b\d{1,2}[\/.-]\d{1,2}\b/.test(txt)) continue;

        const d = parseFrenchDate(txt, now);
        if (!d) continue;
        d.setHours(0, 0, 0, 0);
        const rect = el.getBoundingClientRect();
        if (!rect || !Number.isFinite(rect.left)) continue;
        const x = rect.left + rect.width / 2;
        anchors.push({ date: d, x });
      }

      // Prefer keeping one anchor per day (closest to top). Keep the earliest by x for duplicates.
      anchors.sort((a, b) => a.x - b.x);
      return anchors;
    }

    function nearestAnchorDate(node, anchors) {
      if (!anchors || !anchors.length || !node?.getBoundingClientRect) return null;
      const rect = node.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      let best = null;
      let bestDist = Infinity;
      for (const a of anchors) {
        const dist = Math.abs(a.x - x);
        if (dist < bestDist) {
          bestDist = dist;
          best = a;
        }
      }
      return best ? best.date : null;
    }

    const headerAnchors = collectHeaderDateAnchors();

    function dateFromAriaLabelledBy(node) {
      // Doctolib slot buttons often have: aria-labelledby="slot-... date-3-..."
      // and the date-* node contains weekday + "5 mars" etc.
      const ids = (node?.getAttribute?.('aria-labelledby') || '').split(/\s+/).filter(Boolean);
      if (!ids.length) return null;
      for (const id of ids) {
        if (!id.startsWith('date-')) continue;
        // Avoid document.getElementById: Doctolib can reuse ids across different cards, which would
        // make us pick the wrong header date. Search within the current card/root instead.
        const root = idRoot || container;
        const dateEl = root.querySelector?.(`#${id}`) || null;
        if (!dateEl) continue;
        const txt = (dateEl.textContent || '').replace(/\s+/g, ' ').trim();
        const d = parseFrenchDate(txt, now);
        if (d) {
          d.setHours(0, 0, 0, 0);
          return d;
        }
      }
      return null;
    }

    // a) Try parsing directly from clickable slot nodes (aria-label often contains full date+time)
    const slotNodes = Array.from(container.querySelectorAll('button, a, [role="button"]'));
    let best = null;
    for (const node of slotNodes) {
      const label = (node.getAttribute?.('aria-label') || node.textContent || '').replace(/\s+/g, ' ').trim();
      if (isUnavailableNode(node, label)) continue;

      // Only consider nodes that clearly represent a time slot.
      const normalized = normalizeText ? normalizeText(label) : label.toLowerCase();
      const time = extractTime ? extractTime(normalized) : null;
      if (!time) continue;

      const d = parseFrenchDate(label, now);
      if (d) {
        if (!best || d < best) best = d;
        continue;
      }

      // Time-only slot (e.g. "14:00"). Infer date from header anchors by x-position.
      const base = dateFromAriaLabelledBy(node) || nearestAnchorDate(node, headerAnchors);
      if (!base) continue;
      const combined = new Date(base);
      combined.setHours(time.hours, time.minutes, 0, 0);
      if (!best || combined < best) best = combined;
    }
    if (best) return best;

    // b) Try table-based reconstruction: header = date, cell = time
    const table = container.querySelector('table');
    if (!table) return null;

    // Header selection: thead preferred. If absent, pick the first row that contains multiple parseable dates.
    let headerRow = table.querySelector('thead tr');
    if (!headerRow) {
      const candidateRows = Array.from(table.querySelectorAll('tr')).slice(0, 6);
      let bestRow = null;
      let bestCount = 0;
      for (const r of candidateRows) {
        const cells = Array.from(r.children || []);
        const count = cells.reduce((acc, c) => {
          const txt = (c.textContent || '').replace(/\s+/g, ' ').trim();
          const d = parseFrenchDate(txt, now);
          return acc + (d ? 1 : 0);
        }, 0);
        if (count > bestCount) {
          bestCount = count;
          bestRow = r;
        }
      }
      headerRow = bestCount >= 2 ? bestRow : null;
    }
    if (!headerRow) return null;
    const headerCells = Array.from(headerRow.children || []);
    const headerDates = headerCells.map((cell) => {
      const txt = (cell.textContent || '').replace(/\s+/g, ' ').trim();
      const d = parseFrenchDate(txt, now);
      if (!d) return null;
      // Ensure it's date-only baseline
      d.setHours(0, 0, 0, 0);
      return d;
    });

    const tbody = table.querySelector('tbody') || table;
    const rows = Array.from(tbody.querySelectorAll('tr'));
    let bestFromTable = null;

    // 1) Prefer explicit actionable nodes if present.
    const timeNodes = Array.from(tbody.querySelectorAll('button, a, [role="button"]'));
    for (const node of timeNodes) {
      const timeText = (node.getAttribute?.('aria-label') || node.textContent || '').replace(/\s+/g, ' ').trim();
      if (isUnavailableNode(node, timeText)) continue;

      // If aria-label already includes date, parse it directly.
      const direct = parseFrenchDate(timeText, now);
      if (direct) {
        const normalized = normalizeText ? normalizeText(timeText) : timeText.toLowerCase();
        const t = extractTime ? extractTime(normalized) : null;
        if (t && (!bestFromTable || direct < bestFromTable)) bestFromTable = direct;
        continue;
      }

      // Else combine column date header + time.
      const cell = node.closest?.('td, th');
      const row = cell?.parentElement;
      if (!cell || !row) continue;
      const idx = Array.from(row.children || []).indexOf(cell);
      if (idx < 0 || idx >= headerDates.length) continue;
      const base = headerDates[idx];
      if (!base) continue;

      const normalized = normalizeText ? normalizeText(timeText) : timeText.toLowerCase();
      const t = extractTime ? extractTime(normalized) : null;
      if (!t) continue;

      const d = new Date(base);
      d.setHours(t.hours, t.minutes, 0, 0);
      if (!bestFromTable || d < bestFromTable) bestFromTable = d;
    }
    if (bestFromTable) return bestFromTable;

    // 2) As a fallback, look at cell text itself (some tables render plain text like "14:30" or "-" without buttons).
    for (const row of rows) {
      const cells = Array.from(row.querySelectorAll('td, th'));
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const cellText = (cell.textContent || '').replace(/\s+/g, ' ').trim();
        if (isUnavailableNode(cell, cellText)) continue;
        const base = headerDates[i];
        if (!base) continue;

        const normalized = normalizeText ? normalizeText(cellText) : cellText.toLowerCase();
        const t = extractTime ? extractTime(normalized) : null;
        if (!t) continue;

        const d = new Date(base);
        d.setHours(t.hours, t.minutes, 0, 0);
        if (!bestFromTable || d < bestFromTable) bestFromTable = d;
      }
    }

    return bestFromTable;
  }

  function attachOriginalIndex(card, index) {
    if (!card.hasAttribute(INDEX_ATTR)) {
      card.setAttribute(INDEX_ATTR, String(index));
    }
  }

  function sortResults() {
    if (!state.enabled) return;
    let container = state.currentContainer || findResultsContainer();
    const better = findResultsContainer();
    if (better && better !== container && (!isValidContainer(container) || findCardWrappers(better).length > findCardWrappers(container).length)) {
      observeContainer(better);
      container = better;
    }
    if (!container) return;

    const wrappers = findCardWrappers(container);
    if (!wrappers.length) return;

    wrappers.forEach((wrapper, idx) => attachOriginalIndex(wrapper, idx));

    const wrappersWithDates = wrappers.map((wrapper) => {
      const date = extractDate(wrapper);
      return {
        wrapper,
        date,
        index: parseInt(wrapper.getAttribute(INDEX_ATTR), 10) || 0
      };
    });

    wrappersWithDates.sort((a, b) => {
      if (!a.date && !b.date) return a.index - b.index;
      if (!a.date) return 1;
      if (!b.date) return -1;
      if (a.date.getTime() === b.date.getTime()) return a.index - b.index;
      return a.date - b.date;
    });

    applySortOrder(container, wrappersWithDates);

    state.lastSortAt = new Date();
    updatePanelFromCards(wrappersWithDates);
  }

  function applySortOrder(container, wrappersWithDates) {
    if (!container) return;
    if (state.isApplyingSort) return;

    // DOM re-append is more robust than CSS order across flex/grid/virtualization.
    state.isApplyingSort = true;
    try {
      wrappersWithDates.forEach((item, idx) => {
        if (!item.wrapper) return;
        item.wrapper.setAttribute(SORTED_ATTR, 'true');
        item.wrapper.style.order = '';
        item.wrapper.dataset.dlSortedIndex = String(idx);
        container.appendChild(item.wrapper);
      });
    } finally {
      state.isApplyingSort = false;
    }
  }

  function ensureFlexContainer(container) {
    if (container.classList.contains(CONTAINER_CLASS)) return;
    const computed = window.getComputedStyle(container);
    container.dataset.dlOriginalDisplay = container.style.display || '';
    container.dataset.dlOriginalFlexDirection = container.style.flexDirection || '';
    container.dataset.dlOriginalGap = container.style.gap || '';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    if (!computed.gap || computed.gap === 'normal') {
      container.style.gap = '0';
    }
    container.classList.add(CONTAINER_CLASS);
  }

  function resetContainerStyle(container) {
    if (!container?.classList?.contains(CONTAINER_CLASS)) return;
    container.style.display = container.dataset.dlOriginalDisplay || '';
    container.style.flexDirection = container.dataset.dlOriginalFlexDirection || '';
    container.style.gap = container.dataset.dlOriginalGap || '';
    delete container.dataset.dlOriginalDisplay;
    delete container.dataset.dlOriginalFlexDirection;
    delete container.dataset.dlOriginalGap;
    container.classList.remove(CONTAINER_CLASS);
  }

  function restoreOriginalOrder() {
    const container = state.currentContainer || findResultsContainer();
    if (!container) return;

    const wrappers = findCardWrappers(container);
    if (!wrappers.length) return;

    const ordered = wrappers
      .map((wrapper) => ({
        wrapper,
        index: parseInt(wrapper.getAttribute(INDEX_ATTR), 10)
      }))
      .filter((item) => !Number.isNaN(item.index))
      .sort((a, b) => a.index - b.index);

    state.isApplyingSort = true;
    try {
      ordered.forEach((item) => {
        item.wrapper.removeAttribute(SORTED_ATTR);
        item.wrapper.style.order = '';
        delete item.wrapper.dataset.dlSortedIndex;
        container.appendChild(item.wrapper);
      });
    } finally {
      state.isApplyingSort = false;
    }
  }

  function scheduleSort() {
    if (!state.enabled) return;
    if (state.sortTimer) {
      clearTimeout(state.sortTimer);
    }
    state.sortTimer = setTimeout(() => {
      state.sortTimer = null;
      sortResults();
    }, 250);
  }

  function injectSortButton() {
    if (document.getElementById('dl-sort-btn')) return;

    const btn = document.createElement('button');
    btn.id = 'dl-sort-btn';
    btn.type = 'button';
    btn.innerText = 'Trier par disponibilité';
    updateButtonStyle(btn);

    // If the filter bar is not detected (AB tests / SPA timing), we still want
    // the user to see the button somewhere (fixed top-right).
    btn.dataset.dlInlineAttempted = 'false';

    btn.addEventListener('click', () => {
      state.enabled = !state.enabled;
      updateButtonStyle(btn);
      if (state.enabled) {
        if (state.currentContainer) {
          observeContainer(state.currentContainer);
        }
        scheduleSort();
      } else {
        if (state.sortTimer) {
          clearTimeout(state.sortTimer);
          state.sortTimer = null;
        }
        if (state.containerObserver) {
          state.containerObserver.disconnect();
          state.containerObserver = null;
        }
        restoreOriginalOrder();
      }
    });

    // Always show the button (fixed) initially; if we find the pill bar,
    // it will be moved inline.
    document.body.appendChild(btn);

    // Attempt inline immediately and then keep trying as the SPA renders.
    placeSortButtonInline(btn);
    observeForFiltersPillBar(btn);
  }

  function placeSortButtonInline(btn) {
    const container = findFiltersPillContainer();
    if (!container) return false;

    // If wrapper already exists, just re-attach our button into it.
    const existingWrapper = container.querySelector?.('[data-dl-sort-inline-wrapper="true"]');
    if (existingWrapper) {
      markButtonAsInline(btn);
      ensureInlinePillStructure(container, existingWrapper, btn);
      attachFiltersContainerObserver(container);
      return true;
    }

    // Wrap to match existing list items
    const wrapper = document.createElement('div');
    wrapper.className = 'shrink-0';
    wrapper.classList.add('dl-sort-inline-wrapper');
    wrapper.setAttribute('role', 'listitem');
    wrapper.setAttribute('data-dl-sort-inline-wrapper', 'true');

    markButtonAsInline(btn);
    container.appendChild(wrapper);
    ensureInlinePillStructure(container, wrapper, btn);

    attachFiltersContainerObserver(container);
    return true;
  }

  function updateButtonStyle(btn) {
    // Keep a stable label; reflect state via styling only.
    btn.innerText = 'Trier par disponibilité';
    if (!state.enabled) {
      btn.classList.add('dl-sort-off');
      btn.setAttribute('aria-pressed', 'false');
    } else {
      btn.classList.remove('dl-sort-off');
      btn.setAttribute('aria-pressed', 'true');
    }
  }

  function loadEnabledState() {
    return new Promise((resolve) => {
      try {
        // Product requirement: always OFF on refresh (no persistence).
        resolve(false);
      } catch {
        resolve(false);
      }
    });
  }

  function observeContainer(container) {
    if (state.containerObserver) {
      state.containerObserver.disconnect();
      state.containerObserver = null;
    }

    state.currentContainer = container;

    const observer = new MutationObserver(() => {
      if (state.isApplyingSort) return;
      if (state.enabled) scheduleSort();
    });

    observer.observe(container, { childList: true, subtree: true, characterData: true });
    state.containerObserver = observer;

    // Doctolib lazily fills availability text upon scroll / viewport changes.
    // We re-sort on scroll (throttled by scheduleSort).
    if (!state.scrollListenerAttached) {
      state.scrollListenerAttached = true;
      window.addEventListener(
        'scroll',
        () => {
          if (!state.enabled) return;
          scheduleSort();
        },
        { passive: true }
      );
    }
  }

  function waitForResults() {
    const existing = findResultsContainer();
    if (existing) {
      observeContainer(existing);
      injectSortButton();
      // In SPA flows, the inline filter bar might appear after results.
      // Try relocating the button if it exists.
      relocateSortButton();
      // And keep trying inline placement if/when the filter bar appears.
      observeForFiltersPillBar(document.getElementById('dl-sort-btn'));
      if (state.enabled) scheduleSort();
      return;
    }

    if (state.bodyObserver) return;

    state.bodyObserver = new MutationObserver(() => {
      const container = findResultsContainer();
      if (container) {
        state.bodyObserver.disconnect();
        state.bodyObserver = null;
        observeContainer(container);
        injectSortButton();
        if (state.debug) injectPanel();
        relocateSortButton();
        observeForFiltersPillBar(document.getElementById('dl-sort-btn'));
        if (state.enabled) scheduleSort();
      }
    });

    state.bodyObserver.observe(document.body, { childList: true, subtree: true });
  }

  function onUrlChange() {
    state.currentContainer = null;
    if (state.containerObserver) {
      state.containerObserver.disconnect();
      state.containerObserver = null;
    }
    waitForResults();
  }

  function patchHistory() {
    const pushState = history.pushState;
    const replaceState = history.replaceState;

    history.pushState = function () {
      const result = pushState.apply(this, arguments);
      window.dispatchEvent(new Event('dl-location-change'));
      return result;
    };

    history.replaceState = function () {
      const result = replaceState.apply(this, arguments);
      window.dispatchEvent(new Event('dl-location-change'));
      return result;
    };

    window.addEventListener('popstate', () => {
      window.dispatchEvent(new Event('dl-location-change'));
    });
  }

  function initLocationObserver() {
    patchHistory();
    let lastUrl = location.href;
    window.addEventListener('dl-location-change', () => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        onUrlChange();
      }
    });
  }

  async function init() {
    state.enabled = await loadEnabledState();
    state.debug = await loadDebugState();
    injectSortButton();
    if (state.debug) injectPanel();
    else removePanel();
    initLocationObserver();
    waitForResults();
    attachDebugHotkey();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  function injectPanel() {
    if (state.panel || document.getElementById('dl-sort-panel')) return;
    const panel = document.createElement('div');
    panel.id = 'dl-sort-panel';
    panel.setAttribute('aria-live', 'polite');
    panel.innerText = 'Doctolib Smart Sort\nCards: 0\nDates: 0\nAuto-collect: idle\nLast sort: -';
    document.body.appendChild(panel);
    state.panel = panel;
  }

  function removePanel() {
    const existing = document.getElementById('dl-sort-panel');
    if (existing) existing.remove();
    state.panel = null;
  }

  function attachDebugHotkey() {
    // Ctrl+Shift+D toggles the debug panel.
    // (No UI for end-users; this is for development and debugging.)
    if (state._debugHotkeyAttached) return;
    state._debugHotkeyAttached = true;
    window.addEventListener('keydown', (e) => {
      if (!e.ctrlKey || !e.shiftKey) return;
      const key = (e.key || '').toLowerCase();
      if (key !== 'd') return;
      e.preventDefault();
      state.debug = !state.debug;
      saveDebugState(state.debug);
      if (state.debug) {
        injectPanel();
        scheduleSort();
      } else {
        removePanel();
      }
    });
  }

  function relocateSortButton() {
    const btn = document.getElementById('dl-sort-btn');
    if (!btn) return;
    // Re-attempt proper inline placement (handles existing wrapper, structure, and observers).
    placeSortButtonInline(btn);
  }

  function updatePanelFromCards(cardsWithDates) {
    if (!state.debug) return;
    const cards = cardsWithDates || [];
    const parsedCount = cards.filter((c) => c.date).length;
    const total = cards.length;
    const sample = cards.slice(0, 3).map((c) => {
      return c.date ? c.date.toDateString() : 'no date';
    });
    const sampleText = cards
      .slice(0, 1)
      .map((c) => extractAvailabilityText(c.wrapper).replace(/\s+/g, ' ').trim());

    const orderLines = cards.slice(0, 10).map((c, i) => {
      const origIndex = (c && typeof c.index === 'number') ? c.index : parseInt(c.wrapper?.getAttribute(INDEX_ATTR) || '0', 10);
      const label = getCardLabel(c.wrapper);
      const dateLabel = c.date ? formatShortDate(c.date) : '∅';
      return `${i + 1}. orig#${origIndex} — ${label} — ${dateLabel}`;
    });

    const diagnostics = getDiagnostics();
    updatePanel({
      total,
      parsedCount,
      collecting: false,
      lastSortAt: state.lastSortAt,
      sample,
      sampleText,
      orderLines,
      diagnostics
    });
    updateRootAttrs(parsedCount, total);
    trackParsedCount(parsedCount);
  }

  function updatePanel({ total, parsedCount, collecting, lastSortAt, sample, sampleText, orderLines, diagnostics }) {
    if (!state.debug) return;
    if (!state.panel) return;
    const status = collecting ? 'running' : 'idle';
    const lastSort = lastSortAt ? formatTime(lastSortAt) : '-';
    const coverage = total ? Math.round((parsedCount / total) * 100) : 0;
    state.panel.innerText =
      `Doctolib Smart Sort` +
      `\nCards: ${total}` +
      `\nDates: ${parsedCount} (${coverage}%)` +
      `\nAuto-collect: ${status}` +
      `\nLast sort: ${lastSort}` +
      (sample && sample.length ? `\nSample: ${sample.join(' | ')}` : '') +
      (sampleText && sampleText.length ? `\nText: ${sampleText[0].slice(0, 120)}` : '') +
      (orderLines && orderLines.length ? `\n\nSorted order (top ${orderLines.length})\n${orderLines.join('\n')}` : '') +
      (diagnostics ? `\nContainer: ${diagnostics.container}` : '') +
      (diagnostics ? `\nDisplay: ${diagnostics.display}` : '') +
      (diagnostics ? `\nAvail nodes: ${diagnostics.availabilityCount}` : '') +
      (diagnostics ? `\nProfile links: ${diagnostics.profileLinks}` : '') +
      (diagnostics ? `\nH2: ${diagnostics.titles}` : '') +
      (diagnostics ? `\nLinks in container: ${diagnostics.containerLinkCount}` : '') +
      (diagnostics ? `\nChildren: ${diagnostics.directChildren}` : '') +
      (diagnostics ? `\nWrappers: ${diagnostics.wrappers}` : '');
  }

  function saveDebugState(value) {
    try {
      if (!chrome?.storage?.local) return;
      chrome.storage.local.set({ [DEBUG_KEY]: value });
    } catch {
      // ignore
    }
  }

  function loadDebugState() {
    return new Promise((resolve) => {
      try {
        if (!chrome?.storage?.local) {
          resolve(false);
          return;
        }
        chrome.storage.local.get([DEBUG_KEY], (result) => {
          try {
            resolve(Boolean(result[DEBUG_KEY]));
          } catch {
            resolve(false);
          }
        });
      } catch {
        resolve(false);
      }
    });
  }

  function getCardLabel(wrapper) {
    if (!wrapper) return 'unknown';
    const h2 = wrapper.querySelector('h2');
    const name = (h2?.textContent || '').replace(/\s+/g, ' ').trim();

    const link = wrapper.querySelector('a[href*="pid="], a[href*="phs=true"]');
    const href = link?.getAttribute('href') || '';
    const pidMatch = href.match(/[?&]pid=([^&]+)/);
    const pid = pidMatch ? decodeURIComponent(pidMatch[1]) : '';

    if (name && pid) return `${name} (pid:${pid})`;
    if (name) return name;
    if (pid) return `pid:${pid}`;

    // Fallback: first line of text
    const txt = (wrapper.textContent || '').replace(/\s+/g, ' ').trim();
    return txt ? txt.slice(0, 40) : 'unknown';
  }

  function formatShortDate(date) {
    try {
      // French-ish compact: 12/06 14:30
      const dd = String(date.getDate()).padStart(2, '0');
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      const hh = String(date.getHours()).padStart(2, '0');
      const min = String(date.getMinutes()).padStart(2, '0');
      const hasTime = date.getHours() !== 0 || date.getMinutes() !== 0;
      return hasTime ? `${dd}/${mm} ${hh}:${min}` : `${dd}/${mm}`;
    } catch {
      return String(date);
    }
  }

  function getDiagnostics() {
    const container = state.currentContainer || findResultsContainer();
    const availabilityCount = document.querySelectorAll('[data-test-id="availabilities-container"], [data-testid="availabilities-container"]').length;
    const profileLinks = document.querySelectorAll('a[href*="pid="], a[href*="phs=true"]').length;
    const titles = document.querySelectorAll('h2').length;
    const containerLinkCount = container ? container.querySelectorAll('a[href*="pid="], a[href*="phs=true"]').length : 0;
    if (!container) {
      return {
        container: 'none',
        display: 'n/a',
        availabilityCount,
        profileLinks,
        titles,
        containerLinkCount,
        directChildren: 0,
        wrappers: 0
      };
    }
    const display = window.getComputedStyle(container).display || 'n/a';
    const descriptor = describeNode(container);
    const directChildren = container ? (container.children ? container.children.length : 0) : 0;
    const wrappers = container ? findCardWrappers(container).length : 0;
    return {
      container: descriptor,
      display,
      availabilityCount,
      profileLinks,
      titles,
      containerLinkCount,
      directChildren,
      wrappers
    };
  }

  function describeNode(node) {
    if (!node || !node.tagName) return 'unknown';
    const id = node.id ? `#${node.id}` : '';
    const cls = node.classList && node.classList.length ? `.${Array.from(node.classList).slice(0, 2).join('.')}` : '';
    return `${node.tagName.toLowerCase()}${id}${cls}`;
  }

  function updateRootAttrs(parsedCount, total) {
    const root = document.documentElement;
    root.setAttribute(PARSED_ATTR, String(parsedCount));
    root.setAttribute(COLLECTING_ATTR, 'false');
  }

  function trackParsedCount(parsedCount) {
    const now = Date.now();
    if (parsedCount > state.lastParsedCount) {
      state.lastParsedCount = parsedCount;
      state.lastParsedChange = now;
    }
  }

  function formatTime(date) {
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    const ss = String(date.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }
})();
