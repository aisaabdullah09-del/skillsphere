// ================= Fungsi bantu =================
const $ = s => document.querySelector(s);

// Mencegah XSS: ubah karakter berbahaya menjadi teks biasa
const esc = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let token = localStorage.getItem('token');
let me = JSON.parse(localStorage.getItem('me') || 'null');
let view = null;       // halaman yang sedang dibuka
let mode = 'login';    // 'login' atau 'register'

// Pemanggil API: otomatis membawa token, melempar error berisi pesan dari server
async function api(method, url, body) {
  const r = await fetch('/api/' + url, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && token && !url.startsWith('auth')) logout(); // sesi habis
    throw new Error(data.error || 'Permintaan gagal');
  }
  return data;
  saveHome();
}

function toast(text, isError) {
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' err' : '');
  el.textContent = text;
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}

function toggleTheme() {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === 'dark' ? '' : 'dark';
  localStorage.setItem('theme', root.dataset.theme);
}

function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('me');
  token = me = null;
  mode = 'login';
  boot();
}

// ================= Menu per peran =================
const NAV = {
  user: [['dashboard', 'Beranda'],  ['career', 'Target Karier'], ['learning', 'Jalur Belajar'], ['skills', 'Kompetensi'], ['projects', 'Proyek'],
        ['Portfolio', 'Portofolio'], ['certificates', 'Sertifikat'], ['goals', 'Target'], ['notifs', 'Notifikasi'], ['profile', 'Profil']],
  mentor: [['review', 'Validasi'], ['profile', 'Profil']],
  admin: [['stats', 'Statistik'], ['users', 'Pengguna'], ['data', 'Kompetensi'],
          ['review', 'Validasi'], ['log', 'Aktivitas'], ['announce', 'Pengumuman'], ['profile', 'Profil']]
};

// Daftar halaman. Di tahap berikutnya kita isi: VIEWS.skills = async () => `...`
const VIEWS = {};

// ================= Data bersama =================
const LVL = ['', 'Pemula', 'Dasar', 'Menengah', 'Mahir', 'Ahli'];
const LEVELS = [[1, '1 - Pemula'], [2, '2 - Dasar'], [3, '3 - Menengah'], [4, '4 - Mahir'], [5, '5 - Ahli']];
const ST = { pending: 'Menunggu validasi', validated: 'Tervalidasi', rejected: 'Ditolak' };
const GS = { todo: 'Belum mulai', doing: 'Sedang dikerjakan', done: 'Selesai' };
const CATS = ['Teknis', 'Soft skill', 'Bahasa', 'Tools'];

// Indikator level berupa 5 batang
const dots = n => `<div class="dots" aria-label="Level ${n} dari 5">${
  [1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'f' : ''}"></i>`).join('')}</div>`;

// ================= Konfigurasi tiap fitur =================
// f = daftar field: [nama kolom, label, tipe input, wajib (1/0), opsi (untuk select)]
// card = fungsi pembentuk isi kartu
// ================= Bantu: berkas, foto, waktu =================
const FILE = ['file_id', 'Berkas bukti (PNG, JPG, PDF · maks 2 MB)', 'file', 0];
const FL = x => x.file_id
  ? `<a href="/api/files/${x.file_id}" target="_blank" rel="noopener">Lihat berkas</a>` : '';
const when = d => new Date(d).toLocaleString('id-ID');

// Baca file di browser, kirim sebagai base64, kembalikan id berkas
const upload = f => new Promise((ok, fail) => {
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const r = await api('POST', 'files',
        { name: f.name, mime: f.type, data: reader.result.split(',')[1] });
      ok(r.id);
    } catch (e) { fail(e); }
  };
  reader.readAsDataURL(f);
});

const avatar = u => u.avatar_file
  ? `<img class="av" src="/api/files/${u.avatar_file}" alt="Foto ${esc(u.full_name)}">`
  : `<div class="av" aria-hidden="true">${esc((u.full_name || '?')[0])}</div>`;
const CFG = {
  skills: {
    title: 'Kompetensi', sub: 'Catat dan nilai kemampuan Anda.', add: 'Tambah kompetensi',
    f: [
      ['name', 'Nama kompetensi', 'text', 1],
      ['category', 'Kategori', 'select', 0, CATS],
      ['level', 'Level', 'select', 0, LEVELS],
      ['years', 'Pengalaman (tahun)', 'number', 0],
      ['notes', 'Catatan', 'textarea', 0]
    ],
    card: x => `
      <div><span class="chip">${esc(x.category)}</span> <span class="chip ${x.status}">${ST[x.status] || ''}</span></div>
      <h3>${esc(x.name)}</h3>${dots(x.level)}
      <p>${LVL[x.level]} · ${+x.years || 0} tahun</p>
      <p>${esc(x.notes)}</p>
      ${x.mentor_note ? `<p><b>Catatan mentor:</b> ${esc(x.mentor_note)}</p>` : ''}`
  },
  projects: {
    title: 'Proyek', sub: 'Kumpulkan karya terbaik untuk portofolio.', add: 'Tambah proyek',
    f: [
      ['title', 'Judul proyek', 'text', 1],
      ['description', 'Deskripsi', 'textarea', 0],
      ['tech', 'Teknologi (pisahkan dengan koma)', 'text', 0],
      ['url', 'Tautan proyek', 'url', 0], FILE
    ],
    card: x => `
      <h3>${esc(x.title)}</h3><p>${esc(x.description)}</p>
      <div>${(x.tech || '').split(',').filter(t => t.trim())
        .map(t => `<span class="chip">${esc(t.trim())}</span> `).join('')}</div>
      ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">Buka proyek</a>` : ''}${FL(x)}`
  },
  certificates: {
    title: 'Sertifikat', sub: 'Bukti resmi kompetensi Anda.', add: 'Tambah sertifikat',
    f: [
      ['title', 'Nama sertifikat', 'text', 1],
      ['issuer', 'Penerbit', 'text', 0],
      ['issued_on', 'Tanggal terbit', 'date', 0],
      ['url', 'Tautan kredensial', 'url', 0], FILE
    ],
    card: x => `
      <h3>${esc(x.title)}</h3>
      <p>${esc(x.issuer)}${x.issued_on ? ' · ' + esc(x.issued_on) : ''}</p>
      ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">Lihat kredensial</a>` : ''}${FL(x)}`
  },
  goals: {
    title: 'Target pengembangan', sub: 'Rencanakan kompetensi yang ingin dicapai.', add: 'Tambah target',
    f: [
      ['title', 'Target (mis. Menguasai Docker)', 'text', 1],
      ['target_level', 'Level yang dituju', 'select', 0, LEVELS],
      ['deadline', 'Tenggat', 'date', 0],
      ['status', 'Status', 'select', 0, Object.entries(GS)]
    ],
    card: x => `
      <span class="chip ${x.status === 'done' ? 'validated' : ''}">${GS[x.status] || ''}</span>
      <h3>${esc(x.title)}</h3>${dots(x.target_level)}
      <p>Target: ${LVL[x.target_level]}${x.deadline ? ' · tenggat ' + esc(x.deadline) : ''}</p>`
  }
};

// ================= Form tambah / ubah (dialog) =================
function fieldsHtml(cfg, v = {}) {
  return cfg.f.map(([k, label, type, req, opts]) => {
    const val = v[k] ?? '';
    let input;
    if (type === 'select') {
      input = `<select name="${k}">${opts.map(o => {
        const [a, b] = Array.isArray(o) ? o : [o, o];
        return `<option value="${a}" ${String(val) === String(a) ? 'selected' : ''}>${b}</option>`;
      }).join('')}</select>`;

          } else if (type === 'file') {
      input = `<input type="file" name="_file" accept="image/*,.pdf">
        ${val ? '<small>Berkas sudah tersimpan; pilih berkas baru untuk menggantinya.</small>' : ''}
        <input type="hidden" name="file_id" value="${val}">`;

    } else if (type === 'textarea') {
      input = `<textarea name="${k}" rows="3">${esc(val)}</textarea>`;
    } else {
      input = `<input name="${k}" type="${type}" value="${esc(val)}" ${req ? 'required' : ''}
        ${type === 'number' ? 'min="0" step="0.5"' : ''}>`;
    }
    return `<label>${label}</label>${input}`;
  }).join('');
}

function openForm(kind, item) {
  const cfg = CFG[kind];
  $('#dlg').innerHTML = `
    <form id="f">
      <h2>${item ? 'Ubah' : 'Tambah'} data</h2>
      ${fieldsHtml(cfg, item)}
      <div class="row" style="justify-content:flex-end;margin-top:1.2rem">
        <button type="button" class="btn ghost" id="cancel">Batal</button>
        <button class="btn">Simpan</button>
      </div>
    </form>`;
  $('#dlg').showModal();
  $('#cancel').onclick = () => $('#dlg').close();
    $('#f').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = Object.fromEntries(fd);
    try {
      const file = fd.get('_file');
      if (file && file.size) body.file_id = await upload(file);
      delete body._file;
      item ? await api('PUT', `${kind}/${item.id}`, body) : await api('POST', kind, body);
      $('#dlg').close();
      toast('Tersimpan');
      render();
    } catch (err) { toast(err.message, true); }
  };
}

async function removeItem(kind, id) {
  if (!confirm('Hapus data ini?')) return;
  try { await api('DELETE', `${kind}/${id}`); toast('Terhapus'); render(); }
  catch (err) { toast(err.message, true); }
}

// ================= Daftar data + pencarian & filter =================
let ROWS = [];
const FILT = { q: '', cat: '', st: '' };

function drawList(kind) {
  const cfg = CFG[kind], k = FILT.q.toLowerCase();
  const rows = ROWS.filter(x =>
    (!k || JSON.stringify(x).toLowerCase().includes(k)) &&
    (!FILT.cat || x.category === FILT.cat) &&
    (!FILT.st || x.status === FILT.st));

  $('#lst').innerHTML = rows.length
    ? `<div class="grid">${rows.map(x => `
        <div class="glass card">${cfg.card(x)}
          <div class="row">
            <button class="btn ghost" onclick="openForm('${kind}', ROWS.find(r => r.id == ${x.id}))">Ubah</button>
            <button class="btn danger" onclick="removeItem('${kind}', ${x.id})">Hapus</button>
          </div>
        </div>`).join('')}</div>`
    : `<div class="glass empty">${ROWS.length
        ? 'Tidak ada data yang cocok dengan pencarian.'
        : `Belum ada data. Klik “${cfg.add}” untuk mulai.`}</div>`;
}

async function renderList(kind) {
  const cfg = CFG[kind];
  ROWS = await api('GET', kind);
  FILT.q = FILT.cat = FILT.st = '';
  setTimeout(() => drawList(kind));   // gambar daftar setelah kerangka masuk ke halaman

  const skillFilters = kind === 'skills' ? `
    <select aria-label="Kategori" onchange="FILT.cat=this.value; drawList('skills')">
      <option value="">Semua kategori</option>${CATS.map(c => `<option>${c}</option>`).join('')}
    </select>
    <select aria-label="Status" onchange="FILT.st=this.value; drawList('skills')">
      <option value="">Semua status</option>
      ${Object.entries(ST).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
    </select>` : '';

  return `
    <div class="glass head">
      <div><h2>${cfg.title}</h2><p>${cfg.sub}</p></div>
      <button class="btn" onclick="openForm('${kind}')">${cfg.add}</button>
    </div>
    <div class="glass tools">
      <input placeholder="Cari…" aria-label="Cari" oninput="FILT.q=this.value; drawList('${kind}')">
      ${skillFilters}
    </div>
    <div id="lst"></div>`;
}

// Daftarkan halaman ke kerangka dari tahap 3
for (const kind of Object.keys(CFG)) VIEWS[kind] = () => renderList(kind);

// ================= Dasbor + grafik radar =================
function radar(byCategory) {
  const n = CATS.length, R = 88;
  const pt = (i, r) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / n;
    return [(110 + r * Math.cos(a)).toFixed(1), (110 + r * Math.sin(a)).toFixed(1)];
  };
  const avgOf = c => (byCategory.find(x => x.category === c) || {}).avg || 0;
  const shape = CATS.map((c, i) => pt(i, R * avgOf(c) / 5).join(',')).join(' ');
  const rings = [1, 2, 3, 4, 5].map(l =>
    `<polygon points="${CATS.map((_, i) => pt(i, R * l / 5).join(',')).join(' ')}"
      fill="none" stroke="currentColor" opacity=".18"/>`).join('');
  const labels = CATS.map((c, i) => {
    const [x, y] = pt(i, R + 16);
    return `<text x="${x}" y="${y}" font-size="11" text-anchor="middle" dominant-baseline="middle" fill="currentColor">${c}</text>`;
  }).join('');
  return `<svg viewBox="0 0 220 220" role="img" aria-label="Grafik radar kompetensi"
      style="width:100%;max-width:300px;margin:auto;display:block">
    <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#3b6cff"/><stop offset="1" stop-color="#7c4dff"/></linearGradient></defs>
    ${rings}${labels}
    <polygon points="${shape}" fill="url(#rg)" fill-opacity=".35" stroke="url(#rg)" stroke-width="2.5"/>
  </svg>`;
}

const bars = (rows, label, value, max) => rows.length
  ? rows.map(x => `<div class="bar"><div><span>${label(x)}</span><span>${value(x)}</span></div>
      <u><i style="width:${max(x) * 20}%"></i></u></div>`).join('')
  : '<p class="empty">Belum ada data.</p>';


VIEWS.dashboard = async () => {
  const [d, goals, activities] = await Promise.all([
    api('GET', 'dashboard'),
    api('GET', 'goals'),
    api('GET', 'activity')
  ]);

  const totalGoals = goals.length;
  const completedGoals = goals.filter(g => g.status === 'done').length;
  const activeGoals = totalGoals - completedGoals;
  const progress = totalGoals
    ? Math.round(completedGoals / totalGoals * 100)
    : 0;

  const goalCards = goals.length
    ? goals.slice(0, 5).map(g => `
        <div class="goal-item">
          <div>
            <b>${esc(g.title)}</b>
            <p>
              ${GS[g.status] || '-'}
              ${g.deadline ? ' · Tenggat ' + esc(g.deadline) : ''}
            </p>
          </div>
          <span class="chip ${g.status === 'done' ? 'validated' : ''}">
            ${GS[g.status] || '-'}
          </span>
        </div>
      `).join('')
    : '<div class="empty">Belum ada target belajar.</div>';

  const activityCards = activities.length
    ? activities.map(a => `
        <div class="activity-item">
          <span class="activity-dot"></span>
          <div>
            <b>${esc(a.action)}</b>
            <p>${when(a.created_at)}</p>
          </div>
        </div>
      `).join('')
    : '<div class="empty">Belum ada aktivitas.</div>';

  return `
    <div class="glass head">
      <div>
        <h2>Halo, ${esc(me.full_name)} 👋</h2>
        <p>Selamat datang di dashboard SkillSphere.</p>
      </div>
    </div>

    <div class="stats">
      <div class="glass stat">
        <b>${d.skills}</b><span>Kompetensi</span>
      </div>
      <div class="glass stat">
        <b>${d.projects}</b><span>Proyek</span>
      </div>
      <div class="glass stat">
        <b>${d.certificates}</b><span>Sertifikat</span>
      </div>
      <div class="glass stat">
        <b>${d.avg}/5</b><span>Rata-rata level</span>
      </div>
    </div>

    <div class="dashboard-columns">
      <div class="dashboard-stack">
        <div class="glass panel">
          <h3>Ringkasan kompetensi</h3>
          <div class="dashboard-average">
            <b>${d.avg}/5</b>
            <span>Rata-rata level kompetensi</span>
          </div>
          ${radar(d.byCategory)}
        </div>

        <div class="glass panel">
          <h3>Target belajar</h3>

          <div class="goal-progress">
            <div class="goal-progress-info">
              <b>${progress}%</b>
              <span>${completedGoals} dari ${totalGoals} target selesai</span>
            </div>
            <div class="goal-progress-track">
              <span style="width:${progress}%"></span>
            </div>
          </div>

          <div class="goal-summary">
            <div><b>${activeGoals}</b><span>Target aktif</span></div>
            <div><b>${completedGoals}</b><span>Selesai</span></div>
          </div>

          <div class="goal-list">${goalCards}</div>
          <button class="btn ghost" onclick="go('goals')">
            Lihat semua target
          </button>
        </div>
      </div>

      <div class="dashboard-stack">
        <div class="glass panel">
          <h3>Kompetensi per kategori</h3>
          ${bars(
            d.byCategory,
            x => `${esc(x.category)} (${x.count})`,
            x => x.avg + '/5',
            x => x.avg
          )}
        </div>

        <div class="glass panel">
          <h3>Kompetensi teratas</h3>
          ${bars(
            d.top,
            x => esc(x.name),
            x => LVL[x.level],
            x => x.level
          )}
        </div>

        <div class="glass panel">
          <h3>Aktivitas terbaru</h3>
          <div class="activity-list">${activityCards}</div>
        </div>
      </div>
    </div>
  `;
};


// ================= Target Karier & Analisis Kompetensi =================

VIEWS.career = async () => {
  const [roles, goals] = await Promise.all([
    api('GET', 'career/roles'),
    api('GET', 'career/overview')
  ]);

  const roleOptions = roles.map(r => `
    <option value="${r.id}">
      ${esc(r.title)} · ${r.skill_count} kompetensi
    </option>
  `).join('');

  const goalCards = goals.length
    ? goals.map(g => {
        const total = g.skills.length;
        const score = total
          ? Math.round(
              g.skills.reduce((sum, s) =>
                sum + Math.min(s.current_level, s.required_level) /
                  s.required_level, 0
              ) / total * 100
            )
          : 0;

        const achieved = g.skills.filter(
          s => s.current_level >= s.required_level
        ).length;

        const skillRows = g.skills.map(s => {
          const reached = s.current_level >= s.required_level;
          const current = s.current_level
            ? `Level ${s.current_level}/5`
            : 'Belum dicatat';

          return `
            <div class="career-skill">
              <div class="career-skill-main">
                <div>
                  <b>${esc(s.name)}</b>
                  <p>${esc(s.category)} · ${current}</p>
                </div>
                <div class="career-skill-status">
                  <span class="chip ${reached ? 'validated' : 'pending'}">
                    ${reached ? 'Target level tercapai' : 'Perlu ditingkatkan'}
                  </span>
                  <small>
                    ${s.validated ? '✓ Divalidasi mentor' : 'Belum divalidasi mentor'}
                  </small>
                </div>
              </div>
              <div class="career-level-track">
                <span style="width:${Math.min(s.current_level, 5) * 20}%"></span>
              </div>
              <small>Target profesi: level ${s.required_level}/5</small>
            </div>
          `;
        }).join('');

        return `
          <div class="glass panel career-card">
            <div class="career-card-heading">
              <div>
                <span class="chip">${esc(g.category)}</span>
                <h3>${esc(g.title)}</h3>
                <p>${esc(g.description)}</p>
              </div>
              <button class="btn danger"
                onclick="deleteCareerGoal(${g.goal_id})">
                Hapus
              </button>
            </div>

            <div class="career-score">
              <div>
                <b>${score}%</b>
                <span>Cakupan level kompetensi</span>
              </div>
              <div>
                <b>${achieved}/${total}</b>
                <span>Target level tercapai</span>
              </div>
            </div>

            <div class="career-level-track career-total-track">
              <span style="width:${score}%"></span>
            </div>

            <h4>Analisis kesenjangan kompetensi</h4>
            <div class="career-skills">${skillRows}</div>
          </div>
        `;
      }).join('')
    : `
      <div class="glass empty">
        <h3>Belum ada target karier</h3>
        <p>Pilih profesi yang ingin kamu capai untuk melihat kompetensi yang perlu disiapkan.</p>
      </div>
    `;

  return `
    <div class="glass head">
      <div>
        <h2>Target Karier</h2>
        <p>Kenali kebutuhan profesi dan bandingkan dengan kemampuanmu saat ini.</p>
      </div>
    </div>

    <div class="glass panel career-add">
      <h3>Tambahkan target profesi</h3>
      <p>Pilih profesi yang ingin kamu persiapkan. Kamu bisa memiliki lebih dari satu target.</p>

      <div class="career-add-row">
        <select id="careerRole">
          ${roleOptions}
        </select>
        <button class="btn" onclick="addCareerGoal()">
          Tambahkan target
        </button>
      </div>
    </div>

    <div class="career-section-heading">
      <div>
        <h3>Analisis targetmu</h3>
        <p>${goals.length} target profesi tersimpan</p>
      </div>
    </div>

    <div class="career-goals-list">${goalCards}</div>
  `;
};


VIEWS.learning = async () => {
  const [items, goals] = await Promise.all([
    api('GET', 'learning'),
    api('GET', 'career/overview')
  ]);

  const activeGoals = goals.filter(g => g.goal_status === 'active');

  return `
    <div class="glass head">
      <div>
        <h2>Jalur Belajar</h2>
        <p>Rencana belajar berdasarkan target karier dan kesenjangan kompetensimu.</p>
      </div>
    </div>

    <div class="glass panel">
      <h3>Buat jalur belajar</h3>
      <p>Pilih target karier aktif untuk membuat daftar skill yang perlu ditingkatkan.</p>
      <select id="learningRole">
        <option value="">Pilih target karier</option>
        ${activeGoals.map(g =>
          `<option value="${g.role_id}">${esc(g.title)}</option>`
        ).join('')}
      </select>
      <button class="btn" id="generateLearning"
            onclick="generateLearningPath()" style="margin-top:1rem">
            Buat jalur belajar
        </button>
    </div>

    <div class="glass panel">
      <h3>Daftar pembelajaran</h3>
      ${
        items.length
          ? items.map(item => `
            <div class="glass card" style="margin-top:1rem">
              <h3>${esc(item.skill_name)}</h3>
              <p>Target: ${esc(item.career_title)}</p>
              <p>Level saat ini: ${item.current_level}/5 · Target: ${item.required_level}/5</p>
              <select onchange="updateLearningStatus(${item.id}, this.value)">
                <option value="pending" ${item.status === 'pending' ? 'selected' : ''}>Belum dimulai</option>
                <option value="in_progress" ${item.status === 'in_progress' ? 'selected' : ''}>Sedang dipelajari</option>
                <option value="completed" ${item.status === 'completed' ? 'selected' : ''}>Selesai</option>
              </select>
            </div>
          `).join('')
          : '<p class="empty">Belum ada jalur belajar. Pilih target karier dan buat jalur belajar.</p>'
      }
    </div>
  `;
};

async function generateLearningPath() {
  const roleId = document.querySelector('#learningRole').value;

  if (!roleId) {
    toast('Pilih target karier terlebih dahulu', true);
    return;
  }

  try {
    await api('POST', 'learning/generate', { role_id: Number(roleId) });
    toast('Jalur belajar berhasil dibuat');
    render();
  } catch (e) {
    toast(e.message, true);
  }
}

async function updateLearningStatus(id, status) {
  try {
    await api('PATCH', 'learning/' + id, { status });
    toast('Progres belajar diperbarui');
    render();
  } catch (e) {
    toast(e.message, true);
  }
}




async function addCareerGoal() {
  const roleId = document.querySelector('#careerRole')?.value;
  if (!roleId) {
    toast('Pilih profesi terlebih dahulu', true);
    return;
  }

  try {
    await api('POST', 'career/goals', { role_id: Number(roleId) });
    toast('Target karier berhasil ditambahkan');
    render();
  } catch (e) {
    toast(e.message, true);
  }
}

async function deleteCareerGoal(id) {
  if (!confirm('Hapus target karier ini?')) return;

  try {
    await api('DELETE', 'career/goals/' + id);
    toast('Target karier dihapus');
    render();
  } catch (e) {
    toast(e.message, true);
  }
}



// ================= Notifikasi =================
VIEWS.notifs = async () => {
  const rows = await api('GET', 'notifications');
  await api('PUT', 'notifications/read');
  const badge = document.querySelector('.badge'); if (badge) badge.remove();
  return `
    <div class="glass head"><div><h2>Notifikasi</h2><p>Kabar terbaru untuk akun Anda.</p></div></div>
    ${rows.length ? `<div class="glass panel">${rows.map(n => `
      <p style="margin:.6rem 0">${n.is_read ? '' : '● '}${esc(n.message)} <small>${when(n.created_at)}</small></p>`).join('')}</div>`
    : '<div class="glass empty">Belum ada notifikasi.</div>'}`;
};

// ================= Validasi mentor =================
VIEWS.review = async () => {
  const rows = await api('GET', 'mentor/skills');
  return `
    <div class="glass head"><div><h2>Validasi kompetensi</h2><p>Tinjau klaim kompetensi yang menunggu penilaian.</p></div></div>
    ${rows.length ? `<div class="grid">${rows.map(x => `
      <div class="glass card">
        <span class="chip">${esc(x.owner)}</span>
        <h3>${esc(x.name)}</h3>${dots(x.level)}
        <p>${esc(x.category)} · ${+x.years || 0} tahun</p><p>${esc(x.notes)}</p>
        <textarea id="n${x.id}" rows="2" placeholder="Catatan untuk mahasiswa"></textarea>
        <div class="row">
          <button class="btn" onclick="review(${x.id}, 'validated')">Validasi</button>
          <button class="btn danger" onclick="review(${x.id}, 'rejected')">Tolak</button>
        </div>
      </div>`).join('')}</div>`
    : '<div class="glass empty">Tidak ada kompetensi yang menunggu validasi.</div>'}`;
};

async function review(id, status) {
  try {
    await api('PUT', 'mentor/skills/' + id, { status, mentor_note: $('#n' + id).value });
    toast('Tersimpan'); render();
  } catch (e) { toast(e.message, true); }
}

// ================= Profil, privasi, keamanan akun =================
VIEWS.profile = async () => {
  const p = await api('GET', 'profile');
  const link = location.origin + '/?u=' + p.username;

  setTimeout(() => {   // pasang aksi form setelah HTML masuk ke halaman
    $('#pf').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target), body = Object.fromEntries(fd);
      body.is_public = fd.has('is_public');     // checkbox: ada = true
      body.avatar_file = p.avatar_file;
      try {
        const file = fd.get('_file');
        if (file && file.size) body.avatar_file = await upload(file);
        delete body._file;
        const r = await api('PUT', 'profile', body);
        me.full_name = r.full_name;
        localStorage.setItem('me', JSON.stringify(me));
        toast('Profil diperbarui'); render();
      } catch (err) { toast(err.message, true); }
    };
    $('#pw').onsubmit = async e => {
      e.preventDefault();
      try {
        await api('PUT', 'auth/password', Object.fromEntries(new FormData(e.target)));
        e.target.reset(); toast('Kata sandi diganti');
      } catch (err) { toast(err.message, true); }
    };
    $('#del').onclick = async () => {
      const password = prompt('Masukkan kata sandi untuk menghapus akun secara permanen:');
      if (!password) return;
      try { await api('DELETE', 'profile', { password }); logout(); }
      catch (err) { toast(err.message, true); }
    };
  });

  return `
    <div class="glass head">
      <div style="display:flex;gap:1rem;align-items:center">${avatar(p)}
        <div><h2>Profil dan privasi</h2><p>Atur data diri dan tampilan portofolio publik.</p></div></div>
      <a class="btn" href="${link}&print=1" target="_blank" style="text-decoration:none;color:#fff">Ekspor PDF</a>
    </div>
    <div class="two">
      <form id="pf" class="glass panel">
        <h3>Data diri</h3>
        <label>Foto profil (PNG, JPG, WebP · maks 2 MB)</label>
        <input type="file" name="_file" accept="image/*">
        <label>Nama lengkap</label><input name="full_name" value="${esc(p.full_name)}" required>
        <label>Headline</label>
        <input name="headline" value="${esc(p.headline)}" placeholder="Mahasiswa TRPL · Cloud &amp; Web Developer">
        <label>Tentang saya</label><textarea name="bio" rows="4">${esc(p.bio)}</textarea>
        <label style="display:flex;gap:.6rem;align-items:center">
          <input type="checkbox" name="is_public" style="width:auto" ${p.is_public ? 'checked' : ''}>
          Tampilkan portofolio secara publik</label>
        <p>Tautan: <a href="${link}" target="_blank">${link}</a></p>
        <button class="btn">Simpan profil</button>
      </form>
      <div style="display:grid;gap:1.2rem;align-content:start">
        <form id="pw" class="glass panel">
          <h3>Ganti kata sandi</h3>
          <label>Kata sandi lama</label><input name="old" type="password" required>
          <label>Kata sandi baru</label><input name="new" type="password" minlength="6" required>
          <div class="row"><button class="btn">Ganti kata sandi</button></div>
        </form>
        <div class="glass panel">
          <h3>Hapus akun</h3><p>Seluruh data Anda akan dihapus permanen.</p>
          <button class="btn danger" id="del">Hapus akun saya</button>
        </div>
      </div>
    </div>`;
};

// ================= Portofolio publik (?u=username) =================
async function publicView(username) {
  try {
    const r = await fetch('/api/public/' + encodeURIComponent(username));
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    document.title = d.user.full_name + ' | SkillSphere';
    const section = (title, items, cfg) => items.length ? `
      <div class="glass panel"><h2 style="margin-bottom:1rem">${title}</h2>
        <div class="grid">${items.map(x => `<div class="glass card">${cfg.card(x)}</div>`).join('')}</div></div>` : '';
    $('#app').innerHTML = `
      <div class="pub">
        <div class="glass hero">
          ${avatar(d.user)}
          <h1>${esc(d.user.full_name)}</h1>
          <p style="font-size:1.1rem">${esc(d.user.headline)}</p>
          <p>${esc(d.user.bio)}</p>
          <button class="btn noprint" onclick="print()">Unduh PDF</button>
        </div>
        ${section('Kompetensi', d.skills, CFG.skills)}
        ${section('Proyek', d.projects, CFG.projects)}
        ${section('Sertifikat', d.certificates, CFG.certificates)}
      </div>`;
    if (location.search.includes('print=1')) setTimeout(print, 900);   // langsung buka dialog cetak
  } catch (e) {
    $('#app').innerHTML = `<div class="auth"><div class="glass"><h1>Tidak ditemukan</h1><p>${esc(e.message)}</p></div></div>`;
  }
}

// ================= ADMIN =================
const tbl = heads => `<table style="width:100%;border-collapse:collapse"><tr>${
  heads.map(h => `<th align="left" style="padding:.5rem">${h}</th>`).join('')}</tr>`;

// Batang proporsi: rows = [{n: jumlah, ...}], max = nilai penuh
const pbars = (rows, label, max) => rows.length
  ? rows.map(x => `<div class="bar"><div><span>${esc(label(x))}</span><span>${x.n}</span></div>
      <u><i style="width:${x.n / max * 100}%"></i></u></div>`).join('')
  : '<p class="empty">Belum ada data.</p>';
const maxOf = rows => Math.max(1, ...rows.map(x => x.n));

// Unduh CSV (perlu fetch karena butuh token login)
async function exportCsv(what) {
  try {
    const r = await fetch('/api/admin/export/' + what, { headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) throw new Error('Gagal mengekspor');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await r.blob());
    a.download = 'skillsphere-' + what + '.csv';
    a.click();
    toast('Berkas diunduh');
  } catch (e) { toast(e.message, true); }
}

// ---------- Statistik ----------
VIEWS.stats = async () => {
  const d = await api('GET', 'admin/stats'), t = d.totals;
  const totalUsers = d.users.reduce((a, x) => a + x.n, 0);
  const ROLE = { user: 'Mahasiswa', mentor: 'Mentor', admin: 'Admin' };
  const tiles = [[totalUsers, 'Pengguna'], [t.skills, 'Kompetensi'], [t.projects, 'Proyek'],
                 [t.certificates, 'Sertifikat'], [t.goals, 'Target']];
  return `
    <div class="glass head">
      <div><h2>Statistik platform</h2><p>Gambaran penggunaan SkillSphere.</p></div>
      <div class="row noprint" style="margin:0;padding:0;flex-wrap:wrap">
        ${['users', 'skills', 'projects', 'certificates'].map(w =>
          `<button class="btn ghost" onclick="exportCsv('${w}')">CSV ${w}</button>`).join('')}
      </div>
    </div>
    <div class="stats">${tiles.map(([n, l]) =>
      `<div class="glass stat"><b>${n}</b><span>${l}</span></div>`).join('')}</div>
    <div class="two">
      <div class="glass panel"><h3>Pengguna menurut peran</h3>
        ${pbars(d.users, x => ROLE[x.role] || x.role, Math.max(1, totalUsers))}</div>
      <div class="glass panel"><h3>Status validasi</h3>
        ${pbars(d.status, x => ST[x.status] || x.status, Math.max(1, t.skills))}</div>
      <div class="glass panel"><h3>Pendaftar 7 hari terakhir</h3>
        ${pbars(d.signups, x => x.day, maxOf(d.signups))}</div>
      <div class="glass panel"><h3>Kompetensi terpopuler</h3>
        ${pbars(d.topSkills, x => x.name, maxOf(d.topSkills))}</div>
    </div>
    <div class="glass panel"><h3>Aktivitas terbaru</h3>
      ${d.activity.map(a => `<p style="margin:.4rem 0"><b>${esc(a.full_name || 'Pengguna dihapus')}</b> ·
        ${esc(a.action)} <small>${when(a.created_at)}</small></p>`).join('') || '<p class="empty">Belum ada aktivitas.</p>'}
    </div>`;
};

// ---------- Pengguna ----------
let US = [];
VIEWS.users = async () => {
  US = await api('GET', 'admin/users');
  FILT.q = FILT.cat = FILT.st = '';
  setTimeout(drawUsers);
  return `
    <div class="glass head">
      <div><h2>Pengguna</h2><p>Kelola peran, status akun, dan kata sandi.</p></div>
      <button class="btn ghost" onclick="exportCsv('users')">Ekspor CSV</button>
    </div>
    <div class="glass tools">
      <input placeholder="Cari nama, username, email…" aria-label="Cari" oninput="FILT.q=this.value; drawUsers()">
      <select aria-label="Peran" onchange="FILT.cat=this.value; drawUsers()">
        <option value="">Semua peran</option><option>user</option><option>mentor</option><option>admin</option>
      </select>
    </div>
    <div class="glass panel" id="ul" style="overflow-x:auto"></div>`;
};

function drawUsers() {
  const k = FILT.q.toLowerCase();
  const rows = US.filter(u =>
    (!k || (u.full_name + u.username + u.email).toLowerCase().includes(k)) &&
    (!FILT.cat || u.role === FILT.cat));
  $('#ul').innerHTML = rows.length
    ? tbl(['Pengguna', 'Data', 'Peran', 'Status', 'Aksi']) + rows.map(u => `
      <tr>
        <td>${esc(u.full_name)}<br><small>@${esc(u.username)} · ${esc(u.email)}</small></td>
        <td><small>${u.skills} kompetensi · ${u.projects} proyek · ${u.certificates} sertifikat</small></td>
        <td><select aria-label="Peran" style="width:auto" onchange="setRole(${u.id}, this.value)">
          ${['user', 'mentor', 'admin'].map(r => `<option ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}
        </select></td>
        <td><span class="chip ${u.is_active ? 'validated' : 'rejected'}">${u.is_active ? 'Aktif' : 'Nonaktif'}</span></td>
        <td><div class="row" style="padding:0;flex-wrap:wrap">
          <button class="btn ghost" onclick="toggleUser(${u.id}, ${!u.is_active})">${u.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>
          <button class="btn ghost" onclick="resetPw(${u.id})">Reset sandi</button>
          <button class="btn danger" onclick="delUser(${u.id})">Hapus</button>
        </div></td>
      </tr>`).join('') + '</table>'
    : '<p class="empty">Tidak ada pengguna yang cocok.</p>';
}

async function setRole(id, role) {
  try { await api('PUT', 'admin/users/' + id, { role }); toast('Peran diperbarui'); }
  catch (e) { toast(e.message, true); render(); }   // render ulang agar pilihan kembali ke nilai asli
}
async function toggleUser(id, active) {
  try { await api('PUT', `admin/users/${id}/active`, { active }); toast('Status diperbarui'); render(); }
  catch (e) { toast(e.message, true); }
}
async function resetPw(id) {
  const password = prompt('Kata sandi baru untuk pengguna ini (min. 6 karakter):');
  if (!password) return;
  try { await api('PUT', `admin/users/${id}/password`, { password }); toast('Kata sandi direset'); }
  catch (e) { toast(e.message, true); }
}
async function delUser(id) {
  if (!confirm('Hapus pengguna beserta seluruh datanya?')) return;
  try { await api('DELETE', 'admin/users/' + id); toast('Pengguna dihapus'); render(); }
  catch (e) { toast(e.message, true); }
}

// ---------- Kompetensi (semua pengguna) ----------
let DS = [];
VIEWS.data = async () => {
  DS = await api('GET', 'admin/skills');
  FILT.q = FILT.cat = FILT.st = '';
  setTimeout(drawData);
  return `
    <div class="glass head">
      <div><h2>Data kompetensi</h2><p>Seluruh kompetensi dari semua pengguna.</p></div>
      <button class="btn ghost" onclick="exportCsv('skills')">Ekspor CSV</button>
    </div>
    <div class="glass tools">
      <input placeholder="Cari kompetensi atau pemilik…" aria-label="Cari" oninput="FILT.q=this.value; drawData()">
      <select aria-label="Kategori" onchange="FILT.cat=this.value; drawData()">
        <option value="">Semua kategori</option>${CATS.map(c => `<option>${c}</option>`).join('')}
      </select>
      <select aria-label="Status" onchange="FILT.st=this.value; drawData()">
        <option value="">Semua status</option>
        ${Object.entries(ST).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
      </select>
    </div>
    <div class="glass panel" id="dl" style="overflow-x:auto"></div>`;
};

function drawData() {
  const k = FILT.q.toLowerCase();
  const rows = DS.filter(x =>
    (!k || (x.name + x.owner).toLowerCase().includes(k)) &&
    (!FILT.cat || x.category === FILT.cat) && (!FILT.st || x.status === FILT.st));
  $('#dl').innerHTML = rows.length
    ? tbl(['Kompetensi', 'Pemilik', 'Level', 'Status', 'Aksi']) + rows.map(x => `
      <tr>
        <td>${esc(x.name)}<br><small>${esc(x.category)}</small></td>
        <td>${esc(x.owner)}</td><td>${dots(x.level)}</td>
        <td><span class="chip ${x.status}">${ST[x.status]}</span></td>
        <td><div class="row" style="padding:0;flex-wrap:wrap">
          <button class="btn ghost" onclick="admSkill(${x.id}, 'validated')">Validasi</button>
          <button class="btn ghost" onclick="admSkill(${x.id}, 'rejected')">Tolak</button>
          <button class="btn danger" onclick="admSkill(${x.id}, 'delete')">Hapus</button>
        </div></td>
      </tr>`).join('') + '</table>'
    : '<p class="empty">Tidak ada data yang cocok.</p>';
}

async function admSkill(id, action) {
  try {
    if (action === 'delete') {
      if (!confirm('Hapus kompetensi ini?')) return;
      await api('DELETE', 'admin/skills/' + id);
    } else {
      await api('PUT', 'mentor/skills/' + id, { status: action, mentor_note: '' });
    }
    toast('Tersimpan'); render();
  } catch (e) { toast(e.message, true); }
}

// ---------- Log aktivitas ----------
let LG = [];
VIEWS.log = async () => {
  LG = await api('GET', 'admin/activity');
  FILT.q = '';
  setTimeout(drawLog);
  return `
    <div class="glass head"><div><h2>Log aktivitas</h2><p>300 aktivitas terakhir di seluruh platform.</p></div></div>
    <div class="glass tools">
      <input placeholder="Cari pengguna atau aktivitas…" aria-label="Cari" oninput="FILT.q=this.value; drawLog()">
    </div>
    <div class="glass panel" id="gl"></div>`;
};

function drawLog() {
  const k = FILT.q.toLowerCase();
  const rows = LG.filter(a => !k || ((a.full_name || '') + a.action).toLowerCase().includes(k));
  $('#gl').innerHTML = rows.map(a => `<p style="margin:.4rem 0"><b>${esc(a.full_name || 'Pengguna dihapus')}</b> ·
    ${esc(a.action)} <small>${when(a.created_at)}</small></p>`).join('') || '<p class="empty">Tidak ada aktivitas.</p>';
}

// ---------- Pengumuman ----------
VIEWS.announce = async () => {
  setTimeout(() => {
    $('#an').onsubmit = async e => {
      e.preventDefault();
      try {
        const r = await api('POST', 'admin/announcements', Object.fromEntries(new FormData(e.target)));
        e.target.reset();
        toast('Terkirim ke ' + r.sent + ' pengguna');
      } catch (err) { toast(err.message, true); }
    };
  });
  return `
    <div class="glass head"><div><h2>Pengumuman</h2><p>Kirim notifikasi ke pengguna aktif.</p></div></div>
    <form id="an" class="glass panel">
      <label>Kirim ke</label>
      <select name="role">
        <option value="all">Semua pengguna</option>
        <option value="user">Mahasiswa</option>
        <option value="mentor">Mentor</option>
      </select>
      <label>Isi pengumuman</label><textarea name="message" rows="4" required></textarea>
      <div class="row" style="margin-top:1rem"><button class="btn">Kirim pengumuman</button></div>
    </form>`;
};

// ================= Kerangka halaman utama =================
async function render() {
  const items = NAV[me.role] || NAV.user;
  if (!items.some(n => n[0] === view)) view = items[0][0];
  const label = items.find(n => n[0] === view)[1];
  const staff = me.role !== 'user';

  let unread = 0;   // jumlah notifikasi belum dibaca (hanya mahasiswa)
  if (!staff) {
    try { unread = (await api('GET', 'notifications')).filter(n => !n.is_read).length; } catch {}
  }

  const nav = items.map(([k, l]) =>
    `<button class="nav ${view === k ? 'on' : ''}" onclick="go('${k}')">${l}${
      k === 'notifs' && unread ? `<span class="badge">${unread}</span>` : ''}</button>`).join('');
  const who = `${esc(me.full_name)} · <button class="link" onclick="toggleTheme()">Tema</button> ·
    <button class="link" onclick="logout()">Keluar</button>`;
  const main = '<main class="main" id="mn"><div class="glass empty">Memuat…</div></main>';

  $('#app').innerHTML = staff
    ? `<div class="admin">
         <header class="glass topbar">
           <div class="brand">SkillSphere ${me.role === 'admin' ? 'Admin' : 'Mentor'}</div>
           ${nav}<span class="grow"></span><span class="who">${who}</span>
         </header>${main}
       </div>`
    : `<div class="shell">
         <aside class="glass side"><div class="brand">SkillSphere</div>${nav}<div class="who">${who}</div></aside>
         ${main}
       </div>`;

  const page = VIEWS[view] || (async () => `
    <div class="glass head"><div><h2>${label}</h2><p>Halaman ini dibuat di tahap berikutnya.</p></div></div>`);
  try { $('#mn').innerHTML = await page(); }
  catch (e) { toast(e.message, true); }
}
function go(k) { view = k; render(); saveHome();}

// ================= Halaman login / daftar =================
function authView() {
  const reg = mode === 'register';
  $('#app').innerHTML = `
    <div class="auth">
      <form class="glass" id="af">
        <h1>SkillSphere</h1>
        <p>Kelola kompetensi dan bangun portofolio digital Anda.</p>
        ${reg ? `
          <label>Nama lengkap</label><input name="full_name" required>
          <label>Username</label>
          <input name="username" required pattern="[a-zA-Z0-9_]{3,30}" title="3-30 karakter: huruf, angka, garis bawah">
          <label>Email</label><input name="email" type="email" required>
          <label>Daftar sebagai</label>
          <select name="role"><option value="user">Mahasiswa</option><option value="mentor">Mentor</option></select>`
        : `<label>Username atau email</label><input name="identity" required>`}
        <label>Kata sandi</label><input name="password" type="password" required minlength="6">
        <button class="btn" style="width:100%;margin-top:1.3rem">${reg ? 'Buat akun' : 'Masuk'}</button>
        <p style="text-align:center">${reg ? 'Sudah punya akun?' : 'Belum punya akun?'}
          <button type="button" class="link" id="sw">${reg ? 'Masuk' : 'Daftar'}</button></p>
      </form>
    </div>`;

  $('#sw').onclick = () => { mode = reg ? 'login' : 'register'; authView(); };

  $('#af').onsubmit = async e => {
    e.preventDefault();
    try {
      const r = await api('POST', 'auth/' + (reg ? 'register' : 'login'),
        Object.fromEntries(new FormData(e.target)));
      token = r.token; me = r.user;
      localStorage.setItem('token', token);
      localStorage.setItem('me', JSON.stringify(me));
      view = null;
      render();
    } catch (err) { toast(err.message, true); }
  };
}

// ================= Mulai =================
function boot() {
  document.documentElement.dataset.theme = localStorage.getItem('theme') || '';
  const u = new URLSearchParams(location.search).get('u');
  // Simpan alamat dashboard
const saveHome = () => {
  try {
    localStorage.setItem('ss_home', location.pathname + location.search + location.hash);
  } catch {}
};
  if (u) return publicView(u);              // ?u=username → portofolio publik
  token && me ? render() : authView();
}
boot();