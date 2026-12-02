import { dateErrors, type BudgetChanges, type NewBudget } from "@shared/schemas/budget";
import type { Budget } from "@shared/types";
import { ulid } from "ulid";
import type { Clock } from "../clock";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { budgetNameKey, type BudgetStore } from "../repositories/reference-repository";
import type { CatalogLookup } from "./transaction-service";

/** 003 Clarification 4. */
export const MAX_BUDGETS = 20;

const MESSAGES = {
  taken: (name: string) => `You already have a budget called ${name}.`,
  limit: "You can have up to 20 budgets. Delete one you no longer keep to add another.",
  changed: "This budget changed since you opened it. Reload and try again.",
  gone: "This budget no longer exists. Reload the page.",
  categories: "Choose categories from the list.",
  tags: "Choose tags from the list.",
};

export interface BudgetServiceDeps {
  budgets: BudgetStore;
  catalog: CatalogLookup;
  clock: Clock;
  newId?: () => string;
}

/**
 * Creates and edits budgets (003 research R1, R4). A budget is one `BUDGET#` item and holds no
 * totals: its spending is summed from the slices at each read, so nothing is counted here.
 */
export class BudgetService {
  private readonly newId: () => string;

  constructor(private readonly deps: BudgetServiceDeps) {
    this.newId = deps.newId ?? ulid;
  }

  async create(userId: string, input: NewBudget): Promise<Budget> {
    await this.assertCatalog(userId, input.categoryIds, input.tagIds);
    const existing = await this.deps.budgets.listBudgets(userId);
    this.assertNameFree(existing, input.name);
    if (existing.length >= MAX_BUDGETS) throw new ConflictError(MESSAGES.limit);
    const budget: Budget = {
      id: this.newId(),
      name: input.name.trim(),
      currency: input.currency,
      limitMinor: input.limitMinor,
      period: input.period,
      ...(input.period === "CUSTOM" ? { startDate: input.startDate, endDate: input.endDate } : {}),
      categoryIds: input.categoryIds,
      tagIds: input.tagIds,
      createdAt: this.deps.clock.now().toISOString(),
      version: 1,
    };
    await this.deps.budgets.putBudget(userId, budget);
    return budget;
  }

  /** Applies the changes to the version the user read; a stale version is a 409 with no retry (R8). */
  async update(userId: string, id: string, changes: BudgetChanges): Promise<Budget> {
    const current = await this.deps.budgets.getBudget(userId, id);
    if (!current) throw new NotFoundError(MESSAGES.gone);
    if (current.version !== changes.version) throw new ConflictError(MESSAGES.changed);
    const next: Budget = {
      ...current,
      ...(changes.name !== undefined ? { name: changes.name.trim() } : {}),
      ...(changes.limitMinor !== undefined ? { limitMinor: changes.limitMinor } : {}),
      ...(changes.period !== undefined ? { period: changes.period } : {}),
      ...(changes.startDate !== undefined ? { startDate: changes.startDate } : {}),
      ...(changes.endDate !== undefined ? { endDate: changes.endDate } : {}),
      ...(changes.categoryIds !== undefined ? { categoryIds: changes.categoryIds } : {}),
      ...(changes.tagIds !== undefined ? { tagIds: changes.tagIds } : {}),
      // The currency is fixed at creation (FR-006, Clarification 1).
      currency: current.currency,
      version: current.version + 1,
    };
    if (next.period !== "CUSTOM" && changes.startDate === undefined && changes.endDate === undefined) {
      // Leaving a custom range drops its dates.
      delete next.startDate;
      delete next.endDate;
    }
    // The date rules on the budget as it would be after the change (data-model.md BudgetChanges).
    const dateIssues = dateErrors(next);
    if (Object.keys(dateIssues).length) throw new ValidationError("Check the highlighted fields.", dateIssues);
    await this.assertCatalog(userId, changes.categoryIds ?? [], changes.tagIds ?? []);
    if (changes.name !== undefined) this.assertNameFree((await this.deps.budgets.listBudgets(userId)).filter((b) => b.id !== id), next.name);
    try {
      await this.deps.budgets.updateBudget(userId, next, current.version);
    } catch (e) {
      if (e instanceof ConflictError) throw new ConflictError(MESSAGES.changed);
      throw e;
    }
    return next;
  }

  /**
   * Deletes the budget (03-S15, research R8). A budget owns no other item, so no transaction,
   * category, tag, slice, or other budget changes (FR-025).
   */
  async delete(userId: string, id: string, version: number): Promise<void> {
    const current = await this.deps.budgets.getBudget(userId, id);
    if (!current) throw new NotFoundError(MESSAGES.gone);
    if (current.version !== version) throw new ConflictError(MESSAGES.changed);
    try {
      await this.deps.budgets.deleteBudget(userId, id, version);
    } catch (e) {
      if (e instanceof ConflictError) throw new ConflictError(MESSAGES.changed);
      throw e;
    }
  }

  /** Refuses a name another budget has, ignoring case and surrounding spaces, naming it (Clarification 5). */
  private assertNameFree(existing: Budget[], name: string): void {
    const match = existing.find((b) => budgetNameKey(b.name) === budgetNameKey(name));
    if (!match) return;
    const message = MESSAGES.taken(match.name);
    throw new ConflictError(message, { fields: { name: message } });
  }

  /** Built-in or the user's categories; the user's tags only (FR-007). */
  private async assertCatalog(userId: string, categoryIds: string[], tagIds: string[]): Promise<void> {
    const fields: Record<string, string> = {};
    if (categoryIds.length && (await this.deps.catalog.getCategories(userId, categoryIds)).length !== new Set(categoryIds).size) fields.categoryIds = MESSAGES.categories;
    if (tagIds.length && (await this.deps.catalog.getTags(userId, tagIds)).length !== new Set(tagIds).size) fields.tagIds = MESSAGES.tags;
    if (Object.keys(fields).length) throw new ValidationError("Check the highlighted fields.", fields);
  }
}
