import type { ConnectionOptions } from "node:tls";

// TLS for PostgreSQL connections, for managed databases that require it (Amazon
// RDS for PostgreSQL 15+ refuses plaintext by default). Off unless
// POSTGRES_SSL=true, since the bundled Postgres container doesn't serve TLS.
//
// The server certificate is always verified. To trust a private CA, such as
// RDS's, point Node at its bundle with NODE_EXTRA_CA_CERTS.
//
// drizzle.config.ts repeats this check for migrations; keep them in step.
export function getPostgresSsl(env: NodeJS.ProcessEnv = process.env): ConnectionOptions | false {
  return env.POSTGRES_SSL === "true" ? { rejectUnauthorized: true } : false;
}
