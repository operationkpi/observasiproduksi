# Pantau.in: Observasi Produksi (web)

Web untuk sheet **Data Observasi Produksi**. Cara kerjanya sama seperti StokPas:
halaman `index.html` ada di GitHub Pages, sedangkan `apps-script/Code.gs` membaca dan menulis sheet.

Alamat web: **https://operationkpi.github.io/observasiproduksi/**

Menu: Input data (default), Ringkasan, Papan kerja, Karyawan, Temuan QC.
Web hanya menulis kolom input di tab Data Observasi (A:C, E:F, I:O) pada baris kosong berikutnya.
Pilihan produk diambil dari Master kolom T (Nama Finish Good), pekerjaan dari kolom K:N, raw material dari kolom G.
Kolom rumus, Master, Rekap dan Job Load tidak pernah diubah. Tombol Hapus hanya untuk data yang baru
disimpan oleh orang yang sama, maksimal 1 jam.

Menu **Temuan QC** memakai sheet lain, **Form Temuan QC & Komplain Pelanggan** (`TQ_ID` di `Code.gs`).
Web menambah laporan baru di baris kosong berikutnya dan memperbarui kolom tindak lanjut (Q sampai V).
Kolom rumus A dan W tidak pernah ditulis. Pilihan dropdown diambil dari tab Daftar Pilihan.
Nama dan kontak konsumen pada komplain tidak dikirim ke web, hanya bisa dilihat di sheet.
Foto disimpan di folder Drive "Foto Temuan QC (Pantau.in)" milik pemilik script dan bisa dibuka lewat link.

## 1. Siapa yang boleh masuk
Semua akun Google boleh login dan memakai web. Tab `Users` tidak dipakai lagi.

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
- Kalau `Code.gs` baru butuh izin tambahan, jalankan `testSetup` dan izinkan akses SEBELUM membuat versi baru.
  Kalau tidak, seluruh web berhenti sampai izin diberikan.
- Server: tempel `Code.gs` baru, lalu **Deploy > Manage deployments > Edit (pensil) > Version: New version > Deploy**. URL tetap sama.
- Halaman: ganti `index.html` di repo, pertahankan nilai `API_URL`.

## Keamanan
- URL Apps Script terlihat di kode halaman, tapi server hanya menjawab permintaan yang membawa login Google
  yang masih berlaku. Semua akun Google diterima, jadi siapa pun yang tahu alamat web bisa membaca dan menambah data.
- Server hanya mau membaca range yang sudah ditentukan di `Code.gs`, dan hanya menulis kolom input.
- Script berjalan sebagai pemilik, jadi staff tidak perlu akses edit ke sheet.
