# DepViz — Visualisasi Dependensi Kode Berbasis Graf Interaktif

🇮🇩 [Bahasa Indonesia](#-panduan-uji-coba-untuk-peserta) · 🇬🇧 [English](#-trial-guide-for-participants)

DepViz menganalisis basis kode **JavaScript/TypeScript** secara statis, lalu menampilkannya sebagai **graf dependensi interaktif**: graf antar-file (modul), *call graph* antar-fungsi, jejak pemanggilan, dependensi melingkar beserta tingkat keparahannya, dan pelanggaran aturan arsitektur. Tujuannya membantu developer junior memahami struktur proyek baru lebih cepat. Sistem berjalan **lokal dan offline**, tanpa GPU dan tanpa layanan AI.

Implementasi Tugas Akhir *"Perancangan dan Implementasi Sistem Visualisasi Dependensi Kode Berbasis Graf Interaktif untuk Akselerasi Onboarding Developer Junior"* — Program Studi Teknik Informatika, Institut Teknologi Indonesia.

---

## 🇮🇩 Panduan uji coba untuk peserta

Terima kasih sudah bersedia mencoba DepViz! Total waktu ±30–40 menit.

### Kriteria peserta

- Pengalaman bekerja sebagai developer **0–2 tahun** (termasuk magang).
- **Belum pernah** mempelajari atau mengubah kode **Umami**.

### Yang perlu disiapkan

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) — sudah terpasang **dan sedang berjalan**.
- [Git](https://git-scm.com/downloads).
- Koneksi internet (hanya untuk langkah persiapan).

### Langkah 1 — Persiapan (±10 menit)

Buka **Terminal** (macOS/Linux) atau **PowerShell** (Windows), lalu jalankan:

```bash
# 1. Unduh DepViz
git clone https://github.com/danialabror/depviz.git

# 2. Unduh basis kode yang akan dipelajari (Umami) pada versi yang sama untuk semua peserta
git clone https://github.com/umami-software/umami.git
cd umami
git checkout dbb8d606fbd4e99220fb83bcb4abad3e0f97f42a
cd ../depviz
```

Jalankan DepViz (proses pertama ±3–5 menit):

**macOS / Linux**

```bash
PROJECT_DIR="$(cd ../umami && pwd)" docker compose up -d --build
```

**Windows (PowerShell)**

```powershell
$env:PROJECT_DIR = (Resolve-Path ..\umami).Path
docker compose up -d --build
```

Buka **<http://localhost:4173>** di browser. Ketik `/workspace/project` di kolom folder (atau klik folder **project** lalu **Pilih folder ini**), kemudian klik **Analisis** dan tunggu sampai graf muncul.

### Langkah 2 — Kerjakan 4 tugas (±15–20 menit)

Jelajahi DepViz sesukamu, lalu cari jawaban tugas berikut. **Catat jawabannya**, karena akan ditanyakan di kuesioner.

| No | Tugas | Petunjuk |
|---|---|---|
| T1 | File apa yang berada di urutan paling atas pada panel **"Mulai dari sini"**? | Panel kiri, tab **Ringkasan** |
| T2 | Di file apa fungsi **`parseRequest`** berada? | Kotak cari atau **Ctrl/⌘ + K** |
| T3 | Sebutkan **2 fungsi** yang dipanggil oleh **`checkAuth`**. | Pilih fungsinya → **Jejak pemanggilan** |
| T4 | Sebutkan **1 file** yang terlibat dalam dependensi melingkar dengan tingkat keparahan **tertinggi**. | Panel kiri, tab **Siklus** |

> Ini **bukan tes kemampuan** — yang dinilai adalah aplikasinya, bukan kamu. Kerjakan sendiri tanpa bertanya ke orang lain. Kalau tidak ketemu, cukup tulis "tidak ketemu".

### Langkah 3 — Isi kuesioner (±5 menit)

👉 **[Kuesioner Usability DepViz](https://docs.google.com/forms/d/e/1FAIpQLSdD529IVwiG5TJu2ayzoiGAg7sJD0b4I1n9PBHcdftItGX-WA/viewform)**

1. **Data peserta** — pilih lama pengalaman, jawab apakah pernah melihat kode Umami, centang persetujuan.
2. **Hasil tugas** — tulis jawaban T1–T4, perkiraan waktu, dan apakah kamu dibantu orang lain.
3. **10 pernyataan** — pilih 1 (sangat tidak setuju) sampai 5 (sangat setuju) sesuai pengalamanmu memakai DepViz. Beberapa pernyataan sengaja bernada negatif, jadi baca pelan-pelan.
4. **Pendapat dan saran** — opsional, tapi sangat membantu.

Kuesioner tidak mencatat nama atau email, jadi jawablah sejujurnya.

### Selesai

Matikan DepViz dari folder `depviz`:

```bash
docker compose down
```

### Kendala umum

| Masalah | Solusi |
|---|---|
| `Cannot connect to the Docker daemon` | Buka Docker Desktop dan tunggu sampai statusnya *running*, lalu ulangi. |
| `port is already allocated` (4173) | Ada aplikasi lain di port 4173. Tutup aplikasi itu, atau jalankan `docker compose down` lalu ulangi. |
| Halaman `localhost:4173` tidak terbuka | Tunggu beberapa detik setelah perintah selesai, lalu muat ulang halaman. Cek status dengan `docker compose ps`. |
| Folder `/workspace/project` kosong | `PROJECT_DIR` belum benar. Pastikan folder `umami` berada **sejajar** dengan folder `depviz`, lalu ulangi perintah Langkah 1. |
| Proses build gagal karena koneksi | Pastikan internet stabil, lalu jalankan ulang `docker compose up -d --build`. |

Masih ada kendala instalasi? Hubungi peneliti (Danial).

---

## 🇬🇧 Trial guide for participants

Thank you for trying DepViz! It takes about 30–40 minutes in total. *(The app and the questionnaire are in Indonesian; English hints are given below.)*

### Who can participate

- **0–2 years** of experience as a developer (internships included).
- **Never** studied or modified the **Umami** codebase.

### What you need

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) — installed **and running**.
- [Git](https://git-scm.com/downloads).
- Internet access (for setup only).

### Step 1 — Setup (~10 min)

Open **Terminal** (macOS/Linux) or **PowerShell** (Windows):

```bash
git clone https://github.com/danialabror/depviz.git
git clone https://github.com/umami-software/umami.git
cd umami
git checkout dbb8d606fbd4e99220fb83bcb4abad3e0f97f42a
cd ../depviz
```

Start DepViz (the first build takes ~3–5 min):

- **macOS / Linux:** `PROJECT_DIR="$(cd ../umami && pwd)" docker compose up -d --build`
- **Windows (PowerShell):** `$env:PROJECT_DIR = (Resolve-Path ..\umami).Path; docker compose up -d --build`

Open **<http://localhost:4173>**, type `/workspace/project` in the folder field (or click the **project** folder, then **Pilih folder ini** / *Select this folder*), then click **Analisis** (*Analyze*) and wait for the graph.

### Step 2 — Do 4 tasks (~15–20 min)

Explore freely, then find the answers below and **write them down**.

| # | Task | Hint |
|---|---|---|
| T1 | Which file is at the top of the **"Mulai dari sini"** (*Start here*) panel? | Left panel, **Ringkasan** (*Summary*) tab |
| T2 | Which file contains the function **`parseRequest`**? | Search box or **Ctrl/⌘ + K** |
| T3 | Name **2 functions** called by **`checkAuth`**. | Select it → **Jejak pemanggilan** (*Call trace*) |
| T4 | Name **1 file** in the circular dependency with the **highest** severity. | Left panel, **Siklus** (*Cycles*) tab |

> This is **not a skills test** — we are evaluating the app, not you. Please work on your own. If you can't find an answer, write "tidak ketemu" (*not found*).

### Step 3 — Fill in the questionnaire (~5 min)

👉 **[DepViz Usability Questionnaire](https://docs.google.com/forms/d/e/1FAIpQLSdD529IVwiG5TJu2ayzoiGAg7sJD0b4I1n9PBHcdftItGX-WA/viewform)**

Rate each of the 10 statements from **1 (strongly disagree)** to **5 (strongly agree)**. Some statements are worded negatively, so read carefully. The form is anonymous.

When you are done, stop DepViz with `docker compose down`. For common setup problems, see the table in the Indonesian section above.

---

## Fitur

| Fitur | Di mana |
|---|---|
| Graf dependensi interaktif dengan tata letak *force-directed* (fCoSE) | Tampilan **Graf** |
| Dua tingkat graf: **graf modul** (antar-file) dan **call graph** (antar-fungsi/kelas) | Tombol **Modul / Fungsi** |
| Mode tampilan **graf, pohon, dan tabel** | Tombol **Graf / Pohon / Tabel** |
| **Jejak pemanggilan** (*call trace*) ke hilir maupun ke hulu | Panel detail → **Jejak pemanggilan** / **Pemanggil** |
| Deteksi **dependensi melingkar** (algoritma Tarjan) dan **klasifikasi tingkat keparahan** | Tab **Siklus** |
| **Validator aturan arsitektur** (`depviz.rules.json` atau editor di aplikasi) | Tab **Aturan** |
| **Pratinjau kode** dengan penyorotan sintaks | Panel detail |
| **Pencarian fuzzy**, **penyaringan**, dan **penyorotan rantai dependensi** | Kotak cari, menu **Filter**, panel detail |
| **Command palette** (`Ctrl/⌘ + K`) dan **breadcrumb** | Header, toolbar, panel detail |
| Titik masuk (**Mulai dari sini**), **modul inti**, ekspor PNG, mode gelap | Panel kiri, toolbar |

## Menjalankan untuk proyek lain

### Docker

```bash
PROJECT_DIR=/path/ke/proyek docker compose up --build
```

Buka <http://localhost:4173>. Proyek dipasang *read-only* di `/workspace/project`; tanpa `PROJECT_DIR`, proyek contoh `sample-project/` yang dipakai. Setelah *image* dibangun, aplikasi tidak membutuhkan internet.

### Node.js (pengembangan)

Membutuhkan Node.js ≥ 20.

```bash
npm install
npm run build
npm start                 # http://127.0.0.1:4173
```

Secara bawaan hanya folder di dalam *home directory* yang boleh dianalisis; ubah dengan `WORKSPACE_ROOT=/folder npm start`. Mode pengembangan dengan *hot reload*: `npm run dev`, lalu buka <http://localhost:5173>.

## Pengujian

```bash
npm test                                            # unit & integration test (Vitest)
npm run bench:accuracy                              # precision & recall pada basis kode sintetis
npm run bench:performance                           # waktu analisis 500 / 1.000 / 2.500 / 5.000 fungsi/kelas
npm run bench:performance -- /path/proyek-nyata     # waktu analisis proyek sungguhan
npm run bench:real -- sample /path/repo --seed 2026 # sampel akurasi pada repositori nyata
npm run sus -- benchmark/sus-responses.csv          # skor System Usability Scale
```

Metode pengujian, aturan pelabelan *ground truth*, skenario *black box*, dan kuesioner SUS dijelaskan di [`docs/PENGUJIAN.md`](docs/PENGUJIAN.md). Rancangan sistem dijelaskan di [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Struktur proyek

```
depviz/
├── backend/                 Node.js + TypeScript
│   ├── src/analyzer/        mesin analisis statis (scanner, Babel Parser, TypeScript Compiler API, Tarjan, aturan)
│   ├── src/api/server.ts    server HTTP lokal (Fastify)
│   ├── src/bench/           skrip pengujian akurasi, kinerja, dan SUS
│   └── tests/               Vitest
├── web/                     React + TypeScript + Vite + Tailwind CSS + Cytoscape.js
├── benchmark/               proyek uji sintetis, ground truth, dan lembar kerja akurasi
├── sample-project/          proyek contoh untuk demo
├── docs/                    ARCHITECTURE.md, PENGUJIAN.md
├── scripts/                 skrip pengujian di laptop uji dan pembuat kuesioner SUS
├── Dockerfile
└── docker-compose.yml
```

## Aturan arsitektur

Letakkan `depviz.rules.json` di root proyek yang dianalisis (contoh: `sample-project/depviz.rules.json`):

```json
{
  "layers": [
    { "name": "ui", "pattern": "src/components/**" },
    { "name": "services", "pattern": "src/services/**" },
    { "name": "utils", "pattern": "src/utils/**" }
  ],
  "rules": [
    { "name": "Utils harus independen", "from": "utils", "disallow": ["services", "ui"] },
    { "from": "ui", "allow": ["services", "utils"] },
    { "type": "no-circular", "minSeverity": "medium" },
    { "type": "max-dependencies", "max": 10, "severity": "warning" },
    { "type": "no-orphans", "severity": "warning" }
  ]
}
```

## Keterbatasan

- Analisis bersifat statis dan sintaktis. Pemanggilan yang tujuannya hanya dapat ditentukan melalui inferensi tipe (misalnya metode pada parameter bertipe kelas tertentu) belum terdeteksi.
- Pemanggilan dinamis (`obj[name]()`, `eval`, injeksi dependensi berbasis string) tidak dapat dilacak.
- Berkas di atas 50.000 baris dilewati.
