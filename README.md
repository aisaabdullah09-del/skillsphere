# SkillSphere

SkillSphere adalah aplikasi web untuk membantu pengguna mengembangkan keterampilan dan merencanakan karier.

## Teknologi
- Node.js
- Express.js
- PostgreSQL
- Docker dan Docker Compose
- HTML, CSS, dan JavaScript

## Menjalankan Aplikasi

### Persyaratan
- Docker Desktop sudah terpasang dan berjalan.
- Git sudah terpasang.

### Langkah menjalankan

1. Clone repository:

   ```bash
   git clone https://github.com/aisaabdullah09-del/skillsphere.git
   cd skillsphere
   ```

2. Siapkan file konfigurasi `.env` berdasarkan `.env.example`.

   **Windows PowerShell:**
   ```powershell
   Copy-Item .env.example .env

   Setelah membuat file `.env`, ganti nilai `JWT_SECRET` dengan string acak yang panjang sebelum menjalankan aplikasi.

3. Jalankan aplikasi:

   ```bash
   docker compose up --build -d
   ```

4. Buka aplikasi melalui browser:

   http://localhost:3000

### Memeriksa container

```bash
docker compose ps
```

### Melihat log aplikasi

```bash
docker compose logs -f web
```

### Menghentikan aplikasi

```bash
docker compose down
```

## Cara Menggunakan

- Akun pertama yang mendaftar otomatis menjadi **Admin**.
- Pengguna berikutnya dapat memilih peran **Mahasiswa** atau **Mentor**.
- Portofolio publik dapat diakses melalui:
  `http://localhost:3000/?u=username`

## Fitur Aplikasi

- Tiga peran pengguna: Mahasiswa, Mentor, dan Admin.
- Pengelolaan kompetensi, proyek, sertifikat, dan target pengembangan.
- Validasi kompetensi oleh mentor.
- Notifikasi aktivitas.
- Unggah foto profil dan berkas bukti.
- Portofolio publik dan ekspor PDF.
- Panel Admin: statistik, pengelolaan pengguna, log aktivitas, pengumuman, dan ekspor CSV.



Perintah tersebut menghentikan container tanpa menghapus volume database.

## Docker Hub

Image aplikasi tersedia di:

https://hub.docker.com/r/aisyah20081811/skillsphere

Untuk mengunduh image:

```bash
docker pull aisyah20081811/skillsphere:1.0
```

## GitHub

Source code:

https://github.com/aisaabdullah09-del/skillsphere