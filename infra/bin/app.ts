import { App } from 'aws-cdk-lib';
import { RailStack } from '../lib/rail-stack.js';

const app = new App();

new RailStack(app, 'RailTelemetryDemo', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    // Keep Lambda and the Atlas cluster in the same region to keep DB latency low.
    region: process.env.CDK_DEFAULT_REGION ?? 'ap-southeast-2',
  },
  mongoSecretName: app.node.tryGetContext('mongoSecretName'),
  reserveIngestConcurrency: app.node.tryGetContext('reserveIngestConcurrency') !== false,
  useCloudFront: app.node.tryGetContext('useCloudFront') !== false,
});
