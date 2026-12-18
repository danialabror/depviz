# KlinikSehat — contoh Clean Architecture dengan dependensi melingkar

Aplikasi kecil pemesanan janji temu klinik (TypeScript) yang disusun mengikuti **Clean Architecture**, lalu **sengaja diberi dependensi melingkar** untuk demo dan pengujian DepViz.

```
src/
├── domain/          entitas, value object, interface repository, aturan bisnis   (lapisan paling dalam)
├── application/     use case, port, DTO                                          (bergantung ke domain)
├── infrastructure/  repository in-memory, adapter email, composition root         (implementasi detail)
├── presentation/    controller HTTP, routes, middleware                          (lapisan terluar)
├── shared/          utilitas umum (Result, id, logger)
└── main.ts          titik masuk aplikasi
```

**Dependency Rule:** dependensi hanya boleh mengarah ke dalam (presentation/infrastructure → application → domain). Aturan ini ditulis di `depviz.rules.json`.

## Masalah yang sengaja ditanam

| # | Siklus | Tingkat (DepViz) | Penjelasan |
|---|---|---|---|
| 1 | `application/use-cases/BookAppointment.ts` → `infrastructure/config/container.ts` → `BookAppointment.ts` | **Tinggi** (lintas folder/lapisan) | Use case mengambil `container.notifications` langsung dari composition root (pola *service locator*), padahal container sendiri membuat `BookAppointment`. Ini juga **melanggar Dependency Rule** (application → infrastructure). |
| 2 | `domain/entities/Doctor.ts` ↔ `domain/entities/Appointment.ts` | **Sedang** (2 modul, satu folder) | `Doctor.schedule()` membuat `Appointment`, sementara `Appointment.cancel()` memanggil `doctor.release()`. Dua entitas saling mengenal secara langsung. |
| 3 | `application/dto/AppointmentDto.ts` ↔ `application/dto/PatientDto.ts` | **Rendah** (hanya `import type`) | Kedua DTO saling mereferensikan tipe. Hilang saat kompilasi, tetapi menandakan model data yang saling terkait. |

Hasil yang diharapkan saat dianalisis DepViz:

- 33 file, 78 fungsi/kelas, 0 import tak terselesaikan
- 3 siklus modul: Tinggi, Sedang, Rendah
- 3 pelanggaran aturan: *Application hanya boleh bergantung pada domain & shared* (BookAppointment → container), dan dua *no-circular* (siklus Tinggi dan Sedang)
- Titik masuk: `src/main.ts`

## Cara memperbaiki (bahan pembahasan)

1. **Siklus 1:** tambahkan `NotificationPort` sebagai parameter constructor `BookAppointment` (seperti `CancelAppointment`) dan hapus import `container`. Siklus dan pelanggaran Dependency Rule hilang sekaligus.
2. **Siklus 2:** pindahkan pembuatan janji temu ke domain service atau factory (`AppointmentScheduler`) dan biarkan `Appointment` hanya menyimpan `doctorId`, sehingga hanya ada satu arah dependensi.
3. **Siklus 3:** hapus referensi `patient?: PatientDto` dari `AppointmentDto` atau pindahkan relasi ke DTO gabungan terpisah.

Setelah perbaikan, klik **Analisis ulang** di DepViz untuk memastikan siklus dan pelanggarannya hilang.

## Menjalankan aplikasinya (opsional)

```bash
npx tsx src/main.ts
```
