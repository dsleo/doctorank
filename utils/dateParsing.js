(function (global) {
  'use strict';

  function normalizeText(input) {
    if (!input) return '';
    return input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’']/g, '')
      // Keep ':' so time parsing (14:30) still works after normalization
      .replace(/[.,;]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const MONTHS = {
    janvier: 0,
    fevrier: 1,
    mars: 2,
    avril: 3,
    mai: 4,
    juin: 5,
    juillet: 6,
    aout: 7,
    septembre: 8,
    octobre: 9,
    novembre: 10,
    decembre: 11
  };

  const MONTH_PATTERN = Object.keys(MONTHS).join('|');
  const WEEKDAY_PATTERN = 'lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche';

  function parseRelativeDate(normalizedText, now) {
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    if (normalizedText.includes('apres-demain') || normalizedText.includes('apres demain')) {
      const d = new Date(base);
      d.setDate(d.getDate() + 2);
      return d;
    }
    if (normalizedText.includes('demain')) {
      const d = new Date(base);
      d.setDate(d.getDate() + 1);
      return d;
    }
    if (normalizedText.includes('aujourdhui')) {
      return base;
    }
    return null;
  }

  function extractTime(normalizedText) {
    // Ex: "a 14:30", "a 9h", "14h30", "14:30"
    let match = normalizedText.match(/\ba\s*(\d{1,2})(?:[:h](\d{2}))?/);
    if (!match) {
      match = normalizedText.match(/\b(\d{1,2})h(\d{2})\b/);
    }
    if (!match) {
      match = normalizedText.match(/\b(\d{1,2}):(\d{2})\b/);
    }
    if (!match) return null;
    const hours = parseInt(match[1], 10);
    const minutes = match[2] ? parseInt(match[2], 10) : 0;
    if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
    return { hours, minutes };
  }

  function parseFrenchDate(text, now = new Date()) {
    let normalized = normalizeText(text);
    if (!normalized) return null;

    normalized = normalized.replace(new RegExp(`([a-z])(${WEEKDAY_PATTERN})`, 'g'), '$1 $2');

    if (normalized.includes('aucune disponibilite') || normalized.includes('pas de disponibilite')) {
      return null;
    }

    const rel = parseRelativeDate(normalized, now);
    if (rel) {
      const time = extractTime(normalized);
      if (time) {
        rel.setHours(time.hours, time.minutes, 0, 0);
      }
      return rel;
    }

    let candidate = normalized
      .replace(new RegExp(`\\b(?:${WEEKDAY_PATTERN})\\b`, 'i'), '')
      .replace(/\\bprochaine disponibilite\\b/g, ' ')
      .replace(/\\bprochaines disponibilites\\b/g, ' ')
      .replace(/\\bdisponibilite\\b/g, ' ')
      .replace(/\\bdisponibilites\\b/g, ' ')
      .replace(/\\s+/g, ' ')
      .trim();

    const dateRegex = new RegExp(`(\\d{1,2})\\s+(${MONTH_PATTERN})(?:\\s+(\\d{4}))?`, 'i');
    let match = candidate.match(dateRegex);

    // Fallback for numeric dates like 30/03 or 30/03/2026
    if (!match) {
      const numeric = candidate.match(/(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{4}))?/);
      if (numeric) {
        const day = parseInt(numeric[1], 10);
        const month = parseInt(numeric[2], 10) - 1;
        const year = numeric[3] ? parseInt(numeric[3], 10) : now.getFullYear();
        if (!Number.isNaN(day) && !Number.isNaN(month)) {
          let date = new Date(year, month, day, 0, 0, 0, 0);
          if (!numeric[3]) {
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
            if (date < today) {
              date = new Date(year + 1, month, day, 0, 0, 0, 0);
            }
          }
          const time = extractTime(normalized);
          if (time) {
            date.setHours(time.hours, time.minutes, 0, 0);
          }
          return date;
        }
      }
    }
    if (!match) return null;

    const day = parseInt(match[1], 10);
    const month = MONTHS[match[2]];
    if (Number.isNaN(day) || month === undefined) return null;

    let year = match[3] ? parseInt(match[3], 10) : now.getFullYear();

    let date = new Date(year, month, day, 0, 0, 0, 0);
    if (!match[3]) {
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      if (date < today) {
        date = new Date(year + 1, month, day, 0, 0, 0, 0);
      }
    }

    const time = extractTime(normalized);
    if (time) {
      date.setHours(time.hours, time.minutes, 0, 0);
    }

    return date;
  }

  const exported = {
    normalizeText,
    parseRelativeDate,
    parseFrenchDate,
    extractTime
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    global.DLDateParsing = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
