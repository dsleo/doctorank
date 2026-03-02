const path = require('path');
const { test, expect } = require('@playwright/test');

const mockPath = path.resolve(__dirname, 'doctolib-mock.html');
const contentPath = path.resolve(__dirname, '..', '..', 'content.js');
const utilsPath = path.resolve(__dirname, '..', '..', 'utils', 'dateParsing.js');
const stylePath = path.resolve(__dirname, '..', '..', 'style.css');

async function loadExtensionScripts(page) {
  await page.addInitScript(() => {
    const store = {};
    window.chrome = {
      storage: {
        local: {
          get(keys, cb) {
            const result = {};
            keys.forEach((key) => {
              result[key] = store[key];
            });
            cb(result);
          },
          set(obj, cb) {
            Object.assign(store, obj);
            if (cb) cb();
          }
        }
      }
    };
  });

  await page.goto(`file://${mockPath}`);
  await page.addStyleTag({ path: stylePath });
  await page.addScriptTag({ path: utilsPath });
  await page.addScriptTag({ path: contentPath });
}

function getCardTexts(page) {
  return page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('[data-test="search-result"]'));
    return cards.map((el) =>
      el.innerText.replace(/\s+/g, ' ').trim()
    );
  });
}

test('sorts by earliest availability and places null last', async ({ page }) => {
  await loadExtensionScripts(page);

  await page.evaluate(() => {
    window.addMockResults([
      { name: 'Dr A', availability: '12 fevrier 2027' },
      { name: 'Dr B', availability: '10 janvier 2027' },
      { name: 'Dr C', availability: 'Aucune disponibilite en ligne' }
    ]);
  });

  await page.waitForSelector('#dl-sort-btn');
  await expect(page.locator('#dl-sort-btn')).toHaveAttribute('aria-pressed', 'false');
  await page.waitForFunction(() => {
    return document.querySelectorAll('[data-test="search-result"]').length === 3;
  });

  // Sorting is disabled by default; enable it via the button.
  await page.click('#dl-sort-btn');
  await expect(page.locator('#dl-sort-btn')).toHaveAttribute('aria-pressed', 'true');

  await page.waitForTimeout(400);
  const texts = await getCardTexts(page);
  expect(texts.length).toBe(3);
  expect(texts[0]).toContain('Dr B');
  expect(texts[1]).toContain('Dr A');
  expect(texts[2]).toContain('Dr C');
});

test('toggle off prevents re-sort on new results', async ({ page }) => {
  await loadExtensionScripts(page);

  await page.evaluate(() => {
    window.addMockResults([
      { name: 'Dr A', availability: '12 fevrier 2027' },
      { name: 'Dr B', availability: '10 janvier 2027' }
    ]);
  });

  await page.waitForSelector('#dl-sort-btn');
  await expect(page.locator('#dl-sort-btn')).toHaveAttribute('aria-pressed', 'false');
  await page.waitForFunction(() => {
    return document.querySelectorAll('[data-test="search-result"]').length === 2;
  });
  await page.waitForTimeout(400);
  let texts = await getCardTexts(page);
  expect(texts.length).toBe(2);
  // Default: no sorting until user enables it
  expect(texts[0]).toContain('Dr A');
  expect(texts[1]).toContain('Dr B');

  // Enable sorting
  await page.click('#dl-sort-btn');
  await expect(page.locator('#dl-sort-btn')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForFunction(() => {
    const cards = Array.from(document.querySelectorAll('[data-test="search-result"]'));
    if (cards.length < 2) return false;
    return cards[0].innerText.includes('Dr B') && cards[1].innerText.includes('Dr A');
  });

  // Disable sorting and ensure order is restored
  await page.click('#dl-sort-btn');
  await expect(page.locator('#dl-sort-btn')).toHaveAttribute('aria-pressed', 'false');
  await page.waitForFunction(() => {
    const cards = Array.from(document.querySelectorAll('[data-test="search-result"]'));
    if (cards.length < 2) return false;
    return cards[0].innerText.includes('Dr A') && cards[1].innerText.includes('Dr B');
  });

  await page.evaluate(() => {
    window.addMockResults([
      { name: 'Dr C', availability: '05 janvier 2027' }
    ]);
  });

  await page.waitForFunction(() => {
    return document.querySelectorAll('[data-test="search-result"]').length === 3;
  });
  await page.waitForTimeout(400);
  texts = await getCardTexts(page);
  expect(texts.length).toBe(3);
  expect(texts[texts.length - 1]).toContain('Dr C');
});

test('sort pill stays last in filter bar even when new pills are added after', async ({ page }) => {
  await loadExtensionScripts(page);

  // Mock creates the filter bar; the button should end up in it.
  await page.waitForSelector('#dl-sort-btn');
  await page.waitForFunction(() => {
    const filters = document.getElementById('filters');
    const btn = document.getElementById('dl-sort-btn');
    if (!filters || !btn) return false;
    return filters.contains(btn);
  });

  // Simulate SPA re-render adding new pills after our injection.
  await page.evaluate(() => {
    window.addMockFilterPill('Nouveau 1');
    window.addMockFilterPill('Nouveau 2');
  });

  // Our wrapper should still be the last child so it alone takes the right alignment.
  await page.waitForFunction(() => {
    const filters = document.getElementById('filters');
    if (!filters) return false;
    const wrapper = filters.querySelector('[data-dl-sort-inline-wrapper="true"]');
    if (!wrapper) return false;
    return wrapper === filters.lastElementChild;
  });

  // And it should be sticky to the right inside the scroll container.
  await page.waitForFunction(() => {
    const filters = document.getElementById('filters');
    if (!filters) return false;
    const wrapper = filters.querySelector('[data-dl-sort-inline-wrapper="true"]');
    if (!wrapper) return false;
    const cs = window.getComputedStyle(wrapper);
    return cs.position === 'sticky' && cs.right === '0px';
  });
});
