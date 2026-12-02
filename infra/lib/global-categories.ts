/**
 * The sixteen built-in categories of class diagram §6 (data-model.md Category.id). The
 * GlobalCatalogSeed writes them and the synth test reads them; this is the one list.
 */
export const GLOBAL_CATEGORIES: readonly { id: string; name: string }[] = [
  { id: 'groceries', name: 'Groceries' },
  { id: 'eating-out', name: 'Eating out' },
  { id: 'transport', name: 'Transport' },
  { id: 'fuel', name: 'Fuel' },
  { id: 'utilities', name: 'Utilities' },
  { id: 'phone-internet', name: 'Phone and internet' },
  { id: 'subscriptions', name: 'Subscriptions' },
  { id: 'clothing', name: 'Clothing' },
  { id: 'education', name: 'Education' },
  { id: 'entertainment', name: 'Entertainment' },
  { id: 'travel', name: 'Travel' },
  { id: 'health', name: 'Health' },
  { id: 'gifts-donations', name: 'Gifts and donations' },
  { id: 'bank-fees', name: 'Bank fees' },
  { id: 'income-interest', name: 'Income and interest' },
  { id: 'other', name: 'Other' },
];
