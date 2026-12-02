import type { Catalog, Category, Tag } from "@shared/types";
import { ulid } from "ulid";
import { ConflictError } from "../errors";
import type { CatalogStore } from "../repositories/reference-repository";

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "es");
const fold = (name: string) => name.trim().toLocaleLowerCase("es");

/** The categories and tags every picker reads, and the user's own additions (research R9). */
export class CatalogService {
  constructor(private readonly ref: CatalogStore, private readonly newId: () => string = ulid) {}

  /** Built-in categories, then the user's own, each by name; the user's tags by name (FR-004). */
  async list(userId: string): Promise<Catalog> {
    const [categories, tags] = await Promise.all([this.ref.listCategories(userId), this.ref.listTags(userId)]);
    const global = categories.filter((c) => c.scope === "global").sort(byName);
    const own = categories.filter((c) => c.scope !== "global").sort(byName);
    return { categories: [...global, ...own], tags: [...tags].sort(byName) };
  }

  async createCategory(userId: string, name: string): Promise<Category> {
    this.assertNameFree(await this.ref.listCategories(userId), name, "category");
    const category: Category = { id: this.newId(), name: name.trim(), scope: "user" };
    await this.ref.putCategory(userId, category);
    return category;
  }

  async createTag(userId: string, name: string): Promise<Tag> {
    this.assertNameFree(await this.ref.listTags(userId), name, "tag");
    const tag: Tag = { id: this.newId(), name: name.trim(), scope: "user" };
    await this.ref.putTag(userId, tag);
    return tag;
  }

  /** Refuses a name already used, ignoring case and surrounding spaces, naming the entry (FR-003). */
  private assertNameFree(existing: { name: string }[], name: string, noun: "category" | "tag"): void {
    const match = existing.find((e) => fold(e.name) === fold(name));
    if (!match) return;
    const message = `You already have a ${noun} called ${match.name}.`;
    throw new ConflictError(message, { fields: { name: message } });
  }
}
