-- Pengguna: mahasiswa, mentor, admin
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(40) UNIQUE NOT NULL,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(120) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  headline VARCHAR(140),
  bio TEXT,
  role VARCHAR(10) NOT NULL DEFAULT 'user' CHECK (role IN ('user','mentor','admin')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_public BOOLEAN NOT NULL DEFAULT true,
  avatar_file INT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Kompetensi + status validasi mentor
CREATE TABLE skills (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'Teknis',
  level INT NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 5),
  years NUMERIC(4,1) DEFAULT 0,
  notes TEXT,
  status VARCHAR(10) NOT NULL DEFAULT 'pending',
  mentor_note TEXT,
  validated_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE projects (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(140) NOT NULL,
  description TEXT,
  tech VARCHAR(200),
  url VARCHAR(300),
  file_id INT
);

CREATE TABLE certificates (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(140) NOT NULL,
  issuer VARCHAR(140),
  issued_on DATE,
  url VARCHAR(300),
  file_id INT
);

CREATE TABLE goals (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(140) NOT NULL,
  target_level INT DEFAULT 5 CHECK (target_level BETWEEN 1 AND 5),
  deadline DATE,
  status VARCHAR(10) NOT NULL DEFAULT 'todo'
);

-- Berkas (foto profil dan bukti) disimpan langsung di database
CREATE TABLE files (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(200),
  mime VARCHAR(80),
  data BYTEA NOT NULL
);

CREATE TABLE notifications (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE activity (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);