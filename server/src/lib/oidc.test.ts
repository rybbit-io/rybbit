import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { Kysely, PostgresDialect, type PostgresPoolClient } from "kysely";
import { createSign, generateKeyPairSync, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createOidcPlugins,
  getOidcConfig,
  isInsecureUrl,
  OIDC_PROVIDER_ID,
  warnAboutInsecureEndpoints,
} from "./oidc.js";

describe("getOidcConfig", () => {
  it("is off when nothing is set", () => {
    expect(getOidcConfig({})).toBeNull();
    expect(
      getOidcConfig({
        OIDC_SCOPES: "openid email profile",
        OIDC_TOKEN_AUTH_METHOD: "client_secret_basic",
        OIDC_ALLOW_INSECURE_DISCOVERY: "false",
      })
    ).toBeNull();
  });

  it("reads the provider with defaults for the optional variables", () => {
    expect(
      getOidcConfig({
        OIDC_CLIENT_ID: " rybbit ",
        OIDC_CLIENT_SECRET: "secret",
        OIDC_DISCOVERY_URL: "https://auth.example.com/.well-known/openid-configuration",
      })
    ).toEqual({
      providerName: "SSO",
      clientId: "rybbit",
      clientSecret: "secret",
      discoveryUrl: "https://auth.example.com/.well-known/openid-configuration",
      scopes: ["openid", "email", "profile"],
      tokenAuthMethod: "client_secret_basic",
      allowInsecureDiscovery: false,
    });
  });

  it("takes the secret in the request body for providers that want it there", () => {
    const env = {
      OIDC_CLIENT_ID: "rybbit",
      OIDC_CLIENT_SECRET: "secret",
      OIDC_DISCOVERY_URL: "https://auth.example.com/.well-known/openid-configuration",
    };
    expect(getOidcConfig({ ...env, OIDC_TOKEN_AUTH_METHOD: "client_secret_post" })).toMatchObject({
      tokenAuthMethod: "client_secret_post",
    });
    expect(() => getOidcConfig({ ...env, OIDC_TOKEN_AUTH_METHOD: "post" })).toThrow(/OIDC_TOKEN_AUTH_METHOD/);
  });

  it("takes a button name and scopes separated by spaces or commas", () => {
    expect(
      getOidcConfig({
        OIDC_PROVIDER_NAME: "Authentik",
        OIDC_CLIENT_ID: "rybbit",
        OIDC_CLIENT_SECRET: "secret",
        OIDC_DISCOVERY_URL: "https://auth.example.com/.well-known/openid-configuration",
        OIDC_SCOPES: "openid, email profile groups",
      })
    ).toMatchObject({ providerName: "Authentik", scopes: ["openid", "email", "profile", "groups"] });
    // The defaults are always requested.
    expect(
      getOidcConfig({
        OIDC_CLIENT_ID: "rybbit",
        OIDC_CLIENT_SECRET: "secret",
        OIDC_DISCOVERY_URL: "https://auth.example.com/.well-known/openid-configuration",
        OIDC_SCOPES: "groups",
      })
    ).toMatchObject({ scopes: ["openid", "email", "profile", "groups"] });
  });

  it("finds the discovery document below an issuer URL", () => {
    const discoveryUrl = (url: string) =>
      getOidcConfig({ OIDC_CLIENT_ID: "rybbit", OIDC_CLIENT_SECRET: "secret", OIDC_DISCOVERY_URL: url })?.discoveryUrl;
    expect(discoveryUrl("https://auth.example.com/application/o/rybbit/")).toBe(
      "https://auth.example.com/application/o/rybbit/.well-known/openid-configuration"
    );
    expect(discoveryUrl("https://keycloak.example.com/realms/main")).toBe(
      "https://keycloak.example.com/realms/main/.well-known/openid-configuration"
    );
  });

  it("refuses a partial configuration", () => {
    expect(() => getOidcConfig({ OIDC_CLIENT_ID: "rybbit" })).toThrow(/OIDC_CLIENT_SECRET, OIDC_DISCOVERY_URL/);
    // A name alone means the other variables are missing or misspelled.
    expect(() => getOidcConfig({ OIDC_PROVIDER_NAME: "Authentik", OIDC_CLIENTID: "rybbit" })).toThrow(
      /OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_DISCOVERY_URL/
    );
    expect(() =>
      getOidcConfig({ OIDC_CLIENT_ID: "rybbit", OIDC_CLIENT_SECRET: "secret", OIDC_DISCOVERY_URL: "auth.example.com" })
    ).toThrow(/absolute URL/);
    expect(() =>
      getOidcConfig({
        OIDC_CLIENT_ID: "rybbit",
        OIDC_CLIENT_SECRET: "secret",
        OIDC_DISCOVERY_URL: "ftp://auth.example.com",
      })
    ).toThrow(/http\(s\)/);
  });

  it("refuses discovery over plain http from another machine unless allowed", () => {
    const env = { OIDC_CLIENT_ID: "rybbit", OIDC_CLIENT_SECRET: "secret", OIDC_DISCOVERY_URL: "http://auth.internal" };
    expect(() => getOidcConfig(env)).toThrow(/OIDC_ALLOW_INSECURE_DISCOVERY/);
    expect(getOidcConfig({ ...env, OIDC_ALLOW_INSECURE_DISCOVERY: "TRUE" })?.discoveryUrl).toBe(
      "http://auth.internal/.well-known/openid-configuration"
    );
    expect(getOidcConfig({ ...env, OIDC_DISCOVERY_URL: "http://localhost:9000" })).not.toBeNull();
  });

  it("flags a discovery URL fetched in plaintext from another machine", () => {
    expect(isInsecureUrl("http://auth.lan/.well-known/openid-configuration")).toBe(true);
    expect(isInsecureUrl("http://localhost:9000/.well-known/openid-configuration")).toBe(false);
    expect(isInsecureUrl("http://127.0.0.2:9000/.well-known/openid-configuration")).toBe(false);
    expect(isInsecureUrl("http://keycloak.localhost:8080/realms/main")).toBe(false);
    expect(isInsecureUrl("http://[::ffff:127.0.0.1]:9000/")).toBe(false);
    expect(isInsecureUrl("https://auth.example.com/.well-known/openid-configuration")).toBe(false);
  });

  it("adds no plugin when off", () => {
    expect(createOidcPlugins(null, { disableSignUp: false })).toEqual([]);
  });
});

// A minimal OpenID Connect provider: discovery, a token endpoint that hands out
// signed ID tokens for codes the test issues, userinfo and JWKS.
function createMockProvider() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "RS256", use: "sig" };
  const codes = new Map<string, { claims: Record<string, unknown>; nonce?: string }>();
  const issuedTokens = new Map<string, Record<string, unknown>>();
  let issuer = "";
  let clientAuthentication: "basic" | "post" | undefined;
  let discoveryDelayMs = 0;

  const signIdToken = (payload: Record<string, unknown>) => {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const input = `${encode({ alg: "RS256", typ: "JWT", kid: "test-key" })}.${encode(payload)}`;
    const signature = createSign("RSA-SHA256").update(input).sign(privateKey).toString("base64url");
    return `${input}.${signature}`;
  };

  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", issuer);
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/.well-known/openid-configuration") {
      if (discoveryDelayMs) await new Promise(resolve => setTimeout(resolve, discoveryDelayMs));
      return json(200, {
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        userinfo_endpoint: `${issuer}/userinfo`,
        jwks_uri: `${issuer}/jwks`,
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
      });
    }
    if (url.pathname === "/jwks") return json(200, { keys: [jwk] });
    if (url.pathname === "/token") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const form = new URLSearchParams(body);
      const basic = (req.headers.authorization ?? "").match(/^Basic (.+)$/)?.[1];
      const [clientId, clientSecret] = basic
        ? Buffer.from(basic, "base64").toString().split(":").map(decodeURIComponent)
        : [form.get("client_id"), form.get("client_secret")];
      if (clientId !== "rybbit" || clientSecret !== "client-secret") return json(401, { error: "invalid_client" });
      clientAuthentication = basic ? "basic" : "post";
      const grant = codes.get(form.get("code") ?? "");
      if (!grant) return json(400, { error: "invalid_grant" });
      const now = Math.floor(Date.now() / 1000);
      const accessToken = randomUUID();
      issuedTokens.set(accessToken, grant.claims);
      return json(200, {
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: 300,
        id_token: signIdToken({
          iss: issuer,
          aud: "rybbit",
          iat: now,
          exp: now + 300,
          ...(grant.nonce ? { nonce: grant.nonce } : {}),
          ...grant.claims,
        }),
      });
    }
    if (url.pathname === "/userinfo") {
      const claims = issuedTokens.get((req.headers.authorization ?? "").replace(/^Bearer /, ""));
      return claims ? json(200, claims) : json(401, { error: "invalid_token" });
    }
    json(404, {});
  });

  return {
    async start() {
      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
      issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      return issuer;
    },
    stop: () =>
      new Promise<void>(resolve => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
    // Makes the discovery document answer only after this long.
    setDiscoveryDelay(ms: number) {
      discoveryDelayMs = ms;
    },
    // How Rybbit authenticated itself on the last token request.
    lastClientAuthentication: () => clientAuthentication,
    // A valid ID token for Rybbit, as one leaked from an earlier sign-in would be.
    idToken(claims: Record<string, unknown>, nonce: string) {
      const now = Math.floor(Date.now() / 1000);
      return signIdToken({ iss: issuer, aud: "rybbit", iat: now, exp: now + 300, nonce, ...claims });
    },
    // What the provider's login page would do: approve the request and hand back a code.
    authorize(authorizationUrl: string, claims: Record<string, unknown>, nonce?: string) {
      const params = new URL(authorizationUrl).searchParams;
      const code = randomUUID();
      codes.set(code, { claims, nonce: nonce ?? params.get("nonce") ?? undefined });
      return { code, state: params.get("state") ?? "" };
    },
  };
}

const origin = "http://localhost:3002";
const secret = "test-only-oidc-secret-at-least-32-characters";
const migrationDirectory = new URL("../../drizzle/", import.meta.url);

describe("OpenID Connect sign-in", () => {
  const provider = createMockProvider();
  // The provider the browser is sent to; a test may switch to another one.
  let activeProvider = provider;
  const database = new PGlite();
  const kysely = new Kysely({
    dialect: new PostgresDialect({
      pool: {
        connect: async () => ({
          query: (async (sql: string, parameters: unknown[]) => {
            const result = await database.query(sql, parameters);
            return {
              rows: result.rows,
              rowCount: result.affectedRows ?? result.rows.length,
              command: sql.trim().split(/\s/)[0].toUpperCase() as "SELECT" | "INSERT" | "UPDATE" | "DELETE",
            };
          }) as PostgresPoolClient["query"],
          release() {},
        }),
        async end() {},
      },
    }),
  });

  let issuer = "";
  const createTestAuth = ({
    disableSignUp,
    tokenAuthMethod,
    discoveryTimeoutMs,
  }: {
    disableSignUp: boolean;
    tokenAuthMethod?: string;
    discoveryTimeoutMs?: number;
  }) =>
    betterAuth({
      baseURL: origin,
      basePath: "/api/auth",
      secret,
      database: { db: kysely, type: "postgres" },
      emailAndPassword: { enabled: true },
      plugins: createOidcPlugins(
        getOidcConfig({
          OIDC_PROVIDER_NAME: "Test IdP",
          OIDC_CLIENT_ID: "rybbit",
          OIDC_CLIENT_SECRET: "client-secret",
          OIDC_DISCOVERY_URL: `${issuer}/.well-known/openid-configuration`,
          OIDC_TOKEN_AUTH_METHOD: tokenAuthMethod,
        }),
        { disableSignUp, discoveryTimeoutMs }
      ),
      advanced: { database: { generateId: () => randomUUID() } },
    });

  let auth: ReturnType<typeof createTestAuth>;

  const cookieHeader = (response: Response, previous = "") => {
    const jar = new Map(
      previous
        .split("; ")
        .filter(Boolean)
        .map(pair => [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)])
    );
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";")[0];
      jar.set(pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1));
    }
    return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
  };

  const request = (path: string, { body, cookie }: { body?: unknown; cookie?: string } = {}) =>
    auth.handler(
      new Request(`${origin}/api/auth${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          origin,
          ...(body ? { "content-type": "application/json" } : {}),
          ...(cookie ? { cookie } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
    );

  // Runs the browser's side of the redirect flow and returns the callback's response.
  async function completeFlow(
    start: Response,
    claims: Record<string, unknown>,
    { cookie = "", nonce }: { cookie?: string; nonce?: string } = {}
  ) {
    expect(start.status, await start.clone().text()).toBe(200);
    const { url } = (await start.json()) as { url: string };
    expect(url.startsWith(`${issuer}/authorize?`)).toBe(true);
    expect(new URL(url).searchParams.get("redirect_uri")).toBe(`${origin}/api/auth/callback/${OIDC_PROVIDER_ID}`);
    const { code, state } = activeProvider.authorize(url, claims, nonce);
    const jar = cookieHeader(start, cookie);
    const callback = await request(`/callback/${OIDC_PROVIDER_ID}?code=${code}&state=${state}`, { cookie: jar });
    return { callback, cookie: cookieHeader(callback, jar) };
  }

  const signIn = async (claims: Record<string, unknown>, options?: { nonce?: string }) =>
    completeFlow(
      await request("/sign-in/social", {
        body: { provider: OIDC_PROVIDER_ID, callbackURL: "/", errorCallbackURL: "/login" },
      }),
      claims,
      options
    );

  const session = async (cookie: string) =>
    (await (await request("/get-session", { cookie })).json()) as {
      user: { id: string; email: string; image?: string | null };
    } | null;

  beforeAll(async () => {
    issuer = await provider.start();
    const journal = JSON.parse(await readFile(new URL("meta/_journal.json", migrationDirectory), "utf8"));
    for (const entry of journal.entries) {
      await database.exec(await readFile(new URL(`${entry.tag}.sql`, migrationDirectory), "utf8"));
    }
  }, 30_000);

  beforeEach(async () => {
    auth = createTestAuth({ disableSignUp: false });
    await auth.$context;
  });

  afterAll(async () => {
    await kysely.destroy();
    await database.close();
    await provider.stop();
  });

  it("creates an account on first sign-in and returns to it afterwards", async () => {
    const claims = { sub: "alice-sub", email: "alice@example.com", email_verified: true, name: "Alice" };
    const first = await signIn(claims);
    expect(first.callback.status).toBe(302);
    expect(first.callback.headers.get("location")).toBe("/");
    const user = (await session(first.cookie))?.user;
    expect(user).toMatchObject({ email: "alice@example.com", name: "Alice" });

    const second = await signIn(claims);
    expect(second.callback.headers.get("location")).toBe("/");
    expect((await session(second.cookie))?.user.id).toBe(user?.id);
    const accounts = await database.query(`SELECT "accountId" FROM account WHERE "providerId" = $1`, [
      OIDC_PROVIDER_ID,
    ]);
    expect(accounts.rows).toEqual([{ accountId: `${issuer}#alice-sub` }]);
    // Account settings tells current connections apart by this issuer.
    const registered = (await auth.$context).socialProviders.find(p => p.id === OIDC_PROVIDER_ID);
    expect(registered?.issuer).toBe(issuer);
    expect(provider.lastClientAuthentication()).toBe("basic");
  });

  it("adds the provider once a discovery that timed out at startup answers", async () => {
    provider.setDiscoveryDelay(300);
    try {
      auth = createTestAuth({ disableSignUp: false, discoveryTimeoutMs: 50 });
      await auth.$context;
      await new Promise(resolve => setTimeout(resolve, 600));
      // Discovery now stalls, so only the late answer can have added the provider.
      provider.setDiscoveryDelay(60_000);
      const { cookie } = await signIn({ sub: "kim-sub", email: "kim@example.com", email_verified: true });
      expect((await session(cookie))?.user.email).toBe("kim@example.com");
    } finally {
      provider.setDiscoveryDelay(0);
    }
  });

  it("keeps accounts apart when another provider reuses a subject", async () => {
    const first = await signIn({ sub: "shared-sub", email: "leo@example.com", email_verified: true });
    const leo = (await session(first.cookie))?.user;

    const other = createMockProvider();
    const firstIssuer = issuer;
    issuer = await other.start();
    activeProvider = other;
    try {
      auth = createTestAuth({ disableSignUp: false });
      const second = await signIn({ sub: "shared-sub", email: "mia@example.com", email_verified: true });
      const mia = (await session(second.cookie))?.user;
      expect(mia?.email).toBe("mia@example.com");
      expect(mia?.id).not.toBe(leo?.id);
    } finally {
      issuer = firstIssuer;
      activeProvider = provider;
      await other.stop();
    }
  });

  it("sends the client secret in the token request body when configured to", async () => {
    auth = createTestAuth({ disableSignUp: false, tokenAuthMethod: "client_secret_post" });
    const { cookie } = await signIn({ sub: "judy-sub", email: "judy@example.com", email_verified: true });
    expect(provider.lastClientAuthentication()).toBe("post");
    expect((await session(cookie))?.user.email).toBe("judy@example.com");
  });

  it("names an account after the email address when the provider sends no name", async () => {
    const { cookie } = await signIn({ sub: "ivan-sub", email: "ivan@example.com", email_verified: true });
    expect((await session(cookie))?.user).toMatchObject({ email: "ivan@example.com", name: "ivan" });
  });

  it("creates no account for an email the provider hasn't verified", async () => {
    const { callback, cookie } = await signIn({ sub: "frank-sub", email: "frank@example.com", email_verified: false });
    expect(new URL(callback.headers.get("location") ?? "", origin).searchParams.get("error")).toBe(
      "email_not_verified"
    );
    expect(await session(cookie)).toBeNull();
    expect((await database.query(`SELECT id FROM "user" WHERE email = 'frank@example.com'`)).rows).toEqual([]);
  });

  it("reads verification and the picture only from the standard claims", async () => {
    const { callback, cookie } = await signIn({
      sub: "olga-sub",
      email: "olga@example.com",
      email_verified: false,
      emailVerified: true,
    });
    expect(new URL(callback.headers.get("location") ?? "", origin).searchParams.get("error")).toBe(
      "email_not_verified"
    );
    expect(await session(cookie)).toBeNull();
    // Some providers send the claim as a string. The picture comes from the
    // standard claim too.
    const { cookie: stringClaim } = await signIn({
      sub: "pat-sub",
      email: "pat@example.com",
      email_verified: "true",
      picture: "https://auth.example.com/pat.png",
      image: "https://elsewhere.example.com/x.png",
    });
    expect((await session(stringClaim))?.user).toMatchObject({
      email: "pat@example.com",
      image: "https://auth.example.com/pat.png",
    });
  });

  it("rejects an ID token that isn't bound to the sign-in request", async () => {
    const { callback, cookie } = await signIn(
      { sub: "mallory-sub", email: "mallory@example.com", email_verified: true },
      { nonce: "some-other-request" }
    );
    expect(callback.headers.get("location")).toMatch(/^\/login\?error=/);
    expect(await session(cookie)).toBeNull();
  });

  it("only signs in through the redirect flow, not with a bare ID token", async () => {
    const claims = { sub: "grace-sub", email: "grace@example.com", email_verified: true };
    const response = await request("/sign-in/social", {
      body: { provider: OIDC_PROVIDER_ID, idToken: { token: provider.idToken(claims, "chosen"), nonce: "chosen" } },
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "id_token_sign_in_not_supported" });
    expect(response.headers.getSetCookie()).toEqual([]);
    expect((await database.query(`SELECT id FROM "user" WHERE email = 'grace@example.com'`)).rows).toEqual([]);
  });

  it("creates no account when signup is disabled, but still signs existing users in", async () => {
    const henry = { sub: "henry-sub", email: "henry@example.com", email_verified: true };
    await signIn(henry);
    auth = createTestAuth({ disableSignUp: true });
    await auth.$context;

    const stranger = await signIn({ sub: "bob-sub", email: "bob@example.com", email_verified: true });
    expect(stranger.callback.headers.get("location")).toBe("/login?error=signup_disabled");
    expect(await session(stranger.cookie)).toBeNull();
    expect((await database.query(`SELECT id FROM "user" WHERE email = 'bob@example.com'`)).rows).toEqual([]);

    const known = await signIn(henry);
    expect((await session(known.cookie))?.user.email).toBe("henry@example.com");
  });

  it("signs in to an account whose email both sides have verified", async () => {
    await database.exec(`
      INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
        VALUES ('dave-id', 'Dave', 'dave@example.com', true, now(), now());
    `);
    const unverified = await signIn({ sub: "dave-sub", email: "dave@example.com", email_verified: false });
    expect(unverified.callback.headers.get("location")).toBe("/login?error=account_not_linked");

    const verified = await signIn({ sub: "dave-sub", email: "dave@example.com", email_verified: true });
    expect((await session(verified.cookie))?.user.id).toBe("dave-id");
  });

  it("lets a signed-in password user link the provider, then sign in with it", async () => {
    const signUp = await request("/sign-up/email", {
      body: { email: "carol@example.com", password: "a-long-password", name: "Carol" },
    });
    expect(signUp.status).toBe(200);
    const claims = { sub: "carol-sub", email: "carol@example.com", email_verified: true };

    // Unverified local accounts aren't linked implicitly: someone else could have
    // registered the address first.
    const implicit = await signIn(claims);
    expect(implicit.callback.headers.get("location")).toBe("/login?error=account_not_linked");

    const linked = await completeFlow(
      await request("/link-social", {
        body: { provider: OIDC_PROVIDER_ID, callbackURL: "/settings/account" },
        cookie: cookieHeader(signUp),
      }),
      claims,
      { cookie: cookieHeader(signUp) }
    );
    expect(linked.callback.headers.get("location")).toBe("/settings/account");

    const after = await signIn(claims);
    expect((await session(after.cookie))?.user.email).toBe("carol@example.com");
  });

  it("refuses to link a provider account with another email address", async () => {
    const signUp = await request("/sign-up/email", {
      body: { email: "erin@example.com", password: "a-long-password", name: "Erin" },
    });
    const linked = await completeFlow(
      await request("/link-social", {
        body: { provider: OIDC_PROVIDER_ID, callbackURL: "/settings/account", errorCallbackURL: "/settings/account" },
        cookie: cookieHeader(signUp),
      }),
      { sub: "erin-sub", email: "someone-else@example.com", email_verified: true },
      { cookie: cookieHeader(signUp) }
    );
    expect(linked.callback.headers.get("location")).toBe("/settings/account?error=email_does_not_match");
  });
});

describe("OpenID Connect discovery", () => {
  it("warns when the discovery document lists http endpoints on another machine", async () => {
    const server = createServer((req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          issuer: "https://idp.example.com",
          authorization_endpoint: "https://idp.example.com/authorize",
          token_endpoint: "http://idp.internal/token",
          jwks_uri: "http://idp.internal/jwks",
        })
      );
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const config = getOidcConfig({
      OIDC_CLIENT_ID: "rybbit",
      OIDC_CLIENT_SECRET: "client-secret",
      OIDC_DISCOVERY_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    })!;
    const warnings: string[] = [];
    const logger = { warn: (message: string) => void warnings.push(message) };
    try {
      await warnAboutInsecureEndpoints(config, logger);
      expect(warnings).toEqual([expect.stringMatching(/http for token_endpoint, jwks_uri/)]);
      // The opt-in only silences it for a discovery URL that is http itself.
      await warnAboutInsecureEndpoints({ ...config, allowInsecureDiscovery: true }, logger);
      expect(warnings).toHaveLength(2);
      await warnAboutInsecureEndpoints(
        {
          ...config,
          discoveryUrl: "http://idp.internal/.well-known/openid-configuration",
          allowInsecureDiscovery: true,
        },
        logger
      );
      expect(warnings).toHaveLength(2);
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it("doesn't hold up other sign-ins while the provider doesn't answer", async () => {
    const stalled = createServer(() => {});
    await new Promise<void>(resolve => stalled.listen(0, "127.0.0.1", resolve));
    const issuer = `http://127.0.0.1:${(stalled.address() as AddressInfo).port}`;
    try {
      const auth = betterAuth({
        baseURL: "http://localhost:3002",
        basePath: "/api/auth",
        secret: "test-only-oidc-secret-at-least-32-characters",
        plugins: createOidcPlugins(
          getOidcConfig({ OIDC_CLIENT_ID: "rybbit", OIDC_CLIENT_SECRET: "client-secret", OIDC_DISCOVERY_URL: issuer }),
          { disableSignUp: false, discoveryTimeoutMs: 200 }
        ),
      });
      const response = await auth.handler(new Request("http://localhost:3002/api/auth/ok"));
      expect(response.status).toBe(200);
    } finally {
      stalled.closeAllConnections();
      await new Promise<void>(resolve => stalled.close(() => resolve()));
    }
  }, 5_000);
});
