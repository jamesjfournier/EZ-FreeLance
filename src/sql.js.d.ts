declare module 'sql.js' {
  type SqlValue = string | number | null | Uint8Array

  interface Statement {
    bind(values?: SqlValue[]): boolean
    step(): boolean
    getAsObject(): Record<string, SqlValue>
    free(): void
  }

  interface Database {
    run(sql: string, params?: SqlValue[]): Database
    exec(sql: string): void
    prepare(sql: string): Statement
    export(): Uint8Array
    close(): void
  }

  interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | null) => Database
  }

  function initSqlJs(config?: { locateFile?: (file: string) => string }): Promise<SqlJsStatic>
  export default initSqlJs
}
