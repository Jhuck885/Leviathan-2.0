/**
 * An error whose message is written for the person using the app and may be shown as is.
 * Any other error reaching a route answers with that route's fixed message instead.
 */
export class PublicError extends Error {
  constructor(
    message: string,
    readonly status = 500
  ) {
    super(message);
    this.name = 'PublicError';
  }
}

export const INVALID_JSON_MESSAGE = 'The request body is not valid JSON.';

/** The request body could not be read as JSON: a 400, never a 500. */
export class InvalidJsonError extends PublicError {
  constructor() {
    super(INVALID_JSON_MESSAGE, 400);
    this.name = 'InvalidJsonError';
  }
}
