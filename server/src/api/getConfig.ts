import { FastifyRequest, FastifyReply } from "fastify";
import { createRequire } from "module";
import { auth } from "../lib/auth.js";
import { DISABLE_SIGNUP, LITE_DASHBOARD, MAPBOX_TOKEN } from "../lib/const.js";
import { OIDC_CONFIG, OIDC_PROVIDER_ID } from "../lib/oidc.js";

const require = createRequire(import.meta.url);
const { version } = require("../../package.json");

// Set once better-auth has started, without making /config wait for it.
let authContext: Awaited<typeof auth.$context> | undefined;
if (OIDC_CONFIG) {
  auth.$context.then(
    context => (authContext = context),
    () => {}
  );
}

export async function getConfig(_: FastifyRequest, reply: FastifyReply) {
  // The issuer of the current provider, once discovery has found it. Connections
  // are keyed by it, so Account settings can tell one made with a previous provider.
  const oidcIssuer = authContext?.socialProviders.find(provider => provider.id === OIDC_PROVIDER_ID)?.issuer ?? null;
  return reply.send({
    disableSignup: DISABLE_SIGNUP,
    mapboxToken: MAPBOX_TOKEN,
    liteDashboard: LITE_DASHBOARD,
    // Label for the OpenID Connect login button; null when it isn't configured.
    // Shown even while discovery is failing: better-auth retries discovery
    // when someone uses the provider, so hiding the button would never recover.
    oidcProviderName: OIDC_CONFIG?.providerName ?? null,
    oidcIssuer,
  });
}

export async function getVersion(_: FastifyRequest, reply: FastifyReply) {
  return reply.send({ version });
}
