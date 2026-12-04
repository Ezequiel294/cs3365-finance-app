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

  /** The `InvestmentTransactions` table (007 research R1). */
  get investmentTxTable(): string {
    return Config.getRequired('INVESTMENT_TX_TABLE');
  }

  get rawBucket(): string {
    return Config.getRequired('RAW_BUCKET');
  }

  /** The Parameter Store path of the BCCR endpoint and token (005 research R10); never a value. */
  get bccrParameterPath(): string {
    return Config.getRequired('BCCR_PARAMETER_PATH');
  }

  /** The BCCR series of the buy rate, `317` (005 research R1). */
  get bccrIndicator(): string {
    return Config.getRequired('BCCR_INDICATOR');
  }

  get apiBaseUrl(): string {
    return Config.getOptional('API_BASE_URL') ?? '';
  }
}
