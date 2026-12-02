import { App, DefaultStackSynthesizer } from 'aws-cdk-lib';
import { WebStack } from '../lib/web-stack';

const app = new App();
const env = { region: 'us-east-2', account: process.env.CDK_DEFAULT_ACCOUNT };
// No BootstrapVersion parameter: it is an SSM parameter reference, and docs/aws-environment.md
// asks that no template mention AWS::SSM::Parameter.
const synthesizer = () => new DefaultStackSynthesizer({ generateBootstrapVersionRule: false });
new WebStack(app, 'FinanceAppP3Web', { env, synthesizer: synthesizer() });
