import type { WorkbookCell, WorkbookSheet } from '../../../modules/workbooks/domain/index.js';
import type { SqliteConnection, SqliteDatabase } from '../../platform/index.js';

interface WorkbookCardPreview {
  readonly sheetName: string;
  readonly columns: string[];
  readonly rows: { readonly values: string[] }[];
}

interface PreviewTarget {
  readonly workbookId: string;
  readonly headRevision?: bigint | undefined;
}

const columnLimit = 4;
const rowLimit = 3;
const textLimit = 32;

function previewText(value: WorkbookCell | undefined): string {
  const scalar = value === null || typeof value !== 'object' ? value : value.value;
  const text = String(scalar ?? '')
    .replace(/\s+/gu, ' ')
    .trim();
  const characters = Array.from(text);
  return characters.length > textLimit ? characters.slice(0, textLimit).join('') + '…' : text;
}

function encodedPreview(sheet: WorkbookSheet | undefined): string {
  if (!sheet) {
    return JSON.stringify({ sheetName: '', columns: [], rows: [] });
  }

  const columns = sheet.columns.slice(0, columnLimit).map(({ name }) => previewText(name));
  const rows = sheet.rows.slice(0, rowLimit).map(({ values }) => ({
    values: columns.map((_, index) => previewText(values[index])),
  }));

  return JSON.stringify({ sheetName: previewText(sheet.name), columns, rows });
}

export function saveWorkbookCardPreview(
  db: SqliteConnection,
  workbookId: string,
  revision: bigint,
  sheet: WorkbookSheet | undefined,
) {
  db.prepare(
    `INSERT INTO workbook_card_previews (workbook_id, revision, preview) VALUES (?, ?, ?)
     ON CONFLICT(workbook_id) DO UPDATE SET revision=excluded.revision, preview=excluded.preview`,
  ).run(workbookId, revision, encodedPreview(sheet));
}

function legacyScalar(path: string) {
  return `CASE json_type(legacy, '${path}')
    WHEN 'true' THEN 'true' WHEN 'false' THEN 'false'
    ELSE json_extract(legacy, '${path}') END`;
}

function extractText(path: string) {
  return `substr(CASE json_type(legacy, '${path}')
    WHEN 'object' THEN ${legacyScalar(path + '.value')}
    ELSE ${legacyScalar(path)} END, 1, ${textLimit + 1})`;
}

const legacyColumns = Array.from({ length: columnLimit }, (_, i) =>
  extractText(`$[0].columns[${i}].name`),
);
const legacyRows = Array.from({ length: rowLimit }, (_, r) => {
  const values = Array.from({ length: columnLimit }, (_, c) =>
    extractText(`$[0].rows[${r}].values[${c}]`),
  );

  return 'json_array(' + values.join(',') + ')';
});

const previewSql = `WITH selected AS MATERIALIZED (
  SELECT head.workbook_id, saved.preview, CASE WHEN json_valid(rev.content) THEN jsonb(rev.content) END AS legacy
  FROM json_each(?) AS targets
  JOIN workbooks AS head ON head.workbook_id=targets.key
    AND CAST(head.head_revision AS TEXT)=targets.value
  LEFT JOIN workbook_card_previews AS saved ON saved.workbook_id=head.workbook_id
    AND saved.revision=head.head_revision
  LEFT JOIN workbook_revisions AS rev ON rev.workbook_id=head.workbook_id
    AND rev.revision=head.head_revision AND saved.preview IS NULL
  WHERE head.owner_actor_id=? AND head.trashed_at_millis IS NULL
)
SELECT workbook_id, preview, CASE WHEN legacy IS NOT NULL THEN json_object(
  'sheetName', ${extractText('$[0].name')},
  'columns', json_array(${legacyColumns.join(',')}),
  'rowCount', json_array_length(legacy, '$[0].rows'),
  'rows', json_array(${legacyRows.join(',')})
) END AS fallback FROM selected`;

interface LegacyPreview {
  readonly sheetName: string;
  readonly columns: readonly (string | null)[];
  readonly rowCount: number;
  readonly rows: readonly (readonly (string | null)[])[];
}

function legacyPreview(json: string): WorkbookCardPreview {
  const { sheetName, columns, rowCount, rows } = JSON.parse(json) as LegacyPreview;
  const width = columns.findLastIndex((label) => label !== null) + 1;
  return {
    sheetName: previewText(sheetName),
    columns: columns.slice(0, width).map(previewText),
    rows: rows.slice(0, rowCount).map((values) => ({
      values: values.slice(0, width).map(previewText),
    })),
  };
}

function decodePreview(preview: unknown, fallback: unknown) {
  if (typeof preview === 'string') {
    return JSON.parse(preview) as WorkbookCardPreview;
  }
  if (typeof fallback === 'string') {
    return legacyPreview(fallback);
  }
}

export function createWorkbookCardPreviewReader(database: SqliteDatabase) {
  return (actorId: string, targets: readonly PreviewTarget[]) => {
    const previews = new Map<string, WorkbookCardPreview>();
    if (!targets.length) {
      return previews;
    }

    const revisions = Object.fromEntries(
      targets.map(({ workbookId, headRevision }) => [workbookId, headRevision?.toString()]),
    );

    for (const row of database.read((db) =>
      db.prepare(previewSql).all(JSON.stringify(revisions), actorId),
    )) {
      const preview = decodePreview(row.preview, row.fallback);
      if (typeof row.workbook_id === 'string' && preview?.sheetName) {
        previews.set(row.workbook_id, preview);
      }
    }

    return previews;
  };
}
