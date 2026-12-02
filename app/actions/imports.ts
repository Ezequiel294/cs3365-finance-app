"use server";

import { NewImport } from "@shared/schemas/import";
import type { ImportJob } from "@shared/types";
import type { ActionResult } from "@/app/lib/action-result";
import { api } from "@/app/lib/server-api";

export interface ImportStart {
  importId: string;
  upload: { url: string; fields: Record<string, string> };
}

export async function startImport(input: NewImport): Promise<ActionResult<ImportStart>> {
  const parsed = NewImport.safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[String(issue.path[0])] ??= issue.message;
    return { ok: false, code: "VALIDATION", message: "Check the file.", fields };
  }
  const { client, token } = await api();
  const r = await client.post<ImportStart>("/api/imports", parsed.data, token);
  if (r.ok) return { ok: true, data: r.data };
  return { ok: false, code: r.code, message: r.message, fields: r.fields, data: r.data };
}

export async function getImport(id: string): Promise<ImportJob | null> {
  const { client, token } = await api();
  const r = await client.get<ImportJob>(`/api/imports/${id}`, token);
  return r.ok ? r.data : null;
}

/** Tells the API the browser's upload failed, so the same file can be chosen again at once (T150). */
export async function reportUploadFailed(id: string): Promise<void> {
  const { client, token } = await api();
  await client.post<ImportJob>(`/api/imports/${id}/upload-failed`, {}, token);
}
