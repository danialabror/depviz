# Rancangan Sistem DepViz

Dokumen ini menjelaskan rancangan sistem yang diimplementasikan, disusun agar dapat diolah menjadi bagian **BAB 3 METODE** (perancangan sistem, arsitektur, alur proses teknis) pada model proses Waterfall.

## 1. Kebutuhan sistem

### 1.1 Kebutuhan fungsional

| Kode | Kebutuhan | Implementasi |
|---|---|---|
| KF-01 | Sistem menerima path folder proyek JS/TS di komputer lokal dan menganalisisnya | `POST /api/analyze`, `analyzer/analyze.ts` |
| KF-02 | Sistem membangun **graf modul** (dependensi antar-file: `import`, `export … from`, `require`, `import()` dinamis) | `extract.ts`, `resolver.ts` |
| KF-03 | Sistem membangun **call graph** (pemanggilan, instansiasi `new`, render JSX, dan referensi fungsi antar-fungsi/kelas/metode) | `extract.ts`, `analyze.ts` |
| KF-04 | Sistem menampilkan graf interaktif dengan tata letak *force-directed* | `web/…/GraphView.tsx` (Cytoscape.js + fCoSE) |
| KF-05 | Sistem menyediakan mode tampilan **graf, pohon, dan tabel** | `GraphView`, `TreeView`, `TableView` |
| KF-06 | Sistem menampilkan **jejak pemanggilan** sebuah fungsi (ke hilir/callee maupun ke hulu/caller) dengan kedalaman yang dapat diatur | `callTrace()` di `lib/graphIndex.ts`, tata letak hierarkis dagre |
| KF-07 | Sistem mendeteksi **dependensi melingkar** dan mengklasifikasikan tingkat keparahannya | `graph.ts` (Tarjan SCC) |
| KF-08 | Sistem memvalidasi **aturan arsitektur** yang ditentukan pengguna | `rules.ts`, tab *Aturan* |
| KF-09 | Sistem menampilkan **pratinjau kode** dengan penyorotan sintaks | `CodePreview.tsx`, `GET /api/file` |
| KF-10 | Sistem menyediakan **pencarian fuzzy** file dan fungsi | Fuse.js di `Toolbar`, `TableView`, `CommandPalette` |
| KF-11 | Sistem menyediakan **penyaringan** dan **penyorotan rantai dependensi** | menu *Filter*, `chain()` |
| KF-12 | Sistem menyediakan navigasi **command palette** dan **breadcrumb** | `CommandPalette.tsx`, `Breadcrumb`, `ScopeBreadcrumb` |

### 1.2 Kebutuhan non-fungsional

| Kode | Kebutuhan | Cara pemenuhan |
|---|---|---|
| KNF-01 | Kinerja: basis kode hingga 5.000 fungsi/kelas dianalisis < 5 detik | Parser Babel (cepat, tanpa type-checking), parsing paralel di semua inti CPU (`worker_threads`), resolusi modul dengan cache, Tarjan O(V+E) iteratif |
| KNF-02 | Berjalan lokal dan offline | Server di `127.0.0.1`; semua aset (font, ikon, library) dibundel; tidak ada request eksternal |
| KNF-03 | Tidak memerlukan GPU/perangkat keras khusus | Rendering graf berbasis Canvas 2D (Cytoscape.js) |
| KNF-04 | Dijalankan dengan Docker | `Dockerfile` multi-stage, `docker-compose.yml` |
| KNF-05 | Keamanan kode sumber | Kode tidak pernah dikirim keluar; analisis dibatasi pada `WORKSPACE_ROOT`; folder proyek di-mount *read-only* |
| KNF-06 | Kegunaan bagi developer junior | Antarmuka berbahasa Indonesia, daftar "Mulai dari sini", diukur dengan SUS |

## 2. Arsitektur

Arsitektur client–server lokal tiga lapis:

```
┌──────────────────────────── Browser (localhost) ─────────────────────────────┐
│  React SPA                                                                   │
│  ┌──────────┐ ┌───────────────┐ ┌───────────┐ ┌─────────────┐ ┌───────────┐  │
│  │ Sidebar  │ │ Graf/Pohon/   │ │  Panel    │ │  Command    │ │  Store    │  │
│  │ ringkasan│ │ Tabel         │ │  detail + │ │  palette    │ │ (context) │  │
│  │ siklus,  │ │ (Cytoscape.js)│ │ pratinjau │ │  (cmdk +    │ │ + indeks  │  │
│  │ aturan   │ │               │ │  kode     │ │  Fuse.js)   │ │   graf    │  │
│  └──────────┘ └───────────────┘ └───────────┘ └─────────────┘ └───────────┘  │
└───────────────────────────────────▲──────────────────────────────────────────┘
                                    │ HTTP JSON (REST)
┌───────────────────────────────────┴──────────── Node.js (Fastify) ───────────┐
│  API: /api/analyze  /api/result  /api/file  /api/rules  /api/browse          │
│  ┌──────────────────────────── Mesin analisis ──────────────────────────────┐ │
│  │ Scanner → Extractor (Babel Parser) → Resolver (TypeScript Compiler API)  │ │
│  │        → Graph builder → Tarjan SCC + severity → Rule validator          │ │
│  └──────────────────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────▲──────────────────────────────────────────┘
                                    │ baca file (read-only)
                         Folder proyek JS/TS milik pengguna
```

Hasil analisis disimpan di memori server (tidak memakai basis data) karena graf selalu dapat dibangun ulang dari kode sumber dan bersifat hanya-baca.

## 3. Alur proses analisis

```
Path proyek
   │
   ▼
1. SCAN      – telusuri folder; ambil .ts .tsx .mts .cts .js .jsx .mjs .cjs
               lewati node_modules, dist, build, .git, coverage, file *.d.ts, *.min.js,
               file > 50.000 baris
   │
   ▼
2. PARSE     – per file: Babel Parser → Abstract Syntax Tree (AST)
               • deklarasi → simpul graf (fungsi, kelas, metode, arrow function)
               • import / export / require / import() → calon edge modul + tabel ekspor
               • call site (f(), obj.m(), new C(), <Comp/>, f sebagai nilai) → calon edge fungsi
   │
   ▼
3. RESOLVE   – TypeScript Compiler API (ts.resolveModuleName) membaca tsconfig/jsconfig:
               alias "paths", baseUrl, file index, substitusi ekstensi, paket node_modules
               • specifier → file proyek | paket eksternal | tidak terselesaikan
               • call site → simbol target dengan menelusuri tabel ekspor (re-export,
                 export *, export * as ns), pewarisan kelas, instance (new X / anotasi tipe)
   │
   ▼
4. GRAPH     – graf modul + call graph
               • Tarjan SCC → dependensi melingkar + jalur konkret (BFS) + tingkat keparahan
               • validasi aturan arsitektur
   │
   ▼
AnalysisResult (JSON) → antarmuka web
```

### 3.1 Pembagian peran Babel Parser dan TypeScript Compiler API

Babel Parser dipakai untuk membangun AST semua file karena cepat, toleran terhadap error (`errorRecovery`), dan mendukung JavaScript, TypeScript, JSX, dan CommonJS dalam satu parser. TypeScript Compiler API dipakai untuk **resolusi modul**, karena hanya compiler TypeScript yang menerapkan aturan resolusi yang sama dengan editor dan bundler (alias `paths`, `baseUrl`, `moduleResolution`, `exports` pada `package.json`). *Type checker* TypeScript sengaja tidak dipakai karena biayanya tinggi untuk target waktu < 5 detik; konsekuensinya dijelaskan pada bagian Keterbatasan.

## 4. Model data

```
ModuleNode  { id (path relatif), folder, name, language, loc, symbols[], externals[], isEntry }
SymbolNode  { id ("file#Kelas.metode"), name, qualifiedName, kind, module, startLine, endLine, exported, parent? }
ModuleEdge  { source, target, kind: import|reexport|require|dynamic, specifiers[], typeOnly, line }
CallEdge    { source, target, kind: call|new|jsx|ref, lines[] }
Cycle       { id, level: module|call, nodes[], path[], severity, typeOnly, crossFolder, reason }
RuleViolation { rule, severity: error|warning, source, target?, message }
```

Definisi lengkap: `backend/src/analyzer/types.ts`.

## 5. Algoritma

### 5.1 Deteksi dependensi melingkar — Tarjan

Siklus pada graf berarah identik dengan *strongly connected component* (SCC) berukuran ≥ 2 atau simpul dengan *self-loop*. Algoritma Tarjan menemukan seluruh SCC dalam satu penelusuran DFS dengan kompleksitas **O(V + E)**. Implementasi dibuat **iteratif** (stack eksplisit) agar rantai dependensi yang sangat panjang tidak menyebabkan *stack overflow* (diuji dengan rantai 50.000 simpul). Untuk setiap SCC dicari satu jalur tertutup terpendek dengan BFS agar developer melihat urutan konkret `A → B → C → A`.

Graf modul dianalisis dua kali: hanya dengan edge runtime (tanpa `import type`), lalu dengan semua edge. SCC yang hanya muncul pada analisis kedua adalah siklus yang hanya melalui `import type`.

### 5.2 Klasifikasi tingkat keparahan

| Tingkat | Siklus modul | Alasan |
|---|---|---|
| **Kritis** | runtime, ≥ 6 modul | komponen besar yang saling terkunci, sulit dipecah |
| **Tinggi** | runtime, 3–5 modul; atau 2 modul **lintas folder** | melanggar batas lapisan/fitur |
| **Sedang** | runtime, 2 modul dalam folder yang sama | kopling erat lokal |
| **Rendah** | hanya melalui `import type` | hilang saat kompilasi, tidak memengaruhi urutan inisialisasi |

| Tingkat | Siklus call graph |
|---|---|
| **Info** | rekursi langsung (fungsi memanggil dirinya sendiri) |
| **Rendah** | rekursi tidak langsung dalam satu modul |
| **Sedang** | rekursi tidak langsung lintas modul |

Dasar: siklus yang lebih besar dan melintasi batas arsitektur berkorelasi dengan perubahan kode yang lebih sering dan lebih luas (Sas et al., 2022).

### 5.3 Validator aturan arsitektur

Aturan dibaca dari `depviz.rules.json` atau dari editor pada aplikasi. `layers` memberi nama pada kelompok file (pola glob); setiap aturan diuji terhadap edge graf modul:

- `{ from, disallow }` — pelanggaran bila modul di `from` mengimpor modul di salah satu target.
- `{ from, allow }` — pelanggaran bila modul di `from` mengimpor modul di luar daftar.
- `{ type: "no-circular", minSeverity }` — pelanggaran untuk setiap siklus modul dengan keparahan ≥ ambang.
- `{ type: "max-dependencies", max }` — pelanggaran bila fan-out sebuah modul > `max`.
- `{ type: "no-orphans" }` — pelanggaran untuk modul tanpa dependensi masuk maupun keluar.

Edge `import type` diabaikan secara bawaan (`ignoreTypeOnly: true`).

### 5.4 Penyorotan rantai dan jejak pemanggilan

- **Rantai dependensi**: BFS dari simpul terpilih mengikuti edge keluar (hilir), edge masuk (hulu), atau keduanya, dengan batas kedalaman 1, 2, 3, atau tanpa batas.
- **Jejak pemanggilan**: DFS pada call graph dari fungsi terpilih dengan batas kedalaman; simpul yang sudah muncul di cabang yang sama ditandai *rekursif* agar penelusuran berhenti. Ditampilkan sebagai pohon (panel detail) dan graf hierarkis (tata letak dagre).

### 5.5 Parsing paralel

Parsing dan penelusuran AST per file saling independen, sehingga file dibagi ke beberapa *worker thread* (sebanyak inti CPU, maksimal 8) dengan penyeimbangan beban berdasarkan ukuran file (file terbesar lebih dulu ke worker dengan beban terkecil). Proyek kecil (< 120 file) tetap diproses di thread utama karena biaya menyalakan worker lebih besar daripada penghematannya. Worker dinyalakan dan "dipanaskan" saat server mulai. Hasil analisis paralel identik dengan analisis satu thread (diverifikasi dengan *hash* daftar edge dan siklus).

### 5.6 Tampilan graf untuk proyek besar (progressive disclosure)

Menampilkan ratusan file sekaligus menghasilkan graf yang menumpuk dan sulit dibaca, sehingga menambah beban kognitif ekstrinsik. Karena itu, bila cakupan berisi lebih dari 80 file, graf modul otomatis beralih ke **ringkasan per folder**:

1. Mulai dari folder cakupan (turun otomatis melewati folder yang menjadi satu-satunya anak, misalnya `src/`).
2. Kelompokkan file per subfolder tingkat pertama.
3. Pecah folder terbesar menjadi subfoldernya selama jumlah simpul tetap ≤ 40.
4. Edge antar-file digabung menjadi satu edge antar-folder dengan ketebalan logaritmik sesuai jumlah import; edge tetap ditandai bila mengandung siklus atau pelanggaran aturan.

Pengguna membuka folder dengan klik ganda dan kembali lewat breadcrumb. Mode dapat diubah di menu *Filter* (Otomatis / Ringkas per folder / Semua file). Pada graf besar (> 250 simpul), edge diredupkan dan label hanya muncul saat diperbesar; kotak folder ditiadakan di atas 150 simpul karena satu kotak raksasa justru memampatkan tata letak.

## 6. Teknologi dan alasan pemilihan

| Lapisan | Teknologi | Alasan |
|---|---|---|
| Parsing | **Babel Parser** | Satu parser untuk JS, TS, JSX, CommonJS; cepat; tetap menghasilkan AST walau ada error sintaks |
| Resolusi modul | **TypeScript Compiler API** | Aturan resolusi identik dengan editor/bundler (alias `paths`, index, ekstensi, `exports`) |
| Server | **Node.js + Fastify** | Bahasa yang sama dengan kode yang dianalisis; TypeScript Compiler API hanya tersedia di Node.js; Fastify ringan |
| Penyimpanan | **Memori + JSON** | Graf bersifat hanya-baca dan dapat dibangun ulang; tidak perlu basis data |
| Visualisasi | **Cytoscape.js + fCoSE + dagre** | Mendukung ribuan simpul, *compound node* (folder/file), tata letak force-directed dan hierarkis, ekspor PNG |
| Antarmuka | **React + TypeScript + Vite + Tailwind CSS** | Ekosistem luas, *type-safe*, build cepat |
| Pencarian | **Fuse.js** | Pencarian fuzzy tanpa server |
| Command palette | **cmdk** | Komponen palet perintah yang aksesibel |
| Pratinjau kode | **highlight.js** | Ringan, bekerja offline |
| Pengujian | **Vitest**, **Playwright** | Unit/regression test dan pengujian antarmuka |
| Distribusi | **Docker** | Lingkungan seragam, sesuai Batasan Masalah butir e |

## 7. API

| Method | Endpoint | Keterangan |
|---|---|---|
| GET | `/api/health` | status server, root workspace, proyek bawaan |
| GET | `/api/browse?dir=` | daftar subfolder (pemilih folder) |
| POST | `/api/analyze` `{ path }` | analisis proyek, mengembalikan `AnalysisResult` |
| GET | `/api/result` | hasil analisis terakhir |
| GET | `/api/file?module=` | isi file untuk pratinjau kode |
| POST | `/api/rules` `{ rules, save? }` | validasi ulang aturan tanpa parsing ulang; opsional simpan ke proyek |

## 8. Keterbatasan

1. Resolusi pemanggilan bersifat sintaktis. Target yang hanya dapat diketahui melalui inferensi tipe (nilai kembalian fungsi, parameter callback tanpa anotasi) tidak terdeteksi.
2. Pemanggilan dinamis (`obj[key]()`, `eval`, DI berbasis string) tidak dapat dilacak oleh analisis statis.
3. Hanya JavaScript/TypeScript (Batasan Masalah butir a).
4. Graf di atas 1.500 simpul meminta konfirmasi sebelum dirender agar antarmuka tetap responsif; pengguna diarahkan mempersempit cakupan.
