# Mahjong Chicken Hand

Mahjong Hong Kong tanpa minimum faan untuk 1 sampai 4 orang. Kursi kosong diisi bot. Hanya ada satu meja.

## Cara main bersama

1. Semua orang membuka tautan yang sama, mengisi nama, lalu menekan **Masuk meja**.
2. Orang pertama yang masuk menjadi pembuat meja dan menekan **Mulai**. Halamannya harus tetap terbuka selama bermain.
3. Kalau seseorang terputus, bot menggantikannya sampai ia masuk lagi dengan nama yang sama.

Riwayat dan leaderboard disimpan di browser setiap pemain dan digabung otomatis saat bertemu di meja. Pakai nama yang sama setiap bermain. Main sendiri tidak dicatat.

## Memasang di GitHub Pages

1. Buat repository baru di GitHub dengan visibilitas Public.
2. Pilih **Add file > Upload files**, lalu unggah semua file di folder ini.
3. Buka **Settings > Pages**, pilih **Deploy from a branch**, branch `main`, folder `/ (root)`, lalu **Save**.
4. Setelah satu atau dua menit, alamat game muncul di halaman yang sama.

## Isi

- `engine.js`: aturan, faan, dan bot
- `app.js`: tampilan, meja, dan koneksi (nama meja ada di `TABLE`)
- `records.js`: riwayat kemenangan dan leaderboard
- `tiles.js`: gambar ubin
- `test.js`: tes aturan, jalankan dengan `node test.js`

Pemain terhubung langsung antarbrowser lewat [PeerJS](https://peerjs.com). Server umum PeerJS hanya dipakai untuk saling menemukan dan, bila perlu, meneruskan sambungan. Siapa pun yang tahu tautannya bisa masuk selama ada kursi kosong; pembuat meja bisa mengeluarkan orang di ruang tunggu.
