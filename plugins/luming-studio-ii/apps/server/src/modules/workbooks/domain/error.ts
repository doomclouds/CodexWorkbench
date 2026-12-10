type WorkbookErrorReason =
  | 'forbidden'
  | 'invalid'
  | 'notFound'
  | 'folderNotFound'
  | 'versionConflict'
  | 'commandConflict'
  | 'invalidLifecycle'
  | 'tooLarge';

export class WorkbookError extends Error {
  constructor(
    readonly reason: WorkbookErrorReason,
    message?: string,
  ) {
    super(message ?? reason);
  }
}
