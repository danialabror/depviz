/**
 * Membuat Google Form kuesioner SUS + Google Sheet hasil (dengan skor SUS otomatis).
 * Cara pakai: buka https://script.google.com → Proyek baru → tempel seluruh isi file ini
 * → pilih fungsi buatFormSUS → Jalankan → izinkan akses. Tautan Form dan Sheet muncul di Log eksekusi.
 */
function buatFormSUS() {
  var BASIS_KODE = 'Umami';

  // ---------- 1. Google Form ----------
  var form = FormApp.create('Kuesioner Usability DepViz (SUS)');
  form.setDescription(
    'Kuesioner ini merupakan bagian dari Tugas Akhir "Perancangan dan Implementasi Sistem Visualisasi ' +
    'Dependensi Kode Berbasis Graf Interaktif untuk Akselerasi Onboarding Developer Junior" ' +
    '(Teknik Informatika, Institut Teknologi Indonesia).\n\n' +
    'Isi kuesioner ini SETELAH Anda menyelesaikan tugas penjelajahan basis kode ' + BASIS_KODE +
    ' menggunakan DepViz. Tidak ada jawaban benar atau salah. Jawaban hanya digunakan untuk ' +
    'penelitian dan ditampilkan tanpa nama. Waktu pengisian sekitar 5 menit.');
  form.setCollectEmail(false);
  form.setLimitOneResponsePerUser(false);
  form.setProgressBar(true);
  form.setConfirmationMessage('Terima kasih atas partisipasi Anda!');

  // Bagian 1: data peserta
  form.addSectionHeaderItem().setTitle('Data peserta');
  form.addTextItem().setTitle('Kode peserta').setHelpText('Diisi sesuai kode dari peneliti, misalnya P1, P2, ... P12.').setRequired(true);
  form.addMultipleChoiceItem().setTitle('Lama pengalaman bekerja sebagai developer')
    .setChoiceValues(['Belum bekerja / magang', 'Kurang dari 1 tahun', '1–2 tahun', 'Lebih dari 2 tahun'])
    .setRequired(true);
  form.addMultipleChoiceItem().setTitle('Apakah Anda pernah mempelajari atau mengubah kode ' + BASIS_KODE + ' sebelum pengujian ini?')
    .setChoiceValues(['Tidak pernah', 'Pernah'])
    .setRequired(true);
  form.addCheckboxItem().setTitle('Persetujuan')
    .setChoiceValues(['Saya bersedia jawaban saya digunakan untuk keperluan penelitian Tugas Akhir ini tanpa mencantumkan nama.'])
    .setRequired(true);

  // Bagian 2: 10 pernyataan SUS (Brooke, 1996)
  form.addPageBreakItem().setTitle('System Usability Scale')
    .setHelpText('Pilih angka yang paling sesuai dengan pengalaman Anda menggunakan DepViz. ' +
                 '1 = Sangat tidak setuju, 5 = Sangat setuju.');
  var sus = [
    'Saya berpikir akan sering menggunakan sistem ini.',
    'Saya merasa sistem ini terlalu rumit untuk digunakan.',
    'Saya merasa sistem ini mudah digunakan.',
    'Saya membutuhkan bantuan orang teknis untuk dapat menggunakan sistem ini.',
    'Saya merasa fitur-fitur pada sistem ini terintegrasi dengan baik.',
    'Saya merasa ada terlalu banyak ketidakkonsistenan pada sistem ini.',
    'Saya rasa kebanyakan orang akan cepat belajar menggunakan sistem ini.',
    'Saya merasa sistem ini sangat merepotkan untuk digunakan.',
    'Saya merasa sangat percaya diri menggunakan sistem ini.',
    'Saya perlu mempelajari banyak hal sebelum dapat menggunakan sistem ini.'
  ];
  for (var i = 0; i < sus.length; i++) {
    form.addScaleItem().setTitle('P' + (i + 1) + '. ' + sus[i])
      .setBounds(1, 5).setLabels('Sangat tidak setuju', 'Sangat setuju').setRequired(true);
  }

  // Bagian 3: pertanyaan terbuka
  form.addPageBreakItem().setTitle('Pendapat Anda');
  form.addParagraphTextItem().setTitle('Fitur DepViz apa yang paling membantu Anda memahami basis kode? Mengapa?');
  form.addParagraphTextItem().setTitle('Bagian mana yang paling membingungkan atau sulit digunakan?');
  form.addParagraphTextItem().setTitle('Saran untuk perbaikan DepViz');

  // ---------- 2. Google Sheet hasil ----------
  var ss = SpreadsheetApp.create('Hasil SUS DepViz');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  SpreadsheetApp.flush();
  Utilities.sleep(3000);
  ss = SpreadsheetApp.openById(ss.getId());

  var resp = null;
  ss.getSheets().forEach(function (sh) { if (sh.getFormUrl()) resp = sh; });
  var R = "'" + resp.getName() + "'!";
  // Kolom jawaban: A=Timestamp, B=Kode, C=Pengalaman, D=Pernah, E=Persetujuan, F..O = P1..P10
  var cols = ['F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'];

  // Sheet skor
  var sk = ss.getSheetByName('Sheet1') || ss.getSheets()[0];
  if (sk.getFormUrl()) sk = ss.insertSheet('Skor SUS'); else sk.setName('Skor SUS');
  var head = ['Kode peserta', 'Pengalaman', 'Pernah lihat kode', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'Skor SUS', 'Valid?'];
  sk.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#d9d9d9');
  for (var r = 2; r <= 31; r++) {
    var src = r; // baris jawaban yang sama
    var f = [
      '=IF(' + R + 'B' + src + '="","",' + R + 'B' + src + ')',
      '=IF(' + R + 'B' + src + '="","",' + R + 'C' + src + ')',
      '=IF(' + R + 'B' + src + '="","",' + R + 'D' + src + ')'
    ];
    for (var c = 0; c < 10; c++) f.push('=IF(' + R + 'B' + src + '="","",' + R + cols[c] + src + ')');
    // Skor = ((P1+P3+P5+P7+P9-5) + (25-(P2+P4+P6+P8+P10))) * 2.5
    f.push('=IF(A' + r + '="","",((D' + r + '+F' + r + '+H' + r + '+J' + r + '+L' + r + '-5)+(25-(E' + r + '+G' + r + '+I' + r + '+K' + r + '+M' + r + ')))*2.5)');
    f.push('=IF(A' + r + '="","",IF(AND(OR(B' + r + '="Belum bekerja / magang",B' + r + '="Kurang dari 1 tahun",B' + r + '="1–2 tahun"),C' + r + '="Tidak pernah"),"Ya","Tidak (di luar kriteria)"))');
    sk.getRange(r, 1, 1, f.length).setFormulas([f]);
  }
  sk.setFrozenRows(1);
  sk.autoResizeColumns(1, head.length);

  // Ringkasan
  var rk = ss.insertSheet('Ringkasan');
  var rows = [
    ['Ukuran', 'Nilai'],
    ['Jumlah peserta valid', "=COUNTIFS('Skor SUS'!O2:O31,\"Ya\")"],
    ['Rata-rata skor SUS', "=IFERROR(AVERAGEIFS('Skor SUS'!N2:N31,'Skor SUS'!O2:O31,\"Ya\"),\"-\")"],
    ['Simpangan baku', "=IFERROR(STDEV(FILTER('Skor SUS'!N2:N31,'Skor SUS'!O2:O31=\"Ya\")),\"-\")"],
    ['Skor terendah', "=IFERROR(MINIFS('Skor SUS'!N2:N31,'Skor SUS'!O2:O31,\"Ya\"),\"-\")"],
    ['Skor tertinggi', "=IFERROR(MAXIFS('Skor SUS'!N2:N31,'Skor SUS'!O2:O31,\"Ya\"),\"-\")"],
    ['Di atas rata-rata 68?', '=IF(ISNUMBER(B3),IF(B3>=68,"Ya","Tidak"),"-")'],
    ['Kategori (Bangor dkk., 2009)', '=IF(ISNUMBER(B3),IFS(B3>=84.1,"Best imaginable",B3>=80.8,"Excellent",B3>=71.1,"Good",B3>=51.7,"OK",B3>=25.1,"Poor",TRUE,"Worst imaginable"),"-")']
  ];
  rk.getRange(1, 1, rows.length, 1).setValues(rows.map(function (x) { return [x[0]]; }));
  rk.getRange(1, 2).setValue('Nilai');
  rk.getRange(2, 2, rows.length - 1, 1).setFormulas(rows.slice(1).map(function (x) { return [x[1]]; }));
  rk.getRange(1, 1, 1, 2).setFontWeight('bold').setBackground('#d9d9d9');
  rk.getRange(1, 4, 6, 1).setValues([['Rata-rata per pernyataan'], ['(1–5, dihitung dari peserta valid)'], [''], [''], [''], ['']]);
  for (var q = 0; q < 10; q++) {
    var colLetter = String.fromCharCode('D'.charCodeAt(0) + q);
    rk.getRange(3 + q, 4).setValue('P' + (q + 1));
    rk.getRange(3 + q, 5).setFormula("=IFERROR(AVERAGEIFS('Skor SUS'!" + colLetter + "2:" + colLetter + "31,'Skor SUS'!O2:O31,\"Ya\"),\"-\")");
  }
  rk.autoResizeColumns(1, 5);

  // Lembar observasi tugas (diisi peneliti)
  var ob = ss.insertSheet('Observasi Tugas');
  var oh = ['Kode peserta',
    'T1 Titik masuk: berhasil?', 'T1 waktu (menit)',
    'T2 Cari fungsi: berhasil?', 'T2 waktu (menit)',
    'T3 Jejak pemanggilan: berhasil?', 'T3 waktu (menit)',
    'T4 Temukan siklus: berhasil?', 'T4 waktu (menit)',
    'Dibantu peneliti? (di tugas mana)', 'Catatan pengamatan'];
  ob.getRange(1, 1, 1, oh.length).setValues([oh]).setFontWeight('bold').setBackground('#d9d9d9').setWrap(true);
  var ids = []; for (var p = 1; p <= 12; p++) ids.push(['P' + p]);
  ob.getRange(2, 1, 12, 1).setValues(ids);
  var yn = SpreadsheetApp.newDataValidation().requireValueInList(['Ya', 'Tidak', 'Sebagian'], true).build();
  [2, 4, 6, 8].forEach(function (c) { ob.getRange(2, c, 12, 1).setDataValidation(yn); });
  ob.setFrozenRows(1);

  Logger.log('FORM (untuk diisi peserta): ' + form.getPublishedUrl());
  Logger.log('FORM (edit): ' + form.getEditUrl());
  Logger.log('SHEET hasil: ' + ss.getUrl());
}

/**
 * Dijalankan setelah buatFormSUS(): menghapus pertanyaan "Kode peserta" dan membuat kode
 * peserta otomatis (pengisi ke-n = Pn) di sheet Skor SUS. Kolom "Kode peserta" di sheet
 * jawaban dibiarkan kosong agar posisi kolom tetap.
 */
function kodeOtomatis() {
  var form = FormApp.openById('1GiYDeOuV3kDfKDVZyu-ttIApQrLi94--EX6tXz8fIUA');
  form.getItems().forEach(function (it) { if (it.getTitle() === 'Kode peserta') form.deleteItem(it); });
  var ss = SpreadsheetApp.openById('1Xsm9C2H4tO_dG00KFLkEUK98AzA__5PTOaUF0K0zPEI');
  var resp = null;
  ss.getSheets().forEach(function (sh) { if (sh.getFormUrl()) resp = sh; });
  var R = "'" + resp.getName() + "'!";
  var cols = ['F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'];
  var sk = ss.getSheetByName('Skor SUS');
  for (var r = 2; r <= 31; r++) {
    var f = ['=IF(' + R + 'A' + r + '="","","P"&(ROW()-1))',
             '=IF(A' + r + '="","",' + R + 'C' + r + ')',
             '=IF(A' + r + '="","",' + R + 'D' + r + ')'];
    for (var c = 0; c < 10; c++) f.push('=IF(A' + r + '="","",' + R + cols[c] + r + ')');
    sk.getRange(r, 1, 1, 13).setFormulas([f]);
  }
  resp.getRange('B1').setNote('Kolom ini tidak dipakai lagi (kode peserta dibuat otomatis di sheet Skor SUS). Jangan dihapus agar posisi kolom tetap.');
  Logger.log('Selesai. Jumlah pertanyaan form: ' + form.getItems().length);
}
