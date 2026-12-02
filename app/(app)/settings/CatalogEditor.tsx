"use client";

import type { Catalog, Category, Tag } from "@shared/types";
import { useState, useTransition, type FormEvent } from "react";
import { createCategory, createTag } from "@/app/actions/catalog";
import type { ActionResult } from "@/app/lib/action-result";
import { Badge } from "@/app/ui/Badge";
import { Button } from "@/app/ui/Button";
import { fieldAria, inputClass } from "@/app/ui/FormField";
import { Section } from "@/app/ui/Section";
import { useToast } from "@/app/ui/Toast";

const NO_TAGS = "No tags yet. Tags group purchases across categories, for example University or Trip to Panama.";

/** The Categories and Tags sections of Settings (class diagram 2d, 02-S02a). */
export function CatalogEditor({ catalog }: { catalog: Catalog }) {
  // Entries added here show at once, before the page re-renders with the server's list.
  const [addedCategories, setAddedCategories] = useState<Category[]>([]);
  const [addedTags, setAddedTags] = useState<Tag[]>([]);
  const ids = new Set(catalog.categories.map((c) => c.id));
  const categories = [...catalog.categories, ...addedCategories.filter((c) => !ids.has(c.id))];
  const tagIds = new Set(catalog.tags.map((t) => t.id));
  const tags = [...catalog.tags, ...addedTags.filter((t) => !tagIds.has(t.id))];
  const builtIn = categories.filter((c) => c.scope === "global");
  const own = categories.filter((c) => c.scope !== "global");

  return (
    <div className="flex flex-col gap-6">
      <Section title="Categories" description="Every transaction can be filed under one category.">
        <ul className="mb-4 flex flex-col divide-y divide-border">
          {builtIn.map((c) => (
            <li key={c.id} className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm">
              <span>{c.name}</span>
              <Badge>Built-in</Badge>
            </li>
          ))}
          {own.map((c) => (
            <li key={c.id} className="flex min-h-11 items-center py-2 text-sm">
              {c.name}
            </li>
          ))}
        </ul>
        <AddField id="new-category" label="New category" create={createCategory} onAdded={(c) => setAddedCategories((l) => [...l, c as Category])} />
      </Section>

      <Section title="Tags" description="A transaction can have several tags.">
        {tags.length === 0 ? (
          <p className="mb-4 text-sm text-text-secondary">{NO_TAGS}</p>
        ) : (
          <ul className="mb-4 flex flex-wrap gap-2">
            {tags.map((t) => (
              <li key={t.id}>
                <Badge>{t.name}</Badge>
              </li>
            ))}
          </ul>
        )}
        <AddField id="new-tag" label="New tag" create={createTag} onAdded={(t) => setAddedTags((l) => [...l, t as Tag])} />
      </Section>
    </div>
  );
}

/** One inline field with "Add"; a refused name stays in the field with the message under it. */
function AddField({ id, label, create, onAdded }: { id: string; label: string; create: (name: string) => Promise<ActionResult<Category | Tag>>; onAdded: (entry: Category | Tag) => void }) {
  const toast = useToast();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [pending, start] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    const name = value.trim();
    if (name.length === 0 || name.length > 40) {
      setError("Enter a name of 1 to 40 characters.");
      return;
    }
    start(async () => {
      const result = await create(name);
      if (result.ok) {
        setValue("");
        setError(undefined);
        onAdded(result.data);
        toast(`Added ${result.data.name}`, "positive");
      } else {
        setError(result.fields?.name ?? result.message);
      }
    });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="flex gap-2">
        <input {...fieldAria(id, undefined, error)} value={value} onChange={(e) => setValue(e.target.value)} className={inputClass} maxLength={60} />
        <Button type="submit" variant="secondary" pending={pending} pendingLabel="Adding…">
          Add
        </Button>
      </div>
      {error ? (
        <p id={`${id}-error`} className="text-sm text-negative" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
