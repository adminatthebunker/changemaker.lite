import pg from 'pg';
import * as schema from './schema';
export declare const db: import("drizzle-orm/node-postgres").NodePgDatabase<typeof schema> & {
    $client: pg.Pool;
};
export { schema };
export declare function closeDrizzleConnection(): Promise<void>;
//# sourceMappingURL=index.d.ts.map