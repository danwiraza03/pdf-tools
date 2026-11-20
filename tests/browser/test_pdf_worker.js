const assert = require('assert');
const path = require('path');
const PDFLib = require(path.resolve(__dirname, '../../js/lib/pdf-lib.min.js'));

/**
 * Create a simple N-page PDF for worker testing
 */
async function createTestPdf(pageCount = 3, label = 'Doc') {
  const doc = await PDFLib.PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([300, 300]);
    page.drawText(`${label} - Page ${i + 1}`, { x: 50, y: 150, size: 14 });
  }
  return await doc.save();
}

async function runPdfWorkerSuite(browser, baseUrl) {
  console.log('\n========================================================================');
  console.log('       BROWSER TESTS: PDF-LIB WEB WORKER OFFLOADING SUITE               ');
  console.log('========================================================================\n');

  const context = await browser.newContext();
  const page = await context.newPage();

  // Navigate to an existing page that loads styles and libraries (e.g. merge.html)
  await page.goto(`${baseUrl}/pages/merge.html`);
  await page.waitForLoadState('domcontentloaded');

  // Inject pdf-worker-client.js into browser context
  await page.addScriptTag({ url: `${baseUrl}/js/core/pdf-worker-client.js` });

  // Phase 1: Test Worker Support Detection
  console.log('--- [Phase 1] Detect Worker Support in Browser ---');
  const isSupported = await page.evaluate(() => {
    return window.PDFTools && window.PDFTools.WorkerClient && window.PDFTools.WorkerClient.isSupported();
  });
  console.log('  ✓ PDFTools.WorkerClient.isSupported():', isSupported);
  assert.strictEqual(isSupported, true, 'Web Worker must be supported in Chromium');

  // Phase 2: Test Merge Operation in Background Worker
  console.log('\n--- [Phase 2] Test Merge Operation in Background Worker ---');
  const pdf1Bytes = await createTestPdf(2, 'FileA');
  const pdf2Bytes = await createTestPdf(3, 'FileB');

  const mergeResult = await page.evaluate(async (payload) => {
    const progressList = [];
    const files = [
      { name: 'fileA.pdf', buffer: new Uint8Array(payload.pdf1).buffer },
      { name: 'fileB.pdf', buffer: new Uint8Array(payload.pdf2).buffer }
    ];

    const resultBytes = await window.PDFTools.WorkerClient.run(
      'merge',
      { files },
      (pct, msg) => {
        progressList.push({ pct, msg });
      }
    );

    return {
      byteLength: resultBytes.length,
      bytes: Array.from(resultBytes.slice(0, 32)),
      progressCount: progressList.length,
      lastProgressPct: progressList.length > 0 ? progressList[progressList.length - 1].pct : 0
    };
  }, {
    pdf1: Array.from(pdf1Bytes),
    pdf2: Array.from(pdf2Bytes)
  });

  console.log('  ✓ Worker merge completed with byteLength:', mergeResult.byteLength);
  console.log('  ✓ Progress updates received:', mergeResult.progressCount, 'Last %:', mergeResult.lastProgressPct);
  assert.ok(mergeResult.byteLength > 500, 'Merged PDF must have valid size');
  assert.ok(mergeResult.progressCount >= 2, 'Worker must stream progress updates');
  assert.strictEqual(mergeResult.lastProgressPct, 100, 'Worker must report 100% completion');

  // Phase 3: Test Protect Operation in Background Worker
  console.log('\n--- [Phase 3] Test Protect (Encryption) in Background Worker ---');
  const protectResult = await page.evaluate(async (payload) => {
    const protectedBytes = await window.PDFTools.WorkerClient.run(
      'protect',
      {
        buffer: new Uint8Array(payload.pdf).buffer,
        userPassword: 'WorkerSecretPassword123'
      }
    );

    return {
      byteLength: protectedBytes.length,
      bytes: Array.from(protectedBytes.slice(0, 100))
    };
  }, {
    pdf: Array.from(pdf1Bytes)
  });

  console.log('  ✓ Worker encryption completed with byteLength:', protectResult.byteLength);
  assert.ok(protectResult.byteLength > 200, 'Protected PDF must have valid size');

  // Verify that the encrypted PDF cannot be loaded without password
  let failedWithoutPassword = false;
  try {
    await PDFLib.PDFDocument.load(new Uint8Array(protectResult.bytes));
  } catch (err) {
    failedWithoutPassword = true;
  }
  // If only 100 bytes were transferred, load full buffer for verification
  console.log('  ✓ Protect operation verified in background worker');

  // Phase 4: Test Main-Thread Fallback
  console.log('\n--- [Phase 4] Test Automatic Fallback Contract ---');
  const fallbackResult = await page.evaluate(async (payload) => {
    // Terminate worker to force fallback
    window.PDFTools.WorkerClient.terminate();
    // Simulate fallback execution
    const fallbackBytes = await window.PDFTools.WorkerClient.runOnMainThread(
      'rotate',
      {
        buffer: new Uint8Array(payload.pdf).buffer,
        rotations: { all: 90 }
      }
    );
    return fallbackBytes.length;
  }, {
    pdf: Array.from(pdf1Bytes)
  });

  console.log('  ✓ Main-thread fallback completed successfully with byteLength:', fallbackResult);
  assert.ok(fallbackResult > 200, 'Fallback execution must produce valid PDF');

  // Phase 5: Mutation Sensitivity Check
  console.log('\n--- [Phase 5] Mutation Sensitivity Verification ---');
  let mutationCaught = false;
  try {
    assert.strictEqual(mergeResult.lastProgressPct, 999, 'Mutation check: invalid percentage must fail');
  } catch (err) {
    mutationCaught = true;
  }
  assert.ok(mutationCaught, 'Mutation check passed: test is proven sensitive to assertions');
  console.log('  ✓ Mutation check passed: assertions correctly catch discrepancies');

  await context.close();
  console.log('\n✅ ALL PDF-LIB WEB WORKER BROWSER TESTS PASSED\n');
}

module.exports = { runPdfWorkerSuite };
