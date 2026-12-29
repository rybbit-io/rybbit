import { OIDC_PROVIDER_ID } from "@rybbit/shared";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { genericOAuth } from "better-auth/plugins";
import cluster from "node:cluster";
import { createServiceLogger } from "./logger/logger.js";

export { OIDC_PROVIDER_ID };

const DEFAULT_SCOPES = ["openid", "email", "profile"];

const TOKEN_AUTH_METHODS = ["client_secret_basic", "client_secret_post"] as const;
type TokenAuthMethod = (typeof TOKEN_AUTH_METHODS)[number];

// How long sign-in waits for the provider's discovery document at startup.
// better-auth waits for every plugin before it answers any auth request, so a
// provider that never answers would otherwise hold up password sign-in too.
const DISCOVERY_TIMEOUT_MS = 10_000;

/** A problem with the OIDC_* environment variables, which the operator has to fix. */
export class OidcConfigError extends Error {
  override name = "OidcConfigError";
}

export interface OidcConfig {
  providerName: string;
  clientId: string;
  clientSecret: string;
  discoveryUrl: string;
  scopes: string[];
  tokenAuthMethod: TokenAuthMethod;
  allowInsecureDiscovery: boolean;
}

/**
 * Reads the optional OpenID Connect login from the environment.
 *
 * Returns null when none of the OIDC_* variables that describe the provider is
 * set. Setting only some of them is a misconfiguration and throws, so a
 * missing or misspelled variable can't silently leave the login button off.
 */
export function getOidcConfig(env: NodeJS.ProcessEnv = process.env): OidcConfig | null {
  const clientId = env.OIDC_CLIENT_ID?.trim() || "";
  const clientSecret = env.OIDC_CLIENT_SECRET?.trim() || "";
  const discoveryUrl = env.OIDC_DISCOVERY_URL?.trim() || "";
  const providerName = env.OIDC_PROVIDER_NAME?.trim() || "";
  const scopesValue = env.OIDC_SCOPES?.trim() || "";
  const tokenAuthMethod = env.OIDC_TOKEN_AUTH_METHOD?.trim() || "";
  const allowInsecureDiscovery = env.OIDC_ALLOW_INSECURE_DISCOVERY?.trim().toLowerCase() || "";

  // OIDC_SCOPES, OIDC_TOKEN_AUTH_METHOD and OIDC_ALLOW_INSECURE_DISCOVERY only
  // change how the login works, so a template that sets them to their defaults
  // doesn't turn it on (or stop the server).
  if (![clientId, clientSecret, discoveryUrl, providerName].some(Boolean)) return null;

  const missing = [
    ["OIDC_CLIENT_ID", clientId],
    ["OIDC_CLIENT_SECRET", clientSecret],
    ["OIDC_DISCOVERY_URL", discoveryUrl],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length > 0) {
    throw new OidcConfigError(
      `OpenID Connect login is partly configured: set ${missing.join(", ")} or unset the others`
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(discoveryUrl);
  } catch {
    throw new OidcConfigError("OIDC_DISCOVERY_URL must be an absolute URL");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new OidcConfigError("OIDC_DISCOVERY_URL must be an http(s) URL");
  }
  if (isInsecureUrl(parsed.toString()) && allowInsecureDiscovery !== "true") {
    throw new OidcConfigError(
      "OIDC_DISCOVERY_URL uses http to another machine, so anyone on the network path could swap in their own signing keys. Use https, or set OIDC_ALLOW_INSECURE_DISCOVERY=true if the network between them is trusted"
    );
  }

  // Accept the issuer URL too: discovery lives at a fixed path below it.
  if (!parsed.pathname.includes("/.well-known/")) {
    parsed.pathname = `${parsed.pathname.replace(/\/+$/, "")}/.well-known/openid-configuration`;
  }

  if (tokenAuthMethod && !TOKEN_AUTH_METHODS.includes(tokenAuthMethod as TokenAuthMethod)) {
    throw new OidcConfigError(`OIDC_TOKEN_AUTH_METHOD must be one of ${TOKEN_AUTH_METHODS.join(", ")}`);
  }

  // Sign-in needs the email address and the account its name, so extra scopes
  // add to the defaults rather than replace them.
  const scopes = [...new Set([...DEFAULT_SCOPES, ...scopesValue.split(/[\s,]+/).filter(Boolean)])];

  return {
    providerName: providerName || "SSO",
    clientId,
    clientSecret,
    discoveryUrl: parsed.toString(),
    scopes,
    // HTTP Basic is the OpenID Connect default and the method most providers
    // accept; a few (Auth0, for one) only take the secret in the request body.
    tokenAuthMethod: (tokenAuthMethod || "client_secret_basic") as TokenAuthMethod,
    allowInsecureDiscovery: allowInsecureDiscovery === "true",
  };
}

/**
 * True when the discovery document would be fetched in plaintext from another
 * machine. It tells better-auth which issuer to trust and where its signing
 * keys are, so anyone on the network path could point it at their own.
 */
export function isInsecureUrl(url: string) {
  const { protocol, hostname } = new URL(url);
  const name = hostname.replace(/\.$/, "");
  const isLoopback =
    name === "localhost" ||
    name.endsWith(".localhost") ||
    name === "[::1]" ||
    /^\[::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}\]$/.test(name) ||
    /^127(\.\d{1,3}){3}$/.test(name);
  return protocol === "http:" && !isLoopback;
}

// Read once at startup; a misconfiguration throws here. Started through
// cluster.ts, as in Docker, the server then stops with a message saying what to fix.
export const OIDC_CONFIG = getOidcConfig();

// Allowed with OIDC_ALLOW_INSECURE_DISCOVERY. Workers load this module too;
// warn once, from the primary process.
if (OIDC_CONFIG && cluster.isPrimary && isInsecureUrl(OIDC_CONFIG.discoveryUrl)) {
  createServiceLogger("oidc").warn(
    "OIDC_DISCOVERY_URL uses http, so the identity provider's settings can be tampered with in transit. Use https."
  );
}

/**
 * Registers the configured OpenID Connect provider as a better-auth social
 * provider, so the client signs in through `signIn.social({ provider: "oidc" })`.
 */
export function createOidcPlugins(
  config: OidcConfig | null,
  { disableSignUp, discoveryTimeoutMs = DISCOVERY_TIMEOUT_MS }: { disableSignUp: boolean; discoveryTimeoutMs?: number }
) {
  if (!config) return [];
  return [
    withDiscoveryTimeout(
      genericOAuth({
        config: [
          {
            providerId: OIDC_PROVIDER_ID,
            name: config.providerName,
            clientId: config.clientId,
            clientSecret: config.clientSecret,
            discoveryUrl: config.discoveryUrl,
            scopes: config.scopes,
            tokenEndpointAuth: { method: config.tokenAuthMethod },
            // Key accounts by issuer and subject. A subject is only unique within
            // its provider, so after OIDC_DISCOVERY_URL moves to another one, a
            // user there with the same subject must not get the old account
            // (they are matched by verified email instead, as on first sign-in).
            // The ID token has been verified by the time the key is read.
            accountSubject: ({ tokens }) => {
              const claims = tokens.idToken ? readJwtClaims(tokens.idToken) : undefined;
              return typeof claims?.iss === "string" && typeof claims.sub === "string"
                ? `${claims.iss}#${claims.sub}`
                : "";
            },
            mapProfileToUser: profile => {
              // Some providers send no name (a Keycloak user without one, for
              // example). Fall back as Rybbit's own signups do, to the email's
              // local part, so the account never ends up nameless.
              const name = [
                profile.name,
                profile.preferred_username,
                typeof profile.email === "string" ? profile.email.split("@")[0] : undefined,
              ].find((value): value is string => typeof value === "string" && value.trim() !== "");
              // better-auth copies every ID token claim over the fields it
              // derives, so a custom emailVerified or image claim would win.
              // Only the standard email_verified and picture claims count here.
              const emailVerified = profile.email_verified === true || profile.email_verified === "true";
              const image = typeof profile.picture === "string" ? profile.picture : undefined;
              return name ? { name, emailVerified, image } : { emailVerified, image };
            },
            // Identity comes from the ID token, so only register the provider
            // once discovery has given an issuer and keys to verify it with.
            requireIdTokenVerification: true,
            // DISABLE_SIGNUP keeps new accounts out here too. Existing users
            // still sign in once they connect the provider in Account settings.
            disableSignUp,
            // Signing out of Rybbit should not sign the user out of every other
            // app behind the same identity provider.
            disableProviderLogout: true,
          },
        ],
      }),
      discoveryTimeoutMs
    ),
    {
      id: "rybbit-oidc",
      hooks: {
        before: [
          {
            // better-auth also accepts a bare ID token for any provider it can
            // verify one for. That skips the redirect flow's state and nonce
            // checks, so a leaked or replayed token would be enough to sign in.
            // Only the redirect flow is offered for this provider.
            matcher: ctx =>
              (ctx.path === "/sign-in/social" || ctx.path === "/link-social") &&
              ctx.body?.provider === OIDC_PROVIDER_ID &&
              !!ctx.body?.idToken,
            handler: createAuthMiddleware(async () => {
              throw new APIError("BAD_REQUEST", {
                code: "id_token_sign_in_not_supported",
                message: "Sign in through the identity provider's redirect flow instead",
              });
            }),
          },
        ],
      },
      init: () => ({
        options: {
          databaseHooks: {
            user: {
              create: {
                // Only create accounts for addresses the provider has verified,
                // so nobody can claim someone else's email (or, on a fresh
                // install, the admin account) through an identity provider that
                // lets people register unconfirmed addresses.
                before: async (user, ctx) => {
                  if (ctx?.path === "/callback/:id" && ctx.params?.id === OIDC_PROVIDER_ID && !user.emailVerified) {
                    throw new APIError("FORBIDDEN", {
                      code: "email_not_verified",
                      message: "The identity provider didn't report this email address as verified",
                    });
                  }
                },
              },
            },
          },
        },
      }),
    } satisfies BetterAuthPlugin,
  ];
}

/**
 * Stops genericOAuth's startup discovery from holding up every auth request.
 * Past the timeout, auth starts without the provider. It is added when that
 * discovery answers, or by the plugin's own retry, which runs discovery again,
 * with a timeout, on a sign-in through it before then. The first request has
 * no timeout of its own (better-auth sets none), so it may stay open.
 */
function withDiscoveryTimeout(
  plugin: ReturnType<typeof genericOAuth>,
  timeoutMs: number
): ReturnType<typeof genericOAuth> {
  const init = plugin.init;
  return {
    ...plugin,
    init: async ctx => {
      const discovery = init(ctx);
      let timer: NodeJS.Timeout | undefined;
      const timedOut = new Promise<"timeout">(resolve => {
        timer = setTimeout(() => resolve("timeout"), timeoutMs);
      });
      const result = await Promise.race([discovery, timedOut]).finally(() => clearTimeout(timer));
      if (result !== "timeout") return result;
      ctx.logger.error(`Discovery for "${OIDC_PROVIDER_ID}" timed out; the provider is added once it answers`);
      // Register the provider if the first discovery still succeeds, unless a
      // sign-in's retry has registered it already.
      discovery.then(
        late => {
          const pending = (ctx as { genericOAuthPendingDiscovery?: Map<string, unknown> }).genericOAuthPendingDiscovery;
          for (const provider of late.context.socialProviders) {
            if (pending?.delete(provider.id)) ctx.socialProviders.unshift(provider);
          }
        },
        () => {}
      );
      return {
        context: {
          socialProviders: ctx.socialProviders,
          genericOAuthPendingDiscovery: new Map(plugin.options.config.map(config => [config.providerId, config])),
        },
      };
    },
  };
}

function readJwtClaims(token: string): Record<string, unknown> | undefined {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString());
  } catch {
    return undefined;
  }
}

/**
 * Warns when the discovery document sends Rybbit to http endpoints on another
 * machine. They carry the signing keys, the client secret and the tokens, so
 * the https check on OIDC_DISCOVERY_URL alone isn't enough.
 */
export async function warnAboutInsecureEndpoints(
  config: OidcConfig,
  logger: { warn: (message: string) => void } = createServiceLogger("oidc")
) {
  // The opt-in covers a discovery URL that is http itself; endpoints that are
  // http behind an https one are still worth a warning.
  if (config.allowInsecureDiscovery && isInsecureUrl(config.discoveryUrl)) return;
  try {
    const response = await fetch(config.discoveryUrl, { signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS) });
    const document = (await response.json()) as Record<string, unknown>;
    const insecure = ["authorization_endpoint", "token_endpoint", "userinfo_endpoint", "jwks_uri"].filter(key => {
      const value = document[key];
      try {
        return typeof value === "string" && isInsecureUrl(value);
      } catch {
        return false;
      }
    });
    if (isInsecureUrl(response.url)) insecure.unshift("the address discovery redirected to");
    if (insecure.length > 0) {
      logger.warn(
        `The identity provider's discovery document uses http for ${insecure.join(", ")}, so signing keys and tokens travel unencrypted. Fix the provider's public URL, or set OIDC_ALLOW_INSECURE_DISCOVERY=true if the network between them is trusted.`
      );
    }
  } catch {
    // Discovery failing is logged by better-auth itself.
  }
}
