/**
 * What moves between the regions (docs/ARCHITECTURE-DUAL-REGION.md §4). Every row has exactly one writer.
 *
 * IR → INTL (outbox, written by database triggers): master data, in dependency order.
 * INTL → IR (change feed by `updated_at`): attempts and answers of INTL-home candidates.
 */
export interface SyncEntity {
  table: string;
  /** Column holding the row's uuid in `sync_outbox.entity_id`. */
  idCol: string;
}

/** Parents before children: the snapshot enqueues in this order and the outbox keeps commit order. */
export const MASTER_ENTITIES: SyncEntity[] = [
  { table: 'universities', idCol: 'id' },
  { table: 'users', idCol: 'id' },
  { table: 'tags', idCol: 'id' },
  { table: 'user_tags', idCol: 'user_id' },
  { table: 'subjects', idCol: 'id' },
  { table: 'topics', idCol: 'id' },
  { table: 'source_exams', idCol: 'id' },
  { table: 'media', idCol: 'id' },
  { table: 'questions', idCol: 'id' },
  { table: 'question_versions', idCol: 'id' },
  { table: 'question_tags', idCol: 'question_id' },
  { table: 'exam_templates', idCol: 'id' },
  { table: 'exams', idCol: 'id' },
  { table: 'exam_sections', idCol: 'id' },
  { table: 'exam_questions', idCol: 'id' },
  { table: 'exam_access_rules', idCol: 'id' },
  { table: 'exam_region_overrides', idCol: 'exam_id' },
  { table: 'registration_plans', idCol: 'id' },
];

export const MASTER_TABLES = new Set(MASTER_ENTITIES.map((e) => e.table));

/** Attempt data written in INTL and copied to IR. */
export const ATTEMPT_TABLES = ['attempts', 'attempt_answers'] as const;

/**
 * Columns that never leave IR. National IDs stay on the server that collected them; the INTL
 * server does not even hold the ciphertext.
 */
export const STRIP_COLUMNS: Record<string, string[]> = {
  users: ['national_id_enc', 'national_id_hmac', 'national_id_type'],
};

export const PEER_KEY = 'peer';

/** Entities that make an exam usable on INTL (used for the "synced" indicator). */
export const EXAM_TABLES = [
  'exams',
  'exam_sections',
  'exam_questions',
  'exam_access_rules',
  'exam_region_overrides',
  'question_versions',
  'media',
];
