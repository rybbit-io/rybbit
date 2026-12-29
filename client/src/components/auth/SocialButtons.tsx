"use client";

import { SiGithub } from "@icons-pack/react-simple-icons";
import { OIDC_PROVIDER_ID } from "@rybbit/shared";
import { KeyRound } from "lucide-react";
import { useExtracted } from "next-intl";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth";
import { useConfigs } from "@/lib/configs";
import { IS_CLOUD } from "@/lib/const";

interface SocialButtonsProps {
  onError: (error: string) => void;
  callbackURL?: string;
  /** Where someone who already had an account goes after an OpenID Connect sign-in. Defaults to callbackURL. */
  existingUserCallbackURL?: string;
  mode?: "signin" | "signup";
  className?: string;
}

type Provider = "google" | "github" | "twitter" | typeof OIDC_PROVIDER_ID;

// Added to the URL a refused OpenID Connect sign-in returns to.
export const SSO_ERROR_MARKER = "sso_error";

/** True when the identity provider sent the user back to this page after refusing a sign-in. */
export function returnedFromOidc(searchParams: Pick<URLSearchParams, "get">) {
  return !!searchParams.get(SSO_ERROR_MARKER);
}

/**
 * True when a refused sign-in's explanation belongs on a Login tab: it reads as
 * advice for someone with an account, unless it is about creating one.
 */
export function oidcErrorIsForLogin(searchParams: Pick<URLSearchParams, "get">) {
  return (
    returnedFromOidc(searchParams) &&
    !["signup_disabled", "email_not_verified"].includes(searchParams.get("error") ?? "")
  );
}

/**
 * Explains why the identity provider sent the user back to this page, for the
 * page to show in its own error box. Undefined when it didn't.
 */
export function useOidcSignInError() {
  const t = useExtracted();
  const { configs } = useConfigs();
  const oidcProviderName = configs?.oidcProviderName;
  // A refused OpenID Connect sign-in comes back to the page with ?error=<code>.
  // Other flows use ?error= too (an expired email link), so only read it when
  // our own marker shows the provider sent the user here.
  const searchParams = useSearchParams();
  const signInError = returnedFromOidc(searchParams) ? searchParams.get("error") : null;
  if (!signInError || !oidcProviderName) return undefined;
  if (signInError === "account_not_linked") {
    return t(
      "This email already has an account. Sign in with your password, then connect {provider} in your account settings. {provider} has to report your email address as verified.",
      { provider: oidcProviderName }
    );
  }
  if (signInError === "signup_disabled") {
    return t("There is no account for this email, and new signups are disabled.");
  }
  if (signInError === "email_not_verified") {
    return t("{provider} didn't report your email address as verified.", { provider: oidcProviderName });
  }
  return t("Signing in with {provider} failed. Try again or use your password.", { provider: oidcProviderName });
}

export function SocialButtons({
  onError,
  callbackURL,
  existingUserCallbackURL,
  mode = "signin",
  className = "",
}: SocialButtonsProps) {
  const t = useExtracted();
  const { configs } = useConfigs();
  // Self-hosted instances can configure one OpenID Connect provider.
  const oidcProviderName = configs?.oidcProviderName;

  if (!IS_CLOUD && !oidcProviderName) return null;

  const handleSocialAuth = async (provider: Provider) => {
    const returnTo = (provider === OIDC_PROVIDER_ID && existingUserCallbackURL) || callbackURL;
    // Return a refused OpenID Connect sign-in to this page, keeping its
    // context (an invitation, the signup step), where useOidcSignInError explains it.
    const errorCallbackURL = (() => {
      if (provider !== OIDC_PROVIDER_ID) return undefined;
      const url = new URL(window.location.href);
      url.searchParams.delete("error");
      url.searchParams.delete("error_description");
      url.searchParams.set(SSO_ERROR_MARKER, "1");
      return url.pathname + url.search;
    })();
    try {
      const { error } = await authClient.signIn.social({
        provider,
        ...(returnTo ? { callbackURL: returnTo } : {}),
        // For signup flow, new users should also be redirected to the callbackURL
        ...(mode === "signup" && callbackURL ? { newUserCallbackURL: callbackURL } : {}),
        ...(errorCallbackURL ? { errorCallbackURL } : {}),
      });
      if (error) {
        const fallback = mode === "signup" ? t("An error occurred during signup") : t("An error occurred during login");
        onError(error.message || error.statusText || fallback);
      }
    } catch (error) {
      onError(String(error));
    }
  };

  return (
    <>
      <div className={`flex flex-col gap-2 ${className}`}>
        {IS_CLOUD && (
          <>
            <Button type="button" onClick={() => handleSocialAuth("google")}>
              <Image src="/crawlers/Google.svg" alt="Google" width={16} height={16} />
              {t("Continue with Google")}
            </Button>
            <Button type="button" onClick={() => handleSocialAuth("github")}>
              <SiGithub />
              {t("Continue with GitHub")}
            </Button>
          </>
        )}
        {oidcProviderName && (
          <Button type="button" onClick={() => handleSocialAuth(OIDC_PROVIDER_ID)}>
            <KeyRound />
            {t("Continue with {provider}", { provider: oidcProviderName })}
          </Button>
        )}
      </div>
      <div className="relative flex items-center text-xs uppercase">
        <div className="flex-1 border-t border-neutral-200 dark:border-neutral-800" />
        <span className="px-3 text-muted-foreground">{t("Or continue with email")}</span>
        <div className="flex-1 border-t border-neutral-200 dark:border-neutral-800" />
      </div>
    </>
  );
}
