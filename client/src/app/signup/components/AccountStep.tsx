import { AuthButton } from "@/components/auth/AuthButton";
import { AuthInput } from "@/components/auth/AuthInput";
import { SocialButtons } from "@/components/auth/SocialButtons";
import { Turnstile } from "@/components/auth/Turnstile";
import { ArrowRight } from "lucide-react";
import { useExtracted } from "next-intl";
import Link from "next/link";

import { IS_CLOUD } from "../../../lib/const";

interface AccountStepProps {
  email: string;
  setEmail: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  turnstileToken: string;
  setTurnstileToken: (v: string) => void;
  isLoading: boolean;
  onSubmit: () => void;
  setError: (v: string) => void;
  /** Where OAuth returns to. Defaults to the signup page's next step. */
  socialCallbackURL?: string;
  loginHref?: string;
}

export function AccountStep({
  email,
  setEmail,
  password,
  setPassword,
  turnstileToken,
  setTurnstileToken,
  isLoading,
  onSubmit,
  setError,
  socialCallbackURL,
  loginHref = "/login",
}: AccountStepProps) {
  const t = useExtracted();

  return (
    <div>
      <h2 className="text-2xl font-semibold mb-4">{t("Signup")}</h2>
      <div className="space-y-4">
        <SocialButtons
          onError={setError}
          callbackURL={socialCallbackURL ?? "/signup?step=2"}
          // On the signup page, someone who already has an account and signs in through
          // OpenID Connect goes to their dashboard.
          existingUserCallbackURL={socialCallbackURL ? undefined : "/"}
          mode="signup"
        />
        {/* A real form, so Enter submits and the browser checks required/type/minLength first */}
        <form
          onSubmit={e => {
            e.preventDefault();
            onSubmit();
          }}
          className="space-y-4"
        >
          <AuthInput
            id="email"
            label={t("Email")}
            type="email"
            autoComplete="email"
            placeholder="email@example.com"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
          <AuthInput
            id="password"
            label={t("Password")}
            type="password"
            autoComplete="new-password"
            placeholder="••••••••"
            required
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
          {IS_CLOUD && (
            <Turnstile
              onSuccess={token => setTurnstileToken(token)}
              onError={() => setTurnstileToken("")}
              onExpire={() => setTurnstileToken("")}
              className="flex justify-center"
            />
          )}
          <AuthButton
            isLoading={isLoading}
            loadingText={t("Creating account...")}
            className="mt-6"
            disabled={IS_CLOUD && !turnstileToken}
          >
            {t("Continue")}
            <ArrowRight className="h-4 w-4" />
          </AuthButton>
        </form>
        <div className="text-center text-sm">
          {t("Already have an account?")}{" "}
          <Link
            href={loginHref}
            className="underline underline-offset-4 hover:text-emerald-400 transition-colors duration-300"
          >
            {t("Log in")}
          </Link>
        </div>
      </div>
    </div>
  );
}
