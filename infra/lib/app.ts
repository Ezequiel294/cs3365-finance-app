import { App, DefaultStackSynthesizer } from 'aws-cdk-lib';
import { ApiStack } from './api-stack';
import { DataStack } from './data-stack';
import { WebStack } from './web-stack';

/** Builds the three Part 3 stacks; outputs flow Data → Api → Web only (research R15). */
export function buildApp(app = new App()): App {
  const env = { region: 'us-east-2', account: process.env.CDK_DEFAULT_ACCOUNT };
  // No BootstrapVersion parameter: its type names AWS::SSM::Parameter, and
  // docs/aws-environment.md asks that no template mention it.
  const synthesizer = () => new DefaultStackSynthesizer({ generateBootstrapVersionRule: false });

  const data = new DataStack(app, 'FinanceAppP3Data', { env, synthesizer: synthesizer() });
  const api = new ApiStack(app, 'FinanceAppP3Api', {
    env,
    synthesizer: synthesizer(),
    referenceTable: data.referenceTable,
    transactionsTable: data.transactionsTable,
    ingestionTable: data.ingestionTable,
    aggregatesTable: data.aggregatesTable,
    investmentTxTable: data.investmentTxTable,
  });
  new WebStack(app, 'FinanceAppP3Web', {
    env,
    synthesizer: synthesizer(),
    appEnvironment: {
      API_BASE_URL: api.apiUrl,
      COGNITO_CLIENT_ID: api.userPoolClient.userPoolClientId,
      COGNITO_REGION: 'us-east-2',
    },
    rawBucketName: api.rawBucket.bucketName,
    rawBucketArn: api.rawBucket.bucketArn,
  });
  return app;
}
