const express = require('express');
const { Pool, types } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const fs = require('fs'), path = require('path'), crypto = require('crypto');

types.setTypeParser(1082, v => v); // kolom DATE dikirim sebagai teks biasa

const app = express();
app.set('trust proxy', 1);
const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ||
    'postgres://skillsphere:skillsphere123@localhost:5433/skillsphere'
});
const SECRET = process.env.JWT_SECRET || 'rahasia-dev-ganti-nanti';
const q = (sql, params) => pool.query(sql, params);

app.use(express.json({ limit: '4mb' }));
app.use(express.static('public'));

// Pembungkus agar error di fungsi async tidak membuat server mati
  const wrap = fn => (req, res) =>
    fn(req, res).catch(e => {
      console.error(e);
      res.status(500).json({ error: 'Terjadi kesalahan pada server' });
  });

// ---------- Keamanan berkas & token ----------
  const cookieOf = (req, name) => {
    for (const part of (req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
    }
    return '';
  };
// Token dari header Authorization, atau dari cookie (untuk tag <img> yang tidak bisa mengirim header)
  const uidOf = req => {
    try { return jwt.verify((req.headers.authorization || '').slice(7) || cookieOf(req, 'ss_t'), SECRET).id; }
    catch { return null; }
  };
// Tautan berkas bertanda tangan: hanya server yang bisa membuatnya, jadi ID berkas tidak bisa ditebak
  const fileSig = id => crypto.createHmac('sha256', SECRET).update('file:' + id).digest('hex').slice(0, 24);
  const signedFile = id => (id ? `/api/files/${id}?s=${fileSig(id)}` : null);
  const sigOk = (id, s) => {
    const a = Buffer.from(fileSig(id)), b = Buffer.from(s);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };
  const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Middleware: wajib login (cek token JWT dan status akun aktif)
  const auth = async (req, res, next) => {
    try {
      const tk = (req.headers.authorization || '').slice(7);
      req.uid = jwt.verify(tk, SECRET).id;
      const u = (await q('SELECT is_active FROM users WHERE id=$1', [req.uid])).rows[0];
      if (!u || !u.is_active) throw new Error('nonaktif');
      if (cookieOf(req, 'ss_t') !== tk)
        res.setHeader('Set-Cookie', `ss_t=${tk}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`);
    } catch {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu' });
    }
    next();
  };

// Middleware: batasi akses berdasarkan peran
  const role = (...allowed) => async (req, res, next) => {
    const u = (await q('SELECT role FROM users WHERE id=$1', [req.uid])).rows[0];
    u && allowed.includes(u.role) ? next() : res.status(403).json({ error: 'Akses ditolak' });
  };

  const session = u => ({
    token: jwt.sign({ id: u.id }, SECRET, { expiresIn: '7d' }),
    user: { id: u.id, username: u.username, full_name: u.full_name, role: u.role }
  });

// ---------- Pencatat aktivitas (untuk halaman log admin) ----------
  const log = (uid, action) =>
    q('INSERT INTO activity(user_id,action) VALUES($1,$2)', [uid, action]).catch(() => {});
  const VERB = { POST: 'Menambah', PUT: 'Mengubah', DELETE: 'Menghapus' };

  app.use('/api', (req, res, next) => {
    const path = req.path;   // disimpan sekarang, karena nilainya berubah setelah middleware selesai
    if (VERB[req.method]) res.on('finish', () => {
      if (res.statusCode < 400 && req.uid && !path.startsWith('/notifications'))
        log(req.uid, path === '/auth/login' ? 'Masuk ke aplikasi' : `${VERB[req.method]} ${path.slice(1)}`);
    });
    next();
  });

// ---------- Autentikasi ----------
  app.post('/api/auth/register', wrap(async (req, res) => {
    const { username, full_name, email, password } = req.body;
    if (!username || !full_name || !email || !password || password.length < 6)
      return res.status(400).json({ error: 'Lengkapi semua data; kata sandi minimal 6 karakter' });

// Akun pertama otomatis menjadi admin; pendaftar lain boleh memilih user/mentor
  const first = +(await q('SELECT count(*) FROM users')).rows[0].count === 0;
  const rl = first ? 'admin' : (req.body.role === 'mentor' ? 'mentor' : 'user');

  try {
    const r = await q(
      'INSERT INTO users(username,full_name,email,password_hash,role) VALUES($1,$2,$3,$4,$5) RETURNING *',
      [username.toLowerCase().trim(), full_name, email.toLowerCase().trim(), await bcrypt.hash(password, 10), rl]
    );
    req.uid = r.rows[0].id; res.json(session(r.rows[0]));
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Username atau email sudah dipakai' });
    throw e;
  }
}));

  app.post('/api/auth/login', wrap(async (req, res) => {
    const id = (req.body.identity || '').toLowerCase().trim();
    const u = (await q('SELECT * FROM users WHERE username=$1 OR email=$1', [id])).rows[0];
    if (!u || !(await bcrypt.compare(req.body.password || '', u.password_hash)))
      return res.status(401).json({ error: 'Username/email atau kata sandi salah' });
    if (!u.is_active)
      return res.status(403).json({ error: 'Akun dinonaktifkan. Hubungi admin.' });
      req.uid = u.id; res.json(session(u));
  }));

// Data akun yang sedang login
  app.get('/api/me', auth, wrap(async (req, res) => {
    const r = await q('SELECT id,username,full_name,email,role FROM users WHERE id=$1', [req.uid]);
    res.json(r.rows[0]);
  }));

  app.get('/api/health', wrap(async (req, res) => {
    await q('SELECT 1');
    res.json({ server: 'ok', database: 'ok' });
  }));

// ---------- CRUD generik: kompetensi, proyek, sertifikat, target ----------
// Nama tabel dan kolom hanya berasal dari objek ini (bukan dari input pengguna),
// sedangkan nilainya selalu lewat parameter ($1, $2, ...) sehingga aman dari SQL injection.
  const T = {
    skills: ['name', 'category', 'level', 'years', 'notes'],
    projects: ['title', 'description', 'tech', 'url', 'file_id'],
    certificates: ['title', 'issuer', 'issued_on', 'url', 'file_id'],
    goals: ['title', 'target_level', 'deadline', 'status']
  };
  const vals = (cols, body) => cols.map(k => (body[k] === '' || body[k] === undefined ? null : body[k]));

  for (const [t, c] of Object.entries(T)) {
    // Ambil semua data milik pengguna yang sedang login
    app.get(`/api/${t}`, auth, wrap(async (req, res) => {
      const r = await q(`SELECT * FROM ${t} WHERE user_id=$1 ORDER BY id DESC`, [req.uid]);
      res.json(r.rows);
    }));

// Tambah data baru
  app.post(`/api/${t}`, auth, wrap(async (req, res) => {
    const marks = c.map((_, i) => '$' + (i + 2));
    const r = await q(`INSERT INTO ${t}(user_id,${c}) VALUES($1,${marks}) RETURNING *`,
      [req.uid, ...vals(c, req.body)]);
    res.json(r.rows[0]);
  }));

// Ubah data (kompetensi yang diubah kembali berstatus "menunggu validasi")
  app.put(`/api/${t}/:id`, auth, wrap(async (req, res) => {
    const sets = c.map((k, i) => `${k}=$${i + 3}`);
    if (t === 'skills') sets.push("status='pending'", 'mentor_note=NULL');
    const r = await q(`UPDATE ${t} SET ${sets} WHERE id=$1 AND user_id=$2 RETURNING *`,
      [req.params.id, req.uid, ...vals(c, req.body)]);
    r.rows[0] ? res.json(r.rows[0]) : res.status(404).json({ error: 'Data tidak ditemukan' });
  }));

// Hapus data (hanya milik sendiri)
  app.delete(`/api/${t}/:id`, auth, wrap(async (req, res) => {
      await q(`DELETE FROM ${t} WHERE id=$1 AND user_id=$2`, [req.params.id, req.uid]);
      res.json({ ok: true });
    }));
  }

// ---------- Dasbor mahasiswa ----------
  app.get('/api/dashboard', auth, wrap(async (req, res) => {
    const count = async t => +(await q(`SELECT count(*) FROM ${t} WHERE user_id=$1`, [req.uid])).rows[0].count;
    const avg = (await q('SELECT COALESCE(round(avg(level),1),0)::float a FROM skills WHERE user_id=$1', [req.uid])).rows[0].a;
    const byCategory = (await q(
      'SELECT category, count(*)::int count, round(avg(level),1)::float avg FROM skills WHERE user_id=$1 GROUP BY category ORDER BY count DESC',
      [req.uid])).rows;
    const top = (await q(
      'SELECT name, level FROM skills WHERE user_id=$1 ORDER BY level DESC, years DESC LIMIT 5', [req.uid])).rows;
    res.json({
      skills: await count('skills'), projects: await count('projects'),
      certificates: await count('certificates'), avg, byCategory, top
    });
  }));


// ---------- Career Goal & Skill Gap Analysis ----------

// Daftar profesi dan jumlah kompetensi yang dibutuhkan
  app.get('/api/career/roles', auth, wrap(async (req, res) => {
    const r = await q(`
      SELECT cr.id, cr.slug, cr.title, cr.category, cr.description,
        count(crs.id)::int AS skill_count
      FROM career_roles cr
      LEFT JOIN career_role_skills crs ON crs.career_role_id = cr.id
      GROUP BY cr.id
      ORDER BY cr.title
    `);

    res.json(r.rows);
  }));

// Target karier beserta perbandingan kompetensi mahasiswa
app.get('/api/career/overview', auth, wrap(async (req, res) => {
  const r = await q(`
    SELECT
      g.id AS goal_id,
      g.status AS goal_status,
      g.created_at,
      cr.id AS role_id,
      cr.title,
      cr.category,
      cr.description,
      COALESCE(
        json_agg(
          json_build_object(
            'name', crs.skill_name,
            'category', crs.category,
            'required_level', crs.required_level,
            'current_level', COALESCE(s.level, 0),
            'validated', COALESCE(s.status = 'validated', false)
          )
          ORDER BY crs.skill_name
        ) FILTER (WHERE crs.id IS NOT NULL),
        '[]'::json
      ) AS skills
    FROM user_career_goals g
    JOIN career_roles cr ON cr.id = g.career_role_id
    LEFT JOIN career_role_skills crs
      ON crs.career_role_id = cr.id
    LEFT JOIN LATERAL (
      SELECT level, status
      FROM skills
      WHERE user_id = g.user_id
        AND lower(trim(name)) = lower(trim(crs.skill_name))
      ORDER BY
        (status = 'validated') DESC,
        level DESC,
        id DESC
      LIMIT 1
    ) s ON true
    WHERE g.user_id = $1
    GROUP BY g.id, cr.id
    ORDER BY g.created_at DESC
  `, [req.uid]);

  res.json(r.rows);
}));


// GET: Melihat jalur belajar pengguna
app.get('/api/learning', auth, wrap(async (req, res) => {
  const r = await q(`
    SELECT
      l.id,
      l.skill_name,
      l.status,
      l.created_at,
      cr.title AS career_title,
      crs.required_level,
      COALESCE(s.level, 0) AS current_level
    FROM learning_path_items l
    JOIN career_roles cr ON cr.id = l.career_role_id
    JOIN career_role_skills crs
      ON crs.career_role_id = l.career_role_id
      AND lower(trim(crs.skill_name)) = lower(trim(l.skill_name))
    LEFT JOIN LATERAL (
      SELECT level
      FROM skills
      WHERE user_id = l.user_id
        AND lower(trim(name)) = lower(trim(l.skill_name))
      ORDER BY level DESC, id DESC
      LIMIT 1
    ) s ON true
    WHERE l.user_id = $1
    ORDER BY l.created_at DESC, l.id
  `, [req.uid]);

  res.json(r.rows);
}));

// POST: Membuat jalur belajar dari target karier
app.post('/api/learning/generate', auth, wrap(async (req, res) => {
  const roleId = Number(req.body.role_id);

  if (!Number.isInteger(roleId) || roleId < 1) {
    return res.status(400).json({ error: 'Target karier tidak valid' });
  }

  const goal = await q(`
    SELECT id FROM user_career_goals
    WHERE user_id = $1
      AND career_role_id = $2
      AND status = 'active'
  `, [req.uid, roleId]);

  if (!goal.rows[0]) {
    return res.status(404).json({
      error: 'Target karier aktif tidak ditemukan'
    });
  }

  await q(`
    INSERT INTO learning_path_items
      (user_id, career_role_id, skill_name)
    SELECT $1, crs.career_role_id, crs.skill_name
    FROM career_role_skills crs
    LEFT JOIN LATERAL (
      SELECT level
      FROM skills
      WHERE user_id = $1
        AND lower(trim(name)) = lower(trim(crs.skill_name))
      ORDER BY level DESC, id DESC
      LIMIT 1
    ) s ON true
    WHERE crs.career_role_id = $2
      AND COALESCE(s.level, 0) < crs.required_level
    ON CONFLICT (user_id, career_role_id, skill_name)
    DO NOTHING
  `, [req.uid, roleId]);

  res.json({ ok: true, message: 'Jalur belajar berhasil dibuat' });
}));

// PATCH: Memperbarui status belajar
app.patch('/api/learning/:id', auth, wrap(async (req, res) => {
  const allowed = ['pending', 'in_progress', 'completed'];
  const { status } = req.body;

  if (!allowed.includes(status)) {
    return res.status(400).json({ error: 'Status tidak valid' });
  }

  const r = await q(`
    UPDATE learning_path_items
    SET status = $1, updated_at = now()
    WHERE id = $2 AND user_id = $3
    RETURNING id, status
  `, [status, req.params.id, req.uid]);

  if (!r.rows[0]) {
    return res.status(404).json({ error: 'Materi belajar tidak ditemukan' });
  }

  res.json({ ok: true, ...r.rows[0] });
}));


// Tambahkan target profesi
app.post('/api/career/goals', auth, wrap(async (req, res) => {
  const roleId = Number(req.body.role_id);

  if (!Number.isInteger(roleId) || roleId < 1) {
    return res.status(400).json({ error: 'Pilihan profesi tidak valid' });
  }

  const r = await q(`
    INSERT INTO user_career_goals(user_id, career_role_id)
    SELECT $1, id FROM career_roles WHERE id = $2
    ON CONFLICT (user_id, career_role_id)
    DO UPDATE SET status = 'active'
    RETURNING id
  `, [req.uid, roleId]);

  if (!r.rows[0]) {
    return res.status(404).json({ error: 'Profesi tidak ditemukan' });
  }

  res.json({ ok: true, id: r.rows[0].id });
}));

// Hapus target profesi milik pengguna
app.delete('/api/career/goals/:id', auth, wrap(async (req, res) => {
  const r = await q(`
    DELETE FROM user_career_goals
    WHERE id = $1 AND user_id = $2
    RETURNING id
  `, [req.params.id, req.uid]);

  if (!r.rows[0]) {
    return res.status(404).json({ error: 'Target karier tidak ditemukan' });
  }

  res.json({ ok: true });
}));


// ---------- Aktivitas terbaru milik mahasiswa ----------
app.get('/api/activity', auth, wrap(async (req, res) => {
  const r = await q(
    `SELECT action, created_at
     FROM activity
     WHERE user_id=$1
     ORDER BY id DESC
     LIMIT 8`,
    [req.uid]
  );

  res.json(r.rows);
}));


// ---------- Berkas (foto profil & bukti), disimpan di database ----------
const MIME = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];

app.post('/api/files', auth, wrap(async (req, res) => {
  const { name, mime, data } = req.body;
  if (!MIME.includes(mime) || !data)
    return res.status(400).json({ error: 'Format berkas harus PNG, JPG, WebP, atau PDF' });
  const buf = Buffer.from(data, 'base64');
  if (buf.length > 2 * 1024 * 1024)
    return res.status(400).json({ error: 'Ukuran berkas maksimal 2 MB' });
  const r = await q('INSERT INTO files(user_id,name,mime,data) VALUES($1,$2,$3,$4) RETURNING id',
    [req.uid, name, mime, buf]);
  res.json(r.rows[0]);
}));

// Berkas hanya bisa dibuka lewat tautan bertanda tangan (portofolio publik) atau oleh pemilik / mentor / admin yang login
  app.get('/api/files/:id', wrap(async (req, res) => {
    const id = +req.params.id || 0;
    const f = (await q(`SELECT f.mime, f.data, f.user_id, u.is_public, u.is_active
                        FROM files f JOIN users u ON u.id = f.user_id WHERE f.id=$1`, [id])).rows[0];
    if (!f) return res.status(404).end();

    let ok = f.is_active && f.is_public && sigOk(id, String(req.query.s || ''));
    if (!ok) {
      const uid = uidOf(req);
      if (uid) {
        if (uid === f.user_id) ok = true;
        else {
          const v = (await q('SELECT role, is_active FROM users WHERE id=$1', [uid])).rows[0];
          ok = !!v && v.is_active && ['mentor', 'admin'].includes(v.role);
        }
      }
    }
    if (!ok) return res.status(404).end();   // 404, bukan 403, supaya keberadaan berkas tidak bisa ditebak
    res.set({ 'Cache-Control': 'private, max-age=600', 'X-Content-Type-Options': 'nosniff' }).type(f.mime).send(f.data);
  }));

// ---------- Notifikasi ----------
app.get('/api/notifications', auth, wrap(async (req, res) => {
  const r = await q('SELECT * FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 50', [req.uid]);
  res.json(r.rows);
}));
app.put('/api/notifications/read', auth, wrap(async (req, res) => {
  await q('UPDATE notifications SET is_read=true WHERE user_id=$1', [req.uid]);
  res.json({ ok: true });
}));

// ---------- Profil & akun ----------
const PROFILE_COLS = 'id,username,full_name,email,headline,bio,role,is_public,avatar_file';

app.get('/api/profile', auth, wrap(async (req, res) => {
  res.json((await q(`SELECT ${PROFILE_COLS} FROM users WHERE id=$1`, [req.uid])).rows[0]);
}));

app.put('/api/profile', auth, wrap(async (req, res) => {
  const { full_name, headline, bio, is_public, avatar_file } = req.body;
  if (!full_name) return res.status(400).json({ error: 'Nama lengkap wajib diisi' });
  const r = await q(
    `UPDATE users SET full_name=$2, headline=$3, bio=$4, is_public=$5, avatar_file=$6
     WHERE id=$1 RETURNING ${PROFILE_COLS}`,
    [req.uid, full_name, headline || null, bio || null, is_public !== false, avatar_file || null]);
  res.json(r.rows[0]);
}));

const checkPw = async (req, pw) => {
  const u = (await q('SELECT password_hash FROM users WHERE id=$1', [req.uid])).rows[0];
  return bcrypt.compare(pw || '', u.password_hash);
};

app.put('/api/auth/password', auth, wrap(async (req, res) => {
  if (!(await checkPw(req, req.body.old))) return res.status(400).json({ error: 'Kata sandi lama salah' });
  if ((req.body.new || '').length < 6) return res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter' });
  await q('UPDATE users SET password_hash=$2 WHERE id=$1', [req.uid, await bcrypt.hash(req.body.new, 10)]);
  res.json({ ok: true });
}));

app.delete('/api/profile', auth, wrap(async (req, res) => {
  if (!(await checkPw(req, req.body.password))) return res.status(400).json({ error: 'Kata sandi salah' });
  await q('DELETE FROM users WHERE id=$1', [req.uid]);   // data lain ikut terhapus (ON DELETE CASCADE)
  res.json({ ok: true });
}));

// ---------- Mentor: validasi kompetensi ----------
app.get('/api/mentor/skills', auth, role('mentor', 'admin'), wrap(async (req, res) => {
  const r = await q(
    `SELECT s.*, u.full_name owner FROM skills s JOIN users u ON u.id=s.user_id
     WHERE s.status='pending' AND s.user_id<>$1 ORDER BY s.id`, [req.uid]);
  res.json(r.rows);
}));

app.put('/api/mentor/skills/:id', auth, role('mentor', 'admin'), wrap(async (req, res) => {
  const { status, mentor_note } = req.body;
  if (!['validated', 'rejected'].includes(status))
    return res.status(400).json({ error: 'Status tidak valid' });
  const r = await q(
    'UPDATE skills SET status=$1, mentor_note=$2, validated_by=$3 WHERE id=$4 AND user_id<>$3 RETURNING *',
    [status, mentor_note || null, req.uid, req.params.id]);
  if (!r.rows[0]) return res.status(404).json({ error: 'Data tidak ditemukan' });
  await q('INSERT INTO notifications(user_id,message) VALUES($1,$2)', [
    r.rows[0].user_id,
    `Kompetensi "${r.rows[0].name}" ${status === 'validated' ? 'telah divalidasi' : 'ditolak'} oleh mentor.`
  ]);
  res.json(r.rows[0]);
}));


// ---------- Admin ----------
const adminOnly = [auth, role('admin')];

// Statistik platform
app.get('/api/admin/stats', ...adminOnly, wrap(async (req, res) => {
  const all = async sql => (await q(sql)).rows;
  res.json({
    users: await all('SELECT role, count(*)::int n FROM users GROUP BY role'),
    totals: (await all(`SELECT (SELECT count(*) FROM skills)::int skills,
      (SELECT count(*) FROM projects)::int projects,
      (SELECT count(*) FROM certificates)::int certificates,
      (SELECT count(*) FROM goals)::int goals`))[0],
    status: await all('SELECT status, count(*)::int n FROM skills GROUP BY status'),
    topSkills: await all('SELECT lower(name) name, count(*)::int n FROM skills GROUP BY lower(name) ORDER BY n DESC LIMIT 5'),
    signups: await all(`SELECT to_char(d,'DD Mon') AS day, count(u.id)::int AS n
      FROM generate_series(current_date-6, current_date, interval '1 day') d
      LEFT JOIN users u ON u.created_at::date = d::date
      GROUP BY d ORDER BY d`),
    activity: await all(`SELECT a.action, a.created_at, u.full_name FROM activity a
      LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 15`)
  });
}));

// Daftar pengguna beserta jumlah datanya
app.get('/api/admin/users', ...adminOnly, wrap(async (req, res) => {
  res.json((await q(`SELECT u.id,u.username,u.full_name,u.email,u.role,u.is_active,u.created_at,
    (SELECT count(*) FROM skills WHERE user_id=u.id)::int skills,
    (SELECT count(*) FROM projects WHERE user_id=u.id)::int projects,
    (SELECT count(*) FROM certificates WHERE user_id=u.id)::int certificates
    FROM users u ORDER BY u.id`)).rows);
}));

app.put('/api/admin/users/:id', ...adminOnly, wrap(async (req, res) => {
  if (!['user', 'mentor', 'admin'].includes(req.body.role))
    return res.status(400).json({ error: 'Peran tidak valid' });
  if (+req.params.id === req.uid)
    return res.status(400).json({ error: 'Tidak bisa mengubah peran akun sendiri' });
  await q('UPDATE users SET role=$1 WHERE id=$2', [req.body.role, req.params.id]);
  res.json({ ok: true });
}));

app.put('/api/admin/users/:id/active', ...adminOnly, wrap(async (req, res) => {
  if (+req.params.id === req.uid)
    return res.status(400).json({ error: 'Tidak bisa menonaktifkan akun sendiri' });
  await q('UPDATE users SET is_active=$1 WHERE id=$2', [!!req.body.active, req.params.id]);
  res.json({ ok: true });
}));

app.put('/api/admin/users/:id/password', ...adminOnly, wrap(async (req, res) => {
  if ((req.body.password || '').length < 6)
    return res.status(400).json({ error: 'Kata sandi minimal 6 karakter' });
  await q('UPDATE users SET password_hash=$1 WHERE id=$2',
    [await bcrypt.hash(req.body.password, 10), req.params.id]);
  res.json({ ok: true });
}));

app.delete('/api/admin/users/:id', ...adminOnly, wrap(async (req, res) => {
  if (+req.params.id === req.uid)
    return res.status(400).json({ error: 'Tidak bisa menghapus akun sendiri' });
  await q('DELETE FROM users WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

// Seluruh kompetensi dari semua pengguna
app.get('/api/admin/skills', ...adminOnly, wrap(async (req, res) => {
  res.json((await q(`SELECT s.*, u.full_name owner FROM skills s
    JOIN users u ON u.id=s.user_id ORDER BY s.id DESC`)).rows);
}));
app.delete('/api/admin/skills/:id', ...adminOnly, wrap(async (req, res) => {
  await q('DELETE FROM skills WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

// Log aktivitas (300 terakhir)
app.get('/api/admin/activity', ...adminOnly, wrap(async (req, res) => {
  res.json((await q(`SELECT a.action, a.created_at, u.full_name FROM activity a
    LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 300`)).rows);
}));

// Pengumuman: kirim notifikasi ke banyak pengguna sekaligus
app.post('/api/admin/announcements', ...adminOnly, wrap(async (req, res) => {
  const msg = (req.body.message || '').trim(), to = req.body.role || 'all';
  if (!msg) return res.status(400).json({ error: 'Isi pengumuman tidak boleh kosong' });
  const r = await q(
    `INSERT INTO notifications(user_id,message)
     SELECT id, $1 FROM users WHERE is_active AND ($2::text='all' OR role=$2::text)`,
    ['Pengumuman: ' + msg, to]);
  res.json({ sent: r.rowCount });
}));

// Ekspor CSV
const csv = rows => {
  if (!rows.length) return '';
  const keys = Object.keys(rows[0]);
  const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return '\ufeff' + [keys.join(','), ...rows.map(r => keys.map(k => cell(r[k])).join(','))].join('\r\n');
};
const EXPORTS = {
  users: 'SELECT id,username,full_name,email,role,is_active,created_at FROM users ORDER BY id',
  skills: `SELECT s.id,u.username,s.name,s.category,s.level,s.years,s.status
           FROM skills s JOIN users u ON u.id=s.user_id ORDER BY s.id`,
  projects: `SELECT p.id,u.username,p.title,p.tech,p.url
             FROM projects p JOIN users u ON u.id=p.user_id ORDER BY p.id`,
  certificates: `SELECT c.id,u.username,c.title,c.issuer,c.issued_on,c.url
                 FROM certificates c JOIN users u ON u.id=c.user_id ORDER BY c.id`
};
app.get('/api/admin/export/:what', ...adminOnly, wrap(async (req, res) => {
  const sql = EXPORTS[req.params.what];
  if (!sql) return res.status(404).json({ error: 'Data tidak ditemukan' });
  res.type('text/csv').send(csv((await q(sql)).rows));
}));

  // ---------- Portofolio: tampilan publik & pengaturan milik sendiri ----------
const TEMPLATES = ['glass', 'grunge', 'arctic'];

// Hanya akun mahasiswa (role 'user') yang punya portofolio
const student = (req, res, next) =>
  q('SELECT role FROM users WHERE id=$1', [req.uid])
    .then(r => r.rows[0] && r.rows[0].role === 'user'
      ? next()
      : res.status(403).json({ error: 'Portofolio hanya tersedia untuk akun mahasiswa.' }))
    .catch(next);

const MY_COLS = `username, full_name, headline, bio, is_public, avatar_file,
  portfolio_template AS template, portfolio_quote AS quote, COALESCE(portfolio_accent, 0) AS accent,
  contact_email, link_github, link_linkedin, link_instagram, link_website`;

// Halaman dengan pratinjau (Open Graph) agar link tampil rapi saat dibagikan ke WhatsApp, LinkedIn, dll.
app.get('/u/:username', wrap(async (req, res) => {
  const u = (await q(`
    SELECT username, full_name, headline, bio, avatar_file FROM users
    WHERE username=$1 AND role='user' AND is_active=true AND is_public=true`,
    [req.params.username.toLowerCase()])).rows[0];

  let html = await fs.promises.readFile(path.join(__dirname, 'public', 'portfolio.html'), 'utf8');
  if (!u) return res.status(404).type('html').send(html);   // halaman tetap tampil dan menampilkan pesan "tidak ditemukan"

  const base = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
  const title = `${u.full_name} — SkillSphere Portfolio`;
  const desc = [u.headline, (u.bio || '').replace(/\s+/g, ' ').slice(0, 150)].filter(Boolean).join(' — ')
    || 'Portofolio kompetensi mahasiswa di SkillSphere.';
  const img = u.avatar_file ? base + signedFile(u.avatar_file) : '';
  const meta = [
    `<meta name="description" content="${escH(desc)}">`,
    `<meta property="og:type" content="profile">`,
    `<meta property="og:site_name" content="SkillSphere">`,
    `<meta property="og:title" content="${escH(title)}">`,
    `<meta property="og:description" content="${escH(desc)}">`,
    `<meta property="og:url" content="${escH(base + '/u/' + encodeURIComponent(u.username))}">`,
    img && `<meta property="og:image" content="${escH(img)}">`,
    `<meta name="twitter:card" content="${img ? 'summary_large_image' : 'summary'}">`
  ].filter(Boolean).join('\n');
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escH(title)}</title>\n${meta}`);
  res.type('html').send(html);
}));

app.get('/api/portfolio/:username', wrap(async (req, res) => {
  const u = (await q(`
    SELECT id, username, full_name, headline, bio, avatar_file,
           portfolio_template AS template, portfolio_quote AS quote, COALESCE(portfolio_accent, 0) AS accent,
           contact_email, link_github, link_linkedin, link_instagram, link_website
    FROM users
    WHERE username = $1 AND role = 'user' AND is_active = true AND (is_public = true OR id = $2)
  `, [req.params.username.toLowerCase(), uidOf(req)])).rows[0];

  if (!u) return res.status(404).json({ error: 'Portofolio tidak ditemukan atau bersifat privat' });

  const { id, avatar_file, ...profile } = u;          // id internal & ID berkas tidak dikirim ke publik
  profile.avatar_url = signedFile(avatar_file);
  const withFile = ({ file_id, ...r }) => ({ ...r, file_url: signedFile(file_id) });

  const [skills, projects, certificates] = await Promise.all([
    q(`SELECT name, category, level, years, (status = 'validated') AS validated
       FROM skills WHERE user_id = $1 ORDER BY category, name`, [id]),
    q('SELECT title, description, tech, url, file_id FROM projects WHERE user_id = $1 ORDER BY id DESC', [id]),
    q('SELECT title, issuer, issued_on, url, file_id FROM certificates WHERE user_id = $1 ORDER BY id DESC', [id])
  ]);

  res.json({
    profile,
    skills: skills.rows,
    projects: projects.rows.map(withFile),
    certificates: certificates.rows.map(withFile)
  });
}));

app.get('/api/my/portfolio', auth, student, wrap(async (req, res) => {
  res.json((await q(`SELECT ${MY_COLS} FROM users WHERE id = $1`, [req.uid])).rows[0]);
}));

// Alamat tautan: wajib http(s), dan untuk jaringan sosial wajib dari domain yang benar
const cleanUrl = (v, host) => {
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
  try {
    const u = new URL(v);
    if (!/^https?:$/.test(u.protocol) || u.href.length > 200) return null;
    if (host && !(u.hostname === host || u.hostname.endsWith('.' + host))) return null;
    return u.href;
  } catch { return null; }
};
const LINK_SPEC = [
  ['link_github', 'github.com', 'GitHub'], ['link_linkedin', 'linkedin.com', 'LinkedIn'],
  ['link_instagram', 'instagram.com', 'Instagram'], ['link_website', null, 'Website']
];

app.put('/api/my/portfolio', auth, student, wrap(async (req, res) => {
  const b = req.body || {};
  const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '') || null;
  const template = TEMPLATES.includes(b.template) ? b.template : null;      // null = otomatis
  const accent = Number.isInteger(b.accent) && b.accent >= 0 && b.accent <= 5 ? b.accent : 0;
  const isPublic = typeof b.is_public === 'boolean' ? b.is_public : null;   // null = tidak diubah

  const links = {};
  for (const [k, host, label] of LINK_SPEC) {
    const raw = typeof b[k] === 'string' ? b[k].trim() : '';
    if (!raw) { links[k] = null; continue; }
    const u = cleanUrl(raw, host);
    if (!u) return res.status(400).json({ error: `Tautan ${label} tidak valid` + (host ? ` (harus alamat ${host})` : '') });
    links[k] = u;
  }
  const email = clean(b.contact_email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return res.status(400).json({ error: 'Format email tidak valid' });

  let avatar;                                  // undefined = foto tidak diubah
  if (b.avatar_file !== undefined) {
    avatar = b.avatar_file === null ? null : Number(b.avatar_file);
    if (avatar !== null) {
      const ok = Number.isInteger(avatar) && (await q(
        "SELECT 1 FROM files WHERE id=$1 AND user_id=$2 AND mime LIKE 'image/%'",
        [avatar, req.uid])).rows[0];
      if (!ok) return res.status(400).json({ error: 'Foto tidak valid' });
    }
  }

  const r = await q(`
    UPDATE users SET
      headline = $2, bio = $3, portfolio_quote = $4, portfolio_template = $5,
      is_public = COALESCE($6::boolean, is_public),
      avatar_file = CASE WHEN $7::boolean THEN $8::integer ELSE avatar_file END,
      portfolio_accent = $9, contact_email = $10,
      link_github = $11, link_linkedin = $12, link_instagram = $13, link_website = $14
    WHERE id = $1 RETURNING ${MY_COLS}`,
    [req.uid, clean(b.headline, 140), clean(b.bio, 1500), clean(b.quote, 160), template,
     isPublic, avatar !== undefined, avatar === undefined ? null : avatar,
     accent, email, links.link_github, links.link_linkedin, links.link_instagram, links.link_website]);

  res.json(r.rows[0]);
}));


const port = process.env.PORT || 3000;
app.listen(port, () => console.log('SkillSphere berjalan di http://localhost:' + port));
