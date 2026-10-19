export const BOOK_EXISTS_MESSAGE = 'A book with that number already exists.';
export const BOOK_EXISTS_CODE = 'BOOK_EXISTS';

export class BookExistsError extends Error {
  readonly code = BOOK_EXISTS_CODE;
  constructor(readonly documentNumber: string) {
    super(BOOK_EXISTS_MESSAGE);
    this.name = 'BookExistsError';
  }
}

export function isUniqueViolation(err: unknown): boolean {
  return !!err && typeof err === 'object' && (err as { code?: unknown }).code === 'P2002';
}

export function isBookExists(err: unknown): boolean {
  return err instanceof BookExistsError || isUniqueViolation(err);
}

export const DRIVE_CHECK_MESSAGE = 'Could not check for an existing book; try again';

/** The Drive mirror is configured but could not be read, so a free target can't be confirmed. */
export class DriveCheckError extends Error {
  constructor(readonly cause?: unknown) {
    super(DRIVE_CHECK_MESSAGE);
    this.name = 'DriveCheckError';
  }
}
