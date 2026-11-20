/**
 * PDF Tools — PDF to JPG Standalone Page Controller
 * Extracted from pages/pdf-to-jpg.html
 */

(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    const dropzoneEl = document.getElementById('dropzone');
    const addMoreBtn = document.getElementById('addMoreBtn');
    const extraFileInput = document.getElementById('extraFileInput');
    const optionsPanel = document.getElementById('optionsPanel');
    const actionBar = document.getElementById('actionBar');
    const convertBtn = document.getElementById('convertBtn');
    const resultArea = document.getElementById('resultArea');
    const downloadZipBtn = document.getElementById('downloadZipBtn');
    const resetBtn = document.getElementById('resetBtn');
    const imagePreviewGrid = document.getElementById('imagePreviewGrid');

    let rawFiles = [];
    let selectedQuality = 'standard';
    let selectedFormat = 'jpeg';
    let convertedImages = [];
    const progress = PDFTools.Progress('progressBar');

    const fileList = PDFTools.FileList('fileList', {
      onFilesChange: function () {
        rawFiles = fileList.getFiles();
        if (rawFiles.length > 0) {
          dropzoneEl.style.display = 'none';
          document.getElementById('fileList').style.display = 'flex';
          if (addMoreBtn) addMoreBtn.style.display = 'flex';
          optionsPanel.style.display = 'block';
          actionBar.classList.add('active');
          resultArea.classList.remove('active');

          const btnLabel = rawFiles.length > 1
            ? `${PDFTools.i18n.t('action.pdf_jpg')} (${rawFiles.length})`
            : PDFTools.i18n.t('action.pdf_jpg');
          convertBtn.textContent = btnLabel;
        } else {
          dropzoneEl.style.display = 'block';
          if (addMoreBtn) addMoreBtn.style.display = 'none';
          optionsPanel.style.display = 'none';
          actionBar.classList.remove('active');
        }
      }
    });

    PDFTools.Dropzone('dropzone', {
      accept: '.pdf',
      multiple: true,
      onFiles: function (files) {
        fileList.addFiles(files);
      }
    });

    if (PDFTools.PageDrop) {
      PDFTools.PageDrop.attach({
        accept: '.pdf',
        multiple: true,
        enabled: () => rawFiles.length > 0,
        onFiles: function (files) {
          fileList.addFiles(files);
        }
      });
    }

    if (addMoreBtn && extraFileInput) {
      addMoreBtn.addEventListener('click', () => extraFileInput.click());
      extraFileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
          fileList.addFiles(Array.from(e.target.files));
          extraFileInput.value = '';
        }
      });
    }

    // Quality Toggle
    document.querySelectorAll('#qualityOptions .option-btn').forEach(btn => {
      btn.addEventListener('click', function () {
        document.querySelectorAll('#qualityOptions .option-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedQuality = btn.getAttribute('data-quality');
      });
    });

    // Format Toggle
    document.querySelectorAll('#formatOptions .option-btn').forEach(btn => {
      btn.addEventListener('click', function () {
        document.querySelectorAll('#formatOptions .option-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedFormat = btn.getAttribute('data-format');
      });
    });

    convertBtn.addEventListener('click', async function () {
      if (!rawFiles || rawFiles.length === 0) return;

      convertBtn.disabled = true;
      progress.show(PDFTools.i18n.t('action.processing'));
      convertedImages = [];

      try {
        const totalFiles = rawFiles.length;
        for (let i = 0; i < totalFiles; i++) {
          const file = rawFiles[i];
          const fileWeight = 1 / totalFiles;
          const baseProgress = (i / totalFiles) * 100;

          const fileImages = await PDFTools.PdfToJpg.convert(file, {
            quality: selectedQuality,
            format: selectedFormat
          }, function (percent, text) {
            const overallPercent = Math.round(baseProgress + (percent * fileWeight));
            const progressMsg = totalFiles > 1
              ? `[${i + 1}/${totalFiles}] ${file.name}: ${text}`
              : text;
            progress.update(overallPercent, progressMsg);
          });

          fileImages.forEach(img => {
            img.sourceFileName = file.name;
          });

          convertedImages.push(...fileImages);
        }

        progress.hide();
        optionsPanel.style.display = 'none';
        if (addMoreBtn) addMoreBtn.style.display = 'none';
        document.getElementById('fileList').style.display = 'none';
        actionBar.classList.remove('active');

        document.getElementById('resPageCount').textContent = convertedImages.length;

        // Render individual image tiles
        imagePreviewGrid.innerHTML = '';
        convertedImages.forEach(img => {
          const card = document.createElement('div');
          card.className = 'image-preview-card';

          const previewDiv = document.createElement('div');
          previewDiv.className = 'image-preview-img';
          const imgEl = document.createElement('img');
          imgEl.src = img.dataUrl;
          imgEl.alt = img.name;
          previewDiv.appendChild(imgEl);

          const info = document.createElement('div');
          info.className = 'image-preview-info';
          const pageTitle = rawFiles.length > 1
            ? `${img.sourceFileName.replace(/\.pdf$/i, '')} • P.${img.pageNum}`
            : `Page ${img.pageNum}`;
          info.innerHTML = `<span title="${img.name}" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100px;">${pageTitle}</span>`;

          const dl = document.createElement('button');
          dl.type = 'button';
          dl.className = 'image-preview-download';
          dl.setAttribute('aria-label', `Save ${img.name}`);
          dl.innerHTML = `
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
            <span>Save</span>
          `;
          dl.addEventListener('click', () => {
            PDFTools.Download.save(img.blob, img.name);
          });

          info.appendChild(dl);
          card.appendChild(previewDiv);
          card.appendChild(info);
          imagePreviewGrid.appendChild(card);
        });

        resultArea.classList.add('active');

        if (PDFTools.RecentFiles && rawFiles.length > 0) {
          rawFiles.forEach(f => {
            PDFTools.RecentFiles.add(f.name, f.size, 'PDF to JPG', 'image');
          });
        }

        PDFTools.Toast.success(PDFTools.i18n.t('result.pdf_jpg_success'));
      } catch (err) {
        console.error(err);
        progress.hide();
        PDFTools.Toast.error(err.message || PDFTools.i18n.t('toast.error'));
        convertBtn.disabled = false;
      }
    });

    // Check for pending handoff file from homepage (B1)
    if (PDFTools.FileUtils && PDFTools.FileUtils.consumePendingFile) {
      PDFTools.FileUtils.consumePendingFile().then(file => {
        if (file) {
          fileList.addFiles([file]);
        }
      });
    }

    downloadZipBtn.addEventListener('click', function () {
      if (convertedImages.length > 0) {
        const nameCount = {};
        const zipFiles = convertedImages.map(img => {
          let fileName = img.name;
          if (nameCount[fileName]) {
            nameCount[fileName]++;
            const dotIdx = fileName.lastIndexOf('.');
            const stem = dotIdx !== -1 ? fileName.slice(0, dotIdx) : fileName;
            const ext = dotIdx !== -1 ? fileName.slice(dotIdx) : '';
            fileName = `${stem}_${nameCount[fileName]}${ext}`;
          } else {
            nameCount[fileName] = 1;
          }
          return {
            name: fileName,
            data: img.blob
          };
        });
        const baseName = (rawFiles && rawFiles.length === 1)
          ? rawFiles[0].name.replace(/\.pdf$/i, '')
          : 'converted_images';
        PDFTools.Download.saveAsZip(zipFiles, `${baseName}_images.zip`);
      }
    });

    const openStudioBtn = document.getElementById('openStudioBtn');
    if (openStudioBtn) {
      openStudioBtn.addEventListener('click', () => {
        if (rawFiles && rawFiles.length > 0) {
          if (PDFTools.FileUtils && PDFTools.FileUtils.setPendingFile) {
            PDFTools.FileUtils.setPendingFile(rawFiles[0]);
          }
          window.location.href = 'viewer.html';
        }
      });
    }

    resetBtn.addEventListener('click', function () {
      fileList.clear();
      convertedImages = [];
      rawFiles = [];
      convertBtn.disabled = false;
      resultArea.classList.remove('active');
      document.getElementById('fileList').style.display = 'flex';
      dropzoneEl.style.display = 'block';
      if (addMoreBtn) addMoreBtn.style.display = 'none';
      imagePreviewGrid.innerHTML = '';
    });
  });
})();
