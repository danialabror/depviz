# Cek manual 9 sisi "Terlewat" (Excalidraw)

Untuk setiap baris: jalankan perintah `code -g ...` di Terminal (atau buka file dan baris itu di VS Code), lalu **Cmd+klik nama metode/fungsi tujuan**. Jika VS Code melompat ke fungsi tujuan yang tertulis, centang `[x]`.

Repositori: `~/Work/ta-repos/excalidraw` (commit 4a12eff).

- [ ] **1. `parseFileContents` → `decodePngMetadata`**  
  Alasan terlewat: Fungsi diambil dari hasil `await import("./image")` (import dinamis)  
  `code -g ~/Work/ta-repos/excalidraw/packages/excalidraw/data/blob.ts:39`

- [ ] **2. `JSONExportModal` → `ActionManager.renderAction`**  
  Alasan terlewat: `actionManager` adalah props bertipe ActionManager  
  `code -g ~/Work/ta-repos/excalidraw/packages/excalidraw/components/JSONExportDialog.tsx:59`

- [ ] **3. `JSONExportModal` → `ActionManager.executeAction`**  
  Alasan terlewat: `actionManager` adalah props bertipe ActionManager  
  `code -g ~/Work/ta-repos/excalidraw/packages/excalidraw/components/JSONExportDialog.tsx:68`

- [ ] **4. `deleteSelectedElements` → `Scene.getNonDeletedElementsMap`**  
  Alasan terlewat: `app.scene` bertipe Scene  
  `code -g ~/Work/ta-repos/excalidraw/packages/excalidraw/actions/actionDeleteSelected.tsx:56`

- [ ] **5. `deleteSelectedElements` → `Scene.mutateElement`**  
  Alasan terlewat: `app.scene` bertipe Scene  
  `code -g ~/Work/ta-repos/excalidraw/packages/excalidraw/actions/actionDeleteSelected.tsx:108`

- [ ] **6. `handlePositionChange` → `Scene.getNonDeletedElementsMap`**  
  Alasan terlewat: parameter `scene` bertipe Scene  
  `code -g ~/Work/ta-repos/excalidraw/packages/excalidraw/components/Stats/MultiPosition.tsx:142`

- [ ] **7. `handlePositionChange` → `Scene.triggerUpdate`**  
  Alasan terlewat: parameter `scene` bertipe Scene  
  `code -g ~/Work/ta-repos/excalidraw/packages/excalidraw/components/Stats/MultiPosition.tsx:205`

- [ ] **8. `getConstantWidthFreedrawOutline` → `LaserPointer.addPoint`**  
  Alasan terlewat: `laserPointer` = hasil `createLaserPointer()`  
  `code -g ~/Work/ta-repos/excalidraw/packages/element/src/shape.ts:1342`

- [ ] **9. `getConstantWidthFreedrawOutline` → `LaserPointer.getStrokeOutline`**  
  Alasan terlewat: `laserPointer` = hasil `createLaserPointer()`  
  `code -g ~/Work/ta-repos/excalidraw/packages/element/src/shape.ts:1344`

Jika ada yang TIDAK benar, ganti labelnya di `excalidraw-worksheet.csv` menjadi kosong/hapus barisnya dan beri tahu Claude agar Tabel 4.13 diperbarui.
