"use client";

import { AlertCircle } from "lucide-react";
import { useExtracted } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { oidcErrorIsForLogin } from "../../components/auth/SocialButtons";
import { ThreeDotLoader } from "../../components/Loaders";
import { RybbitLogo } from "../../components/RybbitLogo";
import { Alert, AlertDescription, AlertTitle } from "../../components/ui/alert";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { authClient } from "../../lib/auth";
import { Login } from "./components/login";
import { Signup } from "./components/signup";
import { useQueryStates, parseAsString } from "nuqs";

function AuthComponent() {
  const t = useExtracted();
  const [{ invitationId, organization, inviterEmail }] = useQueryStates({
    invitationId: parseAsString,
    organization: parseAsString,
    inviterEmail: parseAsString,
  });
  // A refused provider sign-in comes back here, to the tab its explanation is for.
  const startOnLogin = oidcErrorIsForLogin(useSearchParams());
  const [activeTab, setActiveTab] = useState<"login" | "signup">(startOnLogin ? "login" : "signup");

  // Construct callback URL to return to this page after OAuth
  const callbackURL = `/invitation?${new URLSearchParams({
    invitationId: invitationId ?? "",
    organization: organization ?? "",
    inviterEmail: inviterEmail ?? "",
  })}`;

  return (
    <Card className="w-full max-w-md p-1">
      <CardHeader>
        <RybbitLogo width={32} height={32} />
        <CardTitle className="text-2xl flex justify-center">{t("Join {organization}", { organization: organization ?? "" })}</CardTitle>
        <p className="text-center text-sm text-muted-foreground mt-2">{t("You've been invited by {inviterEmail}", { inviterEmail: inviterEmail ?? "" })}</p>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="login" value={activeTab} onValueChange={v => setActiveTab(v as "login" | "signup")}>
          <TabsList className="grid w-full grid-cols-2 mb-6">
            <TabsTrigger value="signup">{t("Sign Up")}</TabsTrigger>
            <TabsTrigger value="login">{t("Login")}</TabsTrigger>
          </TabsList>

          <TabsContent value="login">
            <Login callbackURL={callbackURL} />
          </TabsContent>

          <TabsContent value="signup">
            <Signup callbackURL={callbackURL} />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

function AcceptInvitationInner() {
  const t = useExtracted();
  const [{ invitationId, organization, inviterEmail }] = useQueryStates({
    invitationId: parseAsString,
    organization: parseAsString,
    inviterEmail: parseAsString,
  });
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string>("");

  const acceptInvitation = async () => {
    setIsLoading(true);
    setError("");
    try {
      const res = await authClient.organization.acceptInvitation({
        invitationId: invitationId ?? "",
      });
      if (res.error) {
        setError(res.error.message ?? "");
      } else {
        router.push("/");
      }
    } catch (error) {
      setError(String(error));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <RybbitLogo width={32} height={32} />
        <CardTitle className="text-2xl flex justify-center">{t("Invitation")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-4">
          <p className="text-center">
            {t("You have been invited to join {organization} by {inviterEmail}", { organization: organization ?? "", inviterEmail: inviterEmail ?? "" })}
          </p>

          <Button onClick={acceptInvitation} disabled={isLoading} variant="success" className="w-full">
            {isLoading ? t("Accepting...") : t("Accept Invitation")}
          </Button>

          {error && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>{t("Error")}</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function InvitationContent() {
  const { data: sessionData, isPending } = authClient.useSession();

  return <>{isPending ? <ThreeDotLoader /> : !sessionData?.user ? <AuthComponent /> : <AcceptInvitationInner />}</>;
}

export default function AcceptInvitation() {
  return (
    <div className="flex flex-col min-h-dvh">
      <div className="flex justify-center items-center grow p-4">
        <Suspense fallback={<ThreeDotLoader />}>
          <InvitationContent />
        </Suspense>
      </div>
    </div>
  );
}
