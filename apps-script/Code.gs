/**
 * Observasi Produksi - server (Apps Script) untuk halaman web di GitHub Pages.
 * Pasang di sheet "Data Observasi Produksi": Extensions > Apps Script, tempel file ini,
 * isi Script property OAUTH_CLIENT_ID, lalu Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone).
 * Setiap permintaan wajib membawa login Google. Semua akun Google boleh masuk.
 * Menu Temuan QC memakai sheet terpisah dan menyimpan foto ke Drive, jadi script ini perlu izin Sheets dan Drive.
 */
const TAB = 'Data Observasi';

// Range yang boleh DIBACA halaman.
const READ_OK = [
  'Master!A5:G204', 'Master!K5:R40', 'Master!K5:R204', 'Master!T4:T204', "'Data Observasi'!A5:X2000",
  'Rekap!B7:M51', 'Rekap!C3:E3', "'Job Load'!A11:I50"
];

function doGet() {
  return HtmlService.createHtmlOutput('<p style="font:16px sans-serif;padding:20px">Server Observasi Produksi aktif. Buka halaman web Observasi Produksi.</p>')
    .setTitle('Observasi Produksi');
}

/** Membaca beberapa range sekaligus (nilai tampil). Baris kosong di bawah dibuang. */
function getRanges(list) {
  if (!Array.isArray(list) || !list.length || list.length > 10) throw new Error('Permintaan tidak valid.');
  const ss = SpreadsheetApp.getActive(), out = {};
  list.forEach(a1 => {
    if (READ_OK.indexOf(a1) < 0) throw new Error('Range tidak diizinkan: ' + a1);
    const v = ss.getRange(a1).getDisplayValues();
    let last = -1;
    for (let i = 0; i < v.length; i++) if (v[i].join('') !== '') last = i;
    out[a1] = v.slice(0, last + 1);
  });
  return out;
}

// Teks berawalan = atau + diberi tanda ' supaya tidak menjadi rumus di sheet.
function str_(v, max) { return String(v == null ? '' : v).slice(0, max || 200).replace(/^\s*[=+]/, "'$&"); }
function numOrBlank_(v) {
  if (v === '' || v == null) return '';
  const n = Number(v);
  if (!isFinite(n) || n < 0 || n > 1e7) throw new Error('Angka tidak valid: ' + v);
  return n;
}
function lastDataRow_(sh) {
  const v = sh.getRange('A5:C2000').getDisplayValues();
  let last = 4;
  for (let i = 0; i < v.length; i++) if (v[i][0] || v[i][1] || v[i][2]) last = 5 + i;
  return last;
}

/**
 * Menyimpan satu data observasi ke baris kosong berikutnya.
 * rec = {tgl:'2026-12-18', nama, job, mulai:'08:25', selesai:'10:25', rm, qrm, srm, prod, qfg, sfg, ket}
 * Hanya menulis kolom input A:C, E:F, I:O. Kolom rumus tidak pernah disentuh.
 */
function saveObs(rec, email) {
  rec = rec || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(rec.tgl))) throw new Error('Tanggal tidak valid.');
  if (!/^\d{1,2}:\d{2}$/.test(String(rec.mulai)) || !/^\d{1,2}:\d{2}$/.test(String(rec.selesai))) throw new Error('Jam tidak valid.');
  if (!rec.nama || !rec.job) throw new Error('Nama dan pekerjaan wajib diisi.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(TAB);
    const r = lastDataRow_(sh) + 1;
    if (r > 2000) throw new Error('Sheet penuh (baris 2000). Tambah baris di sheet dulu.');
    sh.getRange(r, 9, 1, 7).setValues([[
      str_(rec.rm), numOrBlank_(rec.qrm), str_(rec.srm, 20), str_(rec.prod),
      numOrBlank_(rec.qfg), str_(rec.sfg, 20), str_(rec.ket, 300)
    ]]);
    sh.getRange(r, 5, 1, 2).setValues([[rec.mulai, rec.selesai]]);
    const p = String(rec.tgl).split('-');
    sh.getRange(r, 1, 1, 3).setValues([[new Date(+p[0], +p[1] - 1, +p[2]), str_(rec.nama, 80), str_(rec.job, 80)]]);
    SpreadsheetApp.flush();
    const token = Utilities.getUuid();
    CacheService.getScriptCache().put('obs_' + r, token + '|' + email, 3600); // boleh dihapus 1 jam
    return { row: r, token: token, back: sh.getRange(r, 1, 1, 24).getDisplayValues()[0] };
  } finally { lock.releaseLock(); }
}

/** Menghapus baris yang baru disimpan oleh orang yang sama (maksimal 1 jam). */
function clearObs(row, token, email) {
  row = Number(row);
  const c = CacheService.getScriptCache();
  if (!token || !(row >= 5) || c.get('obs_' + row) !== token + '|' + email)
    throw new Error('Baris ini tidak bisa dihapus dari web. Hapus langsung di sheet.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(TAB);
    sh.getRange(row, 1, 1, 3).clearContent();
    sh.getRange(row, 5, 1, 2).clearContent();
    sh.getRange(row, 9, 1, 7).clearContent();
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  c.remove('obs_' + row);
  return true;
}

// =====================================================================
// TEMUAN QC & KOMPLAIN PELANGGAN (sheet terpisah)
// Kolom A (No. Laporan) dan W (Lama Penanganan) berisi rumus, tidak pernah ditulis.
// Nama dan kontak konsumen (kolom D dan E pada komplain) tidak pernah dikirim ke web.
// =====================================================================
const TQ_ID = '1xbH65-Q2Aa62-QXMa9LX1UyxzdEOVYCMeOL7eQCifEo';
const TQ_TAB = 'Input Temuan & Komplain', TQ_PIL = 'Daftar Pilihan', TQ_FOLDER = 'Foto Temuan QC (Pantau.in)';

function tqSheet_() { return SpreadsheetApp.openById(TQ_ID).getSheetByName(TQ_TAB); }
/** Daftar Pilihan apa adanya (ada pilihan yang berakhiran spasi, dropdown sheet meminta teks yang sama persis). */
function tqPilihan_(ss) {
  const v = ss.getSheetByName(TQ_PIL).getRange('A2:G21').getDisplayValues();
  const col = i => v.map(r => r[i]).filter(x => x.trim());
  return { satuan: col(0), kategori: col(1), parah: col(2), sebab: col(3), status: col(4), pic: col(5), jenis: col(6) };
}
function tqPick_(list, v, label, wajib) {
  v = String(v == null ? '' : v).trim();
  if (!v) { if (wajib) throw new Error(label + ' wajib diisi.'); return ''; }
  const hit = list.filter(x => x.trim() === v)[0];
  if (hit === undefined) throw new Error(label + ' tidak ada di Daftar Pilihan: ' + v.slice(0, 60));
  return hit;
}
function tqDate_(s, label, wajib) {
  s = String(s || '');
  if (!s) { if (wajib) throw new Error(label + ' wajib diisi.'); return ''; }
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error(label + ' tidak valid.');
  return new Date(+m[1], +m[2] - 1, +m[3]);
}

function getTemuan() {
  const ss = SpreadsheetApp.openById(TQ_ID), sh = ss.getSheetByName(TQ_TAB);
  const rows = sh.getRange(4, 1, sh.getMaxRows() - 3, 24).getDisplayValues().filter(r => r[2]);
  rows.forEach(r => { if (r[1].trim() !== 'Temuan QC') r[3] = ''; r[4] = ''; });
  const p = tqPilihan_(ss), out = {};
  Object.keys(p).forEach(k => { out[k] = p[k].map(x => x.trim()); });
  return { rows: rows, pilihan: out };
}

function tqFoto_(dataUrl, nama) {
  if (!dataUrl) return null;
  const m = String(dataUrl).match(/^data:image\/jpeg;base64,([A-Za-z0-9+\/=]+)$/);
  if (!m || m[1].length > 4e6) throw new Error('Foto tidak valid atau terlalu besar.');
  const it = DriveApp.getFoldersByName(TQ_FOLDER);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(TQ_FOLDER);
  const f = folder.createFile(Utilities.newBlob(Utilities.base64Decode(m[1]), 'image/jpeg', nama + '.jpg'));
  // Sama seperti foto yang sudah ada di sheet: bisa dibuka lewat link.
  try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  return f;
}

function saveTemuan(rec) {
  rec = rec || {};
  const ss = SpreadsheetApp.openById(TQ_ID), sh = ss.getSheetByName(TQ_TAB), p = tqPilihan_(ss);
  const jenis = tqPick_(p.jenis, rec.jenis, 'Jenis laporan', true), kom = jenis.trim() !== 'Temuan QC';
  const wajib = (v, l, max) => { const s = str_(v, max).trim(); if (!s) throw new Error(l + ' wajib diisi.'); return s; };
  const row = [
    jenis, tqDate_(rec.tgl, 'Tanggal', true), kom ? str_(rec.area, 120) : wajib(rec.area, 'Area temuan', 120),
    kom ? str_(rec.kontak, 200).replace(/^0/, "'0") : '', wajib(rec.produk, 'Nama produk', 120), str_(rec.batch, 80),
    numOrBlank_(rec.jml), tqPick_(p.satuan, rec.sat, 'Satuan'), tqPick_(p.kategori, rec.kat, 'Kategori temuan', true),
    wajib(rec.uraian, 'Uraian temuan', 1500), tqPick_(p.parah, rec.parah, 'Tingkat keparahan', true),
    str_(rec.sebab, 1500), tqPick_(p.sebab, rec.ksebab, 'Kategori penyebab'), '', '',
    str_(rec.segera, 1500), str_(rec.lanjut, 1500), tqPick_(p.pic, rec.pic, 'PIC'),
    tqDate_(rec.target, 'Target selesai'), tqPick_(p.status, 'Open', 'Status'), ''
  ];
  const cap = rec.tgl + ' ' + String(rec.produk).replace(/[^\w .-]/g, '').slice(0, 40), foto = [];
  const lock = LockService.getScriptLock();
  try {
    foto.push(tqFoto_(rec.flabel, 'Label ' + cap)); foto.push(tqFoto_(rec.ftemuan, 'Temuan ' + cap));
    if (foto[0]) row[13] = foto[0].getUrl();
    if (foto[1]) row[14] = foto[1].getUrl();
    lock.waitLock(20000);
    const v = sh.getRange(4, 2, sh.getMaxRows() - 3, 21).getDisplayValues();
    let last = 3;
    v.forEach((r, i) => { if (r.join('').trim()) last = 4 + i; });
    const r = last + 1;
    if (r > sh.getMaxRows()) throw new Error('Sheet Temuan QC penuh. Tambah baris di sheet dulu.');
    sh.getRange(r, 2, 1, 21).setValues([row]);
    sh.getRange(r, 24).setValue(str_(rec.ket, 500));
    SpreadsheetApp.flush();
    return { no: sh.getRange(r, 1).getDisplayValue(), row: r };
  } catch (e) {
    foto.forEach(f => { if (f) f.setTrashed(true); });
    throw e;
  } finally { lock.releaseLock(); }
}

/** Memperbarui tindak lanjut (kolom Q sampai V) pada laporan dengan nomor itu. */
function updateTemuan(no, v) {
  v = v || {};
  const ss = SpreadsheetApp.openById(TQ_ID), sh = ss.getSheetByName(TQ_TAB), p = tqPilihan_(ss);
  const status = tqPick_(p.status, v.status, 'Status'), selesai = tqDate_(v.selesai, 'Tanggal selesai', status.trim() === 'Selesai');
  const isi = [str_(v.segera, 1500), str_(v.lanjut, 1500), tqPick_(p.pic, v.pic, 'PIC'), tqDate_(v.target, 'Target selesai'), status, selesai];
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const a = sh.getRange(4, 1, sh.getMaxRows() - 3, 3).getValues();
    let i = -1;
    if (no) a.forEach((r, k) => { if (r[0] === no) i = k; });
    if (i < 0) throw new Error('Laporan ' + String(no).slice(0, 20) + ' tidak ditemukan. Muat ulang halaman.');
    if (selesai && a[i][2] instanceof Date && selesai < a[i][2]) throw new Error('Tanggal selesai tidak boleh sebelum tanggal laporan.');
    sh.getRange(4 + i, 17, 1, 6).setValues([isi]);
    SpreadsheetApp.flush();
    return true;
  } finally { lock.releaseLock(); }
}

// =====================================================================
// JSON API (sama seperti StokPas): token login Google dicek ke Google, semua akun Google boleh masuk.
// =====================================================================
const API_FNS = {
  getRanges: (a) => getRanges(a[0]),
  saveObs: (a, email) => saveObs(a[0], email),
  clearObs: (a, email) => clearObs(a[0], a[1], email),
  getTemuan: () => getTemuan(),
  saveTemuan: (a) => saveTemuan(a[0]),
  updateTemuan: (a) => updateTemuan(a[0], a[1])
};

function doPost(e) {
  let body;
  try { body = JSON.parse(e && e.postData ? e.postData.contents : '{}'); }
  catch (err) { return json_({ ok: false, error: 'Bad request.' }); }
  let email;
  try { email = verifyToken_(String(body.token || '')); }
  catch (err) { return json_({ ok: false, auth: true, error: err.message }); }
  if (!isAllowed_(email)) return json_({ ok: false, auth: true, denied: true,
    error: email + ' belum diizinkan. Minta admin menambahkannya di tab Users.' });
  const fn = API_FNS[String(body.fn || '')];
  if (!fn) return json_({ ok: false, error: 'Unknown action.' });
  try { return json_({ ok: true, result: fn(Array.isArray(body.args) ? body.args : [], email), email: email }); }
  catch (err) { return json_({ ok: false, error: err && err.message ? err.message : String(err) }); }
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function verifyToken_(tok) {
  if (!tok || tok.length > 4096) throw new Error('Silakan login.');
  const clientId = PropertiesService.getScriptProperties().getProperty('OAUTH_CLIENT_ID');
  if (!clientId) throw new Error('Server belum disiapkan: script property OAUTH_CLIENT_ID belum diisi.');
  const key = 'tok:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, tok));
  const cache = CacheService.getScriptCache(), hit = cache.get(key);
  if (hit) return hit;
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(tok),
    { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('Login sudah kedaluwarsa. Silakan login lagi.');
  const t = JSON.parse(res.getContentText()), now = Math.floor(Date.now() / 1000), exp = Number(t.exp) || 0;
  if (t.aud !== clientId) throw new Error('Login untuk aplikasi lain.');
  if (['accounts.google.com', 'https://accounts.google.com'].indexOf(t.iss) < 0) throw new Error('Login tidak valid.');
  if (String(t.email_verified) !== 'true' || !t.email) throw new Error('Email Google belum terverifikasi.');
  if (exp <= now + 30) throw new Error('Login sudah kedaluwarsa. Silakan login lagi.');
  const email = String(t.email).toLowerCase();
  cache.put(key, email, Math.min(exp - now - 30, 3000));
  return email;
}
// Semua akun Google yang emailnya terverifikasi boleh masuk (tab Users tidak dipakai lagi).
function isAllowed_(email) {
  return !!String(email || '').trim();
}

// Jalankan sekali dari editor Apps Script (pilih testSetup, klik Run, izinkan semua).
function testSetup() {
  const out = [];
  const cid = PropertiesService.getScriptProperties().getProperty('OAUTH_CLIENT_ID');
  out.push('OAUTH_CLIENT_ID: ' + (cid ? 'OK (' + cid.slice(0, 12) + '...)' : 'BELUM DIISI'));
  try {
    const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=test', { muteHttpExceptions: true });
    out.push('Cek login Google: OK (HTTP ' + r.getResponseCode() + ')');
  } catch (e) { out.push('Cek login Google: GAGAL ' + e.message); }
  try { getRanges(READ_OK); out.push('Baca sheet: OK'); } catch (e) { out.push('Baca sheet: GAGAL ' + e.message); }
  try { out.push('Baca Temuan QC: OK (' + getTemuan().rows.length + ' laporan)'); } catch (e) { out.push('Baca Temuan QC: GAGAL ' + e.message); }
  try { DriveApp.getFoldersByName(TQ_FOLDER).hasNext(); out.push('Drive foto: OK'); } catch (e) { out.push('Drive foto: GAGAL ' + e.message); }
  out.push('Akses: semua akun Google');
  out.push('Pemilik: ' + Session.getEffectiveUser().getEmail());
  Logger.log(out.join('\n'));
  return out.join('\n');
}
