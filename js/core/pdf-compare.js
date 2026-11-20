/**
 * PDF Tools — PDF Compare Core Engine
 * Compares visual and textual differences between two PDF documents 100% offline.
 */
window.PDFTools = window.PDFTools || {};

PDFTools.PdfCompare = {
  /**
   * Load a PDF document via PDF.js safely
   * @param {File|ArrayBuffer|Uint8Array} source
   * @returns {Promise<PDFDocumentProxy>}
   */
  loadPdf: async function (source) {
    let arrayBuffer;
    if (source instanceof ArrayBuffer) {
      arrayBuffer = source;
    } else if (source && source.buffer instanceof ArrayBuffer) {
      arrayBuffer = source.buffer;
    } else if (source && typeof source.arrayBuffer === 'function') {
      arrayBuffer = await source.arrayBuffer();
    } else if (PDFTools.FileUtils && PDFTools.FileUtils.readAsArrayBuffer) {
      arrayBuffer = await PDFTools.FileUtils.readAsArrayBuffer(source);
    } else {
      throw new Error('Unsupported source format for PDF loading.');
    }

    if (PDFTools.FileUtils && PDFTools.FileUtils.initPdfJsWorker) {
      PDFTools.FileUtils.initPdfJsWorker();
    }

    try {
      const loadingTask = pdfjsLib.getDocument({
        isEvalSupported: false,
        data: new Uint8Array(arrayBuffer).slice(0)
      });
      return await loadingTask.promise;
    } catch (err) {
      if (err.name === 'PasswordException' || (err.message && err.message.toLowerCase().includes('password'))) {
        throw new Error('Dokumen PDF ini dilindungi kata sandi. Silakan buka kuncinya terlebih dahulu.');
      }
      throw new Error('Gagal membaca berkas PDF: Dokumen rusak atau format tidak didukung.');
    }
  },

  /**
   * Compare text of two strings and return line-based diff
   * @param {string} textA
   * @param {string} textB
   * @returns {{ identical: boolean, linesA: string[], linesB: string[], diffs: Array<{type: 'same'|'add'|'remove', text: string}> }}
   */
  diffText: function (textA, textB) {
    const linesA = (textA || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const linesB = (textB || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);

    const identical = textA.trim() === textB.trim();
    const diffs = [];

    const setB = new Set(linesB);
    const setA = new Set(linesA);

    linesA.forEach(l => {
      if (!setB.has(l)) {
        diffs.push({ type: 'remove', text: l });
      } else {
        diffs.push({ type: 'same', text: l });
      }
    });

    linesB.forEach(l => {
      if (!setA.has(l)) {
        diffs.push({ type: 'add', text: l });
      }
    });

    return {
      identical: identical,
      linesA: linesA,
      linesB: linesB,
      diffs: diffs
    };
  },

  /**
   * Compare two rendered canvas contexts pixel-by-pixel
   * @param {HTMLCanvasElement} canvasA
   * @param {HTMLCanvasElement} canvasB
   * @returns {{ pixelDiffCount: number, diffPercent: number, diffCanvas: HTMLCanvasElement }}
   */
  diffCanvases: function (canvasA, canvasB) {
    const width = Math.max(canvasA.width, canvasB.width);
    const height = Math.max(canvasA.height, canvasB.height);

    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = width;
    diffCanvas.height = height;
    const diffCtx = diffCanvas.getContext('2d');

    const ctxA = canvasA.getContext('2d');
    const ctxB = canvasB.getContext('2d');

    const imgDataA = ctxA.getImageData(0, 0, canvasA.width, canvasA.height);
    const imgDataB = ctxB.getImageData(0, 0, canvasB.width, canvasB.height);
    const diffImgData = diffCtx.createImageData(width, height);

    let pixelDiffCount = 0;
    const totalPixels = width * height;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const destIdx = (y * width + x) * 4;

        let rA = 255, gA = 255, bA = 255, aA = 0;
        let rB = 255, gB = 255, bB = 255, aB = 0;

        if (x < canvasA.width && y < canvasA.height) {
          const srcIdxA = (y * canvasA.width + x) * 4;
          rA = imgDataA.data[srcIdxA];
          gA = imgDataA.data[srcIdxA + 1];
          bA = imgDataA.data[srcIdxA + 2];
          aA = imgDataA.data[srcIdxA + 3];
        }

        if (x < canvasB.width && y < canvasB.height) {
          const srcIdxB = (y * canvasB.width + x) * 4;
          rB = imgDataB.data[srcIdxB];
          gB = imgDataB.data[srcIdxB + 1];
          bB = imgDataB.data[srcIdxB + 2];
          aB = imgDataB.data[srcIdxB + 3];
        }

        const delta = Math.abs(rA - rB) + Math.abs(gA - gB) + Math.abs(bA - bB);
        if (delta > 30 || Math.abs(aA - aB) > 30) {
          pixelDiffCount++;
          // Highlight changed pixels with glowing magenta/red
          diffImgData.data[destIdx] = 239;     // R
          diffImgData.data[destIdx + 1] = 68;  // G
          diffImgData.data[destIdx + 2] = 68;  // B
          diffImgData.data[destIdx + 3] = 220; // Alpha
        } else {
          // Dim unchanged background
          diffImgData.data[destIdx] = rA;
          diffImgData.data[destIdx + 1] = gA;
          diffImgData.data[destIdx + 2] = bA;
          diffImgData.data[destIdx + 3] = 60; // Semitransparent
        }
      }
    }

    diffCtx.putImageData(diffImgData, 0, 0);
    const diffPercent = totalPixels > 0 ? (pixelDiffCount / totalPixels) * 100 : 0;

    return {
      pixelDiffCount: pixelDiffCount,
      diffPercent: parseFloat(diffPercent.toFixed(2)),
      diffCanvas: diffCanvas
    };
  },

  /**
   * Compare two PDF documents across all pages
   * @param {File|ArrayBuffer} fileA - Original document
   * @param {File|ArrayBuffer} fileB - Modified document
   * @param {Object} [options] - Comparison options
   * @param {Function} [onProgress] - Progress callback (percent, text)
   * @returns {Promise<Object>}
   */
  compare: async function (fileA, fileB, options, onProgress) {
    options = options || {};
    const scale = options.scale || 1.25;

    if (typeof onProgress === 'function') {
      onProgress(5, 'Loading Document A...');
    }
    const pdfDocA = await this.loadPdf(fileA);

    if (typeof onProgress === 'function') {
      onProgress(15, 'Loading Document B...');
    }
    const pdfDocB = await this.loadPdf(fileB);

    const totalPages = Math.max(pdfDocA.numPages, pdfDocB.numPages);
    const pageDiffs = [];

    let totalDifferentPages = 0;
    let totalVisualDiffPercentSum = 0;

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const stepPercent = Math.round(15 + ((pageNum / totalPages) * 80));
      if (typeof onProgress === 'function') {
        onProgress(stepPercent, `Comparing page ${pageNum} of ${totalPages}...`);
      }

      let textA = '';
      let textB = '';
      let canvasA = null;
      let canvasB = null;

      // Render Page A if exists
      if (pageNum <= pdfDocA.numPages) {
        const pageA = await pdfDocA.getPage(pageNum);
        const vpA = pageA.getViewport({ scale: scale });
        canvasA = document.createElement('canvas');
        canvasA.width = Math.round(vpA.width);
        canvasA.height = Math.round(vpA.height);
        const ctxA = canvasA.getContext('2d');
        ctxA.fillStyle = '#ffffff';
        ctxA.fillRect(0, 0, canvasA.width, canvasA.height);

        await pageA.render({
          canvasContext: ctxA,
          viewport: vpA
        }).promise;

        const tcA = await pageA.getTextContent();
        textA = tcA.items.map(item => item.str || '').join(' ').trim();
        pageA.cleanup();
      }

      // Render Page B if exists
      if (pageNum <= pdfDocB.numPages) {
        const pageB = await pdfDocB.getPage(pageNum);
        const vpB = pageB.getViewport({ scale: scale });
        canvasB = document.createElement('canvas');
        canvasB.width = Math.round(vpB.width);
        canvasB.height = Math.round(vpB.height);
        const ctxB = canvasB.getContext('2d');
        ctxB.fillStyle = '#ffffff';
        ctxB.fillRect(0, 0, canvasB.width, canvasB.height);

        await pageB.render({
          canvasContext: ctxB,
          viewport: vpB
        }).promise;

        const tcB = await pageB.getTextContent();
        textB = tcB.items.map(item => item.str || '').join(' ').trim();
        pageB.cleanup();
      }

      const textDiff = this.diffText(textA, textB);

      let visualDiff = { pixelDiffCount: 0, diffPercent: 0, diffCanvas: null };
      if (canvasA && canvasB) {
        visualDiff = this.diffCanvases(canvasA, canvasB);
      } else {
        // One document is missing this page completely
        visualDiff = {
          pixelDiffCount: 9999,
          diffPercent: 100,
          diffCanvas: canvasA || canvasB
        };
      }

      const hasTextDiff = !textDiff.identical;
      const hasVisualDiff = visualDiff.diffPercent > 0.05;
      const isIdentical = !hasTextDiff && !hasVisualDiff;

      if (!isIdentical) {
        totalDifferentPages++;
      }
      totalVisualDiffPercentSum += visualDiff.diffPercent;

      pageDiffs.push({
        pageNum: pageNum,
        isIdentical: isIdentical,
        hasTextDiff: hasTextDiff,
        hasVisualDiff: hasVisualDiff,
        visualDiffPercent: visualDiff.diffPercent,
        pixelDiffCount: visualDiff.pixelDiffCount,
        textA: textA,
        textB: textB,
        textDiff: textDiff,
        existsInA: pageNum <= pdfDocA.numPages,
        existsInB: pageNum <= pdfDocB.numPages,
        canvasA: canvasA,
        canvasB: canvasB,
        diffCanvas: visualDiff.diffCanvas
      });
    }

    const avgDiffPercent = totalPages > 0 ? (totalVisualDiffPercentSum / totalPages) : 0;
    const similarityPercent = Math.max(0, Math.min(100, Math.round(100 - avgDiffPercent)));

    if (typeof onProgress === 'function') {
      onProgress(100, 'Comparison completed!');
    }

    return {
      nameA: fileA.name || 'document_a.pdf',
      nameB: fileB.name || 'document_b.pdf',
      pdfDocA: pdfDocA,
      pdfDocB: pdfDocB,
      totalPages: totalPages,
      pagesCountA: pdfDocA.numPages,
      pagesCountB: pdfDocB.numPages,
      differentPagesCount: totalDifferentPages,
      identicalPagesCount: totalPages - totalDifferentPages,
      similarityPercent: similarityPercent,
      pageDiffs: pageDiffs
    };
  },

  /**
   * Generate a human-readable text comparison report
   * @param {Object} result
   * @returns {string}
   */
  generateTextReport: function (result) {
    const lines = [];
    lines.push('========================================================================');
    lines.push('                 PDF TOOLS — DOCUMENT COMPARISON REPORT                 ');
    lines.push('========================================================================\n');
    lines.push(`Generated: ${new Date().toLocaleString()}`);
    lines.push(`Original Document (A): ${result.nameA} (${result.pagesCountA} pages)`);
    lines.push(`Modified Document (B): ${result.nameB} (${result.pagesCountB} pages)`);
    lines.push(`Total Pages Evaluated: ${result.totalPages}`);
    lines.push(`Differences Found:     ${result.differentPagesCount} page(s)`);
    lines.push(`Identical Pages:       ${result.identicalPagesCount} page(s)`);
    lines.push(`Overall Similarity:    ${result.similarityPercent}%\n`);
    lines.push('------------------------------------------------------------------------');
    lines.push('PAGE-BY-PAGE DETAILS:');
    lines.push('------------------------------------------------------------------------\n');

    result.pageDiffs.forEach(p => {
      lines.push(`[Page ${p.pageNum}] Status: ${p.isIdentical ? 'IDENTICAL' : 'DIFFERENT'}`);
      if (!p.existsInA) {
        lines.push('  -> Halaman ini hanya ada di Dokumen B (halaman baru ditambahkan).');
      } else if (!p.existsInB) {
        lines.push('  -> Halaman ini hanya ada di Dokumen A (halaman dihapus pada Dokumen B).');
      } else {
        lines.push(`  -> Visual Difference: ${p.visualDiffPercent}%`);
        lines.push(`  -> Text Difference:   ${p.hasTextDiff ? 'YES' : 'NO'}`);
        if (p.hasTextDiff && p.textDiff && p.textDiff.diffs) {
          lines.push('  -> Changes:');
          p.textDiff.diffs.slice(0, 10).forEach(d => {
            const prefix = d.type === 'add' ? '[+] ' : (d.type === 'remove' ? '[-] ' : '    ');
            lines.push(`     ${prefix}${d.text}`);
          });
          if (p.textDiff.diffs.length > 10) {
            lines.push(`     ... and ${p.textDiff.diffs.length - 10} more change(s).`);
          }
        }
      }
      lines.push('');
    });

    lines.push('========================================================================');
    lines.push('All comparisons processed 100% locally in your browser. Zero cloud transfer.');
    lines.push('========================================================================');

    return lines.join('\n');
  }
};
