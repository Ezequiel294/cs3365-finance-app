/** Environment configuration. Holds table and bucket names only, never secret values. */
export class Config {
  static getRequired(name: string): string {
    const value = process.env[name];
    if (!value) throw new Error(`Missing environment variable ${name}`);
    return value;
  }

  static getOptional(name: string): string | undefined {
    return process.env[name] || undefined;
  }

  get referenceTable(): string {
    return Config.getRequired('REFERENCE_TABLE');
  }

  get transactionsTable(): string {
    return Config.getRequired('TRANSACTIONS_TABLE');
  }

  get ingestionTable(): string {
    return Config.getRequired('INGESTION_TABLE');
  }

  get aggregatesTable(): string {
    return Config.getRequired('AGGREGATES_TABLE');
  }

  get rawBucket(): string {
    return Config.getRequired('RAW_BUCKET');
  }

  get apiBaseUrl(): string {
    return Config.getOptional('API_BASE_URL') ?? '';
  }
}
