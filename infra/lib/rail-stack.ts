/**
 *  EventBridge rate(1 min) ──► Ingest Lambda ──► Digitraffic (HTTPS)
 *                                   │
 *                                   ▼
 *                            MongoDB Atlas  ◄── URI in Secrets Manager
 *                                   ▲
 *  Browser ──► CloudFront ──/api/*──► HTTP API ──► API Lambda
 *                   └──── /* ──────► S3 (React build)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, type NodejsFunctionProps } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export interface RailStackProps extends StackProps {
  /** Secrets Manager secret (plain string) holding the Atlas connection URI. Created by hand, never in code. */
  mongoSecretName: string;
  /**
   * Reserve concurrency 1 for ingest so polls never overlap. New AWS accounts have a total
   * concurrency limit of 10 and can't reserve any. If deploy fails on this, set it false in cdk.json.
   */
  reserveIngestConcurrency: boolean;
  /**
   * true:  S3 + CloudFront serve the site, /api/* routed to the HTTP API (the production shape).
   * false: the API Lambda also serves the site from its bundle. Fallback for accounts that
   *        can't create CloudFront yet (new accounts need verification by AWS Support).
   */
  useCloudFront: boolean;
}

export class RailStack extends Stack {
  constructor(scope: Construct, id: string, props: RailStackProps) {
    super(scope, id, props);

    const mongoSecret = secretsmanager.Secret.fromSecretNameV2(this, 'MongoUri', props.mongoSecretName);

    const common: NodejsFunctionProps = {
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      depsLockFilePath: path.join(root, 'package-lock.json'),
      environment: {
        MONGODB_SECRET_ID: props.mongoSecretName,
        MONGODB_DB: 'rail',
        NODE_OPTIONS: '--enable-source-maps',
      },
      bundling: {
        sourceMap: true,
        target: 'node24',
        // Optional native/auth add-ons the mongodb driver tries to require; we don't use them.
        externalModules: [
          '@aws-sdk/*',
          'kerberos',
          'snappy',
          '@mongodb-js/zstd',
          'mongodb-client-encryption',
          'gcp-metadata',
          'socks',
          'aws4',
        ],
      },
    };

    // ── Ingest ────────────────────────────────────────────────────────────────
    const pollsPerInvocation = 2;
    const pollIntervalMs = 30_000;

    const ingestFn = new NodejsFunction(this, 'IngestFn', {
      ...common,
      entry: path.join(root, 'services/ingest/src/handler.ts'),
      timeout: Duration.seconds(90), // 2 polls + 30s sleep + headroom
      reservedConcurrentExecutions: props.reserveIngestConcurrency ? 1 : undefined,
      retryAttempts: 0, // a missed tick is fine; the next one catches up
      environment: {
        ...common.environment,
        POLLS_PER_INVOCATION: String(pollsPerInvocation),
        POLL_INTERVAL_MS: String(pollIntervalMs),
      },
      logGroup: new logs.LogGroup(this, 'IngestLogs', {
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    mongoSecret.grantRead(ingestFn);

    new events.Rule(this, 'IngestSchedule', {
      schedule: events.Schedule.rate(Duration.minutes(1)),
      targets: [new targets.LambdaFunction(ingestFn, { retryAttempts: 0 })],
    });

    // TODO(optional): CloudWatch alarm on ingestFn.metricErrors() and a metric filter on
    // `poll.failed` log lines → SNS email. "How would you know ingest is broken?" is a likely question.

    // ── API ───────────────────────────────────────────────────────────────────
    const webDist = path.join(root, 'apps/web/dist');
    const apiFn = new NodejsFunction(this, 'ApiFn', {
      ...common,
      entry: path.join(root, 'services/api/src/handler.ts'),
      timeout: Duration.seconds(10),
      ...(props.useCloudFront
        ? {}
        : {
            // Copy the React build into the Lambda bundle; the Hono app serves it at /.
            environment: { ...common.environment, STATIC_DIR: '/var/task/public' },
            bundling: {
              ...common.bundling,
              commandHooks: {
                beforeBundling: () => [],
                beforeInstall: () => [],
                afterBundling: (_inputDir: string, outputDir: string) => [`cp -R "${webDist}" "${outputDir}/public"`],
              },
            },
          }),
      logGroup: new logs.LogGroup(this, 'ApiLogs', {
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    mongoSecret.grantRead(apiFn);

    const httpApi = new apigw.HttpApi(this, 'HttpApi', {
      defaultIntegration: new HttpLambdaIntegration('ApiIntegration', apiFn),
    });

    new CfnOutput(this, 'ApiUrl', { value: httpApi.apiEndpoint });

    if (!props.useCloudFront) {
      new CfnOutput(this, 'SiteUrl', { value: httpApi.apiEndpoint });
      return;
    }

    // ── Web (S3 + CloudFront, /api/* routed to the HTTP API: same origin, no CORS) ──
    const siteBucket = new s3.Bucket(this, 'SiteBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const apiDomain = `${httpApi.apiId}.execute-api.${this.region}.amazonaws.com`;

    const distribution = new cloudfront.Distribution(this, 'Site', {
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(siteBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
      additionalBehaviors: {
        '/api/*': {
          origin: new origins.HttpOrigin(apiDomain),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          // Respect the API's Cache-Control (e.g. max-age=10 on /api/trains), vary on query string.
          cachePolicy: new cloudfront.CachePolicy(this, 'ApiCache', {
            defaultTtl: Duration.seconds(0),
            minTtl: Duration.seconds(0),
            maxTtl: Duration.seconds(60),
            queryStringBehavior: cloudfront.CacheQueryStringBehavior.all(),
          }),
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        },
      },
    });

    new s3deploy.BucketDeployment(this, 'DeploySite', {
      sources: [s3deploy.Source.asset(webDist)],
      destinationBucket: siteBucket,
      distribution,
      distributionPaths: ['/*'],
    });

    new CfnOutput(this, 'SiteUrl', { value: `https://${distribution.distributionDomainName}` });
  }
}
