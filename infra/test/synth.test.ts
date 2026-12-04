import { Template } from 'aws-cdk-lib/assertions';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { GLOBAL_CATEGORIES } from '../lib/global-categories';

const PHYSICAL_NAME_KEYS = ['TableName', 'FunctionName', 'BucketName', 'RoleName', 'UserPoolName', 'QueueName', 'TopicName'];

let templates: Record<string, Record<string, any>>;

beforeAll(() => {
  const outdir = mkdtempSync(join(tmpdir(), 'finance-synth-'));
  execFileSync('npx', ['tsx', join(__dirname, 'synth-to.ts'), outdir], {
    cwd: join(__dirname, '..'),
    stdio: 'pipe',
    maxBuffer: 64 * 1024 * 1024,
  });
  templates = Object.fromEntries(
    readdirSync(outdir)
      .filter((f) => f.endsWith('.template.json'))
      .map((f) => [f.replace('.template.json', ''), JSON.parse(readFileSync(join(outdir, f), 'utf8'))]),
  );
}, 600_000);

function resources(template: Record<string, any>): [string, any][] {
  return Object.entries(template.Resources ?? {});
}

describe('synthesized stacks (research R15, docs/aws-environment.md)', () => {
  it('are FinanceAppP3Data, FinanceAppP3Api, and FinanceAppP3Web', () => {
    expect(Object.keys(templates).sort()).toEqual(['FinanceAppP3Api', 'FinanceAppP3Data', 'FinanceAppP3Web']);
    for (const name of Object.keys(templates)) expect(name.startsWith('FinanceAppP3')).toBe(true);
  });

  it('contain no AWS::SSM::Parameter anywhere', () => {
    for (const [name, template] of Object.entries(templates)) {
      expect(JSON.stringify(template), name).not.toContain('AWS::SSM::Parameter');
    }
  });

  it('give no function CDK_NEXTJS_DISTRIBUTION_ID_PARAM_NAME', () => {
    for (const template of Object.values(templates)) {
      for (const [, r] of resources(template)) {
        if (r.Type !== 'AWS::Lambda::Function') continue;
        expect(Object.keys(r.Properties?.Environment?.Variables ?? {})).not.toContain('CDK_NEXTJS_DISTRIBUTION_ID_PARAM_NAME');
      }
    }
  });

  it('set no physical resource names', () => {
    for (const [stack, template] of Object.entries(templates)) {
      for (const [id, r] of resources(template)) {
        for (const key of PHYSICAL_NAME_KEYS) {
          // A literal string is a physical name; a reference ({Ref}, {Fn::GetAtt}) to a
          // generated name, as on a Lambda permission, is not.
          expect(typeof r.Properties?.[key], `${stack}/${id}.${key}`).not.toBe('string');
        }
      }
    }
  });

  it('use on-demand DynamoDB capacity only', () => {
    for (const template of Object.values(templates)) {
      for (const [, r] of resources(template)) {
        if (r.Type === 'AWS::DynamoDB::Table') expect(r.Properties.BillingMode).toBe('PAY_PER_REQUEST');
        if (r.Type === 'AWS::DynamoDB::GlobalTable') expect(r.Properties.BillingMode).toBe('PAY_PER_REQUEST');
      }
    }
  });

  it('redirect HTTP to HTTPS on every CloudFront behavior (FR-042)', () => {
    const t = Template.fromJSON(templates.FinanceAppP3Web);
    const dists = t.findResources('AWS::CloudFront::Distribution');
    expect(Object.keys(dists)).toHaveLength(1);
    const config = Object.values(dists)[0].Properties.DistributionConfig;
    const behaviors = [config.DefaultCacheBehavior, ...(config.CacheBehaviors ?? [])];
    for (const b of behaviors) expect(b.ViewerProtocolPolicy).toBe('redirect-to-https');
  });

  it('keeps the Reference table with PITR and RETAIN', () => {
    const t = Template.fromJSON(templates.FinanceAppP3Data);
    const tables = t.findResources('AWS::DynamoDB::Table');
    expect(Object.keys(tables).length).toBeGreaterThanOrEqual(1);
    for (const table of Object.values(tables)) {
      expect(table.DeletionPolicy).toBe('Retain');
      expect(table.Properties.PointInTimeRecoverySpecification).toMatchObject({ PointInTimeRecoveryEnabled: true });
    }
  });

  it('protects /api/* with a JWT authorizer', () => {
    const t = Template.fromJSON(templates.FinanceAppP3Api);
    t.resourceCountIs('AWS::Cognito::UserPool', 1);
    t.hasResourceProperties('AWS::ApiGatewayV2::Authorizer', { AuthorizerType: 'JWT' });
    t.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'ANY /api/{proxy+}', AuthorizationType: 'JWT' });
  });

  it('gives the raw-ingest bucket no CORS and a 30-day expiry on raw/ and imports/ (research R13)', () => {
    const t = Template.fromJSON(templates.FinanceAppP3Api);
    const buckets = t.findResources('AWS::S3::Bucket');
    const raw = Object.values(buckets).find((b) => JSON.stringify(b).includes('imports/'));
    expect(raw, 'raw-ingest bucket').toBeTruthy();
    expect(raw!.Properties.CorsConfiguration).toBeUndefined();
    const rules = raw!.Properties.LifecycleConfiguration.Rules as Array<{ Prefix?: string; ExpirationInDays?: number }>;
    const prefixes = rules.flatMap((r) => (r.Prefix ? [r.Prefix] : []));
    expect(prefixes).toEqual(expect.arrayContaining(['raw/', 'imports/']));
    for (const rule of rules) if (rule.Prefix) expect(rule.ExpirationInDays).toBe(30);
  });

  it('gives ImportWorkerFn 3,008 MB (research R10, SC-004)', () => {
    const worker = resources(templates.FinanceAppP3Api).find(([id, r]) => r.Type === 'AWS::Lambda::Function' && id.startsWith('ImportWorkerFn'));
    expect(worker?.[1].Properties.MemorySize).toBe(3008);
    expect(worker?.[1].Properties.Timeout).toBe(60);
  });

  it('invokes a second Lambda on imports/*.csv object creation', () => {
    const text = JSON.stringify(templates.FinanceAppP3Api);
    // CDK wires S3 notifications through a custom resource, not inline on the bucket.
    expect(text).toContain('s3:ObjectCreated:');
    expect(text).toContain('imports/');
    expect(text).toContain('.csv');
    const t = Template.fromJSON(templates.FinanceAppP3Api);
    expect(Object.keys(t.findResources('AWS::Lambda::Function')).length).toBeGreaterThanOrEqual(2);
  });

  it('sets the raw-ingest CORS rule from the Web stack (CloudFront origin and localhost)', () => {
    const text = JSON.stringify(templates.FinanceAppP3Web);
    expect(text).toContain('putBucketCors');
    expect(text).toContain('http://localhost:3000');
  });
});

describe('Ingestion table TTL (T160, research R7, FR-025a)', () => {
  it("expires UNPARSED# entries by their 'ttl' attribute", () => {
    const table = resources(templates.FinanceAppP3Data).find(([id, r]) => r.Type === 'AWS::DynamoDB::Table' && id.startsWith('Ingestion'));
    expect(table?.[1].Properties.TimeToLiveSpecification).toEqual({ AttributeName: 'ttl', Enabled: true });
  });
});

describe('GlobalCatalogSeed (T012, research R9, FR-001)', () => {
  const GLOBAL_IDS = ['groceries', 'eating-out', 'transport', 'fuel', 'utilities', 'phone-internet', 'subscriptions', 'clothing', 'education', 'entertainment', 'travel', 'health', 'gifts-donations', 'bank-fees', 'income-interest', 'other'];

  it('reads the one list of class diagram §6', () => {
    expect(GLOBAL_CATEGORIES.map((c) => c.id)).toEqual(GLOBAL_IDS);
  });

  function seed(): [string, any] {
    const found = resources(templates.FinanceAppP3Data).filter(([id, r]) => r.Type === 'Custom::AWS' && id.startsWith('GlobalCatalogSeed'));
    expect(found).toHaveLength(1);
    return found[0];
  }

  function call(r: any, phase: 'Create' | 'Update'): string {
    return JSON.stringify(r.Properties[phase]);
  }

  it('writes exactly the sixteen GLOBAL CAT# items with scope global, on create and on update', () => {
    const [, r] = seed();
    for (const phase of ['Create', 'Update'] as const) {
      const text = call(r, phase);
      expect(text).toContain('batchWriteItem');
      expect(text.match(/PutRequest/g)).toHaveLength(16);
      expect(text.match(/\\"GLOBAL\\"/g)).toHaveLength(16);
      expect(text.match(/\\"global\\"/g)).toHaveLength(16);
      for (const id of GLOBAL_IDS) expect(text).toContain(`CAT#${id}\\"`);
      // The table is the Reference table.
      expect(text).toContain('Reference');
    }
  });

  it('runs with a role and function that have no physical names', () => {
    const fns = resources(templates.FinanceAppP3Data).filter(([, r]) => r.Type === 'AWS::Lambda::Function');
    expect(fns.length).toBeGreaterThanOrEqual(1);
    for (const [, f] of fns) expect(f.Properties.FunctionName).toBeUndefined();
    for (const [, role] of resources(templates.FinanceAppP3Data).filter(([, r]) => r.Type === 'AWS::IAM::Role')) {
      expect(role.Properties.RoleName).toBeUndefined();
    }
  });
});

describe('Aggregates table (T034, research R1)', () => {
  function aggregates(): [string, any] {
    const found = resources(templates.FinanceAppP3Data).filter(([id, r]) => r.Type === 'AWS::DynamoDB::Table' && id.startsWith('Aggregates'));
    expect(found).toHaveLength(1);
    return found[0];
  }

  it('is on-demand with PITR and RETAIN and no physical name', () => {
    const [, t] = aggregates();
    expect(t.Properties.BillingMode).toBe('PAY_PER_REQUEST');
    expect(t.Properties.PointInTimeRecoverySpecification).toEqual({ PointInTimeRecoveryEnabled: true });
    expect(t.DeletionPolicy).toBe('Retain');
    expect(t.Properties.TableName).toBeUndefined();
  });

  it('is named to ApiFn and ImportWorkerFn, which can read and write it', () => {
    const api = templates.FinanceAppP3Api;
    for (const prefix of ['ApiFn', 'ImportWorkerFn']) {
      const fn = resources(api).find(([id, r]) => r.Type === 'AWS::Lambda::Function' && id.startsWith(prefix));
      expect(fn, prefix).toBeTruthy();
      const value = JSON.stringify(fn![1].Properties.Environment.Variables.AGGREGATES_TABLE);
      expect(value, prefix).toContain('Aggregates');
      const policies = resources(api).filter(([id, r]) => r.Type === 'AWS::IAM::Policy' && id.startsWith(prefix));
      const text = JSON.stringify(policies);
      expect(text, prefix).toContain('Aggregates');
      expect(text, prefix).toContain('dynamodb:UpdateItem');
    }
  });
});

describe('uncategorized index (T055, research R2)', () => {
  it('is a GSI of Transactions on uncatPK/uncatSK with projection ALL', () => {
    const [, t] = resources(templates.FinanceAppP3Data).find(([id, r]) => r.Type === 'AWS::DynamoDB::Table' && id.startsWith('Transactions'))!;
    const gsi = (t.Properties.GlobalSecondaryIndexes as any[]).find((g) => g.IndexName === 'uncategorized');
    expect(gsi).toBeTruthy();
    expect(gsi.KeySchema).toEqual([{ AttributeName: 'uncatPK', KeyType: 'HASH' }, { AttributeName: 'uncatSK', KeyType: 'RANGE' }]);
    expect(gsi.Projection).toEqual({ ProjectionType: 'ALL' });
  });
});

// 005 T024: ApiFn reads the BCCR endpoint and token, and nothing else in Parameter Store
// (constitution VII; research R1, R10).
describe('BCCR parameters (005 research R1, R10)', () => {
  const api = () => templates.FinanceAppP3Api;
  const fn = (prefix: string) => resources(api()).find(([id, r]) => r.Type === 'AWS::Lambda::Function' && id.startsWith(prefix))![1];
  const ssmStatements = (prefix: string) =>
    resources(api())
      .filter(([id, r]) => r.Type === 'AWS::IAM::Policy' && id.startsWith(prefix))
      .flatMap(([, r]) => r.Properties.PolicyDocument.Statement as any[])
      .filter((s) => JSON.stringify(s.Action).includes('ssm:'));

  it("allows ApiFn only ssm:GetParameters, on /FinanceApp/bccr/endpoint and /FinanceApp/bccr/token", () => {
    const statements = ssmStatements('ApiFn');
    expect(statements).toHaveLength(1);
    expect(statements[0].Effect).toBe('Allow');
    expect(statements[0].Action).toBe('ssm:GetParameters');
    const resourcesText = (statements[0].Resource as any[]).map((r) => JSON.stringify(r));
    expect(resourcesText).toHaveLength(2);
    expect(resourcesText[0]).toContain(':parameter/FinanceApp/bccr/endpoint');
    expect(resourcesText[1]).toContain(':parameter/FinanceApp/bccr/token');
    for (const r of resourcesText) expect(r).not.toContain('*');
  });

  it('gives no other function a Parameter Store permission', () => {
    expect(ssmStatements('ImportWorkerFn')).toEqual([]);
  });

  it('sets BCCR_PARAMETER_PATH and BCCR_INDICATOR=317 on ApiFn, and no parameter value', () => {
    const env = fn('ApiFn').Properties.Environment.Variables;
    expect(env.BCCR_PARAMETER_PATH).toBe('/FinanceApp/bccr');
    expect(env.BCCR_INDICATOR).toBe('317');
    expect(Object.keys(env).filter((k) => /TOKEN|ENDPOINT|SECRET/i.test(k))).toEqual([]);
  });
});

// 006 T015: encryption at rest and the only ways in (research R8, FR-013, SC-003).
describe('encryption at rest and the ways in (006 research R8)', () => {
  const api = () => templates.FinanceAppP3Api;
  const rawBucket = () => resources(api()).find(([, r]) => r.Type === 'AWS::S3::Bucket' && JSON.stringify(r).includes('imports/'));

  it('gives the raw-ingest bucket an AES256 default encryption rule', () => {
    const found = rawBucket();
    expect(found, 'raw-ingest bucket').toBeTruthy();
    const rules = found![1].Properties.BucketEncryption?.ServerSideEncryptionConfiguration ?? [];
    expect(rules.map((r: any) => r.ServerSideEncryptionByDefault?.SSEAlgorithm)).toContain('AES256');
  });

  it('has no table that sets SSESpecification.SSEEnabled to false, and creates no KMS key', () => {
    for (const [stack, template] of Object.entries(templates)) {
      for (const [id, r] of resources(template)) {
        if (r.Type === 'AWS::DynamoDB::Table' || r.Type === 'AWS::DynamoDB::GlobalTable') {
          expect(r.Properties?.SSESpecification?.SSEEnabled, `${stack}/${id}`).not.toBe(false);
        }
        expect(r.Type, `${stack}/${id}`).not.toBe('AWS::KMS::Key');
      }
    }
  });

  it("allows ApiFn s3:List* on the raw-ingest bucket and s3:DeleteObject* on its objects", () => {
    const [bucketId] = rawBucket()!;
    const statements = resources(api())
      .filter(([id, r]) => r.Type === 'AWS::IAM::Policy' && id.startsWith('ApiFn'))
      .flatMap(([, r]) => r.Properties.PolicyDocument.Statement as any[])
      .filter((s) => s.Effect === 'Allow' && JSON.stringify(s.Resource).includes(bucketId));
    const allows = (action: string, objects: boolean) =>
      statements.some((s) => {
        const actions = ([] as string[]).concat(s.Action);
        const targets = ([] as any[]).concat(s.Resource).map((r) => JSON.stringify(r));
        return actions.includes(action) && targets.some((t) => t.includes(bucketId) && t.includes('/*') === objects);
      });
    expect(allows('s3:List*', false)).toBe(true);
    expect(allows('s3:DeleteObject*', true)).toBe(true);
  });

  it('has exactly two HTTP API routes: ANY /api/{proxy+} with the Cognito authorizer and ANY /ingest/{proxy+}', () => {
    const routes = resources(api()).filter(([, r]) => r.Type === 'AWS::ApiGatewayV2::Route').map(([, r]) => r.Properties);
    expect(routes.map((r) => r.RouteKey).sort()).toEqual(['ANY /api/{proxy+}', 'ANY /ingest/{proxy+}']);
    expect(routes.find((r) => r.RouteKey === 'ANY /api/{proxy+}').AuthorizationType).toBe('JWT');
  });
});

// 007 T020: the InvestmentTransactions table, the TTL on Aggregates, and ApiFn's grant
// (research R1, R6, R7).
describe('investments (007 research R1, R6, R7)', () => {
  const data = () => templates.FinanceAppP3Data;
  const api = () => templates.FinanceAppP3Api;
  const table = (prefix: string): any => {
    const found = resources(data()).filter(([id, r]) => r.Type === 'AWS::DynamoDB::Table' && id.startsWith(prefix));
    expect(found, prefix).toHaveLength(1);
    return found[0][1];
  };

  it('adds InvestmentTransactions: PK/SK, on-demand, PITR, RETAIN, no physical name, no secondary index', () => {
    const t = table('InvestmentTransactions');
    expect(t.Properties.KeySchema).toEqual([{ AttributeName: 'PK', KeyType: 'HASH' }, { AttributeName: 'SK', KeyType: 'RANGE' }]);
    expect(t.Properties.BillingMode).toBe('PAY_PER_REQUEST');
    expect(t.Properties.PointInTimeRecoverySpecification).toEqual({ PointInTimeRecoveryEnabled: true });
    expect(t.DeletionPolicy).toBe('Retain');
    expect(t.Properties.TableName).toBeUndefined();
    expect(t.Properties.GlobalSecondaryIndexes).toBeUndefined();
    expect(t.Properties.LocalSecondaryIndexes).toBeUndefined();
  });

  it("turns on TTL for Aggregates on 'ttl'", () => {
    expect(table('Aggregates').Properties.TimeToLiveSpecification).toEqual({ AttributeName: 'ttl', Enabled: true });
  });

  it('names the table to ApiFn as INVESTMENT_TX_TABLE and lets ApiFn read and write it', () => {
    const fn = resources(api()).find(([id, r]) => r.Type === 'AWS::Lambda::Function' && id.startsWith('ApiFn'))![1];
    expect(JSON.stringify(fn.Properties.Environment.Variables.INVESTMENT_TX_TABLE)).toContain('InvestmentTransactions');
    const statements = resources(api())
      .filter(([id, r]) => r.Type === 'AWS::IAM::Policy' && id.startsWith('ApiFn'))
      .flatMap(([, r]) => r.Properties.PolicyDocument.Statement as any[])
      .filter((s) => JSON.stringify(s.Resource).includes('InvestmentTransactions'));
    const actions = statements.flatMap((s) => [s.Action].flat());
    for (const a of ['dynamodb:Query', 'dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:DeleteItem', 'dynamodb:UpdateItem']) expect(actions).toContain(a);
  });

  it('gives ImportWorkerFn no access to InvestmentTransactions', () => {
    const fn = resources(api()).find(([id, r]) => r.Type === 'AWS::Lambda::Function' && id.startsWith('ImportWorkerFn'))![1];
    expect(fn.Properties.Environment.Variables.INVESTMENT_TX_TABLE).toBeUndefined();
    const text = JSON.stringify(resources(api()).filter(([id, r]) => r.Type === 'AWS::IAM::Policy' && id.startsWith('ImportWorkerFn')));
    expect(text).not.toContain('InvestmentTransactions');
  });
});
