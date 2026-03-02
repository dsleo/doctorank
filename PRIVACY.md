# Privacy Policy

Doctolib Smart Sort is a Chrome extension that reorders Doctolib search results **locally in your browser**.

## Data collection

- The extension **does not** send any data to a server.
- The extension **does not** make API calls to Doctolib.
- The extension only reads the **visible DOM** on `https://www.doctolib.fr/search*` to extract the next availability text.

## Storage

The extension stores two booleans in `chrome.storage.local`:

- `dl_sort_enabled`: whether sorting is enabled.
- `dl_sort_debug`: whether the debug panel is enabled.

These settings remain on your device.
