// Shared parser for the backend's error response shape (PR #346,
// e-invoice-middleware @lib/errors). Newer routes return
// { success: false, error, message, code, statusCode, hints, details, location };
// ~150 older routes still only return { success: false, error } with no code
// or hints — this falls back to `error` for those so one parser covers both.

export interface ParsedApiError {
  status: number;
  code: string;
  message: string;
  hints: string[];
  details?: unknown;
}

interface RawApiErrorBody {
  success?: false;
  error?: string;
  message?: string;
  code?: string;
  statusCode?: number;
  hints?: unknown;
  details?: unknown;
  location?: { method?: string; route?: string; path?: string };
}

/**
 * Reads an Eden Treaty error response body into a normalized shape.
 *
 * @param body - The parsed JSON error body (`response.error?.value`).
 * @param status - The HTTP status (`response.error?.status` / `response.status`).
 */
export function readApiError(body: RawApiErrorBody | null | undefined, status?: number): ParsedApiError {
  const json = body || {};
  return {
    status: status ?? json.statusCode ?? 500,
    code: json.code ?? "UNKNOWN",
    message: json.message ?? json.error ?? "Something went wrong",
    hints: Array.isArray(json.hints) ? (json.hints as string[]) : [],
    details: json.details,
  };
}

/** Pulls the parsed error straight out of an Eden Treaty response object. */
export function readApiErrorFromResponse(response: {
  error?: { status?: number; value?: RawApiErrorBody } | null;
  status?: number;
}): ParsedApiError {
  const statusCode = response.error?.status ?? response.status;
  return readApiError(response.error?.value, statusCode);
}
