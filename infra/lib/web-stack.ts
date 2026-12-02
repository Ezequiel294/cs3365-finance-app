import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib';
import { AwsCustomResource, AwsCustomResourcePolicy, PhysicalResourceId } from 'aws-cdk-lib/custom-resources';
import type { CfnFunction } from 'aws-cdk-lib/aws-lambda';
import { NextjsGlobalFunctions } from 'cdk-nextjs';
import type { Construct } from 'constructs';
import { join } from 'node:path';

export interface WebStackProps extends StackProps {
  readonly appEnvironment?: Record<string, string>;
  /** ARN and name of the raw-ingest bucket, so the Web stack can set its CORS rule (R13). */
  readonly rawBucketName?: string;
  readonly rawBucketArn?: string;
}

export class WebStack extends Stack {
  readonly url: string;

  constructor(scope: Construct, id: string, props: WebStackProps = {}) {
    super(scope, id, props);

    const nextjs = new NextjsGlobalFunctions(this, 'Nextjs', {
      buildDirectory: join(__dirname, '..', '..'),
      overrides: {
        nextjsFunctions: {
          functionProps: { environment: { ...(props.appEnvironment ?? {}) } },
        },
      },
    });

    // docs/aws-environment.md: the deploy policy cannot create SSM parameters, so the
    // distribution-id parameter, its policy, and the variable naming it are removed.
    nextjs.node.tryRemoveChild('DistributionIdParameter');
    nextjs.node.tryRemoveChild('InvalidationPolicy');
    for (const group of nextjs.nextjsFunctions.functionGroups) {
      (group.function.node.defaultChild as CfnFunction).addPropertyDeletionOverride(
        'Environment.Variables.CDK_NEXTJS_DISTRIBUTION_ID_PARAM_NAME',
      );
    }

    this.url = nextjs.url;

    // The Web stack knows the CloudFront domain, so it owns the whole CORS rule (research R13).
    // PutBucketCors replaces the whole configuration, so both allowed origins are set here.
    if (props.rawBucketName && props.rawBucketArn) {
      const origin = `https://${nextjs.nextjsDistribution.distribution.domainName}`;
      const cors = {
        CORSRules: [
          {
            AllowedMethods: ['POST'],
            AllowedOrigins: [origin, 'http://localhost:3000'],
            AllowedHeaders: ['*'],
            MaxAgeSeconds: 3000,
          },
        ],
      };
      new AwsCustomResource(this, 'RawBucketCors', {
        onCreate: {
          service: 'S3',
          action: 'putBucketCors',
          parameters: { Bucket: props.rawBucketName, CORSConfiguration: cors },
          physicalResourceId: PhysicalResourceId.of(`${props.rawBucketName}-cors`),
        },
        onUpdate: {
          service: 'S3',
          action: 'putBucketCors',
          parameters: { Bucket: props.rawBucketName, CORSConfiguration: cors },
          physicalResourceId: PhysicalResourceId.of(`${props.rawBucketName}-cors`),
        },
        onDelete: {
          service: 'S3',
          action: 'deleteBucketCors',
          parameters: { Bucket: props.rawBucketName },
        },
        policy: AwsCustomResourcePolicy.fromSdkCalls({ resources: [props.rawBucketArn] }),
        timeout: Duration.minutes(2),
        installLatestAwsSdk: false,
      });
    }

    new CfnOutput(this, 'AppUrl', { value: nextjs.url });
  }
}
