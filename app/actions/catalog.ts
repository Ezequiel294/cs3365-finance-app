"use server";

import type { Catalog, Category, Tag } from "@shared/types";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/lib/action-result";
import { loaded } from "@/app/lib/load";
import { api } from "@/app/lib/server-api";

/** The categories and tags every picker offers (class diagram 2a CatalogActions). */
export async function listCatalog(): Promise<Catalog> {
  const { client, token } = await api();
  return loaded(await client.get<Catalog>("/api/catalog", token));
}

async function create<T>(path: string, name: string): Promise<ActionResult<T>> {
  const { client, token } = await api();
  const r = await client.post<T>(path, { name }, token);
  if (r.ok) {
    // Every picker in the product reads the catalog (FR-004).
    revalidatePath("/", "layout");
    return { ok: true, data: r.data };
  }
  return { ok: false, code: r.code, message: r.message, fields: r.fields };
}

export async function createCategory(name: string): Promise<ActionResult<Category>> {
  return create<Category>("/api/categories", name);
}

export async function createTag(name: string): Promise<ActionResult<Tag>> {
  return create<Tag>("/api/tags", name);
}
