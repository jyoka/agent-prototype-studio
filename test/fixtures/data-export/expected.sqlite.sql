-- 表を作る文(SQLite)。Studio がデータ設計の形 2 から決まった手順で作った。AI は使っていない
-- 案: 架空の料理教室
-- 最初の 1 本だけ。後の変更(ALTER、データの移し)は開発の道具で書く。Studio は、この文を node:sqlite のメモリの DB に流し、試作品の架空のデータを入れて制約を確かめる
-- 必ず入るかを決めていない項目(4)は、NULL を許す形で書いた
-- 外のシステムの表(1)は作らない: members

-- learners: 受講する人
-- learners.members_id: 会員の台帳の番号。外のシステムの表「会員の台帳」(members)を指す。外部キーにしていない
CREATE TABLE learners (
  id INTEGER PRIMARY KEY,
  members_id INTEGER,
  nickname TEXT NOT NULL CONSTRAINT nickname_length CHECK (length(nickname) <= 40),
  ticket_code TEXT NOT NULL UNIQUE CONSTRAINT ticket_code_length CHECK (length(ticket_code) <= 12)
) STRICT;

-- enrollments: 申し込み。受講の申し込み
CREATE TABLE enrollments (
  id INTEGER PRIMARY KEY,
  learners_id INTEGER NOT NULL REFERENCES learners (id),
  status TEXT NOT NULL CONSTRAINT status_choices CHECK (status IN ('受付', '取り消し', '先生''s 確認')),
  applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  memo TEXT
) STRICT;
CREATE INDEX enrollments_applied_at_idx ON enrollments (applied_at);

-- courses: 講座
CREATE TABLE courses (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  held_on TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 0,
  fee REAL,
  belongings TEXT,
  UNIQUE (title, held_on)
) STRICT;

-- table_5: 講座と受講する人。「講座」と「受講する人」の、いくつもといくつものつながりを持つ間の表です。Studio が足しました。
CREATE TABLE table_5 (
  id INTEGER PRIMARY KEY,
  courses_id INTEGER NOT NULL REFERENCES courses (id),
  learners_id INTEGER NOT NULL REFERENCES learners (id),
  UNIQUE (courses_id, learners_id)
) STRICT;
