/**
 * PDF Tools — Compare PDF Page Controller
 * 100% Client-Side, Zero Server Transfer, Offline-First.
 */

(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    const dropzoneEl = document.getElementById('dropzone');
    const slotA = document.getElementById('slotA');
    const slotB = document.getElementById('slotB');
    const fileInputA = document.getElementById('fileInputA');
    const fileInputB = document.getElementById('fileInputB');
    const extraFileInput = document.getElementById('extraFileInput');
    const slotPromptA = document.getElementById('slotPromptA');
    const slotPromptB = document.getElementById('slotPromptB');
    const fileInfoA = document.getElementById('fileInfoA');
    const fileInfoB = document.getElementById('fileInfoB');
    const fileNameA = document.getElementById('fileNameA');
    const fileNameB = document.getElementById('fileNameB');
    const fileMetaA = document.getElementById('fileMetaA');
    const fileMetaB = document.getElementById('fileMetaB');

    const compareWorkspace = document.getElementById('compareWorkspace');
    const sideBySideView = document.getElementById('sideBySideView');
    const overlayView = document.getElementById('overlayView');
    const textDiffView = document.getElementById('textDiffView');
    const canvasBoxA = document.getElementById('canvasBoxA');
    const canvasBoxB = document.getElementById('canvasBoxB');
    const overlayBox = document.getElementById('overlayBox');
    const textDiffList = document.getElementById('textDiffList');
    const overlaySliderContainer = document.getElementById('overlaySliderContainer');
    const overlayOpacityRange = document.getElementById('overlayOpacityRange');
    const opacityValueText = document.getElementById('opacityValueText');

    const tabSideBySide = document.getElementById('tabSideBySide');
    const tabOverlay = document.getElementById('tabOverlay');
    const tabTextDiff = document.getElementById('tabTextDiff');

    const prevPageBtn = document.getElementById('prevPageBtn');
    const nextPageBtn = document.getElementById('nextPageBtn');
    const pageNavIndicator = document.getElementById('pageNavIndicator');
    const diffBadge = document.getElementById('diffBadge');
    const diffBadgeText = document.getElementById('diffBadgeText');

    const actionBar = document.getElementById('actionBar');
    const compareBtn = document.getElementById('compareBtn');
    const resultArea = document.getElementById('resultArea');
    const downloadReportBtn = document.getElementById('downloadReportBtn');
    const openStudioBtn = document.getElementById('openStudioBtn');
    const resetBtn = document.getElementById('resetBtn');

    const statTotalPages = document.getElementById('statTotalPages');
    const statDiffPages = document.getElementById('statDiffPages');
    const statSimilarity = document.getElementById('statSimilarity');

    const progress = PDFTools.Progress('progressBar');

    let fileA = null;
    let fileB = null;
    let comparisonResult = null;
    let currentPageNum = 1;
    let currentMode = 'side'; // 'side' | 'overlay' | 'text'

    function formatBytes(bytes) {
      if (PDFTools.FileUtils && PDFTools.FileUtils.formatSize) {
        return PDFTools.FileUtils.formatSize(bytes);
      }
      return `${Math.round(bytes / 1024)} KB`;
    }

    function updateFileA(file) {
      if (!file) return;
      fileA = file;
      fileNameA.textContent = file.name;
      fileMetaA.textContent = formatBytes(file.size);
      slotPromptA.style.display = 'none';
      fileInfoA.style.display = 'block';
      slotA.classList.add('has-file');
      checkReadyState();
    }

    function updateFileB(file) {
      if (!file) return;
      fileB = file;
      fileNameB.textContent = file.name;
      fileMetaB.textContent = formatBytes(file.size);
      slotPromptB.style.display = 'none';
      fileInfoB.style.display = 'block';
      slotB.classList.add('has-file');
      checkReadyState();
    }

    function checkReadyState() {
      if (fileA && fileB) {
        compareBtn.disabled = false;
        actionBar.classList.add('active');
      } else {
        compareBtn.disabled = true;
      }
    }

    // Click triggers
    slotA.addEventListener('click', () => fileInputA.click());
    slotB.addEventListener('click', () => fileInputB.click());

    slotA.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInputA.click();
      }
    });

    slotB.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInputB.click();
      }
    });

    fileInputA.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        updateFileA(e.target.files[0]);
      }
    });

    fileInputB.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        updateFileB(e.target.files[0]);
      }
    });

    // Dropzone component
    PDFTools.Dropzone('dropzone', {
      accept: '.pdf',
      multiple: true,
      onFiles: function (files) {
        if (!files || files.length === 0) return;
        if (files.length === 1) {
          if (!fileA) {
            updateFileA(files[0]);
          } else {
            updateFileB(files[0]);
          }
        } else {
          updateFileA(files[0]);
          updateFileB(files[1]);
        }
      }
    });

    // Whole page drag & drop
    if (PDFTools.PageDrop) {
      PDFTools.PageDrop.attach({
        accept: '.pdf',
        multiple: true,
        enabled: () => Boolean(fileA || fileB),
        onFiles: function (files) {
          if (!files || files.length === 0) return;
          if (files.length === 1) {
            if (!fileA) {
              updateFileA(files[0]);
            } else {
              updateFileB(files[0]);
            }
          } else {
            updateFileA(files[0]);
            updateFileB(files[1]);
          }
        }
      });
    }

    if (extraFileInput) {
      extraFileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files.length > 0) {
          const files = Array.from(e.target.files);
          if (files.length === 1) {
            if (!fileA) updateFileA(files[0]);
            else updateFileB(files[0]);
          } else {
            updateFileA(files[0]);
            updateFileB(files[1]);
          }
          extraFileInput.value = '';
        }
      });
    }

    // Comparison execution
    compareBtn.addEventListener('click', async function () {
      if (!fileA || !fileB) {
        PDFTools.Toast.warning('Pilih kedua berkas PDF (Dokumen A dan Dokumen B) sebelum membandingkan.');
        return;
      }

      compareBtn.disabled = true;
      progress.show(PDFTools.i18n.t('action.processing'));

      try {
        comparisonResult = await PDFTools.PdfCompare.compare(fileA, fileB, { scale: 1.25 }, function (pct, text) {
          progress.update(pct, text);
        });

        progress.hide();
        dropzoneEl.style.display = 'none';
        document.getElementById('dualDropzoneArea').style.display = 'none';
        actionBar.classList.remove('active');

        // Populate summary stats
        statTotalPages.textContent = comparisonResult.totalPages;
        statDiffPages.textContent = comparisonResult.differentPagesCount;
        statSimilarity.textContent = `${comparisonResult.similarityPercent}%`;

        currentPageNum = 1;
        compareWorkspace.style.display = 'block';
        resultArea.classList.add('active');

        renderCurrentPage();

        if (PDFTools.RecentFiles) {
          PDFTools.RecentFiles.add(fileA.name, fileA.size, 'Compare PDF', 'document');
        }

        PDFTools.Toast.success(PDFTools.i18n.t('result.compare_success'));
      } catch (err) {
        console.error(err);
        progress.hide();
        PDFTools.Toast.error(err.message || 'Gagal membandingkan dokumen PDF.');
        compareBtn.disabled = false;
      }
    });

    // Render current active page in the viewer
    function renderCurrentPage() {
      if (!comparisonResult || !comparisonResult.pageDiffs) return;
      const pageData = comparisonResult.pageDiffs[currentPageNum - 1];
      if (!pageData) return;

      pageNavIndicator.textContent = `Page ${currentPageNum} of ${comparisonResult.totalPages}`;
      prevPageBtn.disabled = currentPageNum <= 1;
      nextPageBtn.disabled = currentPageNum >= comparisonResult.totalPages;

      // Difference badge
      if (pageData.isIdentical) {
        diffBadge.className = 'diff-badge identical';
        diffBadgeText.textContent = PDFTools.i18n.t('compare.identical');
      } else {
        diffBadge.className = 'diff-badge different';
        const label = pageData.visualDiffPercent > 0
          ? `${pageData.visualDiffPercent}% Diff`
          : PDFTools.i18n.t('compare.different');
        diffBadgeText.textContent = label;
      }

      // 1. Side-by-Side View
      canvasBoxA.innerHTML = '';
      canvasBoxB.innerHTML = '';

      if (pageData.existsInA && pageData.canvasA) {
        canvasBoxA.appendChild(pageData.canvasA);
      } else {
        const emptyA = document.createElement('div');
        emptyA.style.color = '#ffffff';
        emptyA.style.padding = '40px 20px';
        emptyA.textContent = '(Halaman tidak tersedia di Dokumen A)';
        canvasBoxA.appendChild(emptyA);
      }

      if (pageData.existsInB && pageData.canvasB) {
        canvasBoxB.appendChild(pageData.canvasB);
      } else {
        const emptyB = document.createElement('div');
        emptyB.style.color = '#ffffff';
        emptyB.style.padding = '40px 20px';
        emptyB.textContent = '(Halaman tidak tersedia di Dokumen B)';
        canvasBoxB.appendChild(emptyB);
      }

      // 2. Overlay View
      overlayBox.innerHTML = '';
      if (pageData.canvasA) {
        const cloneA = document.createElement('canvas');
        cloneA.width = pageData.canvasA.width;
        cloneA.height = pageData.canvasA.height;
        const ctxCloneA = cloneA.getContext('2d');
        ctxCloneA.drawImage(pageData.canvasA, 0, 0);
        overlayBox.appendChild(cloneA);
      }
      if (pageData.canvasB) {
        const cloneB = document.createElement('canvas');
        cloneB.className = 'canvas-b';
        cloneB.width = pageData.canvasB.width;
        cloneB.height = pageData.canvasB.height;
        const ctxCloneB = cloneB.getContext('2d');
        ctxCloneB.drawImage(pageData.canvasB, 0, 0);
        cloneB.style.opacity = (overlayOpacityRange.value / 100).toString();
        overlayBox.appendChild(cloneB);
      }

      // 3. Text Diff View
      textDiffList.innerHTML = '';
      if (pageData.textDiff && pageData.textDiff.diffs && pageData.textDiff.diffs.length > 0) {
        pageData.textDiff.diffs.forEach(item => {
          const row = document.createElement('div');
          row.className = `text-diff-row ${item.type}`;
          const prefix = item.type === 'add' ? '+ ' : (item.type === 'remove' ? '- ' : '  ');
          row.textContent = prefix + item.text;
          textDiffList.appendChild(row);
        });
      } else {
        const row = document.createElement('div');
        row.className = 'text-diff-row same';
        row.style.textAlign = 'center';
        row.style.justifyContent = 'center';
        row.textContent = 'Teks pada halaman ini identik antara kedua dokumen.';
        textDiffList.appendChild(row);
      }
    }

    // Mode tabs switching
    function setMode(mode) {
      currentMode = mode;
      [tabSideBySide, tabOverlay, tabTextDiff].forEach(t => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });

      sideBySideView.style.display = 'none';
      overlayView.style.display = 'none';
      textDiffView.style.display = 'none';
      overlaySliderContainer.style.display = 'none';

      if (mode === 'side') {
        tabSideBySide.classList.add('active');
        tabSideBySide.setAttribute('aria-selected', 'true');
        sideBySideView.style.display = 'grid';
      } else if (mode === 'overlay') {
        tabOverlay.classList.add('active');
        tabOverlay.setAttribute('aria-selected', 'true');
        overlayView.style.display = 'block';
        overlaySliderContainer.style.display = 'flex';
      } else if (mode === 'text') {
        tabTextDiff.classList.add('active');
        tabTextDiff.setAttribute('aria-selected', 'true');
        textDiffView.style.display = 'flex';
      }
    }

    tabSideBySide.addEventListener('click', () => setMode('side'));
    tabOverlay.addEventListener('click', () => setMode('overlay'));
    tabTextDiff.addEventListener('click', () => setMode('text'));

    overlayOpacityRange.addEventListener('input', function () {
      const val = overlayOpacityRange.value;
      opacityValueText.textContent = `${val}%`;
      const canvasB = overlayBox.querySelector('canvas.canvas-b');
      if (canvasB) {
        canvasB.style.opacity = (val / 100).toString();
      }
    });

    prevPageBtn.addEventListener('click', function () {
      if (currentPageNum > 1) {
        currentPageNum--;
        renderCurrentPage();
      }
    });

    nextPageBtn.addEventListener('click', function () {
      if (comparisonResult && currentPageNum < comparisonResult.totalPages) {
        currentPageNum++;
        renderCurrentPage();
      }
    });

    downloadReportBtn.addEventListener('click', function () {
      if (!comparisonResult) return;
      const reportText = PDFTools.PdfCompare.generateTextReport(comparisonResult);
      const blob = new Blob([reportText], { type: 'text/plain;charset=utf-8' });
      PDFTools.Download.save(blob, 'comparison_report.txt');
    });

    if (openStudioBtn) {
      openStudioBtn.addEventListener('click', function () {
        if (fileA && PDFTools.FileUtils && PDFTools.FileUtils.setPendingFile) {
          PDFTools.FileUtils.setPendingFile(fileA);
          window.location.href = 'viewer.html';
        }
      });
    }

    resetBtn.addEventListener('click', function () {
      fileA = null;
      fileB = null;
      comparisonResult = null;
      currentPageNum = 1;

      slotPromptA.style.display = 'block';
      slotPromptB.style.display = 'block';
      fileInfoA.style.display = 'none';
      fileInfoB.style.display = 'none';
      slotA.classList.remove('has-file');
      slotB.classList.remove('has-file');

      fileInputA.value = '';
      fileInputB.value = '';

      compareWorkspace.style.display = 'none';
      resultArea.classList.remove('active');
      dropzoneEl.style.display = 'block';
      document.getElementById('dualDropzoneArea').style.display = 'grid';
      compareBtn.disabled = true;
      actionBar.classList.remove('active');
    });
  });
})();
