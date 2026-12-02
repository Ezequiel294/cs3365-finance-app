/** The remember question and rule-saved toast (research R10; `{merchant}` is merchantRaw). */
export function rememberQuestion({ merchant, category, type }: { merchant: string; category?: string; type?: string }): string {
  if (category && type) return `Always file ${merchant} as ${category}, recorded as ${type}?`;
  if (type) return `Always record ${merchant} as ${type}?`;
  return `Always file ${merchant} as ${category}?`;
}

export function ruleSavedToast({ merchant, filed, typeOnly }: { merchant: string; filed: number; typeOnly: boolean }): string {
  if (filed === 0) return "Rule saved.";
  if (typeOnly) return `Rule saved. ${filed} more from ${merchant} no longer need a category.`;
  return `Rule saved. Filed ${filed} more from ${merchant}.`;
}
