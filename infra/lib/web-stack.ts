import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import type { CfnFunction } from 'aws-cdk-lib/aws-lambda';
import { NextjsGlobalFunctions } from 'cdk-nextjs';
import type { Construct } from 'constructs';
import { join } from 'node:path';

export interface WebStackProps extends StackProps {
  /** Environment variables the Next.js server reads at runtime (never secrets). */
  readonly appEnvironment?: Record<string, string>;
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
    new CfnOutput(this, 'AppUrl', { value: nextjs.url });
  }
}
