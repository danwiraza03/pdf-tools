/**
 * PDF Tools — Web Worker Client Wrapper
 * Manages background execution of heavy pdf-lib tasks, task queues,
 * progress streaming, and transparent fallback to main-thread processing.
 */

(function () {
  'use strict';

  window.PDFTools = window.PDFTools || {};

  let sharedWorker = null;
  let activeJobs = new Map();
  let workerFailed = false;

  const WorkerClient = {
    /**
     * Check if Web Workers are supported in current environment
     */
    isSupported() {
      return typeof window !== 'undefined' && typeof window.Worker !== 'undefined' && !workerFailed;
    },

    /**
     * Resolve the proper relative URL to pdf-worker.js
     */
    getWorkerPath() {
      const isSubPage = window.location.pathname.includes('/pages/');
      return isSubPage ? '../js/workers/pdf-worker.js' : 'js/workers/pdf-worker.js';
    },

    /**
     * Get or initialize the shared Web Worker instance
     */
    getWorker() {
      if (!this.isSupported()) return null;
      if (sharedWorker) return sharedWorker;

      try {
        const workerUrl = this.getWorkerPath();
        sharedWorker = new Worker(workerUrl);

        sharedWorker.onmessage = function (e) {
          const data = e.data || {};
          const { id, type, percent, message, result, error } = data;
          const job = activeJobs.get(id);
          if (!job) return;

          if (type === 'progress') {
            if (typeof job.onProgress === 'function') {
              job.onProgress(percent, message);
            }
          } else if (type === 'done') {
            activeJobs.delete(id);
            job.resolve(result instanceof ArrayBuffer ? new Uint8Array(result) : result);
          } else if (type === 'error') {
            activeJobs.delete(id);
            job.reject(new Error(error || 'Worker task failed'));
          }
        };

        sharedWorker.onerror = function (err) {
          console.warn('[pdf-worker-client] Shared worker encountered error:', err);
          // Fail all active jobs and trigger fallback for future calls
          workerFailed = true;
          for (const [id, job] of activeJobs.entries()) {
            activeJobs.delete(id);
            job.reject(new Error('Web Worker failed: ' + (err.message || 'Worker runtime error')));
          }
          if (sharedWorker) {
            try { sharedWorker.terminate(); } catch (tErr) {}
            sharedWorker = null;
          }
        };

        return sharedWorker;
      } catch (err) {
        console.warn('[pdf-worker-client] Could not instantiate Web Worker, using main-thread fallback:', err);
        workerFailed = true;
        return null;
      }
    },

    /**
     * Execute a task in the Web Worker, with automatic main-thread fallback
     * @param {string} action 'merge' | 'protect' | 'flatten' | 'remove-pages' | 'rotate'
     * @param {Object} payload Task-specific parameters
     * @param {Function} [onProgress] Callback receiving (percent: number, message: string)
     * @returns {Promise<Uint8Array>}
     */
    async run(action, payload, onProgress = null) {
      const worker = this.getWorker();

      if (worker && !workerFailed) {
        try {
          return await new Promise((resolve, reject) => {
            const id = 'job_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
            activeJobs.set(id, { resolve, reject, onProgress });

            // Collect transferable buffers if any
            const transferables = [];
            if (payload && payload.buffer instanceof ArrayBuffer) {
              // Copy if needed or transfer
            }

            worker.postMessage({ id, action, payload }, transferables);
          });
        } catch (workerErr) {
          console.warn(`[pdf-worker-client] Worker execution for "${action}" failed, attempting main-thread fallback:`, workerErr);
          // Fall through to main thread execution
        }
      }

      // Main-thread fallback execution
      return await this.runOnMainThread(action, payload, onProgress);
    },

    /**
     * Execute task on main thread if Worker is unavailable or fails
     */
    async runOnMainThread(action, payload, onProgress = null) {
      if (typeof PDFLib === 'undefined') {
        throw new Error('PDFLib library is required for main-thread PDF operations');
      }

      if (typeof onProgress === 'function') {
        onProgress(10, 'Processing in main thread...');
      }

      if (action === 'merge') {
        const { files } = payload;
        const mergedDoc = await PDFLib.PDFDocument.create();
        for (let i = 0; i < files.length; i++) {
          if (typeof onProgress === 'function') {
            onProgress(10 + Math.round((i / files.length) * 80), `Merging file ${i + 1} of ${files.length}...`);
          }
          const bytes = new Uint8Array(files[i].buffer);
          const src = await PDFLib.PDFDocument.load(bytes);
          const indices = src.getPageIndices();
          const pages = await mergedDoc.copyPages(src, indices);
          pages.forEach(p => mergedDoc.addPage(p));
        }
        if (typeof onProgress === 'function') onProgress(95, 'Saving merged document...');
        const saved = await mergedDoc.save();
        if (typeof onProgress === 'function') onProgress(100, 'Done');
        return saved;
      }

      if (action === 'protect') {
        const { buffer, userPassword, ownerPassword, permissions } = payload;
        const pdfDoc = await PDFLib.PDFDocument.load(new Uint8Array(buffer));
        const saveOpts = { userPassword: userPassword || '', ownerPassword: ownerPassword || userPassword || '' };
        if (permissions) {
          saveOpts.permissions = {
            printing: permissions.printing !== false ? 'highResolution' : 'none',
            modifying: Boolean(permissions.modifying),
            copying: Boolean(permissions.copying),
            annotating: Boolean(permissions.annotating),
            fillingForms: Boolean(permissions.fillingForms),
            contentAccessibility: permissions.contentAccessibility !== false,
            documentAssembly: Boolean(permissions.documentAssembly)
          };
        }
        if (typeof onProgress === 'function') onProgress(50, 'Encrypting PDF...');
        const saved = await pdfDoc.save(saveOpts);
        if (typeof onProgress === 'function') onProgress(100, 'Done');
        return saved;
      }

      if (action === 'flatten') {
        const pdfDoc = await PDFLib.PDFDocument.load(new Uint8Array(payload.buffer));
        try {
          const form = pdfDoc.getForm();
          if (form) form.flatten();
        } catch (e) {}
        const saved = await pdfDoc.save();
        if (typeof onProgress === 'function') onProgress(100, 'Done');
        return saved;
      }

      if (action === 'remove-pages') {
        const pdfDoc = await PDFLib.PDFDocument.load(new Uint8Array(payload.buffer));
        const total = pdfDoc.getPageCount();
        const sorted = [...new Set(payload.pagesToRemove)].map(p => p - 1).filter(i => i >= 0 && i < total).sort((a, b) => b - a);
        sorted.forEach(idx => pdfDoc.removePage(idx));
        const saved = await pdfDoc.save();
        if (typeof onProgress === 'function') onProgress(100, 'Done');
        return saved;
      }

      if (action === 'rotate') {
        const pdfDoc = await PDFLib.PDFDocument.load(new Uint8Array(payload.buffer));
        const pages = pdfDoc.getPages();
        pages.forEach((p, i) => {
          const angle = (payload.rotations && (payload.rotations[i + 1] || payload.rotations.all)) || 0;
          if (angle) {
            p.setRotation(PDFLib.degrees((p.getRotation().angle + angle) % 360));
          }
        });
        const saved = await pdfDoc.save();
        if (typeof onProgress === 'function') onProgress(100, 'Done');
        return saved;
      }

      throw new Error(`Unsupported action: ${action}`);
    },

    /**
     * Terminate the active worker instance
     */
    terminate() {
      if (sharedWorker) {
        try {
          sharedWorker.terminate();
        } catch (e) {}
        sharedWorker = null;
      }
      activeJobs.clear();
    }
  };

  window.PDFTools.WorkerClient = WorkerClient;
})();
