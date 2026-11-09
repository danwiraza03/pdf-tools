/**
 * PDF Tools — Crop & Trim PDF Margins Standalone Page Controller
 * Supports interactive dragging, margin inputs (mm/%), arrow keys,
 * auto-trim, live preview modal, scope selection, and result screen.
 */

(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    let selectedFile = null;
    let pdfJsDoc = null;
    let currentPage = 1;
    let totalPages = 1;
    let fitMode = 'page'; // 'page' | 'width'
    let activeUnit = 'pct'; // 'pct' | 'mm'
    let currentUnscaledW = 600;
    let currentUnscaledH = 800;
    let lastCroppedPdfBytes = null;

    // Normalized crop box (0..1 coordinates from top-left)
    let cropRect = { x: 0.05, y: 0.05, width: 0.90, height: 0.90 };
    const pageCrops = {}; // pageNum -> cropRect

    const uploadState = document.getElementById('uploadState');
    const workspaceState = document.getElementById('workspaceState');
    const resultState = document.getElementById('resultState');
    const cropStageContainer = document.getElementById('cropStageContainer');
    const cropCanvas = document.getElementById('cropCanvas');
    const cropSheetWrapper = document.getElementById('cropSheetWrapper');
    const cropOverlay = document.getElementById('cropOverlay');
    const cropBox = document.getElementById('cropBox');

    const prevPageBtn = document.getElementById('prevPageBtn');
    const nextPageBtn = document.getElementById('nextPageBtn');
    const pageIndicator = document.getElementById('pageIndicator');
    const btnFitPage = document.getElementById('btnFitPage');
    const btnFitWidth = document.getElementById('btnFitWidth');
    const btnAutoTrim = document.getElementById('btnAutoTrim');
    const btnResetCrop = document.getElementById('btnResetCrop');

    const unitPctBtn = document.getElementById('unitPctBtn');
    const unitMmBtn = document.getElementById('unitMmBtn');
    const marginTopInput = document.getElementById('marginTopInput');
    const marginRightInput = document.getElementById('marginRightInput');
    const marginBottomInput = document.getElementById('marginBottomInput');
    const marginLeftInput = document.getElementById('marginLeftInput');

    const cropScopeSelect = document.getElementById('cropScopeSelect');
    const cropRangeInput = document.getElementById('cropRangeInput');
    const cropDimensionsBadge = document.getElementById('cropDimensionsBadge');
    const btnPreviewResult = document.getElementById('btnPreviewResult');
    const btnApplyCrop = document.getElementById('btnApplyCrop');
    const openStudioBtn = document.getElementById('openStudioBtn');

    const resultDownloadBtn = document.getElementById('resultDownloadBtn');
    const resultResetBtn = document.getElementById('resultResetBtn');
    const resultStudioBtn = document.getElementById('resultStudioBtn');

    const cropPreviewBackdrop = document.getElementById('cropPreviewBackdrop');
    const cropPreviewCanvas = document.getElementById('cropPreviewCanvas');
    const closePreviewBtn = document.getElementById('closePreviewBtn');
    const closePreviewFooterBtn = document.getElementById('closePreviewFooterBtn');

    // Expose for browser automated tests
    window.getCurrentCropRect = function () {
      return { ...cropRect };
    };

    function hasUnsavedChanges() {
      if (!selectedFile) return false;
      const isDefault = (
        Math.abs(cropRect.x - 0.05) < 0.001 &&
        Math.abs(cropRect.y - 0.05) < 0.001 &&
        Math.abs(cropRect.width - 0.90) < 0.001 &&
        Math.abs(cropRect.height - 0.90) < 0.001
      );
      return !isDefault || Object.keys(pageCrops).length > 0;
    }

    function ptToMm(pt) {
      return (pt * 25.4) / 72;
    }

    function mmToPt(mm) {
      return (mm * 72) / 25.4;
    }

    function updateCropBoxUI(updateInputs = true) {
      const w = cropCanvas.width;
      const h = cropCanvas.height;

      cropBox.style.left = `${cropRect.x * w}px`;
      cropBox.style.top = `${cropRect.y * h}px`;
      cropBox.style.width = `${cropRect.width * w}px`;
      cropBox.style.height = `${cropRect.height * h}px`;

      const pctW = Math.round(cropRect.width * 100);
      const pctH = Math.round(cropRect.height * 100);
      cropDimensionsBadge.textContent = `Crop Area: ${pctW}% × ${pctH}%`;

      if (updateInputs) {
        updateMarginInputsFromRect();
      }
    }

    function updateMarginInputsFromRect() {
      const topPct = cropRect.y;
      const leftPct = cropRect.x;
      const rightPct = Math.max(0, 1 - (cropRect.x + cropRect.width));
      const bottomPct = Math.max(0, 1 - (cropRect.y + cropRect.height));

      if (activeUnit === 'pct') {
        marginTopInput.value = (topPct * 100).toFixed(1);
        marginLeftInput.value = (leftPct * 100).toFixed(1);
        marginRightInput.value = (rightPct * 100).toFixed(1);
        marginBottomInput.value = (bottomPct * 100).toFixed(1);
      } else {
        const pageW_mm = ptToMm(currentUnscaledW);
        const pageH_mm = ptToMm(currentUnscaledH);
        marginTopInput.value = (topPct * pageH_mm).toFixed(1);
        marginBottomInput.value = (bottomPct * pageH_mm).toFixed(1);
        marginLeftInput.value = (leftPct * pageW_mm).toFixed(1);
        marginRightInput.value = (rightPct * pageW_mm).toFixed(1);
      }
    }

    function applyMarginInputsToRect() {
      const topVal = parseFloat(marginTopInput.value) || 0;
      const rightVal = parseFloat(marginRightInput.value) || 0;
      const bottomVal = parseFloat(marginBottomInput.value) || 0;
      const leftVal = parseFloat(marginLeftInput.value) || 0;

      let topPct, rightPct, bottomPct, leftPct;

      if (activeUnit === 'pct') {
        topPct = topVal / 100;
        rightPct = rightVal / 100;
        bottomPct = bottomVal / 100;
        leftPct = leftVal / 100;
      } else {
        const pageW_mm = ptToMm(currentUnscaledW);
        const pageH_mm = ptToMm(currentUnscaledH);
        topPct = pageH_mm > 0 ? topVal / pageH_mm : 0;
        bottomPct = pageH_mm > 0 ? bottomVal / pageH_mm : 0;
        leftPct = pageW_mm > 0 ? leftVal / pageW_mm : 0;
        rightPct = pageW_mm > 0 ? rightVal / pageW_mm : 0;
      }

      // Ensure constraints
      leftPct = Math.max(0, Math.min(0.9, leftPct));
      rightPct = Math.max(0, Math.min(0.9 - leftPct, rightPct));
      topPct = Math.max(0, Math.min(0.9, topPct));
      bottomPct = Math.max(0, Math.min(0.9 - topPct, bottomPct));

      const newW = Math.max(0.05, 1 - leftPct - rightPct);
      const newH = Math.max(0.05, 1 - topPct - bottomPct);

      cropRect = {
        x: leftPct,
        y: topPct,
        width: newW,
        height: newH
      };

      pageCrops[currentPage] = { ...cropRect };
      updateCropBoxUI(false);
    }

    [marginTopInput, marginRightInput, marginBottomInput, marginLeftInput].forEach(inp => {
      inp.addEventListener('input', applyMarginInputsToRect);
    });

    unitPctBtn.addEventListener('click', () => {
      if (activeUnit === 'pct') return;
      activeUnit = 'pct';
      unitPctBtn.classList.add('active');
      unitMmBtn.classList.remove('active');
      updateMarginInputsFromRect();
    });

    unitMmBtn.addEventListener('click', () => {
      if (activeUnit === 'mm') return;
      activeUnit = 'mm';
      unitMmBtn.classList.add('active');
      unitPctBtn.classList.remove('active');
      updateMarginInputsFromRect();
    });

    cropScopeSelect.addEventListener('change', () => {
      if (cropScopeSelect.value === 'range') {
        cropRangeInput.style.display = 'inline-block';
        cropRangeInput.focus();
      } else {
        cropRangeInput.style.display = 'none';
      }
    });

    async function renderPage(pageNum) {
      if (!pdfJsDoc) return;
      pageIndicator.textContent = `Page ${pageNum} / ${totalPages}`;
      prevPageBtn.disabled = (pageNum <= 1);
      nextPageBtn.disabled = (pageNum >= totalPages);

      const page = await pdfJsDoc.getPage(pageNum);
      const unscaledViewport = page.getViewport({ scale: 1.0 });
      currentUnscaledW = unscaledViewport.width;
      currentUnscaledH = unscaledViewport.height;

      const stagePadding = 48;
      const availableW = Math.max(280, cropStageContainer.clientWidth - stagePadding);
      const availableH = Math.max(280, (window.innerHeight * 0.68) - stagePadding);

      let renderScale;
      if (fitMode === 'width') {
        renderScale = Math.min(2.0, availableW / unscaledViewport.width);
      } else {
        const scaleW = availableW / unscaledViewport.width;
        const scaleH = availableH / unscaledViewport.height;
        renderScale = Math.min(scaleW, scaleH, 1.4);
      }

      const viewport = page.getViewport({ scale: renderScale });

      cropCanvas.width = viewport.width;
      cropCanvas.height = viewport.height;
      cropSheetWrapper.style.width = `${viewport.width}px`;
      cropSheetWrapper.style.height = `${viewport.height}px`;

      const ctx = cropCanvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport: viewport }).promise;

      if (pageCrops[pageNum]) {
        cropRect = { ...pageCrops[pageNum] };
      }
      updateCropBoxUI(true);
    }

    async function handleFile(file) {
      if (hasUnsavedChanges()) {
        const confirmed = await new Promise(resolve => {
          if (PDFTools.Modal && PDFTools.Modal.confirm) {
            PDFTools.Modal.confirm(
              'Ganti Berkas PDF?',
              'Anda telah mengatur area potong untuk berkas ini. Apakah Anda yakin ingin memuat berkas baru?',
              () => resolve(true),
              () => resolve(false)
            );
          } else {
            resolve(true);
          }
        });
        if (!confirmed) return;
      }

      selectedFile = file;
      window.currentSourceFile = file;

      uploadState.style.display = 'none';
      resultState.style.display = 'none';
      workspaceState.style.display = 'block';

      if (PDFTools.FileUtils && PDFTools.FileUtils.initPdfJsWorker) {
        PDFTools.FileUtils.initPdfJsWorker();
      }

      try {
        const arrayBuffer = await PDFTools.FileUtils.readAsArrayBuffer(file);
        window.selectedPdfBuffer = new Uint8Array(arrayBuffer.slice(0));
        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer.slice(0)) });
        pdfJsDoc = await loadingTask.promise;
        totalPages = pdfJsDoc.numPages;
        currentPage = 1;

        // Reset state
        for (const k in pageCrops) delete pageCrops[k];
        cropRect = { x: 0.05, y: 0.05, width: 0.90, height: 0.90 };

        await renderPage(currentPage);
        updateCropBoxUI(true);
        PDFTools.Toast.success('PDF loaded for visual cropping!');
      } catch (err) {
        console.error(err);
        PDFTools.Toast.error('Could not load PDF document.');
      }
    }

    PDFTools.Dropzone('dropzone', {
      accept: '.pdf',
      multiple: false,
      onFiles: async function (files) {
        if (files && files.length > 0) handleFile(files[0]);
      }
    });

    if (PDFTools.PageDrop) {
      PDFTools.PageDrop.attach({
        accept: '.pdf',
        multiple: false,
        enabled: () => Boolean(selectedFile),
        hasUnsavedWork: () => hasUnsavedChanges(),
        onFiles: async (files) => {
          if (files && files[0]) handleFile(files[0]);
        }
      });
    }

    if (PDFTools.FileUtils && PDFTools.FileUtils.consumePendingFile) {
      PDFTools.FileUtils.consumePendingFile().then(file => {
        if (file) handleFile(file);
      });
    }

    // Pointer Events: Mouse & Touch Dragging
    let isDragging = false;
    let activeHandle = null;
    let startX = 0;
    let startY = 0;
    let origRect = { ...cropRect };

    const onPointerDown = (clientX, clientY, target) => {
      let handle = (target.dataset && target.dataset.handle) ? target.dataset.handle : null;
      let actualTarget = target;
      if (!handle) {
        const hitEl = document.elementFromPoint(clientX, clientY);
        if (hitEl && hitEl.dataset && hitEl.dataset.handle) {
          handle = hitEl.dataset.handle;
          actualTarget = hitEl;
        } else {
          const handles = cropBox.querySelectorAll('.crop-handle');
          for (const h of handles) {
            const rect = h.getBoundingClientRect();
            const hx = rect.x + rect.width / 2;
            const hy = rect.y + rect.height / 2;
            if (Math.hypot(clientX - hx, clientY - hy) <= 26) {
              handle = h.dataset.handle;
              actualTarget = h;
              break;
            }
          }
        }
      }

      if (handle) {
        activeHandle = handle;
        actualTarget.classList.add('is-dragging');
      } else if (actualTarget === cropBox || cropBox.contains(actualTarget)) {
        isDragging = true;
        cropBox.classList.add('is-dragging');
      } else {
        return false;
      }

      cropOverlay.classList.add('is-dragging');
      startX = clientX;
      startY = clientY;
      origRect = { ...cropRect };
      return true;
    };

    cropOverlay.addEventListener('mousedown', (e) => {
      if (onPointerDown(e.clientX, e.clientY, e.target)) {
        e.preventDefault();
      }
    });

    cropOverlay.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length > 0) {
        const started = onPointerDown(e.touches[0].clientX, e.touches[0].clientY, e.target);
        if (started && e.cancelable) e.preventDefault();
      }
    }, { passive: false });

    const onPointerMove = (clientX, clientY) => {
      if (!isDragging && !activeHandle) return;
      const dx = (clientX - startX) / cropCanvas.width;
      const dy = (clientY - startY) / cropCanvas.height;

      if (isDragging) {
        cropRect.x = Math.max(0, Math.min(1 - origRect.width, origRect.x + dx));
        cropRect.y = Math.max(0, Math.min(1 - origRect.height, origRect.y + dy));
      } else if (activeHandle) {
        // Right side
        if (activeHandle.includes('r')) {
          cropRect.width = Math.max(0.05, Math.min(1 - origRect.x, origRect.width + dx));
        }
        // Bottom side
        if (activeHandle.includes('b')) {
          cropRect.height = Math.max(0.05, Math.min(1 - origRect.y, origRect.height + dy));
        }
        // Left side
        if (activeHandle.includes('l')) {
          const newX = Math.max(0, Math.min(origRect.x + origRect.width - 0.05, origRect.x + dx));
          cropRect.width = (origRect.x + origRect.width) - newX;
          cropRect.x = newX;
        }
        // Top side (fixed without coordinate jumping bug)
        if (activeHandle.includes('t')) {
          const newY = Math.max(0, Math.min(origRect.y + origRect.height - 0.05, origRect.y + dy));
          cropRect.height = (origRect.y + origRect.height) - newY;
          cropRect.y = newY;
        }
      }
      updateCropBoxUI(true);
    };

    window.addEventListener('mousemove', (e) => onPointerMove(e.clientX, e.clientY));
    window.addEventListener('touchmove', (e) => {
      if (isDragging || activeHandle) {
        if (e.cancelable) e.preventDefault();
        if (e.touches && e.touches.length > 0) {
          onPointerMove(e.touches[0].clientX, e.touches[0].clientY);
        }
      }
    }, { passive: false });

    const onPointerUp = () => {
      if (isDragging || activeHandle) {
        pageCrops[currentPage] = { ...cropRect };
      }
      isDragging = false;
      activeHandle = null;
      cropOverlay.classList.remove('is-dragging');
      cropBox.classList.remove('is-dragging');
      document.querySelectorAll('.crop-handle.is-dragging').forEach(h => h.classList.remove('is-dragging'));
    };

    window.addEventListener('mouseup', onPointerUp);
    window.addEventListener('touchend', onPointerUp);
    window.addEventListener('touchcancel', onPointerUp);

    // Keyboard Arrow Keys Navigation
    window.addEventListener('keydown', (e) => {
      if (!selectedFile || workspaceState.style.display === 'none') return;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

      const step = e.shiftKey ? 0.05 : 0.01;
      let handled = false;

      switch (e.key) {
        case 'ArrowUp':
          cropRect.y = Math.max(0, cropRect.y - step);
          handled = true;
          break;
        case 'ArrowDown':
          cropRect.y = Math.min(1 - cropRect.height, cropRect.y + step);
          handled = true;
          break;
        case 'ArrowLeft':
          cropRect.x = Math.max(0, cropRect.x - step);
          handled = true;
          break;
        case 'ArrowRight':
          cropRect.x = Math.min(1 - cropRect.width, cropRect.x + step);
          handled = true;
          break;
      }

      if (handled) {
        e.preventDefault();
        pageCrops[currentPage] = { ...cropRect };
        updateCropBoxUI(true);
      }
    });

    // View Fit Presets
    btnFitPage.addEventListener('click', async () => {
      fitMode = 'page';
      btnFitPage.className = 'btn btn-secondary btn-sm';
      btnFitWidth.className = 'btn btn-ghost btn-sm';
      await renderPage(currentPage);
    });

    btnFitWidth.addEventListener('click', async () => {
      fitMode = 'width';
      btnFitWidth.className = 'btn btn-secondary btn-sm';
      btnFitPage.className = 'btn btn-ghost btn-sm';
      await renderPage(currentPage);
    });

    window.addEventListener('resize', () => {
      if (pdfJsDoc && workspaceState.style.display !== 'none') {
        renderPage(currentPage);
      }
    });

    // Page Navigation
    prevPageBtn.addEventListener('click', async () => {
      if (currentPage > 1) {
        currentPage--;
        await renderPage(currentPage);
      }
    });

    nextPageBtn.addEventListener('click', async () => {
      if (currentPage < totalPages) {
        currentPage++;
        await renderPage(currentPage);
      }
    });

    // Auto-Trim & Reset
    btnAutoTrim.addEventListener('click', () => {
      const autoBox = PDFTools.Crop.autoDetectWhitespace(cropCanvas);
      cropRect = { ...autoBox };
      pageCrops[currentPage] = { ...cropRect };
      updateCropBoxUI(true);
      PDFTools.Toast.success('Auto-trimmed whitespace margins!');
    });

    btnResetCrop.addEventListener('click', () => {
      cropRect = { x: 0.05, y: 0.05, width: 0.90, height: 0.90 };
      pageCrops[currentPage] = { ...cropRect };
      updateCropBoxUI(true);
      PDFTools.Toast.info('Crop box reset to full page.');
    });

    // Live Result Preview Modal
    btnPreviewResult.addEventListener('click', () => {
      if (!cropCanvas) return;
      const srcW = cropCanvas.width;
      const srcH = cropCanvas.height;

      const sx = cropRect.x * srcW;
      const sy = cropRect.y * srcH;
      const sw = cropRect.width * srcW;
      const sh = cropRect.height * srcH;

      cropPreviewCanvas.width = sw;
      cropPreviewCanvas.height = sh;

      const pCtx = cropPreviewCanvas.getContext('2d');
      pCtx.drawImage(cropCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

      cropPreviewBackdrop.style.display = 'flex';
    });

    const closePreview = () => {
      cropPreviewBackdrop.style.display = 'none';
    };

    closePreviewBtn.addEventListener('click', closePreview);
    closePreviewFooterBtn.addEventListener('click', closePreview);
    cropPreviewBackdrop.addEventListener('click', (e) => {
      if (e.target === cropPreviewBackdrop) closePreview();
    });

    // Apply Crop & Download
    btnApplyCrop.addEventListener('click', async () => {
      if (!selectedFile) return;
      btnApplyCrop.disabled = true;
      const applyCropText = document.getElementById('applyCropText');
      if (applyCropText) applyCropText.textContent = 'Cropping...';

      try {
        const scope = cropScopeSelect.value;
        const options = {
          cropBox: { ...cropRect, normalized: true, fromTopLeft: true },
          mode: scope,
          pageRange: cropRangeInput.value.trim(),
          pageCrops: scope === 'current' ? { [currentPage]: { ...cropRect, normalized: true, fromTopLeft: true } } : {}
        };

        const croppedBytes = await PDFTools.Crop.cropPdf(selectedFile, options);
        lastCroppedPdfBytes = croppedBytes;

        const baseName = selectedFile.name.replace(/\.pdf$/i, '');
        PDFTools.Download.save(croppedBytes, `${baseName}_cropped.pdf`);
        PDFTools.Toast.success('PDF cropped and downloaded successfully!');

        // Show Result Screen
        workspaceState.style.display = 'none';
        resultState.style.display = 'block';
      } catch (err) {
        console.error(err);
        PDFTools.Toast.error(err.message || 'Failed to crop PDF.');
      } finally {
        btnApplyCrop.disabled = false;
        if (applyCropText) applyCropText.textContent = 'Crop & Download PDF';
      }
    });

    // Result Screen Actions
    resultDownloadBtn.addEventListener('click', () => {
      if (lastCroppedPdfBytes && selectedFile) {
        const baseName = selectedFile.name.replace(/\.pdf$/i, '');
        PDFTools.Download.save(lastCroppedPdfBytes, `${baseName}_cropped.pdf`);
        PDFTools.Toast.success('Downloading cropped PDF...');
      }
    });

    resultResetBtn.addEventListener('click', () => {
      selectedFile = null;
      lastCroppedPdfBytes = null;
      resultState.style.display = 'none';
      workspaceState.style.display = 'none';
      uploadState.style.display = 'block';
    });

    const sendToStudio = (bytes) => {
      if (!selectedFile) return;
      const baseName = selectedFile.name.replace(/\.pdf$/i, '');
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const file = new File([blob], `${baseName}_cropped.pdf`, { type: 'application/pdf' });
      if (PDFTools.FileUtils && PDFTools.FileUtils.setPendingFile) {
        PDFTools.FileUtils.setPendingFile(file);
      }
      window.location.href = 'viewer.html';
    };

    openStudioBtn.addEventListener('click', async () => {
      if (!selectedFile) return;
      openStudioBtn.disabled = true;
      try {
        const scope = cropScopeSelect.value;
        const options = {
          cropBox: { ...cropRect, normalized: true, fromTopLeft: true },
          mode: scope,
          pageRange: cropRangeInput.value.trim(),
          pageCrops: scope === 'current' ? { [currentPage]: { ...cropRect, normalized: true, fromTopLeft: true } } : {}
        };
        const croppedBytes = await PDFTools.Crop.cropPdf(selectedFile, options);
        sendToStudio(croppedBytes);
      } catch (err) {
        console.error(err);
        PDFTools.Toast.error(err.message || 'Failed to crop PDF for Studio.');
        openStudioBtn.disabled = false;
      }
    });

    resultStudioBtn.addEventListener('click', () => {
      if (lastCroppedPdfBytes) {
        sendToStudio(lastCroppedPdfBytes);
      }
    });
  });
})();
