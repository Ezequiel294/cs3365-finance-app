# AWS Environment

These are the constraints of the AWS account Finance App is deployed to. They were written
for the Part 2 one-shot runs (the full prompt is at the `part2-final` tag, in
`one-shot/prompt-agent-a.md`) and still hold in Part 3. The constitution and every plan must
work within them.

## Account and Region

- A personal AWS account on the AWS Free plan.
- Only `us-east-2` is allowed. `us-east-1` and every other Region are blocked by the
  account's guardrails. CloudFront works because it is global.
- That rules out custom domains, ACM certificates, Lambda@Edge, and WAF on CloudFront. The
  app uses its default `*.cloudfront.net` domain.

## Credentials

Deploys run on Keisy's machine with the `finance-agent` profile, which lives in non-standard
files. Every command that talks to AWS (`aws`, `npx cdk`, or a script that uses the AWS SDK)
needs these variables in front of it:

```
AWS_CONFIG_FILE=/Users/keisynf/.finance-aws/config AWS_SHARED_CREDENTIALS_FILE=/Users/keisynf/.finance-aws/credentials AWS_PROFILE=finance-agent AWS_REGION=us-east-2 <command>
```

- Check the credentials first with `aws sts get-caller-identity`. The ARN must contain
  `assumed-role/FinanceAgentDevRole`.
- If an `aws` CLI command fails with an error about `.aws/cli/cache` or "Operation not
  permitted", also put `HOME=/Users/keisynf/.finance-aws` in front of that `aws` command
  only, never in front of `npm`, `npx`, `cdk`, or `node`. Use absolute paths:
  `HOME=$HOME/... AWS_CONFIG_FILE=$HOME/...` expands the second `$HOME` to the new value.
- An agent must never open, print, copy, or change the credential files, or use any other
  profile.

## What the role can do

`FinanceAgentDevRole` can:

- read almost everything in the account;
- deploy through CDK by assuming the CDK bootstrap roles (`cdk-hnb659fds-*`). CDK is already
  bootstrapped in `us-east-2`, so `cdk bootstrap` is never run;
- invoke Lambda functions whose names start with `FinanceApp`;
- call `PutItem`, `UpdateItem`, `DeleteItem`, and `BatchWriteItem` on DynamoDB tables whose
  names start with `FinanceApp`;
- call `PutObject` and `DeleteObject` in S3 buckets whose names start with `financeapp`.

It cannot change IAM, create Cognito users, or create resources outside CloudFormation.
Signed-in flows are tested by signing up through the app.

## What a stack may contain

CloudFormation deploys with a restricted policy. It allows:

- Lambda, DynamoDB, S3, CloudFront (including CloudFront Functions), and API Gateway;
- Cognito user pools;
- CloudWatch Logs and metrics;
- reading SSM parameters;
- IAM roles whose names start with `FinanceApp`.

Anything else fails to deploy. That includes VPCs, EC2, NAT gateways, SQS, SNS, EventBridge,
Step Functions, SES, KMS keys, Secrets Manager, WAF, Route 53, ACM, and **creating** SSM
parameters. Use on-demand and serverless options only, never provisioned capacity.

### Known issue: `cdk-nextjs` creates an SSM parameter

`NextjsGlobalFunctions` creates an `AWS::SSM::Parameter` (`DistributionIdParameter`) that
holds the CloudFront distribution ID, and the deploy policy cannot create it. If it reaches
CloudFormation, the web stack fails with `Access denied for operation 'PutParameter'`. Its
rollback then ends in `ROLLBACK_FAILED`, which cannot be recovered from. Agent B's web stack
failed this way twice in Part 2.

Remove the parameter right after creating the construct (here named `nextjs`), before the
first deploy:

```ts
// import type { CfnFunction } from 'aws-cdk-lib/aws-lambda';
nextjs.node.tryRemoveChild('DistributionIdParameter');
nextjs.node.tryRemoveChild('InvalidationPolicy');
for (const group of nextjs.nextjsFunctions.functionGroups) {
  (group.function.node.defaultChild as CfnFunction).addPropertyDeletionOverride(
    'Environment.Variables.CDK_NEXTJS_DISTRIBUTION_ID_PARAM_NAME',
  );
}
```

Then run `cdk synth` and confirm that no template contains `AWS::SSM::Parameter` before
running `cdk deploy`.

## Naming

- Stack, table, function, and role names start with the stack prefix. The permissions above
  depend on it. Part 2 used `FinanceAppA<n>` and `FinanceAppB<n>`; Part 3 needs its own
  prefix, chosen in the plan (for example `FinanceAppP3Data`, `FinanceAppP3Api`,
  `FinanceAppP3Web`).
- Do not set physical names (`tableName`, `functionName`, `bucketName`, `roleName`, and
  similar) on any resource. CDK generates them from the stack name.
- Never touch stacks with another prefix, or the `CDKToolkit` stack.

## Configuration in Parameter Store (`us-east-2`)

| Parameter | Type | Contents |
|---|---|---|
| `/FinanceApp/bccr/endpoint` | String | BCCR base URL, up to and including `/indicadoresEconomicos` |
| `/FinanceApp/bccr/indicator` | String | The exchange-rate indicator code |
| `/FinanceApp/bccr/token` | SecureString | The BCCR bearer token |

Lambdas that need them get `ssm:GetParameter` and `ssm:GetParameters` on `/FinanceApp/bccr/*`
and `/FinanceApp/prices/*`. Only the parameter names are passed as environment variables,
and the values are read at runtime, with decryption for SecureStrings.

## Secrets

The repository is public. A secret never goes in code, a file, an environment variable, or a
log. The BCCR token's value is never read, printed, logged, or stored, and the BCCR client is
tested with a mocked HTTP response.

## Deploying

```
<variables above> npx cdk deploy --all --require-approval never
```

- A first deploy of the web stack takes 10 to 20 minutes because of CloudFront. Run it in the
  background with its output in a log file, and never start a second deploy while one is
  running.
- If a deploy fails because a service or permission is not allowed, don't work around the
  restriction. Record the exact error, and change the approach if the design allows it.

## Tooling on the deploy machine

- Node.js 24, TypeScript. Docker is not available, and the design does not need it.
- The machine's default npm registry is a private mirror that does not work for this
  project. Every npm project or workspace needs an `.npmrc` containing
  `registry=https://registry.npmjs.org/`.

## Cleaning up

`npx cdk destroy --all` with the same variables, from the CDK app's directory.

- Tables with `RemovalPolicy.RETAIN` stay behind and have to be deleted from the DynamoDB
  console.
- Deleting a web stack fails while `FinanceCdkExecutionPolicy` lacks
  `application-autoscaling:*`, because the `cdk-nextjs` cache table cannot be deregistered.
  Retain the cache table on the retry if its deletion fails.
- S3 refuses to delete a bucket that still holds objects. Empty the static-assets bucket
  first.
