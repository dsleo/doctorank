const path = require('path');
const { test, expect } = require('@playwright/test');

const mockPath = path.resolve(__dirname, 'doctolib-mock.html');
const contentPath = path.resolve(__dirname, '..', '..', 'content.js');
const utilsPath = path.resolve(__dirname, '..', '..', 'utils', 'dateParsing.js');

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
  await page.waitForFunction(() => {
    return document.querySelectorAll('[data-test="search-result"]').length === 3;
  });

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
  await page.waitForFunction(() => {
    return document.querySelectorAll('[data-test="search-result"]').length === 2;
  });
  await page.waitForTimeout(400);
  let texts = await getCardTexts(page);
  expect(texts.length).toBe(2);
  expect(texts[0]).toContain('Dr B');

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
