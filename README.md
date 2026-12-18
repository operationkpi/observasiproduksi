# Pantau.in: Observasi Produksi (web)

Web untuk sheet **Data Observasi Produksi**. Cara kerjanya sama seperti StokPas:
halaman `index.html` ada di GitHub Pages, sedangkan `apps-script/Code.gs` membaca dan menulis sheet.

Alamat web: **https://operationkpi.github.io/observasiproduksi/**

Menu: Input data (default), Ringkasan, Papan kerja, Karyawan.
Web hanya menulis kolom input di tab Data Observasi (A:C, E:F, I:O) pada baris kosong berikutnya.
Kolom rumus, Master, Rekap dan Job Load tidak pernah diubah. Tombol Hapus hanya untuk data yang baru
disimpan oleh orang yang sama, maksimal 1 jam.

## 1. Tab Users (di sheet Data Observasi Produksi)
1. Tambah tab bernama `Users`.
2. Isi `Email` di A1, lalu satu email Google per baris mulai A2 untuk orang yang boleh memakai web.
3. Pemilik Apps Script selalu boleh masuk walau tidak ada di daftar.

## 2. Pasang Apps Script (satu kali)
1. Buka sheet Data Observasi Produksi dengan akun pemilik, lalu **Extensions > Apps Script**.
2. Hapus isi `Code.gs`, tempel isi file `apps-script/Code.gs` dari repo ini, lalu simpan.
   (Kalau ada file `Index` dari percobaan lama, boleh dihapus.)
3. **Project Settings (ikon gerigi) > Script properties > Add script property**:
   `OAUTH_CLIENT_ID` = `504185838603-hnatj6j8iaqldfai0uv8p1l3jgrs5v6l.apps.googleusercontent.com`
   (Client ID yang sama dengan StokPas, tidak rahasia.)
4. Pilih fungsi `testSetup`, klik **Run**, izinkan semua akses. Hasilnya muncul di Execution log; semua baris harus OK.
5. **Deploy > New deployment > Select type: Web app**. Execute as: **Me**, Who has access: **Anyone**. Klik **Deploy**.
6. Salin **Web app URL** (berakhiran `/exec`).

Alamat `https://operationkpi.github.io` harus ada di **Authorized JavaScript origins** Client ID StokPas
(https://console.cloud.google.com/apis/credentials). Kalau web Timeline Produksi sudah bisa login, alamat ini sudah ada.

## 3. Isi API_URL
Di `index.html`, cari `API_URL` di bagian atas script, lalu tempel Web app URL tadi
(atau kirim URL-nya ke Claude). GitHub Pages memperbarui halaman dalam 1-2 menit.

## Perubahan nanti
- Server: tempel `Code.gs` baru, lalu **Deploy > Manage deployments > Edit (pensil) > Version: New version > Deploy**. URL tetap sama.
- Halaman: ganti `index.html` di repo, pertahankan nilai `API_URL`.

## Keamanan
- URL Apps Script terlihat di kode halaman, tapi server hanya menjawab permintaan yang membawa login Google
  yang masih berlaku dari email di tab Users.
- Server hanya mau membaca range yang sudah ditentukan di `Code.gs`, dan hanya menulis kolom input.
- Script berjalan sebagai pemilik, jadi staff tidak perlu akses edit ke sheet.
