/**
 * Menu Guard Test (tests/test_menu_guard.js)
 *
 * Memastikan setiap halaman alat publik di pages/ (di luar viewer.html dan halaman pensiun)
 * wajib terdaftar di:
 * 1. Kartu Beranda (index.html tool-grid-card)
 * 2. Mega Menu (js/components/header.js MEGA_COLUMNS & TOOLS_DATA)
 * 3. Laci Menu HP (js/app.js mobile-nav-link / mega item)
 * 4. Palet Perintah (js/components/command-palette.js)
 * 5. Sitemap XML (sitemap.xml)
 * 6. Precache Service Worker (sw-manifest.json)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

function runMenuGuardAudit(rootDir = path.resolve(__dirname, '..')) {
  console.log('========================================================================');
  console.log('       STATIC GUARD: MENU & DISCOVERY CHANNELS INTEGRITY AUDIT          ');
  console.log('========================================================================\n');

  const pagesDir = path.join(rootDir, 'pages');
  const indexHtmlPath = path.join(rootDir, 'index.html');
  const headerJsPath = path.join(rootDir, 'js/components/header.js');
  const appJsPath = path.join(rootDir, 'js/app.js');
  const commandPaletteJsPath = path.join(rootDir, 'js/components/command-palette.js');
  const sitemapXmlPath = path.join(rootDir, 'sitemap.xml');
  const swManifestJsonPath = path.join(rootDir, 'sw-manifest.json');

  assert.ok(fs.existsSync(pagesDir), `pages dir not found at ${pagesDir}`);
  assert.ok(fs.existsSync(indexHtmlPath), `index.html not found at ${indexHtmlPath}`);
  assert.ok(fs.existsSync(headerJsPath), `header.js not found at ${headerJsPath}`);
  assert.ok(fs.existsSync(appJsPath), `app.js not found at ${appJsPath}`);
  assert.ok(fs.existsSync(commandPaletteJsPath), `command-palette.js not found at ${commandPaletteJsPath}`);
  assert.ok(fs.existsSync(sitemapXmlPath), `sitemap.xml not found at ${sitemapXmlPath}`);
  assert.ok(fs.existsSync(swManifestJsonPath), `sw-manifest.json not found at ${swManifestJsonPath}`);

  const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
  const headerJs = fs.readFileSync(headerJsPath, 'utf8');
  const appJs = fs.readFileSync(appJsPath, 'utf8');
  const commandPaletteJs = fs.readFileSync(commandPaletteJsPath, 'utf8');
  const sitemapXml = fs.readFileSync(sitemapXmlPath, 'utf8');
  const swManifestJson = JSON.parse(fs.readFileSync(swManifestJsonPath, 'utf8'));
  const swFiles = new Set((swManifestJson.files || []).map(f => {
    const raw = typeof f === 'string' ? f : f.url;
    return raw.replace(/^\.\//, '');
  }));

  // Ambil semua halaman alat publik di pages/
  const publicPages = fs.readdirSync(pagesDir).filter(file => {
    if (!file.endsWith('.html')) return false;
    if (file === 'viewer.html') return false; // Viewer memiliki tata letak & navigasi editor tersendiri
    const content = fs.readFileSync(path.join(pagesDir, file), 'utf8');
    // Lewati halaman pensiun yang memiliki tag noindex
    if (content.includes('content="noindex') || content.includes('content=\'noindex\'')) {
      return false;
    }
    return true;
  }).sort();

  console.log(`Memeriksa ${publicPages.length} halaman alat publik aktif...\n`);

  const errors = [];

  publicPages.forEach(file => {
    const pageRelPath = `pages/${file}`;

    // 1. Kartu Beranda (index.html)
    // Mencari tag link dengan href ke pages/file dan class tool-grid-card
    const homeCardRegex = new RegExp(`href=["'](?:pages\\/)?${file}["'][^>]*class=["'][^"']*tool-grid-card|class=["'][^"']*tool-grid-card[^"']*["'][^>]*href=["'](?:pages\\/)?${file}["']`, 'i');
    const inHomeCard = homeCardRegex.test(indexHtml);

    // 2. Mega Menu (js/components/header.js)
    // Alat harus ada di TOOLS_DATA dengan file: 'file' dan id-nya terdaftar di MEGA_COLUMNS
    const inHeaderTools = headerJs.includes(`file: '${file}'`) || headerJs.includes(`file: "${file}"`);
    let inMegaMenu = false;
    if (inHeaderTools) {
      // Ambil id tool dari TOOLS_DATA
      const matchId = headerJs.match(new RegExp(`id:\\s*['"]([^'"]+)['"][^}]*file:\\s*['"]${file}['"]`, 's'))
        || headerJs.match(new RegExp(`file:\\s*['"]${file}['"][^}]*id:\\s*['"]([^'"]+)['"]`, 's'));
      if (matchId) {
        const toolId = matchId[1];
        inMegaMenu = headerJs.includes(`'${toolId}'`) && headerJs.includes('MEGA_COLUMNS');
      }
    }

    // 3. Laci Menu HP (js/app.js)
    const inMobileDrawer = appJs.includes(file);

    // 4. Palet Perintah (js/components/command-palette.js)
    const inCommandPalette = commandPaletteJs.includes(`'${file}'`) || commandPaletteJs.includes(`"${file}"`);

    // 5. Sitemap XML (sitemap.xml)
    const inSitemap = sitemapXml.includes(pageRelPath);

    // 6. SW Precache (sw-manifest.json)
    const inSwPrecache = swFiles.has(pageRelPath);

    const missingChannels = [];
    if (!inHomeCard) missingChannels.push('Kartu Beranda (index.html)');
    if (!inHeaderTools || !inMegaMenu) missingChannels.push('Mega Menu (js/components/header.js)');
    if (!inMobileDrawer) missingChannels.push('Laci Menu HP (js/app.js)');
    if (!inCommandPalette) missingChannels.push('Palet Perintah (command-palette.js)');
    if (!inSitemap) missingChannels.push('Sitemap (sitemap.xml)');
    if (!inSwPrecache) missingChannels.push('SW Precache (sw-manifest.json)');

    if (missingChannels.length > 0) {
      errors.push({
        file,
        missing: missingChannels
      });
      console.log(`  ✗ [FAIL] ${file} HILANG dari: ${missingChannels.join(', ')}`);
    } else {
      console.log(`  ✓ [PASS] ${file} lengkap di semua 6 saluran navigasi`);
    }
  });

  console.log('\n------------------------------------------------------------------------');
  if (errors.length > 0) {
    console.error(`FAILED: ${errors.length} halaman alat tidak lengkap pada navigasi publik!`);
    errors.forEach(err => {
      console.error(`- ${err.file}: ${err.missing.join(', ')}`);
    });
    return false;
  }

  console.log(`PASSED: Seluruh ${publicPages.length} halaman alat publik terdaftar lengkap tanpa ada yang hilang.`);
  return true;
}

if (require.main === module) {
  const success = runMenuGuardAudit();
  if (!success) {
    process.exit(1);
  }
}

module.exports = { runMenuGuardAudit };
