# TokoKita (sample project)

Proyek contoh kecil untuk demo dan pengujian fungsional. Sengaja berisi:

- dependensi melingkar runtime 2 modul satu folder (`orderService` ↔ `paymentService`)
- dependensi melingkar lintas folder (`utils/logger` → `services/auditService` → `utils/logger`)
- dependensi melingkar yang hanya melalui `import type` (`models/product` ↔ `models/category`)
- pelanggaran aturan arsitektur (utils bergantung pada services, komponen mengakses repository, repository mengimpor service)
- alias path `@/*`, barrel `index.ts`, `export *`, CommonJS (`.cjs`), `import()` dinamis, komponen JSX, pewarisan class
