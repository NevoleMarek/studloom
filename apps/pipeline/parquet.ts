import { DuckDBConnection } from "@duckdb/node-api";

export async function withConnection<T>(action: (connection: DuckDBConnection) => Promise<T>) {
  const connection = await DuckDBConnection.create();
  try {
    return await action(connection);
  } finally {
    connection.closeSync();
  }
}
