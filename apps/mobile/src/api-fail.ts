export class ApiFail extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly retryAfter = 0, readonly details?: unknown) {
    super(message);
  }
}
