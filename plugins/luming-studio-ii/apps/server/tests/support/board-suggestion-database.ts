import { openSqliteDatabase } from '../../src/infrastructure/platform/index.js';

export function readSuggestionOperationEncoding(
  path: string,
  boardId: string,
  proposalId: string,
  optionId: string,
) {
  const database = openSqliteDatabase(path);
  try {
    return database.read((connection) =>
      connection
        .prepare(`
          SELECT edit_kind, edit_bytes, json_extract(plan_json, '$.additionalEdits') AS additional_edits
          FROM board_suggestion_options
          JOIN board_suggestion_option_plans USING (board_id, proposal_id, option_id)
          WHERE board_id = ? AND proposal_id = ? AND option_id = ?
        `)
        .get(boardId, proposalId, optionId),
    );
  } finally {
    database.close();
  }
}

export function interruptSuggestionAcceptance(path: string): void {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      connection.exec(`
        CREATE TRIGGER reject_test_suggestion_update BEFORE UPDATE ON board_suggestions
        BEGIN
          SELECT RAISE(ABORT, 'Injected suggestion decision failure');
        END
      `);
    });
  } finally {
    database.close();
  }
}
