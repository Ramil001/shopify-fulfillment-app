import { useEffect, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { createCookie, redirect, useFetcher } from "react-router";
import {
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  InlineStack,
  Layout,
  Page,
  Text,
  TextField,
} from "@shopify/polaris";

const API_URL =
  process.env.FULFILLMENT_API_URL || "https://api.fulfillment.software/api/v1";

const OTP_RESEND_SECONDS = 179;

const ffAuthCookie = createCookie("ff_auth", {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60 * 24 * 30,
  secrets: [process.env.SESSION_SECRET || "change-me-in-production"],
});

type ActionData =
  | {
      intent: "request_code";
      success: true;
      email: string;
    }
  | {
      intent: "request_code" | "verify_code";
      success: false;
      error: string;
    };

function mapBackendError(status?: string, fallback?: string): string {
  switch (status) {
    case "EXPIRED":
      return "Der Code ist abgelaufen oder wurde nicht gefunden. Bitte fordern Sie einen neuen Code an.";
    case "TOO_MANY_ATTEMPTS":
      return "Zu viele Fehlversuche. Bitte fordern Sie einen neuen Code an.";
    case "INVALID_CODE":
      return "Ungültiger Bestätigungscode.";
    case "BLOCKED":
      return "Dieses Konto wurde deaktiviert.";
    default:
      return fallback || "Ein Fehler ist aufgetreten. Bitte versuchen Sie es erneut.";
  }
}

function formatTimer(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);
  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }
  return {};
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "request_code");
  const email = String(formData.get("email") || "").trim().toLowerCase();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      intent: intent === "verify_code" ? "verify_code" : "request_code",
      success: false,
      error: "Bitte geben Sie eine gültige E-Mail-Adresse ein.",
    } satisfies ActionData;
  }

  if (intent === "verify_code") {
    const code = String(formData.get("code") || "").replace(/\D/g, "").slice(0, 6);
    if (code.length !== 6) {
      return {
        intent: "verify_code",
        success: false,
        error: "Bitte geben Sie den 6-stelligen Bestätigungscode ein.",
      } satisfies ActionData;
    }

    try {
      const response = await fetch(`${API_URL}/auth/authenticate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ email, code }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok || data.status !== "AUTHENTICATED") {
        return {
          intent: "verify_code",
          success: false,
          error: mapBackendError(data?.status, data?.error),
        } satisfies ActionData;
      }

      const cookieValue = await ffAuthCookie.serialize({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        user: data.user,
      });

      return redirect("/", {
        headers: {
          "Set-Cookie": cookieValue,
        },
      });
    } catch {
      return {
        intent: "verify_code",
        success: false,
        error: "Verbindung zum Auth-Server fehlgeschlagen.",
      } satisfies ActionData;
    }
  }

  // intent === "request_code"
  try {
    const response = await fetch(`${API_URL}/auth/authenticate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ email }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || data.status !== "PENDING_VERIFICATION") {
      return {
        intent: "request_code",
        success: false,
        error: mapBackendError(
          data?.status,
          data?.error || "Code konnte nicht gesendet werden."
        ),
      } satisfies ActionData;
    }

    return {
      intent: "request_code",
      success: true,
      email,
    } satisfies ActionData;
  } catch {
    return {
      intent: "request_code",
      success: false,
      error: "Verbindung zum Auth-Server fehlgeschlagen.",
    } satisfies ActionData;
  }
};

export default function Auth() {
  const fetcher = useFetcher<ActionData>();

  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);

  const isSubmitting = fetcher.state !== "idle";
  const actionData = fetcher.data;
  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  useEffect(() => {
    if (actionData?.intent === "request_code" && actionData.success) {
      setEmail(actionData.email);
      setCode("");
      setStep("code");
      setSecondsLeft(OTP_RESEND_SECONDS);
    }
  }, [actionData]);

  useEffect(() => {
    if (step !== "code" || secondsLeft <= 0) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [step, secondsLeft]);

  const handleRequestCode = () => {
    if (!isEmailValid || isSubmitting) return;
    const fd = new FormData();
    fd.set("intent", "request_code");
    fd.set("email", email.trim().toLowerCase());
    fetcher.submit(fd, { method: "POST" });
  };

  const handleVerifyCode = () => {
    if (code.length !== 6 || isSubmitting) return;
    const fd = new FormData();
    fd.set("intent", "verify_code");
    fd.set("email", email.trim().toLowerCase());
    fd.set("code", code);
    fetcher.submit(fd, { method: "POST" });
  };

  const handleBack = () => {
    setStep("email");
    setCode("");
    setSecondsLeft(0);
  };

  return (
    <Page narrowWidth>
      <Layout>
        <Layout.Section>
          <Box paddingBlockStart="800">
            <Card>
              <BlockStack gap="400">
                {step === "code" && (
                  <InlineStack>
                    <Button
                      variant="plain"
                      onClick={handleBack}
                      disabled={isSubmitting}
                    >
                      ← Zurück
                    </Button>
                  </InlineStack>
                )}

                {step === "email" ? (
                  <BlockStack gap="400">
                    <BlockStack gap="100">
                      <Text as="h1" variant="headingLg" alignment="center">
                        Bereit für den nächsten Versand?
                      </Text>
                      <Text as="p" tone="subdued" alignment="center">
                        Geben Sie Ihre E-Mail-Adresse ein, um fortzufahren
                      </Text>
                    </BlockStack>

                    <TextField
                      label="E-Mail-Adresse"
                      requiredIndicator
                      type="email"
                      name="email"
                      autoComplete="email"
                      placeholder="name@company.com"
                      value={email}
                      onChange={setEmail}
                      disabled={isSubmitting}
                    />

                    {actionData && !actionData.success && (
                      <Banner tone="critical">{actionData.error}</Banner>
                    )}

                    <Button
                      variant="primary"
                      size="large"
                      fullWidth
                      onClick={handleRequestCode}
                      loading={isSubmitting}
                      disabled={!isEmailValid}
                    >
                      Weiter
                    </Button>
                  </BlockStack>
                ) : (
                  <BlockStack gap="400">
                    <BlockStack gap="100">
                      <Text as="h1" variant="headingLg" alignment="center">
                        Bestätigungscode
                      </Text>
                      <Text as="p" tone="subdued" alignment="center">
                        Wir haben einen 6-stelligen Code an{" "}
                        <Text as="span" fontWeight="semibold" tone="base">
                          {email}
                        </Text>{" "}
                        gesendet
                      </Text>
                    </BlockStack>

                    <TextField
                      label="Bestätigungscode"
                      labelHidden
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="000000"
                      value={code}
                      onChange={(val) =>
                        setCode(val.replace(/\D/g, "").slice(0, 6))
                      }
                      disabled={isSubmitting}
                      monospaced
                    />

                    {actionData && !actionData.success && (
                      <Banner tone="critical">{actionData.error}</Banner>
                    )}

                    <Button
                      variant="primary"
                      size="large"
                      fullWidth
                      onClick={handleVerifyCode}
                      loading={isSubmitting}
                      disabled={code.length !== 6}
                    >
                      Anmelden
                    </Button>

                    <InlineStack align="center">
                      {secondsLeft > 0 ? (
                        <Text as="p" tone="subdued">
                          Neuer Code verfügbar in{" "}
                          <Text as="span" fontWeight="semibold" tone="base">
                            {formatTimer(secondsLeft)}
                          </Text>
                        </Text>
                      ) : (
                        <Button
                          variant="plain"
                          onClick={handleRequestCode}
                          disabled={isSubmitting}
                        >
                          Code erneut senden
                        </Button>
                      )}
                    </InlineStack>
                  </BlockStack>
                )}
              </BlockStack>
            </Card>
          </Box>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
