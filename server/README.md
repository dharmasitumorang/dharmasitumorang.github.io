# Backend Form Kontak (VPS)

Server Node.js kecil untuk form "Kirim pesan" di website portfolio.

## Cara kerjanya

```
Browser ──POST /api/kontak──▶ Nginx ──▶ Node.js (127.0.0.1:3001)
                                          ├─ simpan ke data/pesan.jsonl
                                          └─ kirim email (SMTP, opsional)
```

Frontend (`dist/js/main.js`) selalu mencoba `/api/kontak` lebih dulu.
Kalau endpoint itu tidak ada (balasan 404/405/501, misalnya saat situs berjalan
di Netlify), form otomatis dikirim ke **Netlify Forms**. Jadi kode yang sama
bisa dipakai di Netlify maupun di VPS tanpa perlu diubah.

Fitur keamanan:

- Server hanya mendengarkan `127.0.0.1`, jadi tidak bisa diakses langsung dari internet.
- Validasi nama, email, dan panjang pesan.
- Honeypot `bot-field` untuk menangkap bot spam.
- Rate limit per IP di Node.js (default 5 pesan per 15 menit) dan di Nginx.
- Batas ukuran body 10 KB.
- Pesan selalu disimpan ke file lebih dulu, jadi tidak hilang walau email gagal.

## Pasang di VPS (Ubuntu)

Butuh Node.js versi 20.6 atau lebih baru.

```bash
# 1. Ambil kode
cd /var/www
sudo git clone https://github.com/dharmasitumorang/dharmasitumorang.github.io.git website-portofolio
cd website-portofolio/server

# 2. Install dependency
sudo npm ci --omit=dev        # atau: sudo npm install --omit=dev

# 3. Konfigurasi
sudo cp .env.example .env
sudo nano .env                # isi SMTP_* dan MAIL_TO

# 4. Folder data harus bisa ditulis oleh service
sudo mkdir -p data
sudo chown -R www-data:www-data data
sudo chmod 600 .env && sudo chown www-data:www-data .env

# 5. Jalankan sebagai service
sudo cp ../deploy/kontak.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now kontak

# 6. Nginx
sudo cp ../deploy/nginx.conf /etc/nginx/sites-available/portfolio
sudo nano /etc/nginx/sites-available/portfolio     # ganti DOMAIN
sudo ln -s /etc/nginx/sites-available/portfolio /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d DOMAIN                      # HTTPS
```

Kalau Anda memakai PM2, ganti langkah 5 dengan:

```bash
pm2 start server.js --name kontak --node-args="--env-file=.env"
pm2 save
```

## Cek apakah berjalan

```bash
curl https://DOMAIN/api/kontak/health
# {"ok":true,"smtp":true}   -> smtp:false artinya email belum diatur

sudo journalctl -u kontak -f          # log
tail -n 5 data/pesan.jsonl            # pesan yang masuk
```

## Pengembangan lokal

```bash
cd server
cp .env.example .env     # set TRUST_PROXY=0
npm install
npm run dev
```

## Kalau form di Netlify, tapi API di VPS

Isi `ALLOWED_ORIGINS=https://dharmasitumorang.netlify.app` di `.env`, lalu
ubah atribut form di `index.html` menjadi
`data-endpoint="https://DOMAIN-VPS/api/kontak"`.
