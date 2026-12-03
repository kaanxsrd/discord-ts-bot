import { groundworkTables } from '@vantedev/groundwork/schema';

/**
 * groundwork's tables, next to yours. To use another module, add its table here
 * (`rateLimits`, `counters`, `bursts`, `apiKeys`, `idempotencyKeys`), then run
 * `bun db:generate` and `bun db:migrate`.
 */
export const { auditLog, jobs, jobSchedules, settings } = groundworkTables();
