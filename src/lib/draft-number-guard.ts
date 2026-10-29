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

export const CURRENT_NUMBER_MESSAGE =
  'This number is Current. Issue the next revision. Correcting the number is only for a draft that was never issued.';
export const REGISTER_CHECK_MESSAGE = 'Could not check the register. The number was not changed.';

/** The book's number is Current on the register, so it must be revised, not renamed. */
export class CurrentNumberError extends Error {
  constructor(readonly documentNumber: string) {
    super(CURRENT_NUMBER_MESSAGE);
    this.name = 'CurrentNumberError';
  }
}

/** The register could not be read, so a Current number can't be ruled out. */
export class RegisterCheckError extends Error {
  constructor(readonly cause?: unknown) {
    super(REGISTER_CHECK_MESSAGE);
    this.name = 'RegisterCheckError';
  }
}

/** No saved book under the number (exact or loosely spelled). */
export class NoSavedBookError extends Error {
  constructor(readonly documentNumber: string, action = 'rename') {
    super(`No saved book for ${documentNumber}. Save Draft once, then ${action}.`);
    this.name = 'NoSavedBookError';
  }
}

export const REVISION_FROM_AMBIGUOUS_CODE = 'REGISTER_FROM_AMBIGUOUS';
export const REVISION_FROM_MISSING_CODE = 'REGISTER_FROM_MISSING';

/** The register row to supersede could not be pinned down, so nothing was written. */
export class RegisterRevisionError extends Error {
  constructor(
    readonly code: typeof REVISION_FROM_AMBIGUOUS_CODE | typeof REVISION_FROM_MISSING_CODE,
    message: string
  ) {
    super(message);
    this.name = 'RegisterRevisionError';
  }
}

export const SUPERSEDED_CODE = 'SUPERSEDED';

export function supersededMessage(currentRevision: string): string {
  return currentRevision
    ? `This revision is superseded by REV ${currentRevision}. Open REV ${currentRevision} to edit.`
    : 'This revision is superseded. Open the current revision to edit.';
}

export const NOT_REGISTERED_CODE = 'NOT_REGISTERED';

export function notRegisteredMessage(documentNumber: string): string {
  return `${documentNumber} is not in the register, so this book was not stored. Use Register & Open in the Document Number Generator to register the number and open its book.`;
}

/** A new numbered book whose number has no register row: Register & Open creates the row first. */
export class UnregisteredBookError extends Error {
  readonly code = NOT_REGISTERED_CODE;
  constructor(readonly documentNumber: string) {
    super(notRegisteredMessage(documentNumber));
    this.name = 'UnregisteredBookError';
  }
}

/** The book's register row is Superseded, so saving it would edit an old revision. */
export class SupersededBookError extends Error {
  readonly code = SUPERSEDED_CODE;
  constructor(
    readonly currentRevision: string,
    readonly currentDocumentNumber: string = ''
  ) {
    super(supersededMessage(currentRevision));
    this.name = 'SupersededBookError';
  }
}
