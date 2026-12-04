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
  /**
   * A month rollup in one currency: a category or tag (002 research R1), or, with no id, the
   * month total and the month's untagged spending (004 research R1, R2).
   */
  month: (month: string, dimension: 'CAT' | 'TAG' | 'TOTAL' | 'UNTAGGED', id: string | undefined, currency: string) => `MONTH#${month}#${dimension}${id ? `#${id}` : ''}#${currency}`,
  monthPrefix: 'MONTH#',
  /** The spending of one day, currency, category (`-` for none), and tag set (003 research R3). */
  slice: (localDate: string, currency: string, categoryId: string | undefined, tagsetKey: string) => `SLICE#${localDate}#${currency}#${categoryId ?? '-'}#${tagsetKey}`,
  /** The bounds of a `between` query over the slices dated `from` to `to`. */
  sliceRange: (from: string, to: string) => [`SLICE#${from}`, `SLICE#${to}#~`] as const,
  /** A budget (003 data-model.md Budget). */
  budget: (id: string) => `BUDGET#${id}`,
  budgetPrefix: 'BUDGET#',
  /** The user's settings (003 data-model.md UserSettings). */
  profile: () => 'PROFILE',
  /** The one global item of the latest BCCR buy rate (005 research R2); it holds no user data. */
  fxLatest: () => ({ PK: 'FX#USD-CRC', SK: 'LATEST' }),
  /** The user's count of transactions in one currency, of every kind (005 research R7). */
  currencyCount: (currency: string) => `CURRENCY#${currency}`,
  /** An investment transaction (007 research R1). */
  inv: (localDate: string, id: string) => `INV#${localDate}#${id}`,
  invPrefix: 'INV#',
  /** One holding per broker and ticker (007 data-model.md Holding). */
  holding: (brokerId: string, ticker: string) => `HOLDING#${brokerId}#${ticker}`,
  holdingPrefix: 'HOLDING#',
  /** A broker's cash (007 data-model.md Broker cash). */
  cash: (brokerId: string) => `CASH#${brokerId}`,
  cashPrefix: 'CASH#',
  /** The month's investment sums (007 research R4). */
  investMonth: (month: string) => `MONTH#${month}#INV`,
  /** The one global item of an instrument's latest price (007 research R7); no user data. */
  price: (ticker: string) => ({ PK: `PRICE#${ticker}`, SK: 'LATEST' }),
  /** A broker and its fees (007 data-model.md Broker). */
  broker: (id: string) => `BROKER#${id}`,
  brokerPrefix: 'BROKER#',
};
