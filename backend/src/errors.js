export class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
export const forbidden = () => new HttpError(403, 'FORBIDDEN', 'You do not have permission to perform this action.');
export const unauthenticated = () => new HttpError(401, 'UNAUTHENTICATED', 'Authentication is required.');
export const notFound = (message = 'Resource not found.') => new HttpError(404, 'NOT_FOUND', message);
export const validation = (message = 'Request validation failed.') => new HttpError(422, 'VALIDATION', message);
