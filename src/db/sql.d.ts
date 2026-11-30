declare module '*.sql' {
  const sqlContent: string;
  export default sqlContent;
}

declare module './migrations/migrations' {
  import type { DrizzleMigrationBundle } from './migrate';
  const migrations: DrizzleMigrationBundle;
  export default migrations;
}
