import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchGetCommand,
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
  type QueryCommandInput,
  type TransactWriteCommandInput,
  type UpdateCommandInput,
} from '@aws-sdk/lib-dynamodb';

export type Item = Record<string, unknown>;
export type Key = { PK: string; SK: string };

/** One entry of a `TransactWriteItems` call, built by a repository's `...Item` method. */
export type TransactItem = NonNullable<TransactWriteCommandInput['TransactItems']>[number];

export interface Condition {
  expression: string;
  names?: Record<string, string>;
  values?: Record<string, unknown>;
}

export interface QueryOptions {
  indexName?: string;
  names?: Record<string, string>;
  values?: Record<string, unknown>;
  filter?: string;
  scanForward?: boolean;
  limit?: number;
  /** Follow `LastEvaluatedKey` until every page is read. */
  all?: boolean;
  /** Read with `ConsistentRead` (007 research R1); every other query is eventual. */
  consistent?: boolean;
}

export function documentClient(): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(new DynamoDBClient({}), {
    marshallOptions: { removeUndefinedValues: true },
  });
}

/** Strips the key attributes before an item leaves a repository. */
export function strip<T>(item: Item | undefined): T | undefined {
  if (!item) return undefined;
  const { PK: _pk, SK: _sk, ...rest } = item;
  return rest as T;
}

export class DynamoStore {
  constructor(private readonly client: DynamoDBDocumentClient = documentClient()) {}

  /** `consistent` reads with `ConsistentRead` (006 research R5); every other read is eventual. */
  async get(table: string, key: Key, options: { consistent?: boolean } = {}): Promise<Item | undefined> {
    const out = await this.client.send(new GetCommand({ TableName: table, Key: key, ...(options.consistent ? { ConsistentRead: true } : {}) }));
    return out.Item;
  }

  async query(table: string, keyCondition: string, options: QueryOptions = {}): Promise<Item[]> {
    const items: Item[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const input: QueryCommandInput = {
        TableName: table,
        IndexName: options.indexName,
        KeyConditionExpression: keyCondition,
        FilterExpression: options.filter,
        ExpressionAttributeNames: options.names,
        ExpressionAttributeValues: options.values,
        ScanIndexForward: options.scanForward,
        Limit: options.limit,
        ExclusiveStartKey: start,
        ...(options.consistent ? { ConsistentRead: true } : {}),
      };
      const out = await this.client.send(new QueryCommand(input));
      items.push(...(out.Items ?? []));
      start = options.all ? out.LastEvaluatedKey : undefined;
    } while (start);
    return items;
  }

  async put(table: string, item: Item, condition?: Condition): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: table,
        Item: item,
        ConditionExpression: condition?.expression,
        ExpressionAttributeNames: condition?.names,
        ExpressionAttributeValues: condition?.values,
      }),
    );
  }

  async update(
    table: string,
    key: Key,
    expression: string,
    attributes: { names?: Record<string, string>; values?: Record<string, unknown> },
    condition?: string,
  ): Promise<Item | undefined> {
    const input: UpdateCommandInput = {
      TableName: table,
      Key: key,
      UpdateExpression: expression,
      ConditionExpression: condition,
      ExpressionAttributeNames: attributes.names,
      ExpressionAttributeValues: attributes.values,
      ReturnValues: 'ALL_NEW',
    };
    const out = await this.client.send(new UpdateCommand(input));
    return out.Attributes;
  }

  async delete(table: string, key: Key, condition?: Condition): Promise<void> {
    await this.client.send(
      new DeleteCommand({
        TableName: table,
        Key: key,
        ConditionExpression: condition?.expression,
        ExpressionAttributeNames: condition?.names,
        ExpressionAttributeValues: condition?.values,
      }),
    );
  }

  /** One BatchGetItem (at most 100 keys), retrying unprocessed keys with a short backoff; `consistent` as in `get`. */
  async batchGet(table: string, keys: Key[], options: { consistent?: boolean } = {}): Promise<Item[]> {
    const items: Item[] = [];
    let pending: Record<string, unknown>[] = keys;
    for (let attempt = 0; pending.length; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, Math.min(25 * 2 ** attempt, 400)));
      const out = await this.client.send(new BatchGetCommand({ RequestItems: { [table]: { Keys: pending, ...(options.consistent ? { ConsistentRead: true } : {}) } } }));
      items.push(...(out.Responses?.[table] ?? []));
      pending = out.UnprocessedKeys?.[table]?.Keys ?? [];
      if (attempt >= 8 && pending.length) throw new Error('BatchGetItem left keys unprocessed');
    }
    return items;
  }

  /** The pages of a query, one at a time, so a caller can stop early. */
  async *queryPages(table: string, keyCondition: string, options: Omit<QueryOptions, 'all'> = {}): AsyncGenerator<Item[]> {
    let start: Record<string, unknown> | undefined;
    do {
      const out = await this.client.send(new QueryCommand({
        TableName: table,
        IndexName: options.indexName,
        KeyConditionExpression: keyCondition,
        FilterExpression: options.filter,
        ExpressionAttributeNames: options.names,
        ExpressionAttributeValues: options.values,
        ScanIndexForward: options.scanForward,
        Limit: options.limit,
        ExclusiveStartKey: start,
      }));
      yield out.Items ?? [];
      start = out.LastEvaluatedKey;
    } while (start);
  }

  /**
   * Deletes the keys with `BatchWriteItem`, 25 a call, retrying the unprocessed ones once.
   * Returns the keys still not deleted, including those of a call that failed (006 research R2).
   */
  async batchDelete(table: string, keys: Key[]): Promise<Key[]> {
    const left: Key[] = [];
    for (let i = 0; i < keys.length; i += 25) {
      let pending: Key[] = keys.slice(i, i + 25);
      for (let attempt = 0; attempt < 2 && pending.length; attempt++) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, 50));
        try {
          const out = await this.client.send(new BatchWriteCommand({ RequestItems: { [table]: pending.map((Key) => ({ DeleteRequest: { Key } })) } }));
          pending = (out.UnprocessedItems?.[table] ?? []).map((r) => r.DeleteRequest!.Key as Key);
        } catch {
          break;
        }
      }
      left.push(...pending);
    }
    return left;
  }

  async transactWrite(items: TransactItem[]): Promise<void> {
    await this.client.send(new TransactWriteCommand({ TransactItems: items }));
  }
}

export function isConditionFailure(error: unknown): boolean {
  const name = (error as { name?: string })?.name;
  return name === 'ConditionalCheckFailedException' || name === 'TransactionCanceledException';
}

/** For a cancelled transaction, the indexes of the items whose condition failed. */
export function failedConditionIndexes(error: unknown): number[] {
  const reasons = (error as { CancellationReasons?: { Code?: string }[] })?.CancellationReasons ?? [];
  return reasons.flatMap((r, i) => (r?.Code === 'ConditionalCheckFailed' ? [i] : []));
}
