/** An error whose message is safe and useful to show to the user. */
export class AppError extends Error {
  constructor(readonly status: number, message: string, readonly code = "ERROR", readonly details?: unknown) {
    super(message);
  }
}
export const badRequest = (m: string, details?: unknown) => new AppError(400, m, "INVALID", details);
export const notFound = (what: string) => new AppError(404, `${what} was not found.`, "NOT_FOUND");
export const conflict = (m: string, code = "CONFLICT") => new AppError(409, m, code);
