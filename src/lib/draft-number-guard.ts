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
