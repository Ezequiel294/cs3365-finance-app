/** Every DynamoDB key is built here (data-model.md). Stories add the keys they use. */
export const Keys = {
  user: (userId: string) => `USER#${userId}`,
  account: (id: string) => `ACCOUNT#${id}`,
  accountPrefix: 'ACCOUNT#',
  txn: (localDate: string, id: string) => `TXN#${localDate}#${id}`,
  txnPrefix: 'TXN#',
  importJob: (id: string) => `IMPORT#${id}`,
  file: (sha256: string) => `FILE#${sha256}`,
  rowFingerprint: (hash: string) => `ROWFP#${hash}`,
  message: (messageId: string) => `MSG#${messageId}`,
  unparsed: (receivedAt: string, messageId: string) => `UNPARSED#${receivedAt}#${messageId}`,
  unparsedPrefix: 'UNPARSED#',
  connection: (id: string) => `CONN#gmail#${id}`,
  connectionPrefix: 'CONN#gmail#',
  token: (hash: string) => `TOKEN#${hash}`,
  /** The partition of the built-in catalog, read by every user (constitution VII). */
  global: () => 'GLOBAL',
  category: (id: string) => `CAT#${id}`,
  categoryPrefix: 'CAT#',
  tag: (id: string) => `TAG#${id}`,
  tagPrefix: 'TAG#',
  /** The user's rule for one normalized merchant (research R6); there are no global rules. */
  rule: (merchantKey: string) => `RULE#${merchantKey}`,
  rulePrefix: 'RULE#',
  /** A category or tag rollup of one month in one currency (research R1). */
  month: (month: string, dimension: 'CAT' | 'TAG', id: string, currency: string) => `MONTH#${month}#${dimension}#${id}#${currency}`,
  /** The spending of one day, currency, category (`-` for none), and tag set (003 research R3). */
  slice: (localDate: string, currency: string, categoryId: string | undefined, tagsetKey: string) => `SLICE#${localDate}#${currency}#${categoryId ?? '-'}#${tagsetKey}`,
  /** The bounds of a `between` query over the slices dated `from` to `to`. */
  sliceRange: (from: string, to: string) => [`SLICE#${from}`, `SLICE#${to}#~`] as const,
  /** A budget (003 data-model.md Budget). */
  budget: (id: string) => `BUDGET#${id}`,
  budgetPrefix: 'BUDGET#',
  /** The user's settings (003 data-model.md UserSettings). */
  profile: () => 'PROFILE',
};
