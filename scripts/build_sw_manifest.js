/**
 * Build Script: Generate Service Worker Manifest & Update sw.js
 * Computes SHA-256 hashes for all App Shell files (< 5 MB) and generates:
 * - sw-manifest.json (audit trail & version manifest)
 * - sw.js (production service worker with embedded version and precache list)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(ROOT_DIR, 'sw-manifest.json');
const SW_PATH = path.join(ROOT_DIR, 'sw.js');

function hashFile(fullPath) {
  const content = fs.readFileSync(fullPath);
  return crypto.createHash('sha256').update(content).digest('hex');
}

function getAppShellFileList() {
  const files = [
    'index.html',
    'manifest.json',
    'icon.svg',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'css/style.css',
    'css/home.css',
    'css/tool.css',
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
    'js/app.js',
    'js/components/header.js',
    'js/components/modal.js',
    'js/components/toast.js',
    'js/components/dropzone.js',
    'js/components/page-drop.js',
    'js/utils/i18n.js',
    'js/utils/file-utils.js',
    'js/utils/download.js',
    'js/lib/pdf-lib.min.js',
    'js/lib/pdf.min.js',
    'js/lib/pdf.worker.min.js',
    'js/lib/jszip.min.js',
    'js/lib/Sortable.min.js',
    'js/lib/FileSaver.min.js',
    'js/editor/pdf-coordinate-engine.js',
    'js/editor/redaction-engine.js'
  ];

  // Standalone pages (strictly excluding viewer.html and noindex pages to keep precache < 5 MB)
  const pagesDir = path.join(ROOT_DIR, 'pages');
  fs.readdirSync(pagesDir).forEach(f => {
    if (f.endsWith('.html') && f !== 'viewer.html') {
      const pageHtml = fs.readFileSync(path.join(pagesDir, f), 'utf8');
      if (!pageHtml.includes('content="noindex')) {
        files.push(`pages/${f}`);
      }
    }
  });

  // Core JS modules (excluding pdf-ocr.js and pdf-studio.js)
  const coreDir = path.join(ROOT_DIR, 'js/core');
  fs.readdirSync(coreDir).forEach(f => {
    if (f.endsWith('.js') && f !== 'pdf-ocr.js' && f !== 'pdf-studio.js') {
      files.push(`js/core/${f}`);
    }
  });

  // Extracted standalone page scripts (js/pages/*.js)
  const pagesJsDir = path.join(ROOT_DIR, 'js/pages');
  if (fs.existsSync(pagesJsDir)) {
    fs.readdirSync(pagesJsDir).forEach(f => {
      if (f.endsWith('.js')) {
        files.push(`js/pages/${f}`);
      }
    });
  }

  // Fonts (Inter Latin subsets for weights 400, 500, 600, 700, 800)
  ['400', '500', '600', '700', '800'].forEach(w => {
    files.push(`fonts/inter-latin-${w}-normal.woff2`);
  });

  return files.sort();
}

function getVendorFileList() {
  const vendorDir = path.join(ROOT_DIR, 'js/lib');
  const results = [];
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    const list = fs.readdirSync(dir);
    for (const item of list) {
      const full = path.join(dir, item);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        walk(full);
      } else {
        const rel = path.relative(ROOT_DIR, full).replace(/\\/g, '/');
        results.push(rel);
      }
    }
  }
  walk(vendorDir);
  return results.sort();
}

function buildManifest() {
  const files = getAppShellFileList();
  const fileEntries = [];
  let totalBytes = 0;
  const hashCollector = crypto.createHash('sha256');

  for (const rel of files) {
    const fullPath = path.join(ROOT_DIR, rel);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`File required for app shell not found: ${rel}`);
    }
    const stat = fs.statSync(fullPath);
    const hash = hashFile(fullPath);
    totalBytes += stat.size;
    hashCollector.update(`${rel}:${hash};`);

    fileEntries.push({
      url: `./${rel}`,
      size: stat.size,
      hash: hash.slice(0, 12)
    });
  }

  const compositeHash = hashCollector.digest('hex');
  const cacheVersion = `pdf-tools-v${compositeHash.slice(0, 10)}`;

  // Compute vendor-only hash (js/lib/**)
  const vendorFiles = getVendorFileList();
  const vendorHashCollector = crypto.createHash('sha256');
  for (const rel of vendorFiles) {
    const fullPath = path.join(ROOT_DIR, rel);
    const hash = hashFile(fullPath);
    vendorHashCollector.update(`${rel}:${hash};`);
  }
  const vendorHash = vendorHashCollector.digest('hex');
  const vendorVersion = `pdf-tools-vendor-v${vendorHash.slice(0, 10)}`;

  const manifest = {
    version: cacheVersion,
    vendorVersion: vendorVersion,
    compositeHash,
    vendorHash,
    builtAt: new Date().toISOString(),
    totalFiles: fileEntries.length,
    totalBytes,
    totalMB: (totalBytes / (1024 * 1024)).toFixed(2),
    files: fileEntries
  };

  return manifest;
}

function generateServiceWorkerCode(manifest) {
  const precacheUrlsJson = JSON.stringify(manifest.files.map(f => f.url), null, 2);

  return `/**
 * PDF Tools — Production Offline Service Worker
 * Generated by scripts/build_sw_manifest.js
 * 100% Client-Side Offline Support & Privacy-Preserving Cache
 *
 * CACHE VERSION: ${manifest.version}
 * VENDOR VERSION: ${manifest.vendorVersion}
 * TOTAL APP SHELL SIZE: ${manifest.totalMB} MB (${manifest.totalFiles} files)
 */

'use strict';

const CACHE_VERSION = '${manifest.version}';
const VENDOR_VERSION = '${manifest.vendorVersion}';
const APP_SHELL_CACHE = CACHE_VERSION + '-shell';
const RUNTIME_CACHE = CACHE_VERSION + '-runtime';
const VENDOR_CACHE = VENDOR_VERSION;

// Relative App Shell URLs to precache during install
const PRECACHE_URLS = ${precacheUrlsJson};

// Helper: resolve relative URL to absolute URL within current scope
function resolveUrl(relativeUrl) {
  return new URL(relativeUrl, self.registration.scope).toString();
}

// 1. INSTALL LIFECYCLE
self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(APP_SHELL_CACHE).then(async (appCache) => {
        console.log('[SW] Precaching App Shell...');
        const appUrls = PRECACHE_URLS.filter((u) => !u.includes('/js/lib/')).map(resolveUrl);
        await Promise.all(appUrls.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'no-cache' });
            if (res && res.status === 200) await appCache.put(url, res);
          } catch (err) {
            console.warn('[SW] App precache item failed:', url, err.message);
          }
        }));
      }),
      caches.open(VENDOR_CACHE).then(async (vendorCache) => {
        console.log('[SW] Precaching Vendor Libraries...');
        const vendorUrls = PRECACHE_URLS.filter((u) => u.includes('/js/lib/')).map(resolveUrl);
        await Promise.all(vendorUrls.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'no-cache' });
            if (res && res.status === 200) await vendorCache.put(url, res);
          } catch (err) {
            console.warn('[SW] Vendor precache item failed:', url, err.message);
          }
        }));
      })
    ]).then(() => {
      console.log('[SW] Precache completed successfully.');
    })
  );
});

// 2. ACTIVATE LIFECYCLE
self.addEventListener('activate', (event) => {
  const allowedCaches = new Set([APP_SHELL_CACHE, RUNTIME_CACHE, VENDOR_CACHE]);
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (!allowedCaches.has(name) && name.startsWith('pdf-tools-')) {
            console.log('[SW] Deleting stale cache:', name);
            return caches.delete(name);
          }
          return Promise.resolve();
        })
      );
    }).then(() => {
      console.log('[SW] Claiming clients for version:', CACHE_VERSION);
      return self.clients.claim();
    })
  );
});

// Helper for Network-first timeout (5 seconds before cache fallback)
function fetchWithTimeout(request, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Network timeout'));
    }, timeoutMs);
    fetch(request).then(
      (res) => {
        clearTimeout(timer);
        resolve(res);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// 3. FETCH STRATEGY
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // PRIVACY & SECURITY GUARD:
  // - Only handle GET requests
  // - Only handle same-origin requests under our scope
  // - NEVER cache blob:, data:, or non-http(s) schemes
  // - NEVER cache user upload payloads or external tracking
  if (request.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;
  if (!url.protocol.startsWith('http')) return;
  if (!url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;

  const isVendor = url.pathname.includes('/js/lib/');

  // A. VENDOR ASSETS (js/lib/**): Cache-First with Network fallback into VENDOR_CACHE
  if (isVendor) {
    event.respondWith(
      caches.open(VENDOR_CACHE).then(async (vendorCache) => {
        const cached = await vendorCache.match(request);
        if (cached) return cached;

        const anyCached = await caches.match(request);
        if (anyCached) return anyCached;

        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.status === 200) {
            vendorCache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch (err) {
          const fallback = await caches.match(request);
          if (fallback) return fallback;
          throw err;
        }
      })
    );
    return;
  }

  // B. APP ASSETS (HTML, JS, CSS, Fonts, Icons): Network-First (5s timeout) with Cache fallback
  event.respondWith(
    fetchWithTimeout(request, 5000)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(APP_SHELL_CACHE).then((cache) => {
            cache.put(request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        const cachedResponse = await caches.match(request);
        if (cachedResponse) return cachedResponse;

        if (request.mode === 'navigate') {
          return caches.match(resolveUrl('./index.html'));
        }

        return new Response('Network error and asset not found in cache', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain' }
        });
      })
  );
});

// 4. MESSAGE LISTENER (Skip Waiting on User Reload)
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    console.log('[SW] Skip waiting triggered by user reload action.');
    self.skipWaiting();
  }
});
`;
}

function writeOutputs() {
  const manifest = buildManifest();

  // 1. Write sw-manifest.json
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`✓ Wrote sw-manifest.json: ${manifest.version} (${manifest.totalFiles} files, ${manifest.totalMB} MB)`);

  // 2. Write sw.js
  const swCode = generateServiceWorkerCode(manifest);
  fs.writeFileSync(SW_PATH, swCode, 'utf8');
  console.log(`✓ Generated production sw.js with cache version ${manifest.version}`);

  return manifest;
}

if (require.main === module) {
  try {
    writeOutputs();
  } catch (err) {
    console.error('Fatal error building Service Worker manifest:', err);
    process.exit(1);
  }
}

module.exports = {
  getAppShellFileList,
  buildManifest,
  writeOutputs
};

