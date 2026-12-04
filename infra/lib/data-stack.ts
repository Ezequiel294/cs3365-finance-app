import { RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import { AttributeType, BillingMode, ProjectionType, Table } from 'aws-cdk-lib/aws-dynamodb';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { AwsCustomResource, AwsCustomResourcePolicy, PhysicalResourceId, type AwsSdkCall } from 'aws-cdk-lib/custom-resources';
import type { Construct } from 'constructs';
import { GLOBAL_CATEGORIES } from './global-categories';

/** `FinanceAppP3Data`: the DynamoDB tables (data-model.md). Stories add the tables they use. */
export class DataStack extends Stack {
  readonly referenceTable: Table;
  readonly transactionsTable: Table;
  readonly ingestionTable: Table;
  readonly aggregatesTable: Table;
  readonly investmentTxTable: Table;

  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);
    this.referenceTable = this.table('Reference');
    this.transactionsTable = this.table('Transactions');
    // Sparse review GSI: set only while a transaction waits in the review inbox (data-model.md).
    this.transactionsTable.addGlobalSecondaryIndex({
      indexName: 'review',
      partitionKey: { name: 'reviewPK', type: AttributeType.STRING },
      sortKey: { name: 'reviewSK', type: AttributeType.STRING },
      projectionType: ProjectionType.ALL,
    });
    // Sparse "To categorize" GSI: set while a counted transaction has no category (research R2).
    this.transactionsTable.addGlobalSecondaryIndex({
      indexName: 'uncategorized',
      partitionKey: { name: 'uncatPK', type: AttributeType.STRING },
      sortKey: { name: 'uncatSK', type: AttributeType.STRING },
      projectionType: ProjectionType.ALL,
    });
    // UNPARSED# entries carry `ttl` = receivedAt + 30 days (research R7, FR-025a).
    this.ingestionTable = this.table('Ingestion', 'ttl');
    // Category and tag rollups per month and currency, written with ADD (research R1). The TTL
    // on `ttl` expires the global PRICE# items 30 days after their last write (007 research R7);
    // no other item carries `ttl`.
    this.aggregatesTable = this.table('Aggregates', 'ttl');
    // 007 research R1: investment transactions, with no secondary index (a holding's trades are
    // read with a consistent query of the user's INV# items).
    this.investmentTxTable = this.table('InvestmentTransactions');
    this.seedGlobalCatalog();
  }

  /**
   * GlobalCatalogSeed (research R9): writes the built-in categories to `Reference` on create
   * and update. The items are the call's parameters, so a changed list runs it again.
   */
  private seedGlobalCatalog(): void {
    const call: AwsSdkCall = {
      service: 'DynamoDB',
      action: 'batchWriteItem',
      parameters: {
        RequestItems: {
          [this.referenceTable.tableName]: GLOBAL_CATEGORIES.map((c) => ({
            PutRequest: {
              Item: { PK: { S: 'GLOBAL' }, SK: { S: `CAT#${c.id}` }, id: { S: c.id }, name: { S: c.name }, scope: { S: 'global' } },
            },
          })),
        },
      },
      physicalResourceId: PhysicalResourceId.of('GlobalCatalogSeed'),
    };
    new AwsCustomResource(this, 'GlobalCatalogSeed', {
      onCreate: call,
      onUpdate: call,
      installLatestAwsSdk: false,
      policy: AwsCustomResourcePolicy.fromStatements([
        new PolicyStatement({ actions: ['dynamodb:BatchWriteItem'], resources: [this.referenceTable.tableArn] }),
      ]),
    });
  }

  /** On-demand, PITR, RETAIN, and no physical name (constitution, AWS constraints). */
  protected table(id: string, timeToLiveAttribute?: string): Table {
    return new Table(this, id, {
      timeToLiveAttribute,
      partitionKey: { name: 'PK', type: AttributeType.STRING },
      sortKey: { name: 'SK', type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: RemovalPolicy.RETAIN,
    });
  }
}
