// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  app(input) {
    return {
      name: 'graphql-api',
      home: 'aws',
      providers: {
        aws: {
          version: '7.41.0',
          region: 'ap-northeast-2',
        },
      },
      removal: input?.stage === 'prod' ? 'retain' : 'remove',
      protect: input?.stage === 'prod',
    };
  },
  async run() {
    // SST 4.17.2's runtime type predates Node.js 26. SST passes the runtime through
    // to the pinned AWS provider when deploying these prebuilt bundles.
    const lambdaRuntime = 'nodejs26.x' as NonNullable<ConstructorParameters<typeof sst.aws.Function>[1]['runtime']>;
    const environment = {
      INFRA_ENV: process.env.INFRA_ENV!,
      RUNNING_ENV: process.env.RUNNING_ENV!,
      DATABASE_URL: process.env.DATABASE_URL!,
      FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID!,
      FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY!,
      FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL!,
      MONGODB_URI: process.env.MONGODB_URI!,
      CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME!,
      CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY!,
      CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET!,
      OPEN_ROUTER_API_KEY: process.env.OPEN_ROUTER_API_KEY!,
      BRAVE_API_KEY: process.env.BRAVE_API_KEY ?? '',
      CURSOR_SIGNATURE_SECRET: process.env.CURSOR_SIGNATURE_SECRET!,
      VOTE_IP_SALT: process.env.VOTE_IP_SALT!,
      VISUAL_VIEW_IP_SALT: process.env.VISUAL_VIEW_IP_SALT ?? process.env.VOTE_IP_SALT ?? '',
      VISUAL_FLOW_WRITES_ENABLED: process.env.VISUAL_FLOW_WRITES_ENABLED ?? 'false',
      PRODUCT_VISIBILITY_WRITES_ENABLED: process.env.PRODUCT_VISIBILITY_WRITES_ENABLED ?? 'false',
    };

    function createJobQueue(name: string, workerTimeoutMinutes: number) {
      const retainOnDelete = $app.stage === 'prod';
      const deadLetter = new sst.aws.Queue(
        `${name}DeadLetterQueue`,
        { transform: { queue: { messageRetentionSeconds: 14 * 24 * 60 * 60 } } },
        { retainOnDelete }
      );
      const source = new sst.aws.Queue(`${name}Queue`, {
        visibilityTimeout: `${workerTimeoutMinutes * 6} minutes`,
        dlq: { queue: deadLetter.arn, retry: 5 },
        transform: { queue: { messageRetentionSeconds: 4 * 24 * 60 * 60 } },
      });
      const allowPolicy = new aws.sqs.RedriveAllowPolicy(
        `${name}DeadLetterRedriveAllowPolicy`,
        {
          queueUrl: deadLetter.url,
          redriveAllowPolicy: source.arn.apply(arn =>
            JSON.stringify({ redrivePermission: 'byQueue', sourceQueueArns: [arn] })
          ),
        },
        { retainOnDelete }
      );
      return {
        source,
        output: {
          source: {
            url: source.url,
            arn: source.arn,
            messageRetentionSeconds: source.nodes.queue.messageRetentionSeconds,
            visibilityTimeoutSeconds: source.nodes.queue.visibilityTimeoutSeconds,
            redrivePolicy: source.nodes.queue.redrivePolicy,
          },
          deadLetter: {
            url: deadLetter.url,
            arn: deadLetter.arn,
            messageRetentionSeconds: deadLetter.nodes.queue.messageRetentionSeconds,
            redriveAllowPolicy: allowPolicy.redriveAllowPolicy,
          },
        },
      };
    }

    const llmWorkerTimeoutMinutes = 5;
    const contentSyncWorkerTimeoutMinutes = 1;
    const { source: translationQueue, output: translationQueueOutput } = createJobQueue(
      'Translation',
      llmWorkerTimeoutMinutes
    );

    const translationWorker = new sst.aws.Function('TranslationWorker', {
      handler: 'translation-worker.handler',
      bundle: '.build/lambda',
      runtime: lambdaRuntime,
      architecture: 'arm64',
      timeout: `${llmWorkerTimeoutMinutes} minutes`,
      logging: { retention: '1 week' },
      permissions: [
        {
          actions: [
            'sqs:ChangeMessageVisibility',
            'sqs:DeleteMessage',
            'sqs:GetQueueAttributes',
            'sqs:GetQueueUrl',
            'sqs:ReceiveMessage',
          ],
          resources: [translationQueue.arn],
        },
      ],
      environment,
    });

    translationQueue.subscribe(translationWorker.arn, { batch: { size: 1 } });

    const { source: productDescriptionQueue, output: productDescriptionQueueOutput } = createJobQueue(
      'ProductDescription',
      llmWorkerTimeoutMinutes
    );
    const { source: productResearchQueue, output: productResearchQueueOutput } = createJobQueue(
      'ProductResearch',
      llmWorkerTimeoutMinutes
    );

    const productDescriptionWorker = new sst.aws.Function('ProductDescriptionWorker', {
      handler: 'product-description-worker.handler',
      bundle: '.build/lambda',
      runtime: lambdaRuntime,
      architecture: 'arm64',
      timeout: `${llmWorkerTimeoutMinutes} minutes`,
      logging: { retention: '1 week' },
      permissions: [
        {
          actions: [
            'sqs:ChangeMessageVisibility',
            'sqs:DeleteMessage',
            'sqs:GetQueueAttributes',
            'sqs:GetQueueUrl',
            'sqs:ReceiveMessage',
          ],
          resources: [productDescriptionQueue.arn],
        },
      ],
      environment,
    });

    productDescriptionQueue.subscribe(productDescriptionWorker.arn, { batch: { size: 1 } });

    const productResearchWorker = new sst.aws.Function('ProductResearchWorker', {
      handler: 'product-research-worker.handler',
      bundle: '.build/lambda',
      runtime: lambdaRuntime,
      architecture: 'arm64',
      timeout: `${llmWorkerTimeoutMinutes} minutes`,
      logging: { retention: '1 week' },
      permissions: [
        {
          actions: [
            'sqs:ChangeMessageVisibility',
            'sqs:DeleteMessage',
            'sqs:GetQueueAttributes',
            'sqs:GetQueueUrl',
            'sqs:ReceiveMessage',
          ],
          resources: [productResearchQueue.arn],
        },
      ],
      environment,
    });

    productResearchQueue.subscribe(productResearchWorker.arn, { batch: { size: 1 } });

    const { source: contentSyncQueue, output: contentSyncQueueOutput } = createJobQueue(
      'ProductContentSync',
      contentSyncWorkerTimeoutMinutes
    );
    const contentSyncWorker = new sst.aws.Function('ProductContentSyncWorker', {
      handler: 'product-content-sync-worker.handler',
      bundle: '.build/lambda',
      runtime: lambdaRuntime,
      architecture: 'arm64',
      timeout: `${contentSyncWorkerTimeoutMinutes} minutes`,
      logging: { retention: '1 week' },
      environment,
      permissions: [
        {
          actions: [
            'sqs:ChangeMessageVisibility',
            'sqs:DeleteMessage',
            'sqs:GetQueueAttributes',
            'sqs:GetQueueUrl',
            'sqs:ReceiveMessage',
          ],
          resources: [contentSyncQueue.arn],
        },
      ],
    });
    contentSyncQueue.subscribe(contentSyncWorker.arn, { batch: { size: 1 } });

    const screenshotCleanupQueue = new sst.aws.Queue('ScreenshotCleanupQueue', {
      visibilityTimeout: '2 minutes',
    });
    const screenshotCleanupWorker = new sst.aws.Function('ScreenshotCleanupWorker', {
      handler: 'screenshot-cleanup-worker.handler',
      bundle: '.build/lambda',
      runtime: lambdaRuntime,
      architecture: 'arm64',
      timeout: '1 minute',
      logging: { retention: '1 week' },
      environment,
      permissions: [
        {
          actions: [
            'sqs:ChangeMessageVisibility',
            'sqs:DeleteMessage',
            'sqs:GetQueueAttributes',
            'sqs:GetQueueUrl',
            'sqs:ReceiveMessage',
          ],
          resources: [screenshotCleanupQueue.arn],
        },
      ],
    });
    screenshotCleanupQueue.subscribe(screenshotCleanupWorker.arn, {
      batch: { size: 1 },
    });

    const jobRecoveryTick = new sst.aws.CronV2('JobRecoveryTick', {
      schedule: 'rate(1 minute)',
      function: {
        handler: 'job-recovery-tick.handler',
        bundle: '.build/lambda',
        runtime: lambdaRuntime,
        architecture: 'arm64',
        timeout: '1 minute',
        environment: {
          ...environment,
          SCREENSHOT_CLEANUP_QUEUE_URL: screenshotCleanupQueue.url,
          PRODUCT_CONTENT_SYNC_QUEUE_URL: contentSyncQueue.url,
          TRANSLATION_QUEUE_URL: translationQueue.url,
          PRODUCT_DESCRIPTION_QUEUE_URL: productDescriptionQueue.url,
          PRODUCT_RESEARCH_QUEUE_URL: productResearchQueue.url,
        },
        permissions: [
          {
            actions: ['sqs:SendMessage'],
            resources: [
              screenshotCleanupQueue.arn,
              contentSyncQueue.arn,
              translationQueue.arn,
              productDescriptionQueue.arn,
              productResearchQueue.arn,
            ],
          },
        ],
      },
    });

    // SST는 설정 파일의 최상위 import를 허용하지 않는다.
    const { createHmac } = await import('node:crypto');
    // A public function URL also accepts direct requests, so forwarded addresses need proof of origin.
    const questionKey = createHmac('sha256', environment.VOTE_IP_SALT).update('magazine-viewer-v1').digest('hex');
    const router = new sst.aws.Router('GraphqlRouter', {
      edge: {
        viewerRequest: {
          injection: $util.secret(`if(event.request.method==='POST'){
            var ip=event.viewer.ip;
            var proof=require('crypto').createHmac('sha256','${questionKey}');
            proof.update(ip);
            event.request.headers['x-darun-question-viewer']={value:ip+','+proof.digest('hex')};
          }`),
        },
      },
      domain: {
        name: 'api.darun.io',
        dns: false,
        cert: 'arn:aws:acm:us-east-1:533267434214:certificate/5c2bbe3c-862b-417d-8ca4-1f372b4bbb5a',
      },
    });

    const _graphqlHandler = new sst.aws.Function('GraphqlHandler', {
      handler: 'graphql.handler',
      bundle: '.build/lambda',
      runtime: lambdaRuntime,
      architecture: 'arm64',
      timeout: '30 seconds',
      logging: { retention: '1 week' },
      permissions: [
        {
          actions: ['sqs:SendMessage'],
          resources: [translationQueue.arn, productDescriptionQueue.arn, productResearchQueue.arn],
        },
      ],
      environment: {
        ...environment,
        TRANSLATION_QUEUE_URL: translationQueue.url,
        PRODUCT_DESCRIPTION_QUEUE_URL: productDescriptionQueue.url,
        PRODUCT_RESEARCH_QUEUE_URL: productResearchQueue.url,
      },
      url: {
        cors: {
          allowOrigins: [
            'https://www.darun.io',
            'https://admin.darun.io',
            'https://visual.darun.io',
            'http://localhost:3000',
            'http://localhost:3001',
            'http://localhost:3002',
            'http://localhost:3003',
          ],
          allowMethods: ['GET', 'POST'],
          allowHeaders: [
            'authorization',
            'content-type',
            'sentry-trace',
            'baggage',
            'x-darun-sibling-md',
            'x-apollo-operation-name',
            'apollo-require-preflight',
          ],
          allowCredentials: true,
        },
        router: {
          instance: router,
        },
      },
    });

    return {
      api: router.url,
      jobRecoveryScheduleArn: jobRecoveryTick.nodes.schedule.arn,
      jobQueues: {
        translation: translationQueueOutput,
        productDescription: productDescriptionQueueOutput,
        productResearch: productResearchQueueOutput,
        productContentSync: contentSyncQueueOutput,
      },
    };
  },
});
