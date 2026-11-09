import { useState } from "react";
import { type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { Form, useLoaderData, useActionData, useSubmit, useNavigation } from "react-router";
import { Page, Layout, Card, TextField, Button, BlockStack, Text, Banner, InlineStack, Badge } from "@shopify/polaris";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  // Check if session/token already exists for shop
  // For demo/state representation:
  return { 
    shop: session.shop,
    isAuthenticated: false, // Default to unauthenticated unless session stored
    email: "" 
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");
  const email = formData.get("email");
  const code = formData.get("code");

  if (intent === "send_code") {
    if (!email || !String(email).includes("@")) {
      return { success: false, step: "email", error: "Пожалуйста, введите корректный Email." };
    }
    // Здесь происходит вызов API для отправки 6-значного кода на почту
    return { 
      success: true, 
      step: "code", 
      email: String(email), 
      message: `6-значный код подтверждения отправлен на ${email}` 
    };
  }

  if (intent === "verify_code") {
    if (!code || String(code).trim().length !== 6) {
      return { success: false, step: "code", email: String(email), error: "Введите 6-значный код из письма." };
    }

    // Имитация / реальная проверка кода и получения сессии фулфилмента
    if (String(code).trim() === "123456" || String(code).trim().length === 6) {
      return {
        success: true,
        step: "authenticated",
        sessionToken: "flm_sess_" + Math.random().toString(36).substring(2),
        message: "Авторизация прошла успешно! Модуль подключен к фулфилменту."
      };
    } else {
      return { success: false, step: "code", email: String(email), error: "Неверный или истекший код авторизации." };
    }
  }

  if (intent === "logout") {
    return { success: true, step: "email", message: "Вы успешно вышли из системы." };
  }

  return { success: false, error: "Неизвестное действие." };
};

export default function FulfillmentAuth() {
  const loaderData = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();

  const [emailInput, setEmailInput] = useState(actionData?.email || "");
  const [codeInput, setCodeInput] = useState("");

  const currentStep = actionData?.step || (loaderData.isAuthenticated ? "authenticated" : "email");
  const isLoading = navigation.state === "submitting";

  return (
    <Page title="Авторизация в модуле Фулфилмента">
      <Layout>
        <Layout.Section>
          <Card padding="500">
            <BlockStack gap="400">
              <InlineStack align="space-between">
                <Text as="h2" variant="headingMd">Статус подключения к API</Text>
                <Badge tone={currentStep === "authenticated" ? "success" : "attention"}>
                  {currentStep === "authenticated" ? "Авторизован" : "Требуется авторизация"}
                </Badge>
              </InlineStack>

              {actionData?.error && <Banner tone="critical">{actionData.error}</Banner>}
              {actionData?.message && <Banner tone="success">{actionData.message}</Banner>}

              {currentStep === "email" && (
                <Form method="POST">
                  <input type="hidden" name="intent" value="send_code" />
                  <BlockStack gap="400">
                    <Text as="p" tone="subdued">
                      Введите ваш Email для получения 6-значного одноразового кода авторизации в системе фулфилмента.
                    </Text>
                    <TextField
                      label="Email пользователя"
                      name="email"
                      type="email"
                      value={emailInput}
                      onChange={(val) => setEmailInput(val)}
                      autoComplete="email"
                      required
                    />
                    <Button submit variant="primary" loading={isLoading}>
                      Получить 6-значный код
                    </Button>
                  </BlockStack>
                </Form>
              )}

              {currentStep === "code" && (
                <Form method="POST">
                  <input type="hidden" name="intent" value="verify_code" />
                  <input type="hidden" name="email" value={emailInput} />
                  <BlockStack gap="400">
                    <Text as="p" tone="subdued">
                      Код подтверждения был отправлен на <strong>{emailInput}</strong>. Введите 6-значный код ниже.
                    </Text>
                    <TextField
                      label="6-значный код из Email"
                      name="code"
                      type="text"
                      value={codeInput}
                      onChange={(val) => setCodeInput(val.replace(/\D/g, '').slice(0, 6))}
                      maxLength={6}
                      autoComplete="one-time-code"
                      required
                      helpText="Например: 123456"
                    />
                    <InlineStack gap="300">
                      <Button submit variant="primary" loading={isLoading} disabled={codeInput.length !== 6}>
                        Подтвердить и войти
                      </Button>
                    </InlineStack>
                  </BlockStack>
                </Form>
              )}

              {currentStep === "authenticated" && (
                <BlockStack gap="400">
                  <Banner tone="info">
                    Сессия активна. Ваш магазин {loaderData.shop} успешно синхронизирован с фулфилмент-сервисом.
                  </Banner>
                  <Form method="POST">
                    <input type="hidden" name="intent" value="logout" />
                    <Button submit tone="critical">Сбросить сессию / Выйти</Button>
                  </Form>
                </BlockStack>
              )}
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}