
-- ==========================================
-- SKILLSPHERE: CAREER GOAL & SKILL GAP
-- Aman dijalankan ulang (tidak menghapus data lama)
-- ==========================================

CREATE TABLE IF NOT EXISTS career_roles (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(60) UNIQUE NOT NULL,
  title VARCHAR(120) NOT NULL,
  category VARCHAR(60) NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS career_role_skills (
  id SERIAL PRIMARY KEY,
  career_role_id INT NOT NULL
    REFERENCES career_roles(id) ON DELETE CASCADE,
  skill_name VARCHAR(100) NOT NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'Teknis',
  required_level INT NOT NULL CHECK (required_level BETWEEN 1 AND 5),
  UNIQUE (career_role_id, skill_name)
);

CREATE TABLE IF NOT EXISTS user_career_goals (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL
    REFERENCES users(id) ON DELETE CASCADE,
  career_role_id INT NOT NULL
    REFERENCES career_roles(id) ON DELETE CASCADE,
  status VARCHAR(12) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'completed')),
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, career_role_id)
);

-- ------------------------------------------
-- Profesi awal
-- ------------------------------------------

INSERT INTO career_roles (slug, title, category, description)
VALUES
('frontend-developer', 'Frontend Developer', 'Teknologi',
 'Membangun tampilan dan pengalaman pengguna pada aplikasi web.'),
('backend-developer', 'Backend Developer', 'Teknologi',
 'Membangun server, API, database, dan logika aplikasi.'),
('ui-ux-designer', 'UI/UX Designer', 'Desain',
 'Merancang pengalaman pengguna dan antarmuka digital.'),
('data-analyst', 'Data Analyst', 'Data',
 'Mengolah, menganalisis, dan menyajikan data untuk pengambilan keputusan.'),
('digital-marketer', 'Digital Marketer', 'Bisnis',
 'Mengembangkan strategi pemasaran melalui kanal digital.')
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  description = EXCLUDED.description;

-- ------------------------------------------
-- Kompetensi yang dibutuhkan setiap profesi
-- ------------------------------------------

-- Frontend Developer
INSERT INTO career_role_skills
(career_role_id, skill_name, category, required_level)
SELECT id, v.skill_name, v.category, v.required_level
FROM career_roles r
CROSS JOIN (VALUES
  ('HTML', 'Teknis', 4),
  ('CSS', 'Teknis', 4),
  ('JavaScript', 'Teknis', 4),
  ('React', 'Teknis', 3),
  ('Git', 'Tools', 3),
  ('REST API', 'Teknis', 3)
) AS v(skill_name, category, required_level)
WHERE r.slug = 'frontend-developer'
ON CONFLICT (career_role_id, skill_name) DO UPDATE SET
  category = EXCLUDED.category,
  required_level = EXCLUDED.required_level;

-- Backend Developer
INSERT INTO career_role_skills
(career_role_id, skill_name, category, required_level)
SELECT id, v.skill_name, v.category, v.required_level
FROM career_roles r
CROSS JOIN (VALUES
  ('JavaScript', 'Teknis', 3),
  ('Node.js', 'Teknis', 4),
  ('REST API', 'Teknis', 4),
  ('PostgreSQL', 'Teknis', 4),
  ('Git', 'Tools', 3),
  ('Authentication', 'Teknis', 3)
) AS v(skill_name, category, required_level)
WHERE r.slug = 'backend-developer'
ON CONFLICT (career_role_id, skill_name) DO UPDATE SET
  category = EXCLUDED.category,
  required_level = EXCLUDED.required_level;

-- UI/UX Designer
INSERT INTO career_role_skills
(career_role_id, skill_name, category, required_level)
SELECT id, v.skill_name, v.category, v.required_level
FROM career_roles r
CROSS JOIN (VALUES
  ('User Research', 'Desain', 4),
  ('Wireframing', 'Desain', 4),
  ('Prototyping', 'Desain', 4),
  ('UI Design', 'Desain', 4),
  ('Figma', 'Tools', 4),
  ('Design Thinking', 'Soft skill', 3)
) AS v(skill_name, category, required_level)
WHERE r.slug = 'ui-ux-designer'
ON CONFLICT (career_role_id, skill_name) DO UPDATE SET
  category = EXCLUDED.category,
  required_level = EXCLUDED.required_level;

-- Data Analyst
INSERT INTO career_role_skills
(career_role_id, skill_name, category, required_level)
SELECT id, v.skill_name, v.category, v.required_level
FROM career_roles r
CROSS JOIN (VALUES
  ('Microsoft Excel', 'Tools', 4),
  ('SQL', 'Teknis', 4),
  ('Python', 'Teknis', 3),
  ('Data Visualization', 'Teknis', 4),
  ('Statistics', 'Teknis', 3),
  ('Critical Thinking', 'Soft skill', 4)
) AS v(skill_name, category, required_level)
WHERE r.slug = 'data-analyst'
ON CONFLICT (career_role_id, skill_name) DO UPDATE SET
  category = EXCLUDED.category,
  required_level = EXCLUDED.required_level;

-- Digital Marketer
INSERT INTO career_role_skills
(career_role_id, skill_name, category, required_level)
SELECT id, v.skill_name, v.category, v.required_level
FROM career_roles r
CROSS JOIN (VALUES
  ('SEO', 'Teknis', 4),
  ('Content Marketing', 'Teknis', 4),
  ('Social Media Marketing', 'Teknis', 4),
  ('Analytics', 'Teknis', 3),
  ('Copywriting', 'Soft skill', 4),
  ('Communication', 'Soft skill', 4)
) AS v(skill_name, category, required_level)
WHERE r.slug = 'digital-marketer'
ON CONFLICT (career_role_id, skill_name) DO UPDATE SET
  category = EXCLUDED.category,
  required_level = EXCLUDED.required_level;
