"use client";

import { useExtracted } from "next-intl";
import { useState } from "react";
import { authClient } from "../../../lib/auth";
import { userStore } from "../../../lib/userStore";
import { AuthInput } from "@/components/auth/AuthInput";
import { AuthButton } from "@/components/auth/AuthButton";
import { AuthError } from "@/components/auth/AuthError";
import { SocialButtons, useOidcSignInError } from "@/components/auth/SocialButtons";
import { TwoFactorStep } from "@/components/auth/TwoFactorStep";

interface LoginProps {
  callbackURL: string;
}

export function Login({ callbackURL }: LoginProps) {
  const t = useExtracted();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string>();
  // Shown until the user tries again, which sets error.
  const oidcError = useOidcSignInError();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      const { data, error } = await authClient.signIn.email({
        email,
        password,
      });

      if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
        setPassword("");
        setNeedsTwoFactor(true);
      } else if (data && "user" in data && data.user) {
        userStore.setState({
          user: data.user,
        });
        // Force reload to show the AcceptInvitationInner component
        window.location.reload();
      }

      if (error) {
        setError(error.message || t("An error occurred during login"));
      }
    } catch (error) {
      setError(String(error));
    } finally {
      setIsLoading(false);
    }
  };

  if (needsTwoFactor) {
    return (
      <TwoFactorStep
        onVerified={user => {
          userStore.setState({ user });
          window.location.reload();
        }}
        onCancel={() => setNeedsTwoFactor(false)}
      />
    );
  }

  return (
    <form onSubmit={handleLogin}>
      <div className="flex flex-col gap-4">
        <SocialButtons onError={setError} callbackURL={callbackURL} />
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
        />
        <AuthButton isLoading={isLoading} loadingText={t("Logging in...")}>
          {t("Login to Accept Invitation")}
        </AuthButton>
        <AuthError error={error ?? oidcError} />
      </div>
    </form>
  );
}
