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
};
