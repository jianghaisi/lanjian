import assert from 'node:assert/strict'
import type { DatabaseSync } from 'node:sqlite'
/** Test-only construction of pre-v45 snapshots. Refuses populated review data. */
export function removeEmptyReviewSchema(db: DatabaseSync) {
  const settlementTables=['event_settlement_receipts','event_settlement_decisions','event_settlement_drafts']
  for(const table of settlementTables){
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE name=? AND type='table'").get(table))continue
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM '+table).get()!.n,0)
    db.exec('DROP TABLE '+table)
  }
  const tables = ['document_review_application_sources', 'document_review_decisions', 'document_review_blocks', 'document_review_sessions', 'document_review_applications', 'document_review_drafts', 'document_review_recoveries', 'document_annotations']
  for (const table of tables) assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n, 0)
  const guard = String(db.prepare("SELECT sql FROM sqlite_schema WHERE name='body_versions_ai_task_reference_guard'").get()!.sql).replace('WHEN NEW.review_application_id IS NULL\n', '')
  db.exec('DROP TRIGGER body_versions_ai_task_reference_guard')
  const additions = db.prepare("SELECT type,name FROM sqlite_schema WHERE type IN ('trigger','index') AND (name LIKE '%review%' OR name LIKE 'document_annotations%') AND name NOT LIKE 'sqlite_%'").all()
  for (const row of additions) db.exec(`DROP ${String(row.type).toUpperCase()} "${String(row.name)}"`)
  db.exec('ALTER TABLE body_versions DROP COLUMN review_application_id; ALTER TABLE outline_versions DROP COLUMN review_application_id')
  for (const table of tables) db.exec(`DROP TABLE ${table}`)
  db.exec(guard)
  removeEmptyIdeaEvidenceSchema(db)
}

/**
 * Test-only construction of pre-v49 snapshots: schema 49/51/53 新增的灵感目标列、
 * 灵感证据与总纲自动保存结构一并撤掉（50/52/54 只做可重放的重建或数据清理）。
 */
export function removeEmptyIdeaEvidenceSchema(db: DatabaseSync) {
  const has = (type: string, name: string) =>
    Boolean(db.prepare('SELECT 1 FROM sqlite_schema WHERE name=? AND type=?').get(name, type))
  const columns = (table: string) => db.prepare(`PRAGMA table_info('${table}')`).all().map(row => String(row.name))
  for (const name of ['outline_autosave_text_reference_guard', 'outline_autosave_text_guard_insert', 'outline_autosave_text_guard_update',
    'outline_autosave_terminal_guard', 'outline_autosave_version_scope_guard']) {
    if (has('trigger', name)) db.exec(`DROP TRIGGER ${name}`)
  }
  for (const table of ['outline_autosave_operations', 'outline_autosave_checkpoints']) {
    if (!has('table', table)) continue
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n, 0)
    db.exec(`DROP TABLE ${table}`)
  }
  if (columns('canonical_event_evidence_refs').includes('idea_id')) {
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM canonical_event_evidence_refs WHERE idea_id IS NOT NULL').get()!.n, 0)
    db.exec(`DROP TRIGGER canonical_event_evidence_scope_guard;
      CREATE TABLE canonical_event_evidence_refs_v47 (
        event_id TEXT NOT NULL REFERENCES canonical_events(id) ON DELETE CASCADE,
        ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
        source_id TEXT NOT NULL REFERENCES material_sources(id) ON DELETE RESTRICT,
        excerpt TEXT NOT NULL,
        PRIMARY KEY(event_id, ordinal)
      );
      INSERT INTO canonical_event_evidence_refs_v47 (event_id, ordinal, source_id, excerpt)
        SELECT event_id, ordinal, source_id, excerpt FROM canonical_event_evidence_refs WHERE source_id IS NOT NULL;
      DROP TABLE canonical_event_evidence_refs;
      ALTER TABLE canonical_event_evidence_refs_v47 RENAME TO canonical_event_evidence_refs;
      CREATE TRIGGER canonical_event_evidence_scope_guard BEFORE INSERT ON canonical_event_evidence_refs
      BEGIN
        SELECT CASE WHEN NOT EXISTS (
          SELECT 1 FROM canonical_events events
          JOIN material_sources sources ON sources.id = NEW.source_id AND sources.project_id = events.project_id
          WHERE events.id = NEW.event_id
        ) THEN RAISE(ABORT, 'cross-project event evidence') END;
      END;`)
  }
  if (columns('ideas').includes('target_type')) {
    if (has('index', 'idx_ideas_project_target')) db.exec('DROP INDEX idx_ideas_project_target')
    db.exec('ALTER TABLE ideas DROP COLUMN target_type')
  }
}
