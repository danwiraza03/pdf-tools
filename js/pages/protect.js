/**
 * PDF Tools — Protect & Unlock PDF Standalone Page Controller
 * Extracted from pages/protect.html
 */

(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    let currentMode = 'protect'; // 'protect' | 'unlock'
    let currentFile = null;
    let queuedFiles = [];
    let isBatchMode = false;
    let lastProcessedBytes = null;
    let currentPdfjsDoc = null;
    let currentPreviewPage = 1;
    let totalPages = 1;
    let activeRenderTask = null;

    const tabProtect = document.getElementById('tabProtect');
    const tabUnlock = document.getElementById('tabUnlock');
    const dropzoneTitle = document.getElementById('dropzoneTitle');
    const uploadState = document.getElementById('uploadState');
    const workspaceState = document.getElementById('workspaceState');
    const fileNameLabel = document.getElementById('fileNameLabel');
    const fileSizeLabel = document.getElementById('fileSizeLabel');

    const protectPreviewCanvas = document.getElementById('protectPreviewCanvas');
    const previewSkeleton = document.getElementById('previewSkeleton');
    const lockedPreviewPlaceholder = document.getElementById('lockedPreviewPlaceholder');
    const previewPageBadge = document.getElementById('previewPageBadge');
    const previewNav = document.getElementById('previewNav');
    const prevPreviewBtn = document.getElementById('prevPreviewBtn');
    const nextPreviewBtn = document.getElementById('nextPreviewBtn');
    const previewPageIndicator = document.getElementById('previewPageIndicator');

    const protectControls = document.getElementById('protectControls');
    const unlockControls = document.getElementById('unlockControls');
    const protectUserPassword = document.getElementById('protectUserPassword');
    const protectConfirmPassword = document.getElementById('protectConfirmPassword');
    const unlockPasswordInput = document.getElementById('unlockPasswordInput');

    const permPrinting = document.getElementById('permPrinting');
    const permCopying = document.getElementById('permCopying');
    const permModifying = document.getElementById('permModifying');
    const permAnnotating = document.getElementById('permAnnotating');

    const btnApplyProtect = document.getElementById('btnApplyProtect');
    const btnApplyUnlock = document.getElementById('btnApplyUnlock');
    const resetBtn = document.getElementById('resetBtn');
    const openStudioBtn = document.getElementById('openStudioBtn');
    const protectQueueList = document.getElementById('protectQueueList');
    const addMoreBtn = document.getElementById('addMoreBtn');
    const extraFileInput = document.getElementById('extraFileInput');

    const LOCK_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
    const UNLOCK_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>';
    const SPIN_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>';

    function t(key, fallback) {
      return (PDFTools.i18n && PDFTools.i18n.t(key)) || fallback;
    }

    function makeUniqueZipName(usedNames, originalName, suffix) {
      const stem = originalName.replace(/\.pdf$/i, '');
      let candidate = `${stem}${suffix}`;
      let counter = 2;
      while (usedNames.has(candidate)) {
        candidate = `${stem} (${counter})${suffix}`;
        counter++;
      }
      usedNames.add(candidate);
      return candidate;
    }

    function updateActionButtons() {
      const count = queuedFiles.length;
      if (count > 1) {
        const protectLabel = t('protect.protect_batch_btn', `Encrypt ${count} Documents & Download (.ZIP)`).replace('{count}', String(count));
        const unlockLabel = t('protect.unlock_batch_btn', `Unlock ${count} Documents & Download (.ZIP)`).replace('{count}', String(count));
        btnApplyProtect.innerHTML = `${LOCK_SVG} <span>${protectLabel}</span>`;
        btnApplyUnlock.innerHTML = `${UNLOCK_SVG} <span>${unlockLabel}</span>`;
      } else {
        btnApplyProtect.innerHTML = `${LOCK_SVG} <span>${t('protect.download_btn', 'Encrypt & Download PDF')}</span>`;
        btnApplyUnlock.innerHTML = `${UNLOCK_SVG} <span>${t('protect.unlock_btn', 'Unlock & Download PDF')}</span>`;
      }
    }

    function renderQueueList() {
      if (!protectQueueList) return;
      protectQueueList.innerHTML = '';

      if (queuedFiles.length <= 1) {
        protectQueueList.style.display = 'none';
        return;
      }

      protectQueueList.style.display = 'flex';
      queuedFiles.forEach((file, idx) => {
        const row = document.createElement('div');
        row.className = 'protect-queue-item' + (file === currentFile ? ' active' : '');
        row.setAttribute('role', 'button');
        row.setAttribute('tabindex', '0');

        const info = document.createElement('div');
        info.className = 'protect-queue-info';

        const icon = document.createElement('span');
        icon.style.cssText = 'display:inline-flex;align-items:center;color:var(--tool-color, #EF4444);flex-shrink:0;';
        icon.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';

        const nameEl = document.createElement('span');
        nameEl.className = 'protect-queue-name';
        nameEl.textContent = file.name;
        nameEl.title = file.name;

        const sizeEl = document.createElement('span');
        sizeEl.className = 'protect-queue-size';
        sizeEl.textContent = PDFTools.FileUtils.formatSize(file.size);

        info.appendChild(icon);
        info.appendChild(nameEl);
        info.appendChild(sizeEl);

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'protect-queue-remove';
        removeBtn.setAttribute('aria-label', `Remove ${file.name}`);
        removeBtn.title = `Remove ${file.name}`;
        removeBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
        removeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          removeQueuedFile(idx);
        });

        const selectForPreview = () => {
          if (currentFile !== file) {
            currentFile = file;
            syncWorkspaceUI(true);
          }
        };
        row.addEventListener('click', selectForPreview);
        row.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectForPreview();
          }
        });

        row.appendChild(info);
        row.appendChild(removeBtn);
        protectQueueList.appendChild(row);
      });
    }

    function syncWorkspaceUI(reloadPreview) {
      if (!queuedFiles || queuedFiles.length === 0) {
        resetWorkspace();
        return;
      }
      if (!currentFile || !queuedFiles.includes(currentFile)) {
        currentFile = queuedFiles[0];
      }
      isBatchMode = queuedFiles.length > 1;
      lastProcessedBytes = null;
      if (openStudioBtn) openStudioBtn.style.display = 'none';
      const existingChained = document.querySelector('.chained-actions-wrapper');
      if (existingChained) existingChained.remove();

      if (isBatchMode) {
        fileNameLabel.textContent = `Batch Queue: ${queuedFiles.length} Files Selected`;
        fileSizeLabel.textContent = `Primary: ${currentFile.name}`;
      } else {
        fileNameLabel.textContent = currentFile.name;
        fileSizeLabel.textContent = PDFTools.FileUtils.formatSize(currentFile.size);
      }

      updateActionButtons();
      renderQueueList();

      uploadState.style.display = 'none';
      workspaceState.style.display = 'block';

      if (reloadPreview) {
        loadDocumentPreview(currentFile);
      }
    }

    function removeQueuedFile(idx) {
      const removed = queuedFiles[idx];
      queuedFiles.splice(idx, 1);
      if (queuedFiles.length === 0) {
        resetWorkspace();
        return;
      }
      const previewChanged = (removed === currentFile);
      if (previewChanged) {
        currentFile = queuedFiles[0];
      }
      syncWorkspaceUI(previewChanged);
    }

    function resetWorkspace() {
      queuedFiles = [];
      currentFile = null;
      isBatchMode = false;
      lastProcessedBytes = null;
      currentPdfjsDoc = null;
      if (activeRenderTask) {
        try { activeRenderTask.cancel(); } catch (_) {}
      }
      if (protectPreviewCanvas) {
        protectPreviewCanvas.style.display = 'none';
        const ctx = protectPreviewCanvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, protectPreviewCanvas.width, protectPreviewCanvas.height);
      }
      if (previewSkeleton) previewSkeleton.style.display = 'flex';
      if (lockedPreviewPlaceholder) lockedPreviewPlaceholder.style.display = 'none';
      if (previewNav) previewNav.style.display = 'none';
      if (protectQueueList) {
        protectQueueList.innerHTML = '';
        protectQueueList.style.display = 'none';
      }
      const existingChained = document.querySelector('.chained-actions-wrapper');
      if (existingChained) existingChained.remove();

      protectUserPassword.value = '';
      protectConfirmPassword.value = '';
      unlockPasswordInput.value = '';
      updateActionButtons();
      if (openStudioBtn) openStudioBtn.style.display = 'none';
      workspaceState.style.display = 'none';
      uploadState.style.display = 'block';
    }

    async function renderPreviewPage(pageNum) {
      if (!currentPdfjsDoc || !protectPreviewCanvas) return;
      if (activeRenderTask) {
        try { activeRenderTask.cancel(); } catch (_) {}
      }

      try {
        const page = await currentPdfjsDoc.getPage(pageNum);
        const unscaledViewport = page.getViewport({ scale: 1.0 });
        const containerWidth = 360;
        const scale = Math.min(containerWidth / unscaledViewport.width, 1.5);
        const viewport = page.getViewport({ scale });

        protectPreviewCanvas.width = viewport.width;
        protectPreviewCanvas.height = viewport.height;
        const ctx = protectPreviewCanvas.getContext('2d');

        activeRenderTask = page.render({
          canvasContext: ctx,
          viewport: viewport
        });
        await activeRenderTask.promise;

        if (previewSkeleton) previewSkeleton.style.display = 'none';
        if (lockedPreviewPlaceholder) lockedPreviewPlaceholder.style.display = 'none';
        protectPreviewCanvas.style.display = 'block';

        if (previewPageBadge) previewPageBadge.textContent = `Page ${pageNum}`;
        if (previewPageIndicator) previewPageIndicator.textContent = `Page ${pageNum} / ${totalPages}`;
        if (prevPreviewBtn) prevPreviewBtn.disabled = pageNum <= 1;
        if (nextPreviewBtn) nextPreviewBtn.disabled = pageNum >= totalPages;
      } catch (err) {
        if (err && err.name !== 'RenderingCancelledException') {
          console.error('Failed to render preview page:', err);
        }
      }
    }

    async function loadDocumentPreview(file) {
      if (!file) return;
      try {
        if (previewSkeleton) previewSkeleton.style.display = 'flex';
        if (protectPreviewCanvas) protectPreviewCanvas.style.display = 'none';
        if (lockedPreviewPlaceholder) lockedPreviewPlaceholder.style.display = 'none';

        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);

        const isEncrypted = PDFTools.Protect && typeof PDFTools.Protect.hasEncryptDictionary === 'function'
          ? PDFTools.Protect.hasEncryptDictionary(bytes)
          : false;

        if (isEncrypted && currentMode === 'unlock') {
          if (previewSkeleton) previewSkeleton.style.display = 'none';
          if (protectPreviewCanvas) protectPreviewCanvas.style.display = 'none';
          if (lockedPreviewPlaceholder) lockedPreviewPlaceholder.style.display = 'flex';
          if (previewPageBadge) previewPageBadge.textContent = 'Locked';
          if (previewNav) previewNav.style.display = 'none';
          return;
        }

        if (typeof pdfjsLib !== 'undefined') {
          if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = '../js/lib/pdf.worker.min.js';
          }
          const loadingTask = pdfjsLib.getDocument({ data: bytes });
          currentPdfjsDoc = await loadingTask.promise;
          totalPages = currentPdfjsDoc.numPages;
          currentPreviewPage = 1;

          if (totalPages > 1 && previewNav) {
            previewNav.style.display = 'flex';
          } else if (previewNav) {
            previewNav.style.display = 'none';
          }
          await renderPreviewPage(1);
        }
      } catch (err) {
        if (lockedPreviewPlaceholder) {
          if (previewSkeleton) previewSkeleton.style.display = 'none';
          if (protectPreviewCanvas) protectPreviewCanvas.style.display = 'none';
          lockedPreviewPlaceholder.style.display = 'flex';
          if (previewPageBadge) previewPageBadge.textContent = 'Locked';
          if (previewNav) previewNav.style.display = 'none';
        }
      }
    }

    if (prevPreviewBtn) {
      prevPreviewBtn.addEventListener('click', () => {
        if (currentPreviewPage > 1) {
          currentPreviewPage--;
          renderPreviewPage(currentPreviewPage);
        }
      });
    }
    if (nextPreviewBtn) {
      nextPreviewBtn.addEventListener('click', () => {
        if (currentPreviewPage < totalPages) {
          currentPreviewPage++;
          renderPreviewPage(currentPreviewPage);
        }
      });
    }

    function switchTab(mode) {
      currentMode = mode;
      if (mode === 'protect') {
        tabProtect.classList.add('btn-primary', 'active');
        tabProtect.classList.remove('btn-ghost');
        tabUnlock.classList.add('btn-ghost');
        tabUnlock.classList.remove('btn-primary', 'active');

        dropzoneTitle.textContent = t('protect.drop_title_protect', 'Drop PDF file to protect');
        protectControls.style.display = 'block';
        unlockControls.style.display = 'none';
      } else {
        tabUnlock.classList.add('btn-primary', 'active');
        tabUnlock.classList.remove('btn-ghost');
        tabProtect.classList.add('btn-ghost');
        tabProtect.classList.remove('btn-primary', 'active');

        dropzoneTitle.textContent = t('protect.drop_title_unlock', 'Drop protected PDF file to unlock');
        protectControls.style.display = 'none';
        unlockControls.style.display = 'block';
      }
      if (queuedFiles.length > 0) {
        syncWorkspaceUI(true);
      }
    }

    tabProtect.addEventListener('click', () => switchTab('protect'));
    tabUnlock.addEventListener('click', () => switchTab('unlock'));

    function getPermissions() {
      return {
        printing: permPrinting.checked ? 'highResolution' : false,
        copying: Boolean(permCopying.checked),
        modifying: Boolean(permModifying.checked),
        annotating: Boolean(permAnnotating.checked),
        fillingForms: Boolean(permAnnotating.checked)
      };
    }

    function filterPdfFiles(files) {
      const valid = [];
      let invalidCount = 0;
      Array.from(files || []).forEach(f => {
        if (PDFTools.FileUtils && PDFTools.FileUtils.isPDF ? PDFTools.FileUtils.isPDF(f) : /\.pdf$/i.test(f.name || '')) {
          valid.push(f);
        } else {
          invalidCount++;
        }
      });
      if (invalidCount > 0 && PDFTools.Toast) {
        PDFTools.Toast.error(t('error.unsupported_format', 'Please select PDF files only.'));
      }
      return valid;
    }

    PDFTools.Dropzone('dropzone', {
      accept: '.pdf',
      multiple: true,
      onFiles: function (files) {
        const valid = filterPdfFiles(files);
        if (valid.length > 0) {
          queuedFiles = valid;
          currentFile = valid[0];
          syncWorkspaceUI(true);
        }
      }
    });

    function appendFiles(newFiles) {
      const valid = filterPdfFiles(newFiles);
      if (valid.length === 0) return;

      const wasEmpty = queuedFiles.length === 0;
      queuedFiles = queuedFiles.concat(valid);
      if (!currentFile && queuedFiles.length > 0) {
        currentFile = queuedFiles[0];
      }
      syncWorkspaceUI(wasEmpty);

      if (PDFTools.Toast) {
        PDFTools.Toast.success(`${valid.length} ${t('toast.files_added', 'files added')}`);
      }
    }

    if (addMoreBtn && extraFileInput) {
      addMoreBtn.addEventListener('click', () => extraFileInput.click());
      extraFileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files.length > 0) {
          appendFiles(Array.from(e.target.files));
          extraFileInput.value = '';
        }
      });
    }

    if (PDFTools.PageDrop) {
      PDFTools.PageDrop.attach({
        accept: '.pdf',
        multiple: true,
        enabled: () => Boolean(currentFile || queuedFiles.length > 0),
        onFiles: appendFiles
      });
    }

    // Check for pending handoff file from homepage
    if (PDFTools.FileUtils && PDFTools.FileUtils.consumePendingFile) {
      PDFTools.FileUtils.consumePendingFile().then(file => {
        if (file) {
          queuedFiles = [file];
          currentFile = file;
          syncWorkspaceUI(true);
        }
      });
    }

    btnApplyProtect.addEventListener('click', async () => {
      if (!queuedFiles || queuedFiles.length === 0) return;
      const pass1 = protectUserPassword.value;
      const pass2 = protectConfirmPassword.value;

      if (!pass1) {
        PDFTools.Toast.error(t('protect.error_empty', 'Please enter a password.'));
        return;
      }
      if (pass1 !== pass2) {
        PDFTools.Toast.error(t('protect.error_match', 'Passwords do not match.'));
        return;
      }

      btnApplyProtect.disabled = true;
      btnApplyProtect.innerHTML = `${SPIN_SVG} <span>${t('protect.encrypting', 'Encrypting PDF...')}</span>`;

      try {
        const permissions = getPermissions();
        if (queuedFiles.length > 1) {
          const zip = new JSZip();
          const total = queuedFiles.length;
          const usedNames = new Set();

          for (let i = 0; i < total; i++) {
            const f = queuedFiles[i];
            btnApplyProtect.innerHTML = `${SPIN_SVG} <span>[${i + 1}/${total}] ${f.name}...</span>`;
            const resBytes = await PDFTools.Protect.protectPdf(f, pass1, pass1, permissions);
            const outName = makeUniqueZipName(usedNames, f.name, '_protected.pdf');
            zip.file(outName, resBytes);
            if (PDFTools.RecentFiles) {
              PDFTools.RecentFiles.add(f.name, f.size, 'Protect PDF', 'protect');
            }
          }

          const zipBlob = await zip.generateAsync({ type: 'blob' });
          saveAs(zipBlob, 'protected_documents.zip');
          const msg = t('protect.success_protect_batch', `All ${total} documents encrypted with password into ZIP!`).replace('{count}', String(total));
          PDFTools.Toast.success(msg);
        } else {
          const targetFile = queuedFiles[0];
          const outputBytes = await PDFTools.Protect.protectPdf(targetFile, pass1, pass1, permissions, (pct) => {
            btnApplyProtect.innerHTML = `${SPIN_SVG} <span>${pct}%</span>`;
          });
          lastProcessedBytes = outputBytes;
          const baseName = targetFile.name.replace(/\.pdf$/i, '');
          PDFTools.Download.save(outputBytes, `${baseName}_protected.pdf`);

          if (PDFTools.RecentFiles) {
            PDFTools.RecentFiles.add(targetFile.name, targetFile.size, 'Protect PDF', 'protect');
          }

          PDFTools.Toast.success(t('protect.success_protect', 'PDF encrypted successfully with password!'));

          if (PDFTools.ChainedActions) {
            const optionsPanel = document.querySelector('.workspace-options-panel');
            if (optionsPanel) {
              PDFTools.ChainedActions.render(optionsPanel, {
                currentTool: 'protect',
                fileName: `${baseName}_protected.pdf`,
                getFile: () => outputBytes
              });
            }
          }
        }
      } catch (err) {
        console.error(err);
        PDFTools.Toast.error(err.message || 'Failed to protect PDF.');
      } finally {
        btnApplyProtect.disabled = false;
        updateActionButtons();
        if (lastProcessedBytes && openStudioBtn && queuedFiles.length === 1) {
          openStudioBtn.style.display = 'inline-flex';
        }
      }
    });

    btnApplyUnlock.addEventListener('click', async () => {
      if (!queuedFiles || queuedFiles.length === 0) return;
      const pass = unlockPasswordInput.value;

      btnApplyUnlock.disabled = true;
      btnApplyUnlock.innerHTML = `${SPIN_SVG} <span>${t('protect.unlocking', 'Unlocking PDF...')}</span>`;

      try {
        if (queuedFiles.length > 1) {
          const zip = new JSZip();
          const total = queuedFiles.length;
          const usedNames = new Set();
          const failedNames = [];
          let unlockedCount = 0;
          let lastError = null;

          for (let i = 0; i < total; i++) {
            const f = queuedFiles[i];
            btnApplyUnlock.innerHTML = `${SPIN_SVG} <span>[${i + 1}/${total}] ${f.name}...</span>`;
            try {
              const resBytes = await PDFTools.Protect.unlockPdf(f, pass);
              const outName = makeUniqueZipName(usedNames, f.name, '_unlocked.pdf');
              zip.file(outName, resBytes);
              unlockedCount++;
              if (PDFTools.RecentFiles) {
                PDFTools.RecentFiles.add(f.name, f.size, 'Unlock PDF', 'unlock');
              }
            } catch (fileErr) {
              lastError = fileErr;
              failedNames.push(f.name);
            }
          }

          if (unlockedCount === 0) {
            throw lastError || new Error('Incorrect password.');
          }

          const zipBlob = await zip.generateAsync({ type: 'blob' });
          saveAs(zipBlob, 'unlocked_documents.zip');

          if (failedNames.length > 0) {
            const warnMsg = t('protect.partial_unlock_warning', `${unlockedCount} documents unlocked, ${failedNames.length} failed: ${failedNames.join(', ')}`)
              .replace('{ok}', String(unlockedCount))
              .replace('{fail}', String(failedNames.length))
              .replace('{names}', failedNames.join(', '));
            PDFTools.Toast.error(warnMsg);
          } else {
            const okMsg = t('protect.success_unlock_batch', `All ${unlockedCount} documents unlocked into ZIP!`).replace('{count}', String(unlockedCount));
            PDFTools.Toast.success(okMsg);
          }
        } else {
          const targetFile = queuedFiles[0];
          const outputBytes = await PDFTools.Protect.unlockPdf(targetFile, pass, (pct) => {
            btnApplyUnlock.innerHTML = `${SPIN_SVG} <span>Unlocking (${pct}%)...</span>`;
          });
          lastProcessedBytes = outputBytes;
          const baseName = targetFile.name.replace(/\.pdf$/i, '');
          PDFTools.Download.save(outputBytes, `${baseName}_unlocked.pdf`);

          if (PDFTools.RecentFiles) {
            PDFTools.RecentFiles.add(targetFile.name, targetFile.size, 'Unlock PDF', 'unlock');
          }

          PDFTools.Toast.success(t('protect.success_unlock', 'PDF unlocked successfully!'));

          if (PDFTools.ChainedActions) {
            const optionsPanel = document.querySelector('.workspace-options-panel');
            if (optionsPanel) {
              PDFTools.ChainedActions.render(optionsPanel, {
                currentTool: 'protect',
                fileName: `${baseName}_unlocked.pdf`,
                getFile: () => outputBytes
              });
            }
          }
        }
      } catch (err) {
        console.error(err);
        PDFTools.Toast.error(err.message || 'Incorrect password.');
      } finally {
        btnApplyUnlock.disabled = false;
        updateActionButtons();
        if (lastProcessedBytes && openStudioBtn && queuedFiles.length === 1) {
          openStudioBtn.style.display = 'inline-flex';
        }
      }
    });

    // Open in PDF Studio
    if (openStudioBtn) {
      openStudioBtn.addEventListener('click', () => {
        if (!lastProcessedBytes || !currentFile) return;
        const baseName = currentFile.name.replace(/\.pdf$/i, '');
        const blob = new Blob([lastProcessedBytes], { type: 'application/pdf' });
        const file = new File([blob], `${baseName}_processed.pdf`, { type: 'application/pdf' });
        if (PDFTools.FileUtils && PDFTools.FileUtils.setPendingFile) {
          PDFTools.FileUtils.setPendingFile(file);
        }
        window.location.href = 'viewer.html';
      });
    }

    resetBtn.addEventListener('click', resetWorkspace);
  });
})();
