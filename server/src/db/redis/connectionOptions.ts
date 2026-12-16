import type { RedisOptions } from "ioredis";

// Where and how to connect to Redis, from the environment. Separate from
// redis.ts, which opens connections as soon as it is imported.
//
// REDIS_TLS=true is for managed services that require TLS, such as Amazon
// ElastiCache with in-transit encryption; the bundled Redis container doesn't
// serve it. The server certificate is always verified; trust a private CA with
// NODE_EXTRA_CA_CERTS. REDIS_USERNAME selects an ACL user; without it the
// password authenticates the default user.
export function getRedisConnectionOptions(
  env: NodeJS.ProcessEnv = process.env
): Pick<RedisOptions, "host" | "port" | "username" | "password" | "tls"> {
  return {
    host: env.REDIS_HOST || "localhost",
    port: parseInt(env.REDIS_PORT || "6379", 10),
    ...(env.REDIS_USERNAME ? { username: env.REDIS_USERNAME } : {}),
    ...(env.REDIS_PASSWORD ? { password: env.REDIS_PASSWORD } : {}),
    ...(env.REDIS_TLS === "true" ? { tls: { rejectUnauthorized: true } } : {}),
  };
}
