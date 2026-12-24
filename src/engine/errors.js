import { AppError } from '../lib/messages.js';

const isOutOfMemory = (error) =>
  /out of memory|\boom\b|allocation|array buffer|invalid (typed )?array length/i.test(error?.message ?? '');

/**
 * Every failure leaves the engine as an AppError with a code from src/lib/messages.js.
 * `detail` is only filled in when the error does not already carry one.
 */
export function toAppError(error, detail = null) {
  if (error instanceof AppError) return new AppError(error.code, error.detail ?? detail);
  if (isOutOfMemory(error)) return new AppError('TOO_BIG', detail);
  console.error(error);
  return new AppError('UNKNOWN', detail);
}

export { AppError, isOutOfMemory };
