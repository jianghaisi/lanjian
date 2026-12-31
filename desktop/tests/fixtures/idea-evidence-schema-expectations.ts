/**
 * schema 49/50/51 的期望结构：这几版把「灵感（idea）」接进事件证据体系，
 * 并重排 ideas 表。事件相关的结构测试都从这里取口径，避免两处各写一份。
 */

/** schema 51：证据可以来自资料卡（source_id）或灵感（idea_id），二者只能有一个。 */
export const ideaEvidenceRefsSql = [
  'CREATE TABLE "canonical_event_evidence_refs" (',
  '  event_id TEXT NOT NULL REFERENCES canonical_events(id) ON DELETE CASCADE,',
  '  ordinal INTEGER NOT NULL CHECK(ordinal >= 0),',
  '  source_id TEXT NULL REFERENCES material_sources(id) ON DELETE RESTRICT,',
  '  idea_id TEXT NULL REFERENCES ideas(id) ON DELETE RESTRICT,',
  '  excerpt TEXT NOT NULL,',
  '  PRIMARY KEY(event_id, ordinal),',
  '  CHECK((source_id IS NULL) <> (idea_id IS NULL))',
  ')'
].join('\n')

/** schema 51：证据必须与事件同项目，资料卡与灵感各有自己的归属校验。 */
export const ideaEvidenceGuardSql = [
  'CREATE TRIGGER canonical_event_evidence_scope_guard BEFORE INSERT ON canonical_event_evidence_refs',
  'BEGIN',
  '  SELECT CASE WHEN NOT (',
  '    (NEW.source_id IS NOT NULL AND EXISTS (',
  '      SELECT 1 FROM canonical_events events',
  '      JOIN material_sources sources ON sources.id = NEW.source_id AND sources.project_id = events.project_id',
  '      WHERE events.id = NEW.event_id',
  '    )) OR (NEW.idea_id IS NOT NULL AND EXISTS (',
  '      SELECT 1 FROM canonical_events events',
  '      JOIN ideas ON ideas.id = NEW.idea_id AND ideas.project_id = events.project_id',
  '      WHERE events.id = NEW.event_id',
  '    ))',
  "  ) THEN RAISE(ABORT, 'cross-project event evidence') END;",
  'END'
].join('\n')

/** schema 49/50：ideas 新增 target_type，promoted_to_type 扩到实体类型，两列改独立行。 */
export const ideaTableSql = [
  'CREATE TABLE "ideas" (',
  '  id TEXT PRIMARY KEY,',
  '  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,',
  '  title TEXT NOT NULL,',
  '  content TEXT NOT NULL,',
  "  status TEXT NOT NULL DEFAULT 'candidate' CHECK(status IN ('candidate', 'approved', 'archived')),",
  "  target_type TEXT NULL CHECK(target_type IS NULL OR target_type IN ('character', 'location', 'item', 'organization', 'world_rule', 'event', 'outline')),",
  "  promoted_to_type TEXT NULL CHECK(promoted_to_type IS NULL OR promoted_to_type IN ('character', 'location', 'item', 'organization', 'world_rule', 'summary')),",
  '  promoted_to_id TEXT NULL,',
  '  created_at TEXT NOT NULL,',
  '  updated_at TEXT NOT NULL,',
  '  source_task_run_id TEXT REFERENCES task_runs(id),',
  '  source_option_index INTEGER CHECK (source_option_index BETWEEN 0 AND 2),',
  '  CHECK((promoted_to_type IS NULL) = (promoted_to_id IS NULL))',
  ')'
].join('\n')

/**
 * schema 50 把「晋升到实体」从只允许 world_rule 扩成全部实体类型，
 * 两个晋升范围触发器跟着改（同时并回单行 WHEN）。
 */
export function ideaPromotionScopeSql(name: string, sql: string): string {
  return sql
    .replace(`${name}\nBEFORE`, `${name} BEFORE`)
    .replace(
      "NEW.promoted_to_type = 'world_rule' AND EXISTS (",
      "NEW.promoted_to_type IN ('character', 'location', 'item', 'organization', 'world_rule') AND EXISTS ("
    )
    .replace("AND entity_type = 'world_rule' AND status = 'approved'", "AND entity_type = NEW.promoted_to_type AND status = 'approved'")
}
