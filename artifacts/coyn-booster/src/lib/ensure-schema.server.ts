import type { Pool } from "pg";

export function createSchemaInitializer(ddl: string): (pool: Pool) => Promise<void> {
  const pending = new WeakMap<Pool, Promise<void>>();
  return (pool) => {
    let result = pending.get(pool);
    if (!result) {
      result = pool.query(ddl).then(() => {}).catch((error: unknown) => {
        pending.delete(pool);
        throw error;
      });
      pending.set(pool, result);
    }
    return result;
  };
}
