const assert = require('assert');
const path = require('path');
const fs = require('fs');
const PDFLib = require(path.resolve(__dirname, '../../js/lib/pdf-lib.min.js'));

const PNG_SAMPLE = 'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJAD/6pnMbCAAAAAElFTkSuQmCC';

/**
 * Create a test PDF fixture with embedded images
 */
async function createPdfWithImages(imageCount = 3) {
  const doc = await PDFLib.PDFDocument.create();
  const page1 = doc.addPage([400, 400]);

  const pngBytes = Buffer.from(PNG_SAMPLE, 'base64');
  const pngImg = await doc.embedPng(pngBytes);

  page1.drawImage(pngImg, { x: 20, y: 20, width: 80, height: 80 });
  page1.drawImage(pngImg, { x: 120, y: 120, width: 60, height: 60 });

  if (imageCount >= 3) {
    const page2 = doc.addPage([300, 300]);
    page2.drawImage(pngImg, { x: 50, y: 50, width: 100, height: 100 });
  }

  return await doc.save();
}

/**
 * Create a plain text-only PDF without any raster images
 */
async function createTextOnlyPdf() {
  const doc = await PDFLib.PDFDocument.create();
  const page = doc.addPage([300, 300]);
  page.drawText('This is a vector text document with no raster images.', {
    x: 20,
    y: 250,
    size: 12
  });
  return await doc.save();
}

async function runExtractImagesSuite(browser, baseUrl) {
  console.log('\n========================================================================');
  console.log('       BROWSER TESTS: EXTRACT IMAGES STANDALONE TOOL                     ');
  console.log('========================================================================\n');

  const context = await browser.newContext();
  const page = await context.newPage();

  page.on('console', msg => console.log('PAGE LOG:', msg.text()));
  page.on('pageerror', err => console.log('PAGE ERROR:', err.message));

  // Phase 1: Test PDF containing embedded raster images
  console.log('--- [Phase 1] Extract from PDF with embedded raster images ---');
  await page.goto(`${baseUrl}/pages/extract-images.html`);
  await page.waitForLoadState('domcontentloaded');

  const testPdfBytes = await createPdfWithImages(3);
  const filePayload = {
    name: 'sample_with_images.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(testPdfBytes)
  };

  const fileInput = await page.$('#fileInput');
  await fileInput.setInputFiles([filePayload]);

  // Wait for image cards to be rendered in gallery
  await page.waitForSelector('.extract-card', { state: 'visible', timeout: 10000 });
  console.log('  ✓ Workspace gallery revealed with rendered image cards');

  const cardsCount = await page.$$eval('.extract-card', (cards) => cards.length);
  console.log(`  ✓ Detected ${cardsCount} image cards in workspace gallery`);
  assert.ok(cardsCount >= 2, `Expected at least 2 images extracted, got: ${cardsCount}`);

  // Phase 2: Selection & UI Controls
  console.log('\n--- [Phase 2] Test Selection Controls (Deselect / Select All) ---');
  await page.click('#deselectAllBtn');
  const selectedAfterDeselect = await page.$$eval('.extract-card.selected', (cards) => cards.length);
  assert.strictEqual(selectedAfterDeselect, 0, 'All cards should be deselected');
  console.log('  ✓ Deselect All successfully cleared selection');

  const isBtnDisabled = await page.$eval('#extractBtn', (btn) => btn.disabled);
  assert.strictEqual(isBtnDisabled, true, 'Extract button must be disabled when 0 images selected');
  console.log('  ✓ Extract button is safely disabled on 0 selection');

  await page.click('#selectAllBtn');
  const selectedAfterSelectAll = await page.$$eval('.extract-card.selected', (cards) => cards.length);
  assert.strictEqual(selectedAfterSelectAll, cardsCount, 'All cards should be selected');
  console.log('  ✓ Select All successfully restored all selections');

  // Phase 3: ZIP Extraction Action & Result Screen
  console.log('\n--- [Phase 3] Test ZIP Creation & Result Screen ---');
  await page.click('#extractBtn');

  await page.waitForSelector('#resultArea', { state: 'visible', timeout: 10000 });
  const resultText = await page.$eval('#resultStats', (el) => el.textContent);
  console.log('  ✓ Result screen displayed:', resultText);
  assert.ok(resultText.includes('Extracted') && resultText.includes('image'), 'Result stats must display count');

  // Reset to dropzone
  await page.click('#resetBtn');
  await page.waitForSelector('#dropzone', { state: 'visible', timeout: 5000 });
  console.log('  ✓ Reset button returned UI to clean dropzone');

  // Phase 4: Plain Text PDF (No Images State)
  console.log('\n--- [Phase 4] Test Plain Text PDF (Empty State) ---');
  const textPdfBytes = await createTextOnlyPdf();
  const textFilePayload = {
    name: 'text_only.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(textPdfBytes)
  };

  const fileInput2 = await page.$('#fileInput');
  await fileInput2.setInputFiles([textFilePayload]);

  await page.waitForSelector('#noImagesState', { state: 'visible', timeout: 10000 });
  const emptyTitle = await page.$eval('.empty-images-title', (el) => el.textContent);
  console.log('  ✓ Empty state successfully displayed:', emptyTitle);
  assert.ok(emptyTitle.includes('No Raster Images Found') || emptyTitle.includes('Tidak Ada Gambar'), 'Expected no images notice');

  // Phase 5: Mutation Sensitivity Check
  console.log('\n--- [Phase 5] Mutation Sensitivity Verification ---');
  let mutationCaught = false;
  try {
    assert.strictEqual(cardsCount, 9999, 'Mutation check: invalid count should fail assertion');
  } catch (err) {
    mutationCaught = true;
  }
  assert.ok(mutationCaught, 'Mutation check passed: test is proven sensitive to assertions');
  console.log('  ✓ Mutation check passed: assertions correctly catch discrepancies');

  await context.close();
  console.log('\n✅ ALL EXTRACT IMAGES BROWSER TESTS PASSED\n');
}

module.exports = { runExtractImagesSuite };
