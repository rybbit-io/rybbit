"use client";

import { AuthButton } from "@/components/auth/AuthButton";
import { AuthError } from "@/components/auth/AuthError";
import { AuthInput } from "@/components/auth/AuthInput";
import { SocialButtons, useOidcSignInError } from "@/components/auth/SocialButtons";
import { Turnstile } from "@/components/auth/Turnstile";
import { TwoFactorStep } from "@/components/auth/TwoFactorStep";
import { useExtracted } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { RybbitTextLogo } from "../../components/RybbitLogo";
import { SpinningGlobe } from "../../components/SpinningGlobe";
import { useSetPageTitle } from "../../hooks/useSetPageTitle";
import { authClient } from "../../lib/auth";
import { useConfigs } from "../../lib/configs";
import { IS_CLOUD } from "../../lib/const";
import { userStore } from "../../lib/userStore";

function LoginPage() {
  const searchParams = useSearchParams();
  const requestedReturn = searchParams.get("returnTo") ?? "";
  const returnTo = /^\/\d+\/[a-f0-9]{12}\?claim=1$/i.test(requestedReturn) ? requestedReturn : "/";
  const { configs, isLoading: isLoadingConfigs } = useConfigs();
  useSetPageTitle("Login");
  const t = useExtracted();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string>();
  // Shown until the user tries again, which sets error.
  const oidcError = useOidcSignInError();
  const [turnstileToken, setTurnstileToken] = useState<string>("");
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    setError("");

    // Validate Turnstile token if in cloud mode and production
    if (IS_CLOUD && process.env.NODE_ENV === "production" && !turnstileToken) {
      setError(t("Please complete the captcha verification"));
      setIsLoading(false);
      return;
    }

    try {
      const { data, error } = await authClient.signIn.email(
        {
          email,
          password,
        },
        {
          onRequest: context => {
            if (IS_CLOUD && process.env.NODE_ENV === "production" && turnstileToken) {
              context.headers.set("x-captcha-response", turnstileToken);
            }
          },
        }
      );
      if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
        setPassword("");
        setNeedsTwoFactor(true);
      } else if (data && "user" in data && data.user) {
        userStore.setState({
          user: data.user,
        });
        // A document navigation, not router.push(): this page subscribed to the active organization
        // while signed out and got a 401, and a client-side push keeps that stale result, so the
        // home page finds no organization and shows no sites until a reload.
        window.location.assign(returnTo);
      }

      if (error) {
        setError(error.message || t("An error occurred during login"));
      }
    } catch (error) {
      setError(String(error));
    }
    setIsLoading(false);
  };

  const cancelTwoFactor = () => {
    setNeedsTwoFactor(false);
    setTurnstileToken("");
  };

  const turnstileEnabled = IS_CLOUD && process.env.NODE_ENV === "production";

  return (
    <div className="flex h-dvh w-full">
      {/* Left panel - login form */}
      <div className="w-full lg:w-[550px] flex flex-col p-6 lg:p-10">
        {/* Logo at top left */}
        <div className="mb-8">
          <a href="https://rybbit.com" target="_blank" className="inline-block">
            <RybbitTextLogo />
          </a>
        </div>
        <div className="flex-1 flex flex-col justify-center w-full max-w-[550px] mx-auto">
          <h1 className="text-lg text-neutral-600 dark:text-neutral-300 mb-6">
            {needsTwoFactor ? t("Two-factor authentication") : t("Welcome back")}
          </h1>
          {needsTwoFactor ? (
            <TwoFactorStep
              onVerified={user => {
                userStore.setState({ user });
                // A document navigation, like the password login above.
                window.location.assign(returnTo);
              }}
              onCancel={cancelTwoFactor}
            />
          ) : (
            <div className="flex flex-col gap-4">
              <SocialButtons onError={setError} callbackURL={returnTo} />
              <form onSubmit={handleSubmit}>
                <div className="flex flex-col gap-4">
                  <AuthInput
                    id="email"
                    label={t("Email")}
                    type="email"
                    autoComplete="email"
                    placeholder="example@email.com"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                  />

                  <AuthInput
                    id="password"
                    label={t("Password")}
                    type="password"
                    autoComplete="current-password"
                    placeholder="••••••••"
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    rightElement={
                      IS_CLOUD && (
                        <Link href="/reset-password" className="text-xs text-muted-foreground hover:text-primary">
                          {t("Forgot password?")}
                        </Link>
                      )
                    }
                  />

                  {turnstileEnabled && (
                    <Turnstile
                      onSuccess={token => setTurnstileToken(token)}
                      onError={() => setTurnstileToken("")}
                      onExpire={() => setTurnstileToken("")}
                      className="flex justify-center"
                    />
                  )}

                  <AuthButton
                    isLoading={isLoading}
                    loadingText={t("Logging in...")}
                    disabled={turnstileEnabled ? !turnstileToken || isLoading : isLoading}
                  >
                    {t("Login")}
                  </AuthButton>

                  <AuthError error={error ?? oidcError} title={t("Error Logging In")} />
                </div>
              </form>

              {(!configs?.disableSignup || !isLoadingConfigs) && (
                <div className="text-center text-sm">
                  {t("Don't have an account?")}{" "}
                  <Link
                    href="/signup"
                    className="underline underline-offset-4 hover:text-emerald-400 transition-colors duration-300"
                  >
                    {t("Sign up")}
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>

        {!IS_CLOUD && (
          <div className="text-xs text-muted-foreground mt-8">
            <a
              href="https://rybbit.com"
              target="_blank"
              rel="noopener"
              title="Rybbit - Open Source Privacy-Focused Web Analytics"
            >
              {t("Open source web analytics powered by Rybbit")}
            </a>
          </div>
        )}
      </div>

      {/* Right panel - globe (hidden on mobile/tablet) */}
      <div className="hidden lg:block lg:w-[calc(100%-550px)] relative m-3 rounded-2xl overflow-hidden">
        <SpinningGlobe />
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <LoginPage />
    </Suspense>
  );
}
