import type { ApiResult } from "./api-client";

/** An API call a page needed failed; the page's error.tsx renders (Constitution III). */
export class LoadError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "LoadError";
  }
}

/** The data of a page loader's call, or a LoadError instead of an empty result. */
export function loaded<T>(r: ApiResult<T>): T {
  if (r.ok) return r.data;
  throw new LoadError(r.code, r.message);
}
