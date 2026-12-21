import { useEffect, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { redirect, useFetcher, useNavigate } from "react-router";
import { Banner, BlockStack, Button, Card, InlineStack, Layout, Page, Text, TextField } from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import {
  readConnection,
  requestLoginCode,
  revokeRefreshToken,
  saveConnection,
  verifyLoginCode,
} from "../fulfillment.server";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type ActionData =
  | { intent: "request_code"; success: true; email: string }
  | { intent: "verify_code"; success: true }
  | { intent: "request_code" | "verify_code"; success: false; error: string };

// Уже вошли — на главную страницу приложения
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const connection = await readConnection(admin);
  if (connection) throw redirect("/app");
  return null;
};

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionData> => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent") === "verify_code" ? "verify_code" : "request_code";

  const email = String(formData.get("email") || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) {
    return { intent, success: false, error: "Bitte geben Sie eine gültige E-Mail-Adresse ein." };
  }

  try {
    if (intent === "request_code") {
      const result = await requestLoginCode(email);
      return result.ok
        ? { intent, success: true, email }
        : { intent, success: false, error: result.error };
    }

    const code = String(formData.get("code") || "").replace(/\D/g, "").slice(0, 6);
    if (code.length !== 6) {
      return { intent, success: false, error: "Bitte geben Sie den 6-stelligen Bestätigungscode ein." };
    }

    const result = await verifyLoginCode(email, code);
    if (!result.ok) return { intent, success: false, error: result.error };

    try {
      await saveConnection(admin, result.connection);
    } catch (e: any) {
      // Код уже использован на сервере, а токены сохранить не удалось —
      // показываем причину и закрываем выданную сессию, чтобы она не осталась «висеть»
      console.error("[login] saveConnection failed:", e?.body?.errors ?? e);
      await revokeRefreshToken(result.connection.refresh_token);
      const reason =
        e?.body?.errors?.graphQLErrors?.[0]?.message ||
        (typeof e?.body?.errors?.message === "string" ? e.body.errors.message : null) ||
        e?.message ||
        "unbekannter Fehler";
      return {
        intent,
        success: false,
        error: `Der Code war korrekt, aber die Verbindung konnte nicht in Shopify gespeichert werden (${reason}). Bitte fordern Sie einen neuen Code an.`,
      };
    }
    return { intent, success: true };
  } catch (e: any) {
    return { intent, success: false, error: e?.message || "Verbindung zum Server fehlgeschlagen." };
  }
};

export default function Login() {
  const fetcher = useFetcher<ActionData>();
  const navigate = useNavigate();

  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);

  const busy = fetcher.state !== "idle";
  const data = fetcher.data;

  useEffect(() => {
    if (!data?.success) return;
    if (data.intent === "request_code") {
      setEmail(data.email);
      setCode("");
      setStep("code");
      setCooldown(60);
    }
    if (data.intent === "verify_code") {
      navigate("/app");
    }
  }, [data, navigate]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const submit = (intent: "request_code" | "verify_code") => {
    const fd = new FormData();
    fd.set("intent", intent);
    fd.set("email", email.trim().toLowerCase());
    if (intent === "verify_code") fd.set("code", code);
    fetcher.submit(fd, { method: "POST" });
  };

  const error = data && !data.success ? data.error : null;

  return (
    <Page narrowWidth title="Anmeldung beim Fulfillment-Konto">
      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              {error && (
                <Banner tone="critical">
                  <p>{error}</p>
                </Banner>
              )}

              {step === "email" ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submit("request_code");
                  }}
                >
                  <BlockStack gap="400">
                    <Text as="p" tone="subdued">
                      Geben Sie Ihre E-Mail-Adresse ein. Wir senden Ihnen einen 6-stelligen Bestätigungscode.
                    </Text>
                    <TextField
                      label="E-Mail"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={setEmail}
                      autoFocus
                    />
                    <InlineStack>
                      <Button submit variant="primary" loading={busy} disabled={!EMAIL_RE.test(email.trim())}>
                        Code senden
                      </Button>
                    </InlineStack>
                  </BlockStack>
                </form>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submit("verify_code");
                  }}
                >
                  <BlockStack gap="400">
                    <Text as="p" tone="subdued">
                      Der Code wurde an <strong>{email}</strong> gesendet und ist 3 Minuten gültig.
                    </Text>
                    <TextField
                      label="Bestätigungscode"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      maxLength={6}
                      value={code}
                      onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
                      autoFocus
                    />
                    <InlineStack gap="300">
                      <Button submit variant="primary" loading={busy} disabled={code.length !== 6}>
                        Anmelden
                      </Button>
                      <Button disabled={busy || cooldown > 0} onClick={() => submit("request_code")}>
                        {cooldown > 0 ? `Neuen Code anfordern (${cooldown}s)` : "Neuen Code anfordern"}
                      </Button>
                      <Button variant="plain" onClick={() => setStep("email")}>
                        Andere E-Mail
                      </Button>
                    </InlineStack>
                  </BlockStack>
                </form>
              )}
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
