/**
 * Smoke: knowledge_point match/create leaf contract (ensureKnowledgeLeaves).
 * New chips must be inserted so practice/admin KP dropdowns can list them.
 * 用法：node scripts/run-electron-node.cjs scripts/check-knowledge-leaves.cjs
 */
const Database = require('better-sqlite3')

const failures = []

function check(name, condition, detail = '') {
  if (!condition) failures.push(`${name}${detail ? `：${detail}` : ''}`)
  console.log(`${condition ? 'ok  ' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`)
}

/** Mirrors electron/db/repositories/content.repo.ts ensureKnowledgeLeaves */
function ensureKnowledgeLeaves(db, subjectId, grade, names) {
  const normalized = [
    ...new Set(
      names
        .map((name) => String(name).trim())
        .filter((name) => name.length > 0)
        .slice(0, 20)
    )
  ]
  if (normalized.length === 0) return { ids: [], names: [] }

  const find = db.prepare(
    'SELECT id FROM knowledge_point WHERE subject_id = ? AND grade = ? AND name = ? AND parent_id IS NULL LIMIT 1'
  )
  const findAny = db.prepare(
    'SELECT id FROM knowledge_point WHERE subject_id = ? AND grade = ? AND name = ? LIMIT 1'
  )
  const insert = db.prepare(
    'INSERT INTO knowledge_point(subject_id, grade, parent_id, name, sort) VALUES (?, ?, NULL, ?, ?)'
  )
  const maxSort = db
    .prepare(
      'SELECT COALESCE(MAX(sort), 0) AS m FROM knowledge_point WHERE subject_id = ? AND grade = ?'
    )
    .get(subjectId, grade)

  let nextSort = (maxSort?.m ?? 0) + 1
  const ids = []
  for (const name of normalized) {
    const existing =
      find.get(subjectId, grade, name) || findAny.get(subjectId, grade, name)
    if (existing) {
      ids.push(existing.id)
      continue
    }
    const result = insert.run(subjectId, grade, name, nextSort++)
    ids.push(Number(result.lastInsertRowid))
  }
  return { ids, names: normalized }
}

function listForDropdown(db, subjectId, grade) {
  return db
    .prepare(
      'SELECT id, name FROM knowledge_point WHERE subject_id = ? AND grade = ? ORDER BY sort ASC, id ASC'
    )
    .all(subjectId, grade)
}

const db = new Database(':memory:')
db.exec(`
  CREATE TABLE knowledge_point (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_id INTEGER NOT NULL,
    grade INTEGER NOT NULL,
    parent_id INTEGER,
    name TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0
  );
`)

// Seed one catalog leaf (grade-scoped), like build-bank.
db.prepare(
  'INSERT INTO knowledge_point(subject_id, grade, parent_id, name, sort) VALUES (1, 3, NULL, ?, 1)'
).run('数与运算')

const before = listForDropdown(db, 1, 3)
check('seed appears in dropdown', before.some((row) => row.name === '数与运算'))

// Simulate AI chips: one existing + one novel (the bug case).
const resolved = ensureKnowledgeLeaves(db, 1, 3, ['数与运算', '分数加减法', ' 分数加减法 '])
check('returns two distinct ids', resolved.ids.length === 2, String(resolved.ids))
check('dedupes chip names', resolved.names.length === 2, resolved.names.join(','))

const after = listForDropdown(db, 1, 3)
check(
  'new leaf appears in same subject/grade dropdown',
  after.some((row) => row.name === '分数加减法'),
  after.map((row) => row.name).join(',')
)
check(
  'other grade dropdown stays empty for new leaf',
  listForDropdown(db, 1, 4).length === 0
)

// Idempotent re-ensure
const again = ensureKnowledgeLeaves(db, 1, 3, ['分数加减法'])
check('re-ensure reuses id', again.ids[0] === resolved.ids[1], `${again.ids[0]} vs ${resolved.ids[1]}`)
check(
  'no duplicate rows',
  db.prepare("SELECT COUNT(*) AS n FROM knowledge_point WHERE name = '分数加减法'").get().n === 1
)

db.close()

if (failures.length > 0) {
  console.error(`\n[check-knowledge-leaves] 未通过 ${failures.length} 项：\n- ${failures.join('\n- ')}`)
  process.exit(1)
}
console.log('\n[check-knowledge-leaves] 全部通过')
