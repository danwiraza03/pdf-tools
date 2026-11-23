/**
 * Extract Images Page Controller
 * Handles document loading, progressive scanning of embedded raster images,
 * interactive gallery selection, and ZIP/single-image downloads.
 */

(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const dropzone = document.getElementById('dropzone');
    const fileInput = document.getElementById('fileInput');
    const selectFileBtn = document.getElementById('selectFileBtn');
    const workspace = document.getElementById('workspace');
    const resultArea = document.getElementById('resultArea');
    const docFileName = document.getElementById('docFileName');
    const docPageCount = document.getElementById('docPageCount');
    const docImageCount = document.getElementById('docImageCount');
    const imageGrid = document.getElementById('imageGrid');
    const noImagesState = document.getElementById('noImagesState');
    const selectAllBtn = document.getElementById('selectAllBtn');
    const deselectAllBtn = document.getElementById('deselectAllBtn');
    const selectedSummary = document.getElementById('selectedSummary');
    const extractBtn = document.getElementById('extractBtn');
    const downloadBtn = document.getElementById('downloadBtn');
    const openStudioBtn = document.getElementById('openStudioBtn');
    const resetBtn = document.getElementById('resetBtn');
    const resultStats = document.getElementById('resultStats');

    // State
    let currentFile = null;
    let currentFileName = '';
    let extractedImages = [];
    let selectedSet = new Set();
    let currentZipBlob = null;
    let singleDownloadBlob = null;
    let singleDownloadName = '';

    // File selection trigger
    if (selectFileBtn && fileInput) {
      selectFileBtn.addEventListener('click', () => fileInput.click());
    }

    // Standard Dropzone initialization
    if (typeof PDFTools !== 'undefined' && (PDFTools.Dropzone || PDFTools.DropZone)) {
      const DropzoneClass = PDFTools.Dropzone || PDFTools.DropZone;
      new DropzoneClass('dropzone', {
        accept: '.pdf,application/pdf',
        multiple: false,
        onFiles: (files) => {
          if (files && files.length > 0) {
            handleFile(files[0]);
          }
        }
      });
    }

    if (fileInput) {
      fileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files.length > 0) {
          handleFile(e.target.files[0]);
        }
      });
    }

    // PageDrop support
    if (typeof PDFTools !== 'undefined' && PDFTools.PageDrop) {
      PDFTools.PageDrop.attach({
        dropzoneId: 'dropzone',
        fileInputId: 'fileInput',
        accept: '.pdf,application/pdf',
        multiple: false,
        onFiles: (files) => {
          if (files && files.length > 0) {
            handleFile(files[0]);
          }
        }
      });
    }

    /**
     * Handle PDF file upload and scan for images
     */
    async function handleFile(file) {
      if (!file || !file.name.toLowerCase().endsWith('.pdf')) {
        if (typeof PDFTools !== 'undefined' && PDFTools.Toast) {
          PDFTools.Toast.show(
            typeof PDFTools.i18n !== 'undefined' ? PDFTools.i18n.t('toast.invalid_pdf', 'Please select a valid PDF file') : 'Please select a valid PDF file',
            'error'
          );
        }
        return;
      }

      currentFile = file;
      currentFileName = file.name;
      const baseName = file.name.replace(/\.[^/.]+$/, '');

      // Check for password protection
      try {
        if (PDFTools.FileUtils && PDFTools.FileUtils.isEncrypted) {
          const isEncrypted = await PDFTools.FileUtils.isEncrypted(file);
          if (isEncrypted) {
            const pass = await PDFTools.FileUtils.promptPassword(file);
            if (!pass) return;
          }
        }
      } catch (err) {
        console.warn('Password check notice:', err);
      }

      // Hide dropzone, reset states
      if (dropzone) dropzone.style.display = 'none';
      if (resultArea) resultArea.style.display = 'none';
      if (workspace) workspace.style.display = 'block';

      if (docFileName) docFileName.textContent = file.name;
      if (docPageCount) docPageCount.textContent = 'Scanning document...';
      if (docImageCount) docImageCount.textContent = 'Detecting images...';
      if (imageGrid) imageGrid.innerHTML = '';
      if (noImagesState) noImagesState.style.display = 'none';

      let progressToast = null;
      const progress = (typeof PDFTools !== 'undefined' && PDFTools.Progress) ? PDFTools.Progress('progressBar') : null;
      if (progress) {
        progress.show('Scanning PDF for raster images...');
      } else if (PDFTools.Toast) {
        progressToast = PDFTools.Toast.show('Scanning PDF for raster images...', 'info');
      }

      try {
        extractedImages = await PDFTools.ExtractImages.extract(
          file,
          {},
          (p) => {
            if (p.stage === 'scanning') {
              if (docPageCount) docPageCount.textContent = `Page ${p.current} of ${p.total}`;
              if (docImageCount) docImageCount.textContent = `${p.imageCount} image${p.imageCount === 1 ? '' : 's'} found`;
              if (progress) {
                const pct = Math.round((p.current / Math.max(1, p.total)) * 100);
                progress.update(pct, `Scanning page ${p.current}/${p.total} (${p.imageCount} images found)...`);
              }
            }
          }
        );

        if (progress) {
          progress.hide();
        }
        if (progressToast && typeof progressToast.remove === 'function') {
          progressToast.remove();
        }

        renderGallery(baseName);
      } catch (err) {
        console.error('Extraction error:', err);
        if (PDFTools.Toast) {
          PDFTools.Toast.show('Failed to extract images: ' + err.message, 'error');
        }
        resetToDropzone();
      }
    }

    /**
     * Render extracted images gallery
     */
    function renderGallery(baseName) {
      if (!imageGrid) return;
      imageGrid.innerHTML = '';
      selectedSet.clear();

      const count = extractedImages.length;
      if (docImageCount) {
        docImageCount.textContent = `${count} image${count === 1 ? '' : 's'} found`;
      }

      if (count === 0) {
        if (noImagesState) noImagesState.style.display = 'block';
        if (imageGrid) imageGrid.style.display = 'none';
        if (extractBtn) extractBtn.disabled = true;
        updateSelectedSummary();
        return;
      }

      if (noImagesState) noImagesState.style.display = 'none';
      if (imageGrid) imageGrid.style.display = 'grid';
      if (extractBtn) extractBtn.disabled = false;

      extractedImages.forEach((img, idx) => {
        // Select all by default
        selectedSet.add(img.id);

        const card = document.createElement('div');
        card.className = 'extract-card selected';
        card.id = `card_${img.id}`;

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'extract-card-checkbox';
        checkbox.id = `chk_${img.id}`;
        checkbox.checked = true;
        checkbox.setAttribute('aria-label', `Select image on page ${img.page}`);

        const thumbBox = document.createElement('div');
        thumbBox.className = 'extract-thumb-container';

        const thumbImg = document.createElement('img');
        thumbImg.src = img.dataUrl || '';
        thumbImg.alt = `Embedded image on page ${img.page} (${img.width}x${img.height})`;
        thumbImg.loading = 'lazy';
        thumbBox.appendChild(thumbImg);

        const infoBox = document.createElement('div');
        infoBox.className = 'extract-card-info';

        const title = document.createElement('div');
        title.className = 'extract-card-title';
        title.textContent = `Page ${img.page} • Image ${idx + 1}`;

        const details = document.createElement('div');
        details.className = 'extract-card-details';
        const formattedSize = img.sizeBytes ? (img.sizeBytes < 1024 * 1024 ? `${Math.round(img.sizeBytes / 1024)} KB` : `${(img.sizeBytes / (1024 * 1024)).toFixed(1)} MB`) : '';
        details.innerHTML = `<span>${img.format} • ${img.width}×${img.height}</span><span>${formattedSize}</span>`;

        const actionBox = document.createElement('div');
        actionBox.className = 'extract-card-action';

        const singleBtn = document.createElement('button');
        singleBtn.type = 'button';
        singleBtn.className = 'extract-single-download';
        singleBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg> Save';
        singleBtn.title = 'Download this image';
        singleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          downloadSingleImage(img, baseName, idx);
        });

        actionBox.appendChild(singleBtn);
        infoBox.appendChild(title);
        infoBox.appendChild(details);
        infoBox.appendChild(actionBox);

        card.appendChild(checkbox);
        card.appendChild(thumbBox);
        card.appendChild(infoBox);

        // Card click toggles checkbox
        const toggleSelection = () => {
          if (selectedSet.has(img.id)) {
            selectedSet.delete(img.id);
            checkbox.checked = false;
            card.classList.remove('selected');
          } else {
            selectedSet.add(img.id);
            checkbox.checked = true;
            card.classList.add('selected');
          }
          updateSelectedSummary();
        };

        checkbox.addEventListener('click', (e) => {
          e.stopPropagation();
          if (checkbox.checked) {
            selectedSet.add(img.id);
            card.classList.add('selected');
          } else {
            selectedSet.delete(img.id);
            card.classList.remove('selected');
          }
          updateSelectedSummary();
        });

        thumbBox.addEventListener('click', toggleSelection);
        imageGrid.appendChild(card);
      });

      updateSelectedSummary();
    }

    /**
     * Update selection counter and action button text
     */
    function updateSelectedSummary() {
      const total = extractedImages.length;
      const count = selectedSet.size;

      if (selectedSummary) {
        selectedSummary.textContent = `${count} of ${total} selected`;
      }

      if (extractBtn) {
        if (count === 0) {
          extractBtn.disabled = true;
          extractBtn.textContent = 'Select Images to Extract';
        } else if (count === 1) {
          extractBtn.disabled = false;
          extractBtn.textContent = 'Extract 1 Image';
        } else {
          extractBtn.disabled = false;
          extractBtn.textContent = `Extract ${count} Images (ZIP)`;
        }
      }
    }

    /**
     * Download an individual image directly
     */
    function downloadSingleImage(img, baseName, idx) {
      const ext = (img.format || 'png').toLowerCase();
      const padIdx = String(idx + 1).padStart(2, '0');
      const filename = `${baseName}_p${img.page}_img${padIdx}.${ext}`;

      if (typeof saveAs !== 'undefined') {
        saveAs(img.blob, filename);
      } else if (typeof PDFTools !== 'undefined' && PDFTools.Download) {
        PDFTools.Download.save(img.blob, filename);
      } else {
        const a = document.createElement('a');
        a.href = img.dataUrl;
        a.download = filename;
        a.click();
      }

      if (PDFTools.Toast) {
        PDFTools.Toast.show(`Saved ${filename}`, 'success');
      }
    }

    // Select All
    if (selectAllBtn) {
      selectAllBtn.addEventListener('click', () => {
        extractedImages.forEach((img) => {
          selectedSet.add(img.id);
          const chk = document.getElementById(`chk_${img.id}`);
          const card = document.getElementById(`card_${img.id}`);
          if (chk) chk.checked = true;
          if (card) card.classList.add('selected');
        });
        updateSelectedSummary();
      });
    }

    // Deselect All
    if (deselectAllBtn) {
      deselectAllBtn.addEventListener('click', () => {
        selectedSet.clear();
        extractedImages.forEach((img) => {
          const chk = document.getElementById(`chk_${img.id}`);
          const card = document.getElementById(`card_${img.id}`);
          if (chk) chk.checked = false;
          if (card) card.classList.remove('selected');
        });
        updateSelectedSummary();
      });
    }

    // Extract Button Click (Extract Selected)
    if (extractBtn) {
      extractBtn.addEventListener('click', async () => {
        const selectedList = extractedImages.filter((img) => selectedSet.has(img.id));
        if (selectedList.length === 0) {
          if (PDFTools.Toast) PDFTools.Toast.show('No images selected', 'warning');
          return;
        }

        const baseName = (currentFileName || 'document').replace(/\.[^/.]+$/, '');

        // Case 1: Single image selected -> Direct download & result screen
        if (selectedList.length === 1) {
          const img = selectedList[0];
          const ext = (img.format || 'png').toLowerCase();
          singleDownloadName = `${baseName}_p${img.page}_img01.${ext}`;
          singleDownloadBlob = img.blob;
          currentZipBlob = null;

          if (typeof saveAs !== 'undefined') {
            saveAs(img.blob, singleDownloadName);
          }

          showResultScreen(1, img.sizeBytes, singleDownloadName);
          return;
        }

        // Case 2: Multi images selected -> Bundle into ZIP
        let progressToast = null;
        const zipProgress = (typeof PDFTools !== 'undefined' && PDFTools.Progress) ? PDFTools.Progress('progressBar') : null;
        if (zipProgress) {
          zipProgress.show('Bundling ZIP archive...');
        } else if (PDFTools.Toast) {
          progressToast = PDFTools.Toast.show('Bundling ZIP archive...', 'info');
        }

        try {
          extractBtn.disabled = true;
          extractBtn.textContent = 'Compressing into ZIP...';

          const zipBlob = await PDFTools.ExtractImages.createZip(
            selectedList,
            baseName,
            (pct) => {
              if (extractBtn) extractBtn.textContent = `Compressing ${Math.round(pct)}%...`;
              if (zipProgress) zipProgress.update(Math.round(pct), `Compressing images into ZIP (${Math.round(pct)}%)...`);
            }
          );

          currentZipBlob = zipBlob;
          singleDownloadBlob = null;

          const zipFilename = `${baseName}_extracted_images.zip`;
          if (typeof saveAs !== 'undefined') {
            saveAs(zipBlob, zipFilename);
          }

          if (zipProgress) {
            zipProgress.hide();
          }
          if (progressToast && typeof progressToast.remove === 'function') {
            progressToast.remove();
          }

          const totalBytes = selectedList.reduce((acc, img) => acc + (img.sizeBytes || 0), 0);
          showResultScreen(selectedList.length, totalBytes, zipFilename);
        } catch (zipErr) {
          console.error('ZIP creation error:', zipErr);
          if (PDFTools.Toast) PDFTools.Toast.show('Failed to create ZIP: ' + zipErr.message, 'error');
          extractBtn.disabled = false;
          updateSelectedSummary();
        }
      });
    }

    /**
     * Show Result Screen
     */
    function showResultScreen(count, totalBytes, filename) {
      if (workspace) workspace.style.display = 'none';
      if (resultArea) resultArea.style.display = 'block';

      const formattedSize = totalBytes < 1024 * 1024
        ? `${Math.round(totalBytes / 1024)} KB`
        : `${(totalBytes / (1024 * 1024)).toFixed(1)} MB`;

      if (resultStats) {
        resultStats.textContent = `Extracted ${count} image${count === 1 ? '' : 's'} (${formattedSize}). Archive: ${filename}`;
      }

      if (PDFTools.Toast) {
        PDFTools.Toast.show(`Successfully extracted ${count} images!`, 'success');
      }
    }

    // Result Download Button
    if (downloadBtn) {
      downloadBtn.addEventListener('click', () => {
        const baseName = (currentFileName || 'document').replace(/\.[^/.]+$/, '');
        if (currentZipBlob) {
          const zipFilename = `${baseName}_extracted_images.zip`;
          if (typeof saveAs !== 'undefined') {
            saveAs(currentZipBlob, zipFilename);
          }
        } else if (singleDownloadBlob) {
          if (typeof saveAs !== 'undefined') {
            saveAs(singleDownloadBlob, singleDownloadName);
          }
        }
      });
    }

    // Result Open in Studio Button
    if (openStudioBtn) {
      openStudioBtn.addEventListener('click', () => {
        if (currentFile && typeof PDFTools !== 'undefined' && PDFTools.FileUtils) {
          PDFTools.FileUtils.setPendingFile(currentFile, currentFileName);
          window.location.href = 'viewer.html';
        }
      });
    }

    // Result Reset Button
    if (resetBtn) {
      resetBtn.addEventListener('click', resetToDropzone);
    }

    /**
     * Reset to clean dropzone state
     */
    function resetToDropzone() {
      currentFile = null;
      currentFileName = '';
      extractedImages = [];
      selectedSet.clear();
      currentZipBlob = null;
      singleDownloadBlob = null;
      singleDownloadName = '';

      if (fileInput) fileInput.value = '';
      if (workspace) workspace.style.display = 'none';
      if (resultArea) resultArea.style.display = 'none';
      if (dropzone) dropzone.style.display = 'block';
    }
  });
})();
