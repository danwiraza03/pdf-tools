/**
 * PDF Extract Images Engine
 * 100% Client-Side offline extraction of embedded raster images from PDF documents.
 */

(function () {
  'use strict';

  const ExtractImages = {
    /**
     * Scan and extract all embedded raster images from a PDF file
     * @param {File|ArrayBuffer|Uint8Array} fileOrBytes
     * @param {Object} [options]
     * @param {Function} [onProgress]
     * @returns {Promise<Array<Object>>} Extracted image objects
     */
    async extract(fileOrBytes, options = {}, onProgress = null) {
      if (typeof pdfjsLib === 'undefined') {
        throw new Error('PDF.js library is not loaded');
      }

      let arrayBuffer;
      if (typeof window !== 'undefined' && window.PDFTools && window.PDFTools.FileUtils) {
        arrayBuffer = await window.PDFTools.FileUtils.readAsArrayBuffer(fileOrBytes);
      } else if (fileOrBytes instanceof ArrayBuffer) {
        arrayBuffer = fileOrBytes;
      } else if (fileOrBytes && fileOrBytes.buffer) {
        arrayBuffer = fileOrBytes.buffer.slice(fileOrBytes.byteOffset, fileOrBytes.byteOffset + fileOrBytes.byteLength);
      } else {
        throw new Error('Invalid file input for image extraction');
      }

      const uint8 = new Uint8Array(arrayBuffer);

      // Optional: Scan raw DCTDecode (JPEG) streams via PDF-Lib to preserve pristine original JPEG bytes
      const rawJpegs = new Map();
      if (typeof PDFLib !== 'undefined') {
        try {
          const pdfDoc = await PDFLib.PDFDocument.load(uint8);
          const objects = pdfDoc.context.enumerateIndirectObjects();
          for (const [ref, obj] of objects) {
            if (obj && (obj instanceof PDFLib.PDFRawStream || obj.contents)) {
              const subtype = obj.dict?.get(PDFLib.PDFName.of('Subtype'))?.toString();
              const filter = obj.dict?.get(PDFLib.PDFName.of('Filter'))?.toString();
              if (subtype === '/Image' && filter === '/DCTDecode' && obj.contents) {
                const getDim = (key) => {
                  const val = obj.dict?.get(PDFLib.PDFName.of(key));
                  if (!val) return 0;
                  if (typeof val.numberValue === 'function') return val.numberValue();
                  if (typeof val.value === 'function') return val.value();
                  return Number(val.value ?? val) || 0;
                };
                const w = getDim('Width');
                const h = getDim('Height');
                const refKey = `${w}_${h}_${obj.contents.length}`;
                rawJpegs.set(refKey, {
                  bytes: obj.contents,
                  width: w,
                  height: h
                });
              }
            }
          }
        } catch (e) {
          // If PDFLib fails or file is complex, continue gracefully with PDF.js
          console.warn('Raw JPEG scanning notice:', e.message);
        }
      }

      const loadingTask = pdfjsLib.getDocument({
        data: uint8,
        cMapUrl: '../js/lib/cmaps/',
        cMapPacked: true
      });

      const pdf = await loadingTask.promise;
      const numPages = pdf.numPages;
      const images = [];
      let totalImageCount = 0;

      const OPS = pdfjsLib.OPS || {
        paintImageXObject: 85,
        paintInlineImageXObject: 86,
        paintImageMaskXObject: 87
      };

      for (let pageNum = 1; pageNum <= numPages; pageNum++) {
        if (typeof onProgress === 'function') {
          onProgress({
            stage: 'scanning',
            current: pageNum,
            total: numPages,
            percent: Math.round((pageNum / numPages) * 70),
            imageCount: totalImageCount
          });
        }

        const page = await pdf.getPage(pageNum);
        const ops = await page.getOperatorList();

        for (let i = 0; i < ops.fnArray.length; i++) {
          const fn = ops.fnArray[i];
          if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject) {
            const imgId = ops.argsArray[i] ? ops.argsArray[i][0] : null;
            if (!imgId) continue;

            const imgObj = await new Promise((resolve) => {
              let settled = false;
              const timer = setTimeout(() => {
                if (!settled) {
                  settled = true;
                  resolve(null);
                }
              }, 3000);

              try {
                page.objs.get(imgId, (obj) => {
                  if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    resolve(obj);
                  }
                });
              } catch (e) {
                if (!settled) {
                  settled = true;
                  clearTimeout(timer);
                  resolve(null);
                }
              }
            });

            if (!imgObj || !imgObj.width || !imgObj.height) continue;

            // Filter out zero-size artifacts
            if (imgObj.width < 1 || imgObj.height < 1) continue;

            totalImageCount++;
            const w = imgObj.width;
            const h = imgObj.height;

            // Check if matching raw original JPEG exists
            const rawKey = `${w}_${h}`;
            let rawJpegMatch = null;
            for (const [k, v] of rawJpegs.entries()) {
              if (k.startsWith(rawKey)) {
                rawJpegMatch = v;
                break;
              }
            }

            let blob = null;
            let dataUrl = '';
            let format = 'PNG';
            let rawBytes = null;

            if (rawJpegMatch && rawJpegMatch.bytes && rawJpegMatch.bytes[0] === 0xFF && rawJpegMatch.bytes[1] === 0xD8) {
              // Pristine JPEG directly from stream
              rawBytes = rawJpegMatch.bytes;
              format = 'JPEG';
              blob = new Blob([rawBytes], { type: 'image/jpeg' });
              if (typeof URL !== 'undefined' && URL.createObjectURL) {
                dataUrl = URL.createObjectURL(blob);
              }
            } else if (imgObj.data && typeof document !== 'undefined') {
              // High-fidelity Canvas rasterization to lossless PNG
              try {
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');

                let rgba;
                const kind = imgObj.kind; // 1: Grayscale, 2: RGB, 3: RGBA
                const srcData = imgObj.data;

                if (kind === 3 || srcData.length === w * h * 4) {
                  rgba = (srcData instanceof Uint8ClampedArray) ? srcData : new Uint8ClampedArray(srcData);
                } else if (kind === 2 || srcData.length === w * h * 3) {
                  rgba = new Uint8ClampedArray(w * h * 4);
                  for (let s = 0, d = 0; s < srcData.length; s += 3, d += 4) {
                    rgba[d] = srcData[s];
                    rgba[d + 1] = srcData[s + 1];
                    rgba[d + 2] = srcData[s + 2];
                    rgba[d + 3] = 255;
                  }
                } else if (kind === 1 || srcData.length === w * h) {
                  rgba = new Uint8ClampedArray(w * h * 4);
                  for (let s = 0, d = 0; s < srcData.length; s++, d += 4) {
                    const gray = srcData[s];
                    rgba[d] = gray;
                    rgba[d + 1] = gray;
                    rgba[d + 2] = gray;
                    rgba[d + 3] = 255;
                  }
                } else {
                  // Fallback
                  rgba = new Uint8ClampedArray(w * h * 4);
                  const minLen = Math.min(srcData.length, rgba.length);
                  for (let j = 0; j < minLen; j++) rgba[j] = srcData[j];
                }

                const imgData = new ImageData(rgba, w, h);
                ctx.putImageData(imgData, 0, 0);

                dataUrl = canvas.toDataURL('image/png');
                format = 'PNG';
                blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
              } catch (canvasErr) {
                console.warn('Canvas conversion warning for image', imgId, canvasErr);
              }
            }

            const sizeBytes = blob ? blob.size : (rawBytes ? rawBytes.length : 0);

            images.push({
              id: `img_p${pageNum}_${i}`,
              page: pageNum,
              width: w,
              height: h,
              format: format,
              dataUrl: dataUrl,
              blob: blob,
              rawBytes: rawBytes,
              sizeBytes: sizeBytes,
              name: `page-${pageNum}-img-${totalImageCount}.${format.toLowerCase()}`
            });
          }
        }
      }

      if (typeof onProgress === 'function') {
        onProgress({
          stage: 'done',
          current: numPages,
          total: numPages,
          percent: 100,
          imageCount: images.length
        });
      }

      return images;
    },

    /**
     * Bundle multiple extracted images into a ZIP archive
     * @param {Array<Object>} images
     * @param {string} [baseName='extracted_images']
     * @param {Function} [onProgress]
     * @returns {Promise<Blob>} ZIP file Blob
     */
    async createZip(images, baseName = 'extracted_images', onProgress = null) {
      if (typeof JSZip === 'undefined') {
        throw new Error('JSZip library is not loaded');
      }

      const zip = new JSZip();
      const cleanBase = (baseName || 'document').replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');

      for (let i = 0; i < images.length; i++) {
        const img = images[i];
        const ext = (img.format || 'png').toLowerCase();
        const padIndex = String(i + 1).padStart(String(images.length).length > 2 ? 3 : 2, '0');
        const filename = `${cleanBase}_p${img.page}_img${padIndex}.${ext}`;

        if (img.blob) {
          zip.file(filename, img.blob);
        } else if (img.rawBytes) {
          zip.file(filename, img.rawBytes);
        } else if (img.dataUrl && img.dataUrl.startsWith('data:')) {
          const base64Data = img.dataUrl.split(',')[1];
          zip.file(filename, base64Data, { base64: true });
        }
      }

      return await zip.generateAsync(
        {
          type: 'blob',
          compression: 'DEFLATE',
          compressionOptions: { level: 6 }
        },
        (metadata) => {
          if (typeof onProgress === 'function') {
            onProgress(metadata.percent);
          }
        }
      );
    }
  };

  if (typeof window !== 'undefined') {
    window.PDFTools = window.PDFTools || {};
    window.PDFTools.ExtractImages = ExtractImages;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ExtractImages;
  }
})();
