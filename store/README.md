# Store assets

Place here any assets used for publishing (not included in the extension bundle), for example:

- screenshots (1280×800 recommended)
- promo images
- icons source files

Suggested structure:

```
store/
  screenshots/
  promo/
  listing.md
```

## What to put here (recommended)

### 1) Screenshots (Chrome Web Store)

Create a folder:

```
store/screenshots/
```

Then add files like:

- `before.jpg` / `01-before.png` — Doctolib results *before* sorting (extension OFF)
- `after.jpg` / `02-after.png` — same search *after* sorting (extension ON)
- `03-scroll.png` — demonstrate that scrolling loads more results and the sort re-applies

Tips:

- Recommended screenshot size: **1280×800** (or similar landscape).
- Keep personal/identifying data out of screenshots if possible.

### Do they need to "surface" somewhere?

Not automatically. The Chrome Web Store does not read screenshots from your repo.

When publishing, you will **upload these files manually** in the Chrome Web Store dashboard
in the **Store listing → Screenshots** section.

For convenience, you can keep them here and (optionally) reference them from `store/listing.md`.

### 2) Promo images (optional)

```
store/promo/
```

You can place store promo banners / icons source files here.

### 3) Listing copy

Use `store/listing.md` for copy/paste text:

- short description
- full description
- permissions + privacy notes

### 4) Metadata (optional but useful)

You can add:

- `store/notes.md` — release notes per version
- `store/checklist.md` — publishing checklist you want to follow
