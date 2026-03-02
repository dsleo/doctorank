# Changelog

All notable changes to this project will be documented in this file.

## 1.0.0 — 2026-03-02

Initial release.

- Sort Doctolib search results client-side by earliest "Prochaine disponibilité".
- Robust detection of the results list and card wrappers.
- Extract earliest availability from Doctolib availability grids/tables (slot parsing).
- Works with SPA navigation and lazy-loaded results (re-sorts on DOM changes and scroll).
- Optional debug panel (Ctrl+Shift+D), disabled by default.
