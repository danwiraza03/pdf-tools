# Catatan Perubahan (Changelog)

Format mengacu pada [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/) dan penomoran versi mengikuti [Semantic Versioning](https://semver.org/lang/id/). Daftar keterbatasan yang sudah diketahui ada di bagian *Masalah yang Diketahui* pada [README](README.md).

## [Unreleased]

### Ditambahkan

- **Progress Bar Sticky Terstandarisasi di Seluruh Halaman Alat**:
  - Penerapan kelas utilitas `.progress-sticky-top` pada `css/tool-layout.css` (`top: 76px`, `z-index: 90`, `backdrop-filter: blur(12px)`) di 15 halaman alat (`batch`, `compare`, `compress`, `extract-images`, `flatten`, `grayscale`, `jpg-to-pdf`, `merge`, `ocr`, `pdf-to-jpg`, `remove-pages`, `reorder`, `rotate`, `split`, `watermark`).
  - Menjamin indikator progres, persentase, dan tombol pembatalan selalu terlihat di bawah header saat pengguna menggulir daftar berkas atau galeri thumbnail panjang.
  - Penambahan indikator progres real-time terintegrasi pada `pages/extract-images.html` saat pemindaian raster dan kompresi berkas ZIP.

### Diperbaiki

- **Optimalisasi dan Perbaikan Profil Kompresi 150 DPI (Balanced)**:
  - Memperbaiki penanganan kompresi gambar 150 DPI pada `js/core/pdf-compress.js`: gambar dengan dimensi <= 1275 px kini tidak lagi dilewati (skip) jika ukuran biner masih besar (> 25 KB), melainkan tetap di-reencode ke JPEG 0.75 pada resolusi aslinya jika menghasilkan ukuran lebih hemat.
  - Menambahkan konfigurasi `scale: 1.5` pada `profileConfigs.balanced` serta normalisasi candidate selection untuk mencegah dimensi `NaN` saat fallback rasterisasi halaman (PASS 2).
  - Posisi progress bar pada `compress.html` dipindahkan ke bagian atas `.tool-workspace` dan dilengkapi auto-scroll halus saat kompresi dimulai.


- **Modularisasi Arsitektur CSS (`css/*.css` & `scripts/build_css.js`)**:
  - Pemecahan berkas CSS monolitik besar (`style.css` ~3.155 baris dan `tool.css` ~2.447 baris) menjadi 10 modul komponen yang terisolasi dan mudah dikelola:
    - `css/tokens.css`: `@font-face` Inter lokal dan variabel tema design tokens (Light & Dark theme).
    - `css/base.css`: CSS reset, typography, ambient mesh, utilitas umum, form controls, dan animasi.
    - `css/header.css`: Navigasi global, logo, dropdown menu, mega menu, right controls, dan mobile drawer.
    - `css/dropzone.css`: Styling area dropzone unggah berkas dan indikator interaksi hover/drag.
    - `css/card.css`: Komponen kartu, daftar antrean berkas (`#fileList`), progress bar, dan kartu hasil.
    - `css/modal.css`: Styling dialog modal terpadu berbasis Promise, toast notifications, dan palet perintah Ctrl+K.
    - `css/footer.css`: Footer terpadu dan tautan legal.
    - `css/responsive.css`: Breakpoint media queries terpusat dan target sentuh minimal 44x44px.
    - `css/tool-layout.css`: Tata letak hero halaman alat, tata letak dua kolom responsif, dan banner informasi.
    - `css/thumbnail.css`: Grid pratinjau thumbnail, pengatur halaman interaktif, efek tumpukan kertas dokumen, floating action pills, dan drop overlay layar penuh.
  - Skrip penggabung otomatis ringan (`scripts/build_css.js`) yang memaketkan modul-modul ini ke dalam berkas rollup produksi `css/style.css` dan `css/tool.css` tanpa dependensi bundler eksternal.
  - Mempertahankan kompatibilitas penuh 100% pada 28 halaman HTML tanpa request waterfall overhead di browser.
  - Penambahan suite guard verifikasi `tests/test_css_modular.js` yang terintegrasi di `tests/run_all.js` (37/37 suite lulus).
  - Pembaruan precache Service Worker (`sw-manifest.json` & `sw.js`) memuat seluruh modul CSS untuk keandalan offline 100%.

- **Web Worker Khusus Operasi Berat PDF-Lib (`js/workers/pdf-worker.js`)**:
  - Offloading operasi berat `pdf-lib` (penggabungan/merge, enkripsi/protect, flattening, rotasi, dan penghapusan halaman) ke thread latar belakang Web Worker independen.
  - Mencegah UI freeze dan lag pada browser desktop dan perangkat mobile saat memproses dokumen besar (50-200+ halaman).
  - Transferable Objects (`[ArrayBuffer]`) untuk transfer biner zero-copy berkecepatan tinggi.
  - Streaming progres real-time (`onProgress`) langsung dari worker thread.
  - Wrapper klien cerdas `js/core/pdf-worker-client.js` dengan mekanisme fallback otomatis ke main-thread jika Web Worker tidak didukung atau mengalami kendala runtime.
  - Rangkaian pengujian browser Playwright `tests/browser/test_pdf_worker.js` memvalidasi inisialisasi worker, background merge, background protect, streaming progress, dan kontrak fallback.

- **Konsolidasi Halaman Pensiun (`pages/retired.html`)**:
  - Halaman pemberitahuan pensiun terpadu yang membaca parameter URL (`?tool=<nama>`) untuk menampilkan nama fitur dan badge secara dinamis.
  - Penggantian 5 berkas HTML terpisah (`docx-to-pdf.html`, `pdf-to-docx.html`, `pdf-to-xlsx.html`, `xlsx-to-pdf.html`, `scan-pdf.html`) menjadi berkas pengalihan (redirect) minimal yang ramah bookmark pengguna lama dengan tetap mematuhi Content Security Policy (CSP).
  - Mengurangi duplikasi kode dan kebisingan arsitektur di direktori `pages/`.

- **Halaman Mandiri Extract Images (`pages/extract-images.html`)**:
  - Halaman mandiri 6 bagian untuk mengekstrak seluruh gambar raster tertanam dari dokumen PDF 100% offline di peramban.
  - Galeri pratinjau thumbnail interaktif dengan informasi resolusi dimensi asli, format (PNG/JPEG), dan estimasi ukuran berkas.
  - Kontrol seleksi fleksibel: Pilih Semua, Batal Semua, centang per gambar, dan unduh satuan langsung.
  - Pengemasan ZIP otomatis terkompresi tanpa re-encode untuk menjaga kualitas gambar asli.
  - Deteksi status dokumen tanpa gambar raster dengan tampilan empty state informatif.
  - Pendaftaran lengkap di 6 saluran navigasi (Beranda, Mega Menu, Mobile Drawer, Palet Perintah, Sitemap XML, dan Precache Service Worker).
  - Rangkaian pengujian browser Playwright `tests/browser/test_extract_images.js` memvalidasi ekstraksi multi-gambar, seleksi UI, pembuatan ZIP, empty state, dan mutation check.

- **Halaman Mandiri Compare PDF (`pages/compare.html`)**:
  - Halaman mandiri 6 bagian untuk membandingkan dua versi dokumen PDF secara 100% offline di peramban.
  - Tiga mode tampilan perbandingan: Berdampingan (Side-by-Side) dengan sinkronisasi halaman, Tumpang Tindih (Overlay) dengan slider transparansi opasitas, dan Daftar Perubahan Teks (Text Diff) baris per baris.
  - Ringkasan statistik otomatis (jumlah halaman berbeda, halaman identik, persentase kemiripan) dan unduhan laporan teks terperinci.
  - Pendaftaran lengkap di 6 saluran navigasi (Beranda, Mega Menu, Mobile Drawer, Palet Perintah, Sitemap XML, dan Precache Service Worker).
  - Rangkaian pengujian browser Playwright `tests/browser/test_compare_pdf.js` dengan verifikasi dokumen identik, deteksi perbedaan teks/visual, alur interaktif UI, dan mutation check.

- **Dukungan Multi-Berkas (Batch) PDF to JPG**:
  - Dukungan penambahan lebih dari satu berkas PDF secara bersamaan via dropzone, drag-and-drop layar penuh, maupun tombol Tambah Berkas Lagi (`#addMoreBtn`).
  - Pemrosesan batch berurutan dengan kalkulasi persentase kemajuan agregat dan label nama dokumen aktif.
  - Kartu pratinjau hasil dilengkapi nama berkas asal pada tiap halaman dan pengunduhan ZIP terpadu dengan penamaan anti-tabrakan (`filename_page_X.jpg`).

- **Peningkatan Kontrol & Antarmuka Crop PDF**:
  - Kolom input angka margin interaktif (Atas, Kanan, Bawah, Kiri) dengan pilihan satuan milimeter (`mm`) dan persentase (`%`) yang tersinkronisasi langsung dua arah dengan kotak potong visual.
  - Dukungan tombol panah keyboard (`ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight` beserta pengubah `Shift`) untuk menggeser kotak potong secara presisi.
  - Pilihan cakupan pemotongan yang fleksibel: Semua Halaman (`all`), Halaman Ini Saja (`current`), dan Rentang Halaman kustom (`range`, contoh `1, 3-5`).
  - Modal pratinjau hasil instan sebelum mengunduh (`#cropPreviewModal`) untuk memeriksa tampilan visual halaman yang telah dipotong.
  - Layar hasil pemrosesan (`#resultState`) dengan opsi Unduh PDF, Potong Berkas Lain, dan Buka di PDF Studio.
  - Banner keterangan dwibahasa peringatan redaksi: *"Bagian di luar area potong disembunyikan, bukan dihapus. Untuk menghapus isi sensitif, gunakan alat Redaksi."*
  - Modal konfirmasi kustom saat menyeret atau memilih berkas baru ketika area potong telah diatur.
- **Uji Penjaga Menu Statis (`tests/test_menu_guard.js`)**: Pengujian Node otomatis yang terdaftar di `tests/run_all.js` untuk memastikan seluruh halaman alat publik wajib terdaftar lengkap di kartu beranda, mega menu, laci menu HP, palet perintah, sitemap XML, dan Service Worker precache.
- **Rangkaian Pengujian Browser Crop PDF (`tests/browser/test_crop_pdf.js`)**: Pengujian komprehensif Playwright pada Chromium dan iPhone 13 (WebKit) yang memvalidasi CropBox tengah, halaman rotasi 90°, MediaBox offset, cakupan rentang halaman, deteksi otomatis batas isi (auto-trim), interaksi seret sentuh tanpa scroll, target sentuh >= 44px, serta mutation check pada konversi koordinat rotasi.
- **Chained Actions Antar-Alat**: Alur kerja berantai in-memory (`PDFTools.ChainedActions`) di layar hasil pemrosesan (Gabung, Kompres, Flatten, Hapus Halaman, Susun Ulang, Kunci PDF) yang memungkinkan pengguna meneruskan dokumen hasil langsung ke alat berikutnya tanpa perlu mengunduh dan mengunggah ulang.
- **Profil Test Cepat Browser (`npm run test:browser:quick`)**: Profil pengujian cepat Playwright yang mengeksekusi 24 suite browser inti dalam durasi jauh lebih singkat untuk meningkatkan kecepatan iterasi pengembangan.

### Dihapus

- Fitur Scan to PDF.
- Fitur konversi Microsoft Office client-side (Word ke PDF, PDF ke Word, Excel ke PDF, dan PDF ke Excel) demi menjaga standar akurasi dan kualitas dokumen murni tanpa server.

### Diubah

- **Tata Letak & Pratinjau Flatten PDF**: Pembaruan antarmuka Flatten PDF menggunakan struktur dua kolom responsif (`.two-col-workspace`) yang dilengkapi kanvas pratinjau langsung tiap halaman berbasis PDF.js, kontrol navigasi dokumen, dan pengaturan metode perataan yang intuitif.
- **Tata Letak Dua Kolom Protect & Unlock PDF**: Pembaruan antarmuka `pages/protect.html` dengan struktur responsif `.two-col-workspace`, dilengkapi kanvas pratinjau halaman berbasis PDF.js, navigasi multi-halaman, serta placeholder status dokumen terkunci.
- **Konsolidasi Panduan Alat Halaman**: Penambahan banner panduan dwibahasa pada halaman Hapus Halaman (`remove-pages.html`) dan Susun Ulang Halaman (`reorder.html`) dengan tautan cepat ke Gabung PDF untuk pengaturan multi-dokumen serta PDF Studio untuk penyuntingan visual lengkap.

### Diperbaiki

- Alat Crop PDF kembali tampil di semua menu (kategori `organize` dan `edit` pada kartu beranda, mega menu kolom Organize dan Edit PDF, laci menu HP, palet perintah, sitemap XML, dan precache Service Worker).
- Memperbaiki bug perhitungan posisi vertikal (`cropRect.y`) saat menyeret gagang atas (`top handle`) pada kotak potong sehingga tidak ada lagi lonjakan koordinat.
- Mendaftarkan alat Redact PDF (`redact.html`) ke dalam palet perintah (`js/components/command-palette.js`).
- PDF yang hanya dibatasi izinnya (misalnya dilarang mencetak atau menyalin) kini langsung diproses di semua alat; sebelumnya beberapa alat, seperti Kompres, menampilkan galat.
- Tombol di halaman Gabung kini menunggu sampai berkas selesai dimuat, dan pilihan Expand All atau Collapse All ikut diterapkan pada berkas yang ditambahkan kemudian.

## [1.2.0] - 2026-11-04

### Ditambahkan

- **Scan to PDF**: memotret dokumen dengan kamera, meluruskan perspektif, dan menyimpannya sebagai PDF, semuanya di perangkat Anda.
- **Mode Kompresi Seimbang (Balanced)**: Mode kompresi Seimbang yang memperkecil gambar di dalam PDF dan membiarkan teks tetap bisa dipilih.
- **Redaksi PDF Mandiri**: Redaksi PDF sebagai alat mandiri (`pages/redact.html`), memakai mesin redaksi permanen yang sama dengan Edit PDF.
- **Peringatan Layar Sentuh untuk Edit PDF (PDF Studio)**: Modal kustom ramah sentuh (`#studioTouchModalBackdrop`) yang memperingatkan pengguna perangkat layar sentuh bahwa "Edit PDF paling nyaman dipakai di komputer" dengan tombol Lanjutkan dan Batal, mencegah navigasi tidak sengaja di layar kecil tanpa menggunakan dialog bawaan browser.
- **Rangkaian Pengujian Browser Navigasi Edit PDF**: Menambahkan pengujian otomatis Playwright `test_edit_pdf_nav.js` yang memverifikasi keseragaman label dwibahasa (EN & ID), navigasi langsung di desktop tanpa modal, dan pemunculan modal peringatan pada emulasi layar sentuh.

### Diubah

- **Penyelarasan PDF Studio sebagai Alat "Edit PDF"**: Menyeragamkan label alat pada kartu beranda kategori Edit, mega menu, laci menu seluler, dan tombol header menjadi "Edit PDF" (dwibahasa EN/ID) agar konsisten dengan kata kerja aksi navigasi utama lainnya (MERGE PDF, SPLIT PDF, COMPRESS PDF, CONVERT PDF). Logika internal Studio tetap utuh tanpa modifikasi.
- **Metadata Dokumen Edit PDF**: Memperbarui judul dan deskripsi halaman `<head>` pada `pages/viewer.html` menjadi "Edit PDF — Professional PDF Editor Workspace" agar selaras dengan identitas alat baru.

## [1.1.0] - 2026-11-03

### Keamanan

- **Content Security Policy (CSP) ketat tanpa 'unsafe-eval'**: Seluruh 23 halaman HTML menerapkan kebijakan keamanan konten yang memblokir injeksi skrip eksternal, gambar pelacak, dan permintaan jaringan luar. Opsi `'unsafe-eval'` berhasil dihilangkan dengan menyetel `isEvalSupported: false` pada PDF.js di seluruh modul di luar PDF Studio.

### Ditambahkan

- **Progressive Web App (PWA) & Service Worker**: Aplikasi dapat dipasang langsung ke layar utama desktop maupun seluler dan beroperasi 100% offline setelah kunjungan pertama dengan app shell precache (~3,63 MB) dan pemberitahuan pembaruan versi baru secara interaktif.
- **Pintasan PWA & Tangkapan Layar**: Menambahkan pintasan langsung (*shortcuts*) ke Gabung PDF, Kompres PDF, dan Tanda Tangan PDF dari ikon aplikasi di OS, serta tangkapan layar pratinjau desktop dan seluler pada dialog pemasangan.
- **Tipografi Font Inter Lokal**: Menyertakan font Inter WOFF2 (`Inter-Regular`, `Inter-Medium`, `Inter-SemiBold`) secara lokal di folder `fonts/` tanpa ketergantungan pada Google Fonts eksternal.
- **Komponen Seret & Lepas (PageDrop) di Seluruh Halaman**: Berkas dapat diseret dan dilepas ke bagian layar mana pun pada semua alat. Alat banyak berkas menambahkan berkas ke antrean, sedangkan alat satu berkas mengganti berkas yang sedang dibuka dengan konfirmasi modal yang aman.
- **Penyisipan Berkas di Tengah Antrean Gabung PDF**: Menambahkan tombol untuk menyisipkan dokumen baru setelah halaman atau dokumen tertentu tanpa membongkar urutan yang sudah ada.
- **Peningkatan Putar PDF (Rotate)**: Tombol putar kiri (-90°), putar kanan (+90°), dan hapus halaman individual pada kartu pratinjau dengan notifikasi pemulihan (undo), serta modal perbesar pratinjau interaktif.
- **Peningkatan Penomoran Halaman (Page Number)**: Pratinjau penempatan nomor langsung pada kanvas PDF asli, navigasi pratinjau halaman, dan dukungan opsi font Arial.
- **Peningkatan Watermark**: Palet warna preset ala Microsoft Word, pemilih warna kustom (color picker), dan ukuran font bebas.
- **Optimasi Mesin Pencari (SEO) & Berbagi Sosial**: Tag meta deskripsi, Open Graph, Twitter Cards, canonical URL, gambar pratinjau `assets/og-image.png`, serta `sitemap.xml` otomatis di seluruh halaman publik.
- **Aksesibilitas Penuh (A11y)**: Tautan lewati ke konten (*skip-to-content*), penanda semantik (landmark), pengelolaan fokus keyboard pada dialog modal, dan rasio kontras warna standar WCAG AA diuji dengan Axe-core (0 pelanggaran).
- **Ekspansi Rangkaian Pengujian Otomatis**: Pengujian bertambah dari 13 suite menjadi 61 suite (34 suite pengujian Node.js dan 27 suite browser Playwright).

### Diubah

- **Alur Caching Service Worker Anti-Version Skew**: Berkas aplikasi milik situs sendiri (HTML, JS, CSS, font, ikon) menggunakan strategi *Network-First* dengan batas waktu jaringan 5 detik agar pengguna yang online selalu menerima versi rilis terbaru yang serasi dengan berkas HTML.
- **Pemisahan Cache Vendor OCR**: Pustaka lokal di `js/lib/**` dan aset model bahasa OCR disimpan di cache vendor persisten terpisah (`pdf-tools-vendor-v<hash>`) sehingga tidak diunduh ulang setiap ada rilis perbaikan aplikasi.
- **Lokalisasi Homepage & Navigasi 100% Dwibahasa**: Seluruh 23 deskripsi alat, tombol filter kategori, judul mega menu, tombol cancel dan batch modal, serta tautan footer diterjemahkan lengkap ke dalam bahasa Inggris dan Indonesia.
- **Area Kerja Gabung PDF Lebih Bersih**: Area pengerjaan kartu disembunyikan otomatis begitu proses penggabungan selesai, menyajikan menu unduhan yang ringkas dan tombol atur ulang untuk kembali ke tata letak sebelumnya.
- **Penyatuan Header Dokumen pada Gabung PDF**: Menyisipkan berkas baru mempertahankan satu kesatuan header dokumen agar tidak terpecah menjadi kartu terpisah.
- **Pembersihan Arsitektur Berfokus Aplikasi Web**: Menghapus dukungan lingkungan lokal `file://` dan memindahkan server pengembangan statis ke `scripts/dev-server.js`.
- **Konsolidasi Peta Jalan (Roadmap)**: Menggabungkan rencana pengembangan menjadi satu dokumen rujukan terpadu di `docs/ROADMAP.md`.

### Diperbaiki

- **Tumpang Tindih Ikon Pindah di Layar Sentuh**: Ikon drag handle pada kartu Gabung PDF di layar sentuh dipindahkan ke tepi kiri bawah pratinjau sehingga tidak lagi menutupi tombol putar, perbesar, dan hapus.
- **Rasio Kontras Judul Tanda Tangan**: Memperbaiki kontras warna teks judul pada `pages/sign.html` agar memenuhi standar aksesibilitas WCAG AA.
- **Mencegah Reload Berulang pada Service Worker**: Memperbaiki alur inisialisasi agar halaman tidak memuat ulang tanpa interaksi pengguna.

### Dihapus

- Peluncur desktop Windows (`Jalankan_PDF_Tools.bat` dan `Buka_Aplikasi.bat`).
- Penanganan khusus protokol `file://` pada modul OCR dan worker PDF.js.
- Berkas lama tidak terpakai: folder `docs/archive/`, `scripts/validate_workflow_yaml.js`, serta berkas rencana lama `docs/IMPROVEMENT_PLAN.md` dan `docs/IMPROVEMENT_ROADMAP.md`.

## [1.0.0] - 2026-10-27

Rilis stabil pertama. Seluruh pemrosesan berjalan di browser Anda; berkas tidak dikirim ke server mana pun.

### Keamanan

- **Proteksi PDF kini benar-benar mengenkripsi.** Sebelumnya opsi password diabaikan diam-diam dan berkas tetap bisa dibuka tanpa password. Sekarang hasilnya terenkripsi AES-256 dengan izin yang dipilih (cetak, salin, ubah). Buka Kunci (Unlock) juga bisa membuka PDF terenkripsi buatan aplikasi lain.
- **Redaksi permanen sungguhan.** Halaman yang ditandai kini dirender menjadi gambar dengan kotak hitam, dan semua objek tersembunyi dibuang, sehingga teks aslinya tidak bisa dipulihkan. Halaman berotasi dan suntingan yang dibuat sebelum redaksi ikut ditangani dengan benar.
- **Halaman yang dibuang tidak lagi tersimpan tersembunyi.** Pada Gabung, Hapus Halaman, Pisah/Ekstrak, dan Urutkan, isi halaman yang sengaja dibuang sebelumnya masih bisa terbawa di dalam berkas hasil sebagai "halaman hantu". Itu sudah dihapus.
- **PDF terproteksi diproses dengan benar.** Sebelumnya beberapa alat menghasilkan berkas dengan isi halaman rusak tanpa pesan error jika sumbernya terproteksi. Sekarang PDF didekripsi dulu: PDF yang hanya dibatasi izinnya langsung diproses, dan PDF ber-password meminta password lewat dialog. Password hanya ada di memori dan tidak disimpan. Hasil selalu tanpa proteksi.
- Server lokal hanya menerima koneksi dari komputer sendiri (127.0.0.1) dan kebal terhadap path traversal. Aplikasi tidak lagi memuat font atau skrip dari internet.
- Izin aksesibilitas pada PDF terkunci selalu aktif, agar pembaca layar tetap berfungsi.

### Ditambahkan

- **Watermark gambar** (PNG, JPG, atau WebP): ukuran dalam persen lebar halaman, posisi 9 titik atau ubin berulang, opasitas 1-100%, rotasi bebas, pratinjau halaman pertama sebelum diterapkan, dan pilihan rentang halaman. Berlaku juga untuk watermark teks.
- **Dialog password** untuk PDF terenkripsi (Indonesia dan Inggris).
- **Tanda tangan (Sign):** layar hasil dengan tombol "Unduh lagi", "Tanda tangani file lain", dan "Ganti file".
- **Bahasa tampilan otomatis** mengikuti bahasa browser (Indonesia atau Inggris); pilihan manual tetap diingat. Menu di HP ikut diterjemahkan, dan bahasa OCR bawaan mengikuti bahasa tampilan.
- Situs publik di GitHub Pages, lisensi MIT, dan daftar lisensi pustaka pihak ketiga (`THIRD_PARTY_NOTICES.md`).
- Rangkaian pengujian otomatis (Node dan browser dengan Chromium dan WebKit iPhone 13) yang memeriksa hasil nyata: isi PDF, piksel, dan struktur berkas.

### Diubah

- Ditambahkan pengecekan kode otomatis (ESLint) untuk menangkap variabel tak terdefinisi dan nama ganda, serta test yang memastikan operasi salin halaman tidak bergantung pada fitur khusus Node.
- **OCR dimuat saat dibutuhkan.** Membuka halaman tidak lagi mengunduh mesin dan model OCR (turun dari sekitar 25 MB menjadi 0,3 MB untuk beranda dan sekitar 3 MB untuk PDF Studio). Hanya model bahasa yang dipilih yang diunduh.
- **Gabung PDF jauh lebih hemat ukuran:** dua berkas 5,5 MB yang sebelumnya menjadi 136 MB kini sekitar 5,2 MB. Daftar isi (link internal), bookmark, dan metadata dokumen ikut terbawa ke hasil.
- Tanda tangan digital pada berkas yang ditulis ulang (Watermark, Gabung, Tanda Tangan, dan lainnya) diubah menjadi stempel visual tanpa dialog. Tanda tangan itu tidak lagi sah secara kriptografi (lihat Masalah yang Diketahui).
- **Tampilan HP dan tablet:** area sentuh minimal 44 piksel, tanpa overflow di lebar 360 sampai 430 piksel, dan menu hamburger dipakai sampai lebar 991 piksel. Daftar kartu yang bisa diurutkan (Gabung, Urutkan, JPG ke PDF, Kompres, Watermark) memakai tekan-tahan di layar sentuh. Potong (Crop) dan slider pembanding Grayscale bisa digeser dengan jari.
- Header dan navigasi disatukan menjadi satu komponen; emoji diganti ikon SVG; dialog bawaan browser diganti dialog kustom.
- PDF Studio dipecah menjadi modul-modul kecil (dari sekitar 9.900 baris menjadi sekitar 4.200 pada berkas utamanya).
- Dokumentasi disatukan menjadi satu PRD; dokumen lama dipindahkan ke arsip.

### Diperbaiki

- **Gabung PDF gagal di browser pada PDF tertentu.** Jika judul bookmark (daftar isi di panel samping) disimpan sebagai string heksadesimal UTF-16, penyalinan bookmark memakai fungsi khusus Node yang tidak ada di browser, sehingga proses berhenti dengan galat. Alat lain yang menyalin bookmark (Hapus Halaman, Pisah/Ekstrak, Urutkan, Buka Kunci) memakai kode yang sama dan ikut diperbaiki.
- **Judul bookmark rusak pada karakter di luar Latin-1.** Tanda pisah "–", tanda kutip lengkung, dan huruf non-Latin pada judul bookmark sebelumnya berubah menjadi karakter kontrol saat bookmark disalin. Kini judul tersalin utuh.
- OCR offline yang rusak sejak awal: berkas bundel mesin OCR memuat tanda kutip yang tidak di-escape sehingga jalur offline tidak pernah berjalan dan OCR hanya bekerja lewat server. Kini OCR berjalan lewat server lokal maupun dibuka langsung dari berkas.
- Grayscale yang selalu gagal karena variabel tidak terdefinisi.
- Statistik ukuran berkas yang tidak tampil di halaman Gabung.
- Tombol menu keluar layar di iPhone (lebar 390 piksel dengan layar sentuh), menu desktop yang tampil di HP pada beranda, dan overflow horizontal di halaman Batch pada Safari.
- Tombol unduh di halaman Tanda Tangan yang tertahan di "Baking signatures into PDF..." setelah unduhan selesai.
- Nilai rotasi atau opasitas nol yang diam-diam diganti nilai bawaan; kini watermark bawaannya lurus (0 derajat).
- Deklarasi ganda di PDF Studio dan galat 404 pada beranda.

### Dihapus

- Service worker (`sw.js`) yang tidak pernah aktif, font dan skrip yang dimuat dari internet (Google Fonts, jsDelivr), serta berkas sisa percobaan.

[Unreleased]: https://github.com/danwiraza03/pdf-tools/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/danwiraza03/pdf-tools/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/danwiraza03/pdf-tools/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/danwiraza03/pdf-tools/releases/tag/v1.0.0
