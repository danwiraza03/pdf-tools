/**
 * CSS Rollup / Bundler Script
 * Bundles modular CSS components into production rollup files (style.css and tool.css)
 * to maintain 0 extra HTTP requests and preserve page weight performance budgets.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');

const STYLE_MODULES = [
  'tokens.css',
  'base.css',
  'header.css',
  'dropzone.css',
  'card.css',
  'modal.css',
  'footer.css',
  'responsive.css'
];

const TOOL_MODULES = [
  'tool-layout.css',
  'thumbnail.css'
];

function bundleCss(modules, outputFile, title) {
  const chunks = [
    `/* ==========================================================================\n` +
    `   Offline PDF Tools — ${title}\n` +
    `   Generated from modular sources: ${modules.join(', ')}\n` +
    `   ========================================================================== */\n`
  ];

  for (const mod of modules) {
    const modPath = path.join(ROOT_DIR, 'css', mod);
    if (!fs.existsSync(modPath)) {
      throw new Error(`Missing CSS module: ${modPath}`);
    }
    const content = fs.readFileSync(modPath, 'utf8');
    chunks.push(`\n/* --- [Module: ${mod}] --- */\n` + content.trim() + '\n');
  }

  const result = chunks.join('\n');
  const outPath = path.join(ROOT_DIR, 'css', outputFile);
  fs.writeFileSync(outPath, result, 'utf8');
  console.log(`✓ Bundled ${outputFile} from ${modules.length} modules (${result.length} bytes)`);
}

function run() {
  console.log('Building CSS rollups...');
  bundleCss(STYLE_MODULES, 'style.css', 'Global Production Rollup');
  bundleCss(TOOL_MODULES, 'tool.css', 'Tool Production Rollup');
}

if (require.main === module) {
  run();
}

module.exports = { run, STYLE_MODULES, TOOL_MODULES };
