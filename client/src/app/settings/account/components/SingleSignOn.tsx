"use client";

import { OIDC_PROVIDER_ID } from "@rybbit/shared";
import { Check } from "lucide-react";
import { useExtracted } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useLinkedAccounts } from "../../../../api/admin/hooks/useLinkedAccounts";
import { returnedFromOidc, SSO_ERROR_MARKER } from "../../../../components/auth/SocialButtons";
import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { authClient } from "../../../../lib/auth";
import { useConfigs } from "../../../../lib/configs";
import { LedgerRow } from "../../components/Ledger";

/**
 * Connects the instance's OpenID Connect provider to an existing account, so
 * someone who signed up with a password can sign in with single sign-on too.
 */
export function SingleSignOn() {
  const t = useExtracted();
  const { configs } = useConfigs();
  const providerName = configs?.oidcProviderName;
  // Set when the provider sent the user back without linking the account.
  const searchParams = useSearchParams();
  const linkError = returnedFromOidc(searchParams) ? searchParams.get("error") : null;
  const { data: session } = authClient.useSession();
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string>();

  const accounts = useLinkedAccounts(session?.user.id, !!providerName);

  if (!providerName) return null;

  // Connections are keyed by issuer and subject. One made with a previous
  // provider no longer signs in, so offer Connect again. The server reports the
  // issuer once discovery has found it; until then (just after it starts, or
  // while the provider is down) a connection can't be checked against it.
  // Connect stays available: using the provider makes the server retry discovery.
  const issuer = configs?.oidcIssuer;
  const oidcAccounts = accounts.data?.filter(account => account.providerId === OIDC_PROVIDER_ID) ?? [];
  const isConnected = !!issuer && oidcAccounts.some(account => account.accountId.startsWith(`${issuer}#`));
  const isUnchecked = !issuer && oidcAccounts.length > 0;

  const handleConnect = async () => {
    setIsConnecting(true);
    setConnectError(undefined);
    try {
      const { error } = await authClient.linkSocial({
        provider: OIDC_PROVIDER_ID,
        callbackURL: "/settings/account",
        errorCallbackURL: `/settings/account?${SSO_ERROR_MARKER}=1`,
      });
      // On success the browser is already on its way to the provider.
      if (error) {
        setConnectError(error.message || t("Couldn't connect {provider}. Try again.", { provider: providerName }));
        setIsConnecting(false);
      }
    } catch (error) {
      setConnectError(String(error));
      setIsConnecting(false);
    }
  };

  const describeLinkError = (code: string) => {
    if (code === "email_does_not_match") {
      return t("Your {provider} account uses a different email address. Connect one with this account's email.", {
        provider: providerName,
      });
    }
    if (code === "unable_to_link_account") {
      return t(
        "Couldn't connect {provider}. Check that it reports your email address as verified, or sign in again and retry.",
        {
          provider: providerName,
        }
      );
    }
    if (code === "account_already_linked_to_different_user") {
      return t("This {provider} account is already connected to another account.", { provider: providerName });
    }
    return t("Couldn't connect {provider}. Try again.", { provider: providerName });
  };

  // Wait for the account list, so an error from an earlier attempt doesn't show
  // once the provider is connected.
  const uncheckedError = t("Couldn't check whether {provider} is connected.", { provider: providerName });
  const shownError = accounts.isError
    ? uncheckedError
    : (connectError ??
      (linkError && accounts.isSuccess && !isConnected && !isConnecting
        ? describeLinkError(linkError)
        : isUnchecked && !isConnecting
          ? uncheckedError
          : undefined));

  return (
    <LedgerRow label={providerName} description={t("Sign in through your identity provider.")}>
      <div className="flex min-h-9 items-center justify-end gap-3">
        {accounts.isError ? (
          // Without the list there's no telling whether it is already connected.
          <Button variant="outline" size="sm" onClick={() => accounts.refetch()} loading={accounts.isFetching}>
            {t("Retry")}
          </Button>
        ) : isConnected ? (
          <Badge variant="success" className="gap-1">
            <Check className="size-3" aria-hidden="true" />
            {t("Connected")}
          </Badge>
        ) : (
          <Button size="sm" onClick={handleConnect} loading={isConnecting} disabled={!accounts.isSuccess}>
            {t("Connect {provider}", { provider: providerName })}
          </Button>
        )}
      </div>
      {shownError && <p className="mt-2 text-xs leading-4 text-red-500">{shownError}</p>}
    </LedgerRow>
  );
}
