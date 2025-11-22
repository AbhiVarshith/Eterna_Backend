import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';

describe('Queue Behavior', () => {
    let testQueue: Queue;
    let testWorker: Worker;
    let redis: Redis;

    beforeAll(async () => {
        redis = new Redis({
            host: process.env.REDIS_HOST || 'localhost',
            port: parseInt(process.env.REDIS_PORT || '6379'),
            maxRetriesPerRequest: null,
        });

        testQueue = new Queue('test-queue', { connection: redis });

        // Clean up any existing jobs
        await testQueue.obliterate({ force: true });
    });

    afterAll(async () => {
        await testWorker?.close();
        await testQueue?.close();
        await redis?.quit();
    });

    describe('Job Processing', () => {
        it('should add and process jobs successfully', async () => {
            let processedCount = 0;

            testWorker = new Worker(
                'test-queue',
                async (job) => {
                    processedCount++;
                    return { success: true, data: job.data };
                },
                { connection: redis }
            );

            await testQueue.add('test-job', { orderId: 'test-123' });

            // Wait for processing
            await new Promise((resolve) => setTimeout(resolve, 500));

            expect(processedCount).toBe(1);
        });

        it('should handle concurrent jobs', async () => {
            const processedJobs: string[] = [];

            testWorker = new Worker(
                'test-queue',
                async (job) => {
                    processedJobs.push(job.id!);
                    await new Promise((resolve) => setTimeout(resolve, 100));
                    return { success: true };
                },
                {
                    connection: redis,
                    concurrency: 3, // Process 3 concurrent jobs
                }
            );

            // Add 5 jobs
            const jobs = await Promise.all([
                testQueue.add('job', { id: '1' }),
                testQueue.add('job', { id: '2' }),
                testQueue.add('job', { id: '3' }),
                testQueue.add('job', { id: '4' }),
                testQueue.add('job', { id: '5' }),
            ]);

            // Wait for all jobs to complete
            await new Promise((resolve) => setTimeout(resolve, 1000));

            expect(processedJobs.length).toBe(5);
        });

        it('should implement exponential backoff on retry', async () => {
            const attemptTimestamps: number[] = [];

            testWorker = new Worker(
                'test-queue',
                async (job) => {
                    attemptTimestamps.push(Date.now());

                    if (job.attemptsMade < 2) {
                        throw new Error('Simulated failure');
                    }

                    return { success: true };
                },
                {
                    connection: redis,
                }
            );

            await testQueue.add(
                'retry-job',
                { id: 'retry-test' },
                {
                    attempts: 3,
                    backoff: {
                        type: 'exponential',
                        delay: 100,
                    },
                }
            );

            // Wait for retries
            await new Promise((resolve) => setTimeout(resolve, 2000));

            expect(attemptTimestamps.length).toBeGreaterThanOrEqual(2);

            // Check that delays increase (exponential backoff)
            if (attemptTimestamps.length >= 3) {
                const delay1 = attemptTimestamps[1] - attemptTimestamps[0];
                const delay2 = attemptTimestamps[2] - attemptTimestamps[1];

                expect(delay2).toBeGreaterThan(delay1);
            }
        });
    });

    describe('Rate Limiting', () => {
        it('should respect rate limits', async () => {
            const processTimestamps: number[] = [];

            testWorker = new Worker(
                'test-queue',
                async (job) => {
                    processTimestamps.push(Date.now());
                    return { success: true };
                },
                {
                    connection: redis,
                    limiter: {
                        max: 5, // Max 5 jobs
                        duration: 1000, // Per 1 second
                    },
                }
            );

            // Add 10 jobs rapidly
            for (let i = 0; i < 10; i++) {
                await testQueue.add('rate-test', { id: i });
            }

            // Wait for processing
            await new Promise((resolve) => setTimeout(resolve, 2500));

            expect(processTimestamps.length).toBe(10);

            // First 5 should process quickly, next 5 after rate limit window
            const firstFiveTime = processTimestamps[4] - processTimestamps[0];
            expect(firstFiveTime).toBeLessThan(500);
        });
    });

    describe('Failed Jobs', () => {
        it('should move to failed queue after max retries', async () => {
            testWorker = new Worker(
                'test-queue',
                async () => {
                    throw new Error('Permanent failure');
                },
                {
                    connection: redis,
                }
            );

            await testQueue.add(
                'fail-job',
                { id: 'will-fail' },
                {
                    attempts: 2,
                    backoff: {
                        type: 'exponential',
                        delay: 50,
                    },
                }
            );

            // Wait for retries to exhaust
            await new Promise((resolve) => setTimeout(resolve, 1000));

            const failedCount = await testQueue.getFailedCount();
            expect(failedCount).toBeGreaterThan(0);
        });
    });
});
