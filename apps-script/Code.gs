/**
 * Observasi Produksi - server (Apps Script) untuk halaman web di GitHub Pages.
 * Pasang di sheet "Data Observasi Produksi": Extensions > Apps Script, tempel file ini,
 * isi Script property OAUTH_CLIENT_ID, lalu Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone).
 * Setiap permintaan wajib membawa login Google. Email harus ada di tab "Users" kolom A
 * (pemilik script selalu boleh).
 * @OnlyCurrentDoc
 */
const TAB = 'Data Observasi';

// Range yang boleh DIBACA halaman.
const READ_OK = [
  'Master!A5:G204', 'Master!K5:R40', "'Data Observasi'!A5:X2000",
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

function str_(v, max) { return String(v == null ? '' : v).slice(0, max || 200); }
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
// JSON API (sama seperti StokPas): token login Google dicek ke Google, email harus ada di tab Users.
// =====================================================================
const API_FNS = {
  getRanges: (a) => getRanges(a[0]),
  saveObs: (a, email) => saveObs(a[0], email),
  clearObs: (a, email) => clearObs(a[0], a[1], email)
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
// Tab Users: A Email (judul di baris 1). Disimpan sementara 5 menit.
function isAllowed_(email) {
  email = String(email || '').toLowerCase();
  if (!email) return false;
  if (email === String(Session.getEffectiveUser().getEmail()).toLowerCase()) return true;
  const cache = CacheService.getScriptCache();
  let list = cache.get('users');
  if (list === null) {
    const sh = SpreadsheetApp.getActive().getSheetByName('Users');
    const n = sh ? sh.getLastRow() - 1 : 0;
    list = n > 0 ? sh.getRange(2, 1, n, 1).getValues().map(r => String(r[0]).trim().toLowerCase()).filter(String).join('\n') : '';
    cache.put('users', list, 300);
  }
  return list.split('\n').indexOf(email) >= 0;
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
  const sh = SpreadsheetApp.getActive().getSheetByName('Users');
  out.push('Tab Users: ' + (sh ? Math.max(sh.getLastRow() - 1, 0) + ' email' : 'TIDAK ADA (hanya pemilik yang bisa login)'));
  out.push('Pemilik: ' + Session.getEffectiveUser().getEmail());
  Logger.log(out.join('\n'));
  return out.join('\n');
}
