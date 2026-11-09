/**
 * PDF Tools — PDF Crop & Margin Trimmer Core Engine
 * Visually crop page margins and trim whitespace
 */
window.PDFTools = window.PDFTools || {};

PDFTools.Crop = {
  /**
   * Parse a page range string (e.g. "1, 3-5, 8") into a Set of 1-based page numbers
   * @param {string} rangeStr
   * @param {number} maxPages
   * @returns {Set<number>}
   */
  parsePageRange: function (rangeStr, maxPages) {
    const selected = new Set();
    if (!rangeStr || typeof rangeStr !== 'string') return selected;

    const parts = rangeStr.split(/[,;\s]+/).map(p => p.trim()).filter(Boolean);
    for (const part of parts) {
      if (part.includes('-')) {
        const [startStr, endStr] = part.split('-').map(s => parseInt(s.trim(), 10));
        if (!isNaN(startStr) && !isNaN(endStr)) {
          const start = Math.max(1, Math.min(startStr, endStr));
          const end = Math.min(maxPages, Math.max(startStr, endStr));
          for (let p = start; p <= end; p++) {
            selected.add(p);
          }
        }
      } else {
        const pageNum = parseInt(part, 10);
        if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= maxPages) {
          selected.add(pageNum);
        }
      }
    }
    return selected;
  },

  /**
   * Crop pages of a PDF document
   * @param {File|Blob|Uint8Array} file - PDF file or bytes
   * @param {Object} options - {
   *   mode: 'all'|'current'|'range',
   *   pageRange?: string, // e.g. "1,3-4"
   *   targetPage?: number, // 1-based, for 'current' mode if pageCrops not provided
   *   cropBox: { x: number, y: number, width: number, height: number, normalized?: boolean, fromTopLeft?: boolean },
   *   pageCrops?: { [pageNum: number]: { x: number, y: number, width: number, height: number, normalized?: boolean, fromTopLeft?: boolean } },
   *   onProgress?: Function
   * }
   * @returns {Promise<Uint8Array>}
   */
  cropPdf: async function (file, options = {}) {
    const onProgress = options.onProgress || (() => {});
    onProgress(15, 'Loading PDF document for cropping...');

    const pdfDoc = await PDFTools.FileUtils.loadPdfDecrypted(file, options);

    if (PDFTools.Compress && PDFTools.Compress.removeDigitalSignatures) {
      try {
        await PDFTools.Compress.removeDigitalSignatures(pdfDoc);
      } catch (e) {}
    }

    const pages = pdfDoc.getPages();
    const totalPages = pages.length;
    const mode = options.mode || 'all';

    let rangeSet = null;
    if (mode === 'range') {
      rangeSet = this.parsePageRange(options.pageRange || '', totalPages);
    }

    onProgress(40, 'Applying crop dimensions to pages...');

    for (let i = 0; i < totalPages; i++) {
      const pageNum = i + 1;
      const page = pages[i];

      // Check if page is within targeted scope
      let shouldCrop = false;
      if (mode === 'all') {
        shouldCrop = true;
      } else if (mode === 'current') {
        shouldCrop = (options.targetPage ? options.targetPage === pageNum : (options.pageCrops && options.pageCrops[pageNum]));
      } else if (mode === 'range') {
        shouldCrop = rangeSet ? rangeSet.has(pageNum) : false;
      }

      if (!shouldCrop) continue;

      let crop = options.cropBox;
      if (options.pageCrops && options.pageCrops[pageNum]) {
        crop = options.pageCrops[pageNum];
      }

      if (crop) {
        // Read mediaBox and rotation
        const mb = page.getMediaBox();
        const mbX = mb.x || 0;
        const mbY = mb.y || 0;
        const mbW = mb.width;
        const mbH = mb.height;

        const rotationAngle = (page.getRotation().angle || 0) % 360;
        const isRotated90or270 = (rotationAngle === 90 || rotationAngle === 270);

        // Visual width and height on screen
        const visualWidth = isRotated90or270 ? mbH : mbW;
        const visualHeight = isRotated90or270 ? mbW : mbH;

        let vx = crop.normalized ? crop.x * visualWidth : crop.x;
        let vy = crop.normalized ? crop.y * visualHeight : crop.y;
        let vw = crop.normalized ? crop.width * visualWidth : crop.width;
        let vh = crop.normalized ? crop.height * visualHeight : crop.height;

        // Clamp to visual boundary
        vx = Math.max(0, Math.min(visualWidth, vx));
        vy = Math.max(0, Math.min(visualHeight, vy));
        vw = Math.max(10, Math.min(visualWidth - vx, vw));
        vh = Math.max(10, Math.min(visualHeight - vy, vh));

        // Coordinate transformation according to PDF specification & clockwise page rotation
        let pdfX = mbX;
        let pdfY = mbY;
        let pdfW = vw;
        let pdfH = vh;

        if (rotationAngle === 0) {
          pdfX = mbX + vx;
          pdfY = mbY + (mbH - (vy + vh));
          pdfW = vw;
          pdfH = vh;
        } else if (rotationAngle === 90) {
          // Clockwise 90 deg:
          // Visual top (vy = 0) is PDF left (mbX)
          // Visual bottom is PDF right (mbX + mbW)
          // Visual left (vx = 0) is PDF bottom (mbY)
          // Visual right is PDF top (mbY + mbH)
          pdfX = mbX + vy;
          pdfY = mbY + vx;
          pdfW = vh;
          pdfH = vw;
        } else if (rotationAngle === 180) {
          // 180 deg upside-down:
          pdfX = mbX + (mbW - (vx + vw));
          pdfY = mbY + vy;
          pdfW = vw;
          pdfH = vh;
        } else if (rotationAngle === 270) {
          // 270 deg clockwise (90 deg CCW):
          pdfX = mbX + (mbW - (vy + vh));
          pdfY = mbY + (mbH - (vx + vw));
          pdfW = vh;
          pdfH = vw;
        }

        // Apply both CropBox and MediaBox
        page.setCropBox(pdfX, pdfY, pdfW, pdfH);
        page.setMediaBox(pdfX, pdfY, pdfW, pdfH);
      }
    }

    onProgress(85, 'Saving cropped document...');
    const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
    onProgress(100, 'Complete!');
    return pdfBytes;
  },

  /**
   * Auto-detect whitespace borders from a canvas rendering
   * @param {HTMLCanvasElement} canvas 
   * @param {number} threshold - Color threshold for white (0..255, default 245)
   * @returns {{ normalized: boolean, fromTopLeft: boolean, x: number, y: number, width: number, height: number }}
   */
  autoDetectWhitespace: function (canvas, threshold = 245) {
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;

    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];

        // Non-white or non-transparent pixel
        if (a > 30 && (r < threshold || g < threshold || b < threshold)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (minX > maxX || minY > maxY) {
      // Entire page is white or blank, keep full page
      return {
        normalized: true,
        fromTopLeft: true,
        x: 0,
        y: 0,
        width: 1,
        height: 1
      };
    }

    // Add safe padding (12px)
    const pad = 12;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(width, maxX + pad);
    maxY = Math.min(height, maxY + pad);

    const cropW = Math.max(30, maxX - minX);
    const cropH = Math.max(30, maxY - minY);

    return {
      normalized: true,
      fromTopLeft: true,
      x: minX / width,
      y: minY / height,
      width: cropW / width,
      height: cropH / height
    };
  }
};
