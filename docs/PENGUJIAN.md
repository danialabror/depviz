# Rancangan Pengujian

Pengujian mengikuti BAB 1 (Tujuan Penelitian b dan c, Sistematika BAB 4): pengujian fungsional, akurasi deteksi dependensi (precision & recall), kinerja waktu analisis, operasi tanpa koneksi internet, dan usability (SUS).

## 1. Pengujian fungsional (black-box)

Gunakan `sample-project/` (sengaja berisi siklus dan pelanggaran aturan). Isi kolom *Hasil* saat pengujian.

| No | Skenario | Langkah | Hasil yang diharapkan |
|---|---|---|---|
| F-01 | Analisis proyek | Masukkan path `sample-project`, klik **Analisis** | Graf modul tampil; ringkasan: 25 file, 38 fungsi/kelas |
| F-02 | Path tidak valid | Masukkan path yang tidak ada | Pesan "Folder tidak ditemukan" |
| F-03 | Path di luar workspace | Masukkan `/etc` | Pesan path harus berada di dalam workspace |
| F-04 | Graf force-directed | Buka tampilan **Graf**, level **Modul** | Simpul dikelompokkan per folder, dapat di-zoom/geser/drag |
| F-05 | Call graph | Klik **Fungsi** | Simpul fungsi/kelas/metode dan edge pemanggilan |
| F-06 | Mode pohon | Klik **Pohon**, pilih `orderService.ts` | Struktur folder dan pohon dependensi; siklus ditandai "siklus" |
| F-07 | Mode tabel | Klik **Tabel**, urutkan kolom *Dipakai oleh* | Tabel terurut; klik baris memilih simpul |
| F-08 | Jejak pemanggilan | Pilih `handleCheckout` → **Jejak pemanggilan** | Graf hierarkis + pohon jejak sampai `OrderService.confirmPayment` |
| F-09 | Arah jejak | Pada jejak, klik **Balik arah** | Menampilkan pemanggil |
| F-10 | Deteksi siklus | Buka tab **Siklus** | 3 siklus modul: Tinggi (auditService↔logger), Sedang (orderService↔paymentService), Rendah (category↔product, import type) |
| F-11 | Sorot siklus | Klik kartu siklus | Simpul di luar siklus diredupkan, edge siklus disorot |
| F-12 | Validator aturan | Buka tab **Aturan** | 5 pelanggaran dari `depviz.rules.json` |
| F-13 | Ubah aturan | Hapus satu aturan di editor → **Validasi** | Jumlah pelanggaran berkurang tanpa analisis ulang |
| F-14 | Aturan tidak valid | Tulis JSON rusak → **Validasi** | Pesan kesalahan JSON |
| F-15 | Pratinjau kode | Pilih `OrderService.checkout` | Kode tampil, baris fungsi disorot, baris pemanggilan ditandai |
| F-16 | Pencarian fuzzy | Ketik `pricng` (salah ketik) di kotak cari | `pricingService.ts` tetap ditemukan |
| F-17 | Filter | Menu **Filter** → *Sembunyikan import type* | Edge putus-putus hilang |
| F-18 | Sorot rantai | Pilih `logger.ts`, **Hulu**, kedalaman *semua* | Semua modul yang bergantung pada logger disorot |
| F-19 | Command palette | Tekan `Ctrl/⌘+K`, ketik "tabel" | Perintah *Tampilan: Tabel* dapat dijalankan |
| F-20 | Breadcrumb | Pilih fungsi, klik segmen `services` pada breadcrumb | Cakupan graf terbatas pada `src/services` |
| F-21 | Ekspor PNG | Klik ikon unduh | File PNG graf terunduh |
| F-22 | Docker | `docker compose up --build` | Aplikasi tersedia di `http://localhost:4173` |

## 2. Akurasi deteksi dependensi (precision & recall)

```bash
npm run bench:accuracy -- --verbose
```

Setiap folder di `benchmark/fixtures/` berisi kode sumber dan `expected.json` (ground truth) yang **dilabeli secara manual** dengan membaca kode, bukan dari keluaran sistem.

**Definisi yang dipakai saat pelabelan:**

- **Dependensi modul** A → B: A memiliki `import`, `import type`, `export … from`, `export *`, `require()`, atau `import()` dinamis dengan string literal yang merujuk ke file B di dalam proyek.
- **Dependensi fungsi** f → g: di dalam badan deklarasi f (fungsi, kelas, metode, arrow function tingkat modul, metode objek literal), g dipanggil, diinstansiasi (`new`), dirender sebagai JSX, atau dirujuk sebagai nilai (misalnya callback, `extends`). Pemanggilan di luar badan fungsi (tingkat modul) tidak dihitung. Metode warisan dirujuk ke kelas yang mendeklarasikannya. `module.exports = function …` diberi nama simbol `default`.
- **Dependensi melingkar**: kumpulan simpul (modul atau fungsi) yang membentuk SCC.

```
precision = TP / (TP + FP)        recall = TP / (TP + FN)        F1 = 2PR / (P + R)
```

Hasil di lingkungan pengembangan:

| Jenis | TP | FP | FN | Precision | Recall |
|---|---|---|---|---|---|
| Dependensi modul | 29 | 0 | 0 | 100% | 100% |
| Dependensi fungsi | 40 | 0 | 3 | 100% | 93,0% |
| Dependensi melingkar | 8 | 0 | 0 | 100% | 100% |

Ketiga *false negative* memerlukan inferensi tipe (nilai kembalian `Circle.unit()`, objek hasil `new mod.Circle()`, parameter callback `shapes.map((s) => s.describe())`).

**Saran untuk BAB 4:** tambahkan minimal satu proyek open-source nyata (mis. salah satu repositori JS/TS berukuran 500–5.000 fungsi). Pilih sampel acak file/fungsi, labeli dependensinya secara manual ke `expected.json` dengan definisi di atas, lalu jalankan `npm run bench:accuracy -- path/ke/folder`. Fixture bawaan mencakup pola-pola sintaks; sampel proyek nyata menunjukkan akurasi pada kode sehari-hari.

## 3. Kinerja waktu analisis

```bash
npm run bench:performance                    # proyek sintetis 500, 1.000, 2.500, 5.000 fungsi/kelas
npm run bench:performance -- /path/proyek    # proyek nyata
```

Setiap proyek dianalisis 1× pemanasan + 5× pengukuran (`RUNS=10 npm run bench:performance` untuk mengubah). Waktu diukur dari pemindaian sampai validasi aturan (`stats.timings.totalMs`). Contoh hasil (Node 22, Intel Xeon 2,8 GHz):

| Fungsi/kelas | File | Baris | Rata-rata | Maks | < 5 detik |
|---|---|---|---|---|---|
| 500 | 25 | 3.092 | 163 ms | 222 ms | ya |
| 1.000 | 50 | 6.193 | 240 ms | 267 ms | ya |
| 2.500 | 125 | 15.490 | 556 ms | 693 ms | ya |
| 5.000 | 250 | 30.990 | 1.090 ms | 1.137 ms | ya |

Catat spesifikasi laptop Anda (CPU, RAM, OS, versi Node/Docker) saat menjalankan ulang untuk BAB 4.

Proyek sintetis memiliki file pendek. **Wajib uji juga minimal satu proyek open-source nyata**, karena ukuran file sangat memengaruhi waktu parsing. Contoh pada lingkungan pengembangan (CPU 2 inti, Intel Xeon 2,8 GHz) dengan repositori `excalidraw` (710 file, 3.300 fungsi/kelas, ±232 ribu baris): ±5,9 detik dengan 1 thread pada analisis pertama, ±3,6 detik setelah worker hangat. Pada laptop dengan lebih banyak inti CPU, waktu ini akan lebih singkat karena parsing berjalan paralel. Gunakan `ANALYZER_WORKERS=1 npm run bench:performance -- <path>` untuk membandingkan dengan satu thread.

## 4. Operasi tanpa koneksi internet

1. Build image saat online: `docker compose build`.
2. Matikan Wi-Fi/LAN.
3. Jalankan `docker compose up`, buka `http://localhost:4173`, analisis proyek, coba semua tampilan.
4. Di DevTools → *Network*, pastikan tidak ada request selain ke `localhost`.

Semua library, ikon, dan font dibundel ke dalam aplikasi; tidak ada CDN atau layanan eksternal.

## 5. Usability — System Usability Scale (SUS)

Responden: developer junior (pengalaman 0–2 tahun). Setelah menyelesaikan beberapa tugas eksplorasi pada sistem (mis. "temukan file yang paling banyak dipakai", "telusuri alur `handleCheckout`", "sebutkan dependensi melingkar dengan keparahan tertinggi"), responden mengisi 10 pernyataan berikut dengan skala 1 (sangat tidak setuju) – 5 (sangat setuju).

| No | Pernyataan |
|---|---|
| P1 | Saya berpikir akan sering menggunakan sistem ini. |
| P2 | Saya merasa sistem ini terlalu rumit untuk digunakan. |
| P3 | Saya merasa sistem ini mudah digunakan. |
| P4 | Saya membutuhkan bantuan orang teknis untuk dapat menggunakan sistem ini. |
| P5 | Saya merasa fitur-fitur pada sistem ini terintegrasi dengan baik. |
| P6 | Saya merasa ada terlalu banyak ketidakkonsistenan pada sistem ini. |
| P7 | Saya rasa kebanyakan orang akan cepat belajar menggunakan sistem ini. |
| P8 | Saya merasa sistem ini sangat merepotkan untuk digunakan. |
| P9 | Saya merasa sangat percaya diri menggunakan sistem ini. |
| P10 | Saya perlu mempelajari banyak hal sebelum dapat menggunakan sistem ini. |

Masukkan jawaban ke CSV (format: `benchmark/sus-responses.example.csv`) lalu:

```bash
npm run sus -- benchmark/sus-responses.csv
```

Skor per responden = ((Σ (P ganjil − 1)) + (Σ (5 − P genap))) × 2,5. Skrip menampilkan skor per responden, rata-rata, simpangan baku, dan interpretasi (acceptable ≥ 70; rata-rata acuan 68).

> Catatan: BAB 1 tidak menjanjikan wawancara atau survei besar. Jumlah responden SUS dapat disesuaikan dengan ketersediaan developer junior dan dijelaskan di BAB 3.
