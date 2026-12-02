import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import { HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { AccountRecovery, UserPool, type UserPoolClient } from 'aws-cdk-lib/aws-cognito';
import type { ITable } from 'aws-cdk-lib/aws-dynamodb';
import { Architecture, Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import type { Construct } from 'constructs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');

export interface ApiStackProps extends StackProps {
  readonly referenceTable: ITable;
  readonly transactionsTable: ITable;
}

/** `FinanceAppP3Api`: Cognito, the HTTP API with its JWT authorizer, and `ApiFn` (research R11, R15). */
export class ApiStack extends Stack {
  readonly apiUrl: string;
  readonly userPool: UserPool;
  readonly userPoolClient: UserPoolClient;
  readonly apiFn: NodejsFunction;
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
    });
    props.referenceTable.grantReadWriteData(this.apiFn);
    props.transactionsTable.grantReadWriteData(this.apiFn);

    this.httpApi = new HttpApi(this, 'HttpApi', { createDefaultStage: true });
    const authorizer = new HttpUserPoolAuthorizer('Cognito', this.userPool, {
      userPoolClients: [this.userPoolClient],
    });
    this.httpApi.addRoutes({
      path: '/api/{proxy+}',
      methods: [HttpMethod.ANY],
      integration: new HttpLambdaIntegration('ApiFnIntegration', this.apiFn),
      authorizer,
    });

    this.apiUrl = this.httpApi.apiEndpoint;
    new CfnOutput(this, 'ApiUrl', { value: this.apiUrl });
    new CfnOutput(this, 'UserPoolId', { value: this.userPool.userPoolId });
    new CfnOutput(this, 'UserPoolClientId', { value: this.userPoolClient.userPoolClientId });
    new CfnOutput(this, 'ApiFnName', { value: this.apiFn.functionName });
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
