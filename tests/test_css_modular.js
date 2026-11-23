/**
 * Automated Verification for CSS Modularization
 * Verifies that all expected CSS modules exist, rollup files reference them correctly,
 * and there are no broken modules or empty files.
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');

console.log('========================================================================');
console.log('            AUTOMATED TEST SUITE: CSS MODULARIZATION                   ');
console.log('========================================================================\n');

let totalChecks = 0;
let passedChecks = 0;
let failedChecks = 0;

function assert(condition, message) {
  totalChecks++;
  if (condition) {
    passedChecks++;
    console.log(`✅ [PASS] ${message}`);
  } else {
    failedChecks++;
    console.error(`❌ [FAIL] ${message}`);
  }
}

// 1. Verify existence of all modular files
const expectedModules = [
  'css/tokens.css',
  'css/base.css',
  'css/header.css',
  'css/dropzone.css',
  'css/card.css',
  'css/modal.css',
  'css/footer.css',
  'css/responsive.css',
  'css/tool-layout.css',
  'css/thumbnail.css',
  'css/style.css',
  'css/tool.css',
  'css/home.css'
];

expectedModules.forEach(relPath => {
  const fullPath = path.join(ROOT_DIR, relPath);
  const exists = fs.existsSync(fullPath);
  assert(exists, `Module ${relPath} exists on disk`);
  if (exists) {
    const stats = fs.statSync(fullPath);
    assert(stats.size > 20, `Module ${relPath} is non-empty (${stats.size} bytes)`);
  }
});

// 2. Verify rollup bundle style.css contains all modules
const styleCss = fs.readFileSync(path.join(ROOT_DIR, 'css/style.css'), 'utf8');
const styleModules = [
  'tokens.css',
  'base.css',
  'header.css',
  'dropzone.css',
  'card.css',
  'modal.css',
  'footer.css',
  'responsive.css'
];
styleModules.forEach(mod => {
  assert(
    styleCss.includes(`[Module: ${mod}]`),
    `style.css contains bundled module: ${mod}`
  );
});

// 3. Verify rollup bundle tool.css contains all modules
const toolCss = fs.readFileSync(path.join(ROOT_DIR, 'css/tool.css'), 'utf8');
const toolModules = [
  'tool-layout.css',
  'thumbnail.css'
];
toolModules.forEach(mod => {
  assert(
    toolCss.includes(`[Module: ${mod}]`),
    `tool.css contains bundled module: ${mod}`
  );
});

console.log('\n========================================================================');
console.log(`RESULTS: ${passedChecks} passed, ${failedChecks} failed across ${totalChecks} test assertions`);
console.log('========================================================================');

if (failedChecks > 0) {
  process.exit(1);
}
