# Mahjong Chicken Hand

Mahjong Hong Kong tanpa minimum faan untuk 1 sampai 4 orang. Kursi kosong diisi bot.

## Cara main bersama

1. Room master mengisi nama, menekan **Buat room baru**, lalu membagikan kode 5 digit yang muncul.
2. Teman mengisi nama dan kode itu, lalu menekan **Masuk room**. Tautan dari **Salin undangan** sudah berisi kodenya.
3. Room master menekan **Mulai**. Halamannya harus tetap terbuka selama bermain.
4. Kalau seseorang terputus, bot menggantikannya sampai ia masuk lagi dengan nama yang sama.

Kemampuan bot bisa **Easy** (seperti pemula), **Medium** (secepat mungkin jadi), atau **Hard** (menimbang faan, peluang, dan bahaya buangan). Room master memilihnya di ruang tunggu.

Mode **Easy** memberi tahu saat pemain bisa mengambil buangan. Mode **Expert** tidak: semua tombol selalu ada, dan pemain harus sadar sendiri. Room master memilih mode di ruang tunggu.

Tombol **Chat** berisi 17 quick chat dan tiga tombol teriak nama lawan, yang diucapkan oleh suara di perangkat, serta kolom untuk menulis pesan.

Riwayat dan leaderboard disimpan di browser setiap pemain dan digabung otomatis saat bertemu di room. Pakai nama yang sama setiap bermain. Main sendiri tidak dicatat.

## Memasang di GitHub Pages

1. Buat repository baru di GitHub dengan visibilitas Public.
2. Pilih **Add file > Upload files**, lalu unggah semua file di folder ini.
3. Buka **Settings > Pages**, pilih **Deploy from a branch**, branch `main`, folder `/ (root)`, lalu **Save**.
4. Setelah satu atau dua menit, alamat game muncul di halaman yang sama.

## Isi

- `engine.js`: aturan, faan, dan bot
- `app.js`: tampilan, room, dan koneksi
- `relay.js`: jalur cadangan untuk jaringan yang tidak bisa tersambung langsung
- `records.js`: riwayat kemenangan dan leaderboard
- `tiles.js`: gambar ubin
- `effects.js`: suara, musik, dan tulisan besar
- `test.js` dan `test-klaim.js`: tes aturan, jalankan dengan `node test.js` dan `node test-klaim.js`

Pemain terhubung langsung antarbrowser lewat [PeerJS](https://peerjs.com). Server umum PeerJS dipakai untuk saling menemukan. Kalau jaringan seorang pemain tidak mengizinkan sambungan langsung, misalnya data seluler, pesannya lewat server MQTT umum (HiveMQ atau EMQX) dalam bentuk terenkripsi. Siapa pun yang tahu kodenya bisa masuk selama ada kursi kosong; room master bisa mengeluarkan orang di ruang tunggu.
