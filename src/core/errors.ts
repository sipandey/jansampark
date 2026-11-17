import { HttpError } from "@/lib/errors";

/** Approval or edit targeted a revision that is no longer the post's current one (docs/04: 409). */
export class StaleRevisionError extends HttpError {
  constructor(message = "This post changed; reload and try again") {
    super(409, "stale_revision", message);
  }
}
export class ForbiddenError extends HttpError {
  constructor() {
    super(403, "forbidden", "No access");
  }
}
export class ConflictError extends HttpError {
  constructor(code: string, message: string) {
    super(409, code, message);
  }
}
