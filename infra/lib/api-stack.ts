import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import { HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { AccountRecovery, UserPool, type UserPoolClient } from 'aws-cdk-lib/aws-cognito';
import type { ITable } from 'aws-cdk-lib/aws-dynamodb';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Architecture, Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import { Bucket, BlockPublicAccess, BucketEncryption, EventType } from 'aws-cdk-lib/aws-s3';
import { LambdaDestination } from 'aws-cdk-lib/aws-s3-notifications';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import type { Construct } from 'constructs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');

export interface ApiStackProps extends StackProps {
  readonly referenceTable: ITable;
  readonly transactionsTable: ITable;
  readonly ingestionTable: ITable;
  readonly aggregatesTable: ITable;
  readonly investmentTxTable: ITable;
}

/** `FinanceAppP3Api`: Cognito, the HTTP API with its JWT authorizer, and `ApiFn` (research R11, R15). */
export class ApiStack extends Stack {
  readonly apiUrl: string;
  readonly userPool: UserPool;
  readonly userPoolClient: UserPoolClient;
  readonly apiFn: NodejsFunction;
  readonly importWorkerFn: NodejsFunction;
  readonly rawBucket: Bucket;
  readonly httpApi: HttpApi;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);

    this.userPool = new UserPool(this, 'Users', {
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      accountRecovery: AccountRecovery.EMAIL_ONLY,
      passwordPolicy: { minLength: 8, requireLowercase: true, requireUppercase: true, requireDigits: true, requireSymbols: false },
      removalPolicy: RemovalPolicy.RETAIN,
    });
    this.userPoolClient = this.userPool.addClient('WebClient', {
      authFlows: { userPassword: true },
      generateSecret: false,
      preventUserExistenceErrors: true,
      idTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(30),
    });

    this.apiFn = this.lambda('ApiFn', 'api.ts', {
      REFERENCE_TABLE: props.referenceTable.tableName,
      TRANSACTIONS_TABLE: props.transactionsTable.tableName,
      INGESTION_TABLE: props.ingestionTable.tableName,
      AGGREGATES_TABLE: props.aggregatesTable.tableName,
      INVESTMENT_TX_TABLE: props.investmentTxTable.tableName,
      API_BASE_URL: '',
      // 005 research R1, R10: the path of the BCCR parameters (never a value), and the buy-rate
      // series, set here because the /FinanceApp/bccr/indicator parameter holds Part 2's 318.
      BCCR_PARAMETER_PATH: '/FinanceApp/bccr',
      BCCR_INDICATOR: '317',
    });
    // Least privilege (research R10): the one GetParameters call of BccrRateProvider, on exactly
    // the two parameters it reads. No parameter and no KMS key are created; the token's
    // AWS-managed aws/ssm key allows decryption through Parameter Store.
    this.apiFn.addToRolePolicy(new PolicyStatement({
      actions: ['ssm:GetParameters'],
      resources: ['endpoint', 'token'].map((name) => this.formatArn({ service: 'ssm', resource: 'parameter', resourceName: `FinanceApp/bccr/${name}` })),
    }));
    props.aggregatesTable.grantReadWriteData(this.apiFn);
    props.referenceTable.grantReadWriteData(this.apiFn);
    props.transactionsTable.grantReadWriteData(this.apiFn);
    props.ingestionTable.grantReadWriteData(this.apiFn);
    // 007 research R1: only ApiFn reads and writes investment transactions.
    props.investmentTxTable.grantReadWriteData(this.apiFn);

    // Private raw-ingest bucket. No CORS here (the Web stack sets it, research R13); objects
    // under raw/ and imports/ expire after 30 days.
    this.rawBucket = new Bucket(this, 'RawIngest', {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      // 006 research R8 (FR-013): SSE-S3, AES-256, stated so the synth test can hold it; no KMS key.
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
      lifecycleRules: [
        { prefix: 'raw/', expiration: Duration.days(30) },
        { prefix: 'imports/', expiration: Duration.days(30) },
      ],
    });
    // Includes s3:List* on the bucket and s3:DeleteObject* on its objects, which the held-email
    // count and Disconnect's purge of raw/<userId>/ need (006 research R8).
    this.rawBucket.grantReadWrite(this.apiFn);
    this.apiFn.addEnvironment('RAW_BUCKET', this.rawBucket.bucketName);

    this.importWorkerFn = this.lambda('ImportWorkerFn', 'import-worker.ts', {
      REFERENCE_TABLE: props.referenceTable.tableName,
      TRANSACTIONS_TABLE: props.transactionsTable.tableName,
      INGESTION_TABLE: props.ingestionTable.tableName,
      AGGREGATES_TABLE: props.aggregatesTable.tableName,
      RAW_BUCKET: this.rawBucket.bucketName,
    }, 3008, 60);
    props.aggregatesTable.grantReadWriteData(this.importWorkerFn);
    props.referenceTable.grantReadWriteData(this.importWorkerFn);
    props.transactionsTable.grantReadWriteData(this.importWorkerFn);
    props.ingestionTable.grantReadWriteData(this.importWorkerFn);
    this.rawBucket.grantReadWrite(this.importWorkerFn);
    this.rawBucket.addEventNotification(EventType.OBJECT_CREATED, new LambdaDestination(this.importWorkerFn), { prefix: 'imports/', suffix: '.csv' });

    this.httpApi = new HttpApi(this, 'HttpApi', { createDefaultStage: true });
    const authorizer = new HttpUserPoolAuthorizer('Cognito', this.userPool, {
      userPoolClients: [this.userPoolClient],
    });
    const integration = new HttpLambdaIntegration('ApiFnIntegration', this.apiFn);
    this.httpApi.addRoutes({ path: '/api/{proxy+}', methods: [HttpMethod.ANY], integration, authorizer });
    // The Gmail ingest routes authenticate their own bearer key, so they have no JWT authorizer.
    this.httpApi.addRoutes({ path: '/ingest/{proxy+}', methods: [HttpMethod.ANY], integration });

    this.apiUrl = this.httpApi.apiEndpoint;
    this.apiFn.addEnvironment('API_BASE_URL', this.apiUrl);
    new CfnOutput(this, 'ApiUrl', { value: this.apiUrl });
    new CfnOutput(this, 'UserPoolId', { value: this.userPool.userPoolId });
    new CfnOutput(this, 'UserPoolClientId', { value: this.userPoolClient.userPoolClientId });
    new CfnOutput(this, 'ApiFnName', { value: this.apiFn.functionName });
    new CfnOutput(this, 'ImportWorkerFnName', { value: this.importWorkerFn.functionName });
    new CfnOutput(this, 'RawBucketName', { value: this.rawBucket.bucketName });
  }

  /** A Lambda from the `api/` bundle, built with local esbuild (no Docker). */
  protected lambda(id: string, entryFile: string, environment: Record<string, string>, memorySize = 512, timeout = 15) {
    return new NodejsFunction(this, id, {
      entry: join(REPO, 'api', 'src', 'handlers', entryFile),
      handler: 'handler',
      runtime: Runtime.NODEJS_24_X,
      architecture: Architecture.ARM_64,
      memorySize,
      timeout: Duration.seconds(timeout),
      projectRoot: REPO,
      depsLockFilePath: join(REPO, 'package-lock.json'),
      environment: { NODE_OPTIONS: '--enable-source-maps', POWERTOOLS_SERVICE_NAME: 'finance-api', ...environment },
      logGroup: new LogGroup(this, `${id}Logs`, { retention: RetentionDays.ONE_MONTH, removalPolicy: RemovalPolicy.DESTROY }),
      bundling: {
        format: OutputFormat.ESM,
        target: 'node24',
        mainFields: ['module', 'main'],
        tsconfig: join(REPO, 'api', 'tsconfig.json'),
        externalModules: [],
        minify: true,
        sourceMap: true,
        banner: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);",
      },
    });
  }
}
