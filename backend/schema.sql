-- Class Quiz System — MySQL 8 schema
-- All times are stored in UTC.
-- WARNING: this script drops and recreates every table. `python seed.py` runs it for you.

SET FOREIGN_KEY_CHECKS = 0;
DROP VIEW IF EXISTS v_results, v_students;
DROP TABLE IF EXISTS notification_reads, notices, templates, grade_log, attempt_questions, attempts,
  exam_questions, exams, question_courses, questions, enrollments, courses, users;
SET FOREIGN_KEY_CHECKS = 1;

-- Students and doctors
CREATE TABLE users (
  id            VARCHAR(16)  PRIMARY KEY,
  role          ENUM('student','doctor') NOT NULL,
  name          VARCHAR(120) NOT NULL,
  email         VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  code          VARCHAR(30)  NOT NULL DEFAULT ''
) ENGINE=InnoDB;

CREATE TABLE courses (
  id        VARCHAR(16) PRIMARY KEY,
  code      VARCHAR(20) NOT NULL,
  title_en  VARCHAR(150) NOT NULL,
  title_ar  VARCHAR(150) NOT NULL,
  icon      VARCHAR(40) NOT NULL,
  color1    CHAR(7) NOT NULL,
  color2    CHAR(7) NOT NULL,
  doctor_id VARCHAR(16) NOT NULL,
  sections  JSON NOT NULL,               -- lecture files / assignments, display only
  FOREIGN KEY (doctor_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE enrollments (
  course_id  VARCHAR(16) NOT NULL,
  student_id VARCHAR(16) NOT NULL,
  PRIMARY KEY (course_id, student_id),
  FOREIGN KEY (course_id)  REFERENCES courses(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES users(id)   ON DELETE CASCADE
) ENGINE=InnoDB;

-- Question bank
CREATE TABLE questions (
  id             VARCHAR(16) PRIMARY KEY,
  course_id      VARCHAR(16) NOT NULL,        -- primary course
  type           ENUM('single','multi','tf','short') NOT NULL,
  text           TEXT NOT NULL,
  code           JSON NULL,                   -- {"lang": "...", "src": "..."}
  options        JSON NOT NULL,
  answer         JSON NULL,                   -- index | [indexes] | true/false | null
  accepted       JSON NOT NULL,               -- accepted texts for short answers
  points         DECIMAL(6,2) NOT NULL DEFAULT 2,
  partial_credit BOOLEAN NOT NULL DEFAULT FALSE,
  max_selections INT NOT NULL DEFAULT 0,
  chapter        VARCHAR(150) NOT NULL DEFAULT '',
  difficulty     VARCHAR(10) NOT NULL DEFAULT 'medium',
  tags           JSON NOT NULL,
  archived       BOOLEAN NOT NULL DEFAULT FALSE,
  review         JSON NULL,
  created_from   VARCHAR(16) NULL,
  FOREIGN KEY (course_id) REFERENCES courses(id)
) ENGINE=InnoDB;

-- A question can be shared by several courses
CREATE TABLE question_courses (
  question_id VARCHAR(16) NOT NULL,
  course_id   VARCHAR(16) NOT NULL,
  PRIMARY KEY (question_id, course_id),
  FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
  FOREIGN KEY (course_id)   REFERENCES courses(id)   ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE exams (
  id                VARCHAR(16) PRIMARY KEY,
  course_id         VARCHAR(16) NOT NULL,
  type              VARCHAR(20) NOT NULL DEFAULT 'quiz',
  title             VARCHAR(200) NOT NULL,
  status            ENUM('draft','published','closed','cancelled') NOT NULL DEFAULT 'draft',
  opens             DATETIME(3) NOT NULL,
  closes            DATETIME(3) NOT NULL,
  duration          INT NOT NULL,                     -- minutes
  max_attempts      INT NOT NULL DEFAULT 1,
  pass_mark         DECIMAL(5,2) NOT NULL DEFAULT 50,
  password          VARCHAR(100) NOT NULL DEFAULT '', -- shared exam code, visible to the doctor
  shuffle_questions BOOLEAN NOT NULL DEFAULT FALSE,
  shuffle_options   BOOLEAN NOT NULL DEFAULT FALSE,
  allow_back        BOOLEAN NOT NULL DEFAULT TRUE,
  calculator        BOOLEAN NOT NULL DEFAULT FALSE,
  grade_release     ENUM('immediately','after_close','manual') NOT NULL DEFAULT 'immediately',
  grades_released   BOOLEAN NOT NULL DEFAULT FALSE,
  answer_review     ENUM('immediately','after_close','never') NOT NULL DEFAULT 'immediately',
  random_count      INT NOT NULL DEFAULT 0,
  random_points     DECIMAL(6,2) NOT NULL DEFAULT 1,
  note              TEXT NULL,
  extra             JSON NOT NULL,                    -- allowlist, year, blueprint, collaborators, edits
  FOREIGN KEY (course_id) REFERENCES courses(id)
) ENGINE=InnoDB;

CREATE TABLE exam_questions (
  exam_id     VARCHAR(16) NOT NULL,
  question_id VARCHAR(16) NOT NULL,
  position    INT NOT NULL,
  points      DECIMAL(6,2) NOT NULL,
  PRIMARY KEY (exam_id, question_id),
  FOREIGN KEY (exam_id)     REFERENCES exams(id) ON DELETE CASCADE,
  FOREIGN KEY (question_id) REFERENCES questions(id)
) ENGINE=InnoDB;

-- Results: one row per attempt ...
CREATE TABLE attempts (
  id          VARCHAR(16) PRIMARY KEY,
  exam_id     VARCHAR(16) NOT NULL,
  user_id     VARCHAR(16) NOT NULL,
  status      ENUM('in_progress','finished') NOT NULL DEFAULT 'in_progress',
  started_at  DATETIME(3) NOT NULL,
  finished_at DATETIME(3) NULL,
  reopened_at DATETIME(3) NULL,
  extra_ms    BIGINT NOT NULL DEFAULT 0,
  score       DECIMAL(8,2) NOT NULL DEFAULT 0,
  max_score   DECIMAL(8,2) NOT NULL DEFAULT 0,
  pending     INT NOT NULL DEFAULT 0,       -- short answers waiting for manual grading
  tab_leaves  INT NOT NULL DEFAULT 0,
  cursor_pos  INT NOT NULL DEFAULT 0,
  max_reached INT NOT NULL DEFAULT 0,
  extra       JSON NOT NULL,                -- receipt, reopen history, pool info
  INDEX (exam_id, user_id), INDEX (status),
  FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ... and one row per question inside it (the student's answer and its grade)
CREATE TABLE attempt_questions (
  attempt_id    VARCHAR(16) NOT NULL,
  question_id   VARCHAR(16) NOT NULL,
  position      INT NOT NULL,
  points        DECIMAL(6,2) NOT NULL,
  option_order  JSON NULL,
  answer        JSON NULL,
  flagged       BOOLEAN NOT NULL DEFAULT FALSE,
  manual_points DECIMAL(6,2) NULL,
  earned        DECIMAL(6,2) NULL,
  result        ENUM('correct','partial','wrong','pending','unanswered') NULL,
  PRIMARY KEY (attempt_id, question_id),
  FOREIGN KEY (attempt_id)  REFERENCES attempts(id) ON DELETE CASCADE,
  FOREIGN KEY (question_id) REFERENCES questions(id)
) ENGINE=InnoDB;

CREATE TABLE grade_log (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  attempt_id  VARCHAR(16) NOT NULL,
  question_id VARCHAR(16) NOT NULL,
  old_points  DECIMAL(6,2) NULL,
  new_points  DECIMAL(6,2) NOT NULL,
  changed_by  VARCHAR(120) NOT NULL,
  changed_at  DATETIME(3) NOT NULL,
  FOREIGN KEY (attempt_id) REFERENCES attempts(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE templates (
  id        VARCHAR(16) PRIMARY KEY,
  doctor_id VARCHAR(16) NOT NULL,
  data      JSON NOT NULL,
  FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE notices (
  id      BIGINT AUTO_INCREMENT PRIMARY KEY,
  exam_id VARCHAR(16) NOT NULL,
  kind    ENUM('cancel','republish') NOT NULL,
  at      DATETIME(3) NOT NULL,
  FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE notification_reads (
  user_id VARCHAR(16) NOT NULL,
  notif_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (user_id, notif_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Handy views for reports
CREATE VIEW v_students AS
  SELECT id, code, name, email FROM users WHERE role = 'student';

CREATE VIEW v_results AS
  SELECT a.id AS attempt_id, u.code AS student_code, u.name AS student_name, c.code AS course_code,
         e.title AS exam_title, a.score, a.max_score,
         ROUND(a.score / NULLIF(a.max_score, 0) * 100, 1) AS percentage,
         a.pending, a.finished_at
  FROM attempts a
  JOIN users u   ON u.id = a.user_id
  JOIN exams e   ON e.id = a.exam_id
  JOIN courses c ON c.id = e.course_id
  WHERE a.status = 'finished';
