import { useEffect, useState, useCallback, useRef } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import {
  Page,
  Layout,
  Card,
  Button,
  ButtonGroup,
  TextField,
  Select,
  BlockStack,
  InlineStack,
  Text,
  Box,
  Tabs,
  Divider,
  Grid,
  Badge,
  DataTable,
  IndexTable,
} from "@shopify/polaris";

const GOOGLE_CLIENT_ID = "YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  return {
    isLoggedIn: true,
    selectedFulfillment: "odoo_main",
    fulfillmentOptions: [
      { label: "Odoo Основной склад", value: "odoo_main" },
      { label: "Odoo Дополнительный склад", value: "odoo_secondary" },
    ],
    productsSummary: {
      total: 120,
      synced: 105,
      missingSku: 8,
      withGtin: 112,
    },
    locationsSummary: [
      {
        shopifyLocationName: "Основной склад",
        odooWarehouseName: "WH/Stock",
        totalItems: 95,
        totalStock: 1420,
      },
      {
        shopifyLocationName: "Fulfillment",
        odooWarehouseName: "SHOP/Stock",
        totalItems: 25,
        totalStock: 310,
      },
    ],
    productList: [
      {
        id: "1",
        title: "Футболка Oversize Black",
        sku: "TSH-BLK-L",
        gtin: "4820000000001",
        locationName: "Основной склад",
        stockQty: 45,
        isSynced: true,
      },
      {
        id: "2",
        title: "Худи Oversize White",
        sku: null,
        gtin: "4820000000002",
        locationName: "Основной склад",
        stockQty: 12,
        isSynced: false,
      },
      {
        id: "3",
        title: "Свитшот Blue M",
        sku: "SWT-BLU-M",
        gtin: null,
        locationName: "WH/Stock",
        stockQty: 8,
        isSynced: true,
      },
    ],
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "send_code") {
    const email = String(formData.get("email") ?? "");
    const mode = String(formData.get("mode") ?? "login");
    return {
      success: true,
      step: "code",
      mode,
      email,
      message:
        mode === "register"
          ? `Код подтверждения для регистрации отправлен на ${email}`
          : `Код подтверждения отправлен на ${email}`,
    };
  }

  if (intent === "verify_code") {
    const email = String(formData.get("email") ?? "");
    const code = String(formData.get("code") ?? "");
    const mode = String(formData.get("mode") ?? "login");
    const isValid = code.length === 6;

    if (!isValid) {
      return { success: false, step: "code", mode, email, message: "Неверный код подтверждения" };
    }

    const fulfillments = [
      { id: "ful_01", name: "Фулфилмент Германия (Берлин)", productsCount: 1420 },
      { id: "ful_02", name: "Фулфилмент Польша (Варшава)", productsCount: 850 },
      { id: "ful_03", name: "Центральный склад Odoo Hub", productsCount: 3100 },
    ];

    return {
      success: true,
      isLoggedIn: true,
      token: "mock_jwt_token_12345",
      availableFulfillments: fulfillments,
      message: mode === "register" ? "Регистрация завершена!" : "Успешный вход!",
    };
  }

  if (intent === "google_login") {
    const credential = String(formData.get("credential") ?? "");
    if (!credential) return { success: false, message: "Не удалось получить данные от Google" };

    const fulfillments = [
      { id: "ful_01", name: "Фулфилмент Германия (Берлин)", productsCount: 1420 },
      { id: "ful_02", name: "Фулфилмент Польша (Варшава)", productsCount: 850 },
      { id: "ful_03", name: "Центральный склад Odoo Hub", productsCount: 3100 },
    ];

    return {
      success: true,
      isLoggedIn: true,
      token: "mock_jwt_token_google",
      availableFulfillments: fulfillments,
      message: "Вход через Google выполнен успешно!",
    };
  }

  if (intent === "select_fulfillment") {
    return {
      success: true,
      isLoggedIn: true,
      selectedFulfillment: String(formData.get("fulfillmentId")),
      message: "Фулфилмент привязан к магазину!",
    };
  }

  if (intent === "sync") {
    return { success: true, message: "Синхронизация с выбранным фулфилментом успешно завершена!" };
  }

  return null;
};

// --- Узкий центрированный контейнер в стиле GitHub/VK ---
function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        minHeight: "100vh",
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        background: "#f6f6f7",
        padding: "24px",
        boxSizing: "border-box",
      }}
    >
      <div style={{ width: "100%", maxWidth: 380 }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <Text as="h1" variant="headingLg">
            Odoo Fulfillment Software
          </Text>
        </div>

        <div
          style={{
            background: "#fff",
            borderRadius: 12,
            boxShadow: "0 1px 2px rgba(0,0,0,0.04), 0 8px 24px rgba(0,0,0,0.06)",
            border: "1px solid #e3e3e3",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

export default function Index() {
  const loaderData = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();

  const {
    productsSummary,
    locationsSummary,
    productList,
  } = loaderData;

  const [selectedTab, setSelectedTab] = useState(0);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authStep, setAuthStep] = useState<"email" | "code" | "forgot_password">("email");
  const [email, setEmail] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const handleResetEmailChange = useCallback((value: string) => setResetEmail(value), []);
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [code, setCode] = useState("555555");
  const [selectedFulfillment, setSelectedFulfillment] = useState("");

  const googleButtonRef = useRef<HTMLDivElement>(null);
  const googleInitialized = useRef(false);

  const isLoggedIn = fetcher.data?.isLoggedIn ?? loaderData?.isLoggedIn ?? false;
  const fulfillments = fetcher.data?.availableFulfillments ?? loaderData?.availableFulfillments ?? [];
  const currentFulfillment = fetcher.data?.selectedFulfillment ?? loaderData?.selectedFulfillment ?? "";
  const isLoading = fetcher.state === "submitting";

  const handleEmailChange = useCallback((value: string) => setEmail(value), []);
  const handleFullNameChange = useCallback((value: string) => setFullName(value), []);
  const handleCompanyNameChange = useCallback((value: string) => setCompanyName(value), []);
  const handleCodeChange = useCallback((value: string) => setCode(value), []);
  const handleFulfillmentChange = useCallback((value: string) => setSelectedFulfillment(value), []);

  useEffect(() => {
    if (fetcher.data?.message) {
      shopify.toast.show(fetcher.data.message, { isError: fetcher.data.success === false });
    }
    if (fetcher.data?.step === "code") setAuthStep("code");
  }, [fetcher.data, shopify]);

  useEffect(() => {
    if (selectedTab === 1 || isLoggedIn) return;
    const google = (window as any).google;
    if (!google?.accounts?.id || !googleButtonRef.current) return;

    if (!googleInitialized.current) {
      google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleGoogleCredential,
        auto_select: false,
      });
      googleInitialized.current = true;
    }

    google.accounts.id.renderButton(googleButtonRef.current, {
      theme: "outline",
      size: "large",
      type: "standard",
      shape: "pill",
      width: 320,
      text: "continue_with",
    });

    google.accounts.id.prompt();
  }, [selectedTab, isLoggedIn]);

  const handleGoogleCredential = useCallback((response: { credential: string }) => {
    const formData = new FormData();
    formData.append("intent", "google_login");
    formData.append("credential", response.credential);
    fetcher.submit(formData, { method: "POST" });
  }, [fetcher]);

  const tabs = [
  ];

  const fulfillmentOptions = [
    { label: "-- Выберите склад из Odoo --", value: "", disabled: true },
    ...fulfillments.map((f: any) => ({
      label: `${f.name} (${f.productsCount} товаров)`,
      value: f.id,
    })),
  ];

  if (!isLoggedIn) {
    return (
      <AuthShell>
        <Box padding="600">
          <BlockStack gap="400">
            <Tabs
              tabs={tabs}
              selected={selectedTab}
              onSelect={(index) => {
                setSelectedTab(index);
                setAuthStep("email");
              }}
            />

            {selectedTab === 0 ? (
              authStep === "email" ? (
                <fetcher.Form method="POST">
                  <input type="hidden" name="intent" value="send_code" />
                  <input type="hidden" name="mode" value={authMode} />
                  <BlockStack gap="300">
                    <InlineStack align="center">
                      <ButtonGroup variant="segmented">
                        <Button pressed={authMode === "login"} onClick={() => setAuthMode("login")}>
                          Вход
                        </Button>
                        <Button pressed={authMode === "register"} onClick={() => setAuthMode("register")}>
                          Регистрация
                        </Button>
                      </ButtonGroup>
                    </InlineStack>

                    {authMode === "register" && (
                      <>
                        <TextField
                          label="Имя и фамилия"
                          name="fullName"
                          value={fullName}
                          onChange={handleFullNameChange}
                          autoComplete="name"
                          requiredIndicator
                        />
                        <TextField
                          label="Название компании"
                          name="companyName"
                          value={companyName}
                          onChange={handleCompanyNameChange}
                          autoComplete="organization"
                        />
                      </>
                    )}

                    <TextField
                      label="Email"
                      name="email"
                      type="email"
                      value={email}
                      onChange={handleEmailChange}
                      autoComplete="username"
                      requiredIndicator
                    />

                    <Button
                      submit
                      variant="primary"
                      fullWidth
                      loading={isLoading}
                      disabled={!email || (authMode === "register" && !fullName)}
                    >
                      {authMode === "register" ? "Зарегистрироваться" : "Отправить код"}
                    </Button>
                      <Divider />
                      
                      <Box paddingBlockStart="200">
                        <InlineStack align="center">
                          <div ref={googleButtonRef} id="google-one-tap-button" />
                        </InlineStack>
                      </Box>
                  </BlockStack>
                </fetcher.Form>
              ) : (
                <fetcher.Form method="POST">
                  <input type="hidden" name="intent" value="verify_code" />
                  <input type="hidden" name="mode" value={authMode} />
                  <input type="hidden" name="email" value={email} />
                  <input type="hidden" name="fullName" value={fullName} />
                  <input type="hidden" name="companyName" value={companyName} />
                  <BlockStack gap="300">
                    <Text as="p" variant="bodySm" tone="subdued">
                      Код отправлен на {email}
                    </Text>
                    <TextField
                      label="Код подтверждения"
                      name="code"
                      value={code}
                      onChange={handleCodeChange}
                      autoComplete="one-time-code"
                      maxLength={6}
                      requiredIndicator
                    />
                    <Button submit variant="primary" fullWidth loading={isLoading} disabled={code.length < 6}>
                      {authMode === "register" ? "Завершить регистрацию" : "Подтвердить"}
                    </Button>
                  
                    <Button
                      variant="plain"
                      onClick={() => {
                        setAuthStep("email");
                        setCode("");
                      }}
                    >
                      Изменить данные
                    </Button>
                  </BlockStack>
                </fetcher.Form>
              )
            ) : (
              <BlockStack gap="300">
                <Divider />
                <Box paddingBlockStart="200">
                  <InlineStack align="center">
                    <div ref={googleButtonRef} id="google-one-tap-button" />
                  </InlineStack>
                </Box>
              </BlockStack>
            )}
          </BlockStack>
        </Box>
      </AuthShell>
    );
  }

  return (
    <Page title="Интеграция Odoo Fulfillment Software">
      <Layout>
        <Layout.Section>
          <BlockStack gap="500">
            {/* 1. Блок настройки фулфилмента и синхронизации */}
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Источник синхронизации
                </Text>
                <fetcher.Form method="POST">
                  <input type="hidden" name="intent" value="select_fulfillment" />
                  <input type="hidden" name="fulfillmentId" value={selectedFulfillment || currentFulfillment} />
                  <BlockStack gap="300">
                    <InlineStack align="space-between" blockAlign="center">
                      <Box width="300px">
                        <Select
                          label="Выберите доступный фулфилмент"
                          labelHidden
                          options={fulfillmentOptions}
                          value={selectedFulfillment || currentFulfillment}
                          onChange={handleFulfillmentChange}
                        />
                      </Box>
                      <ButtonGroup>
                        <Button submit loading={isLoading} disabled={!selectedFulfillment && !currentFulfillment}>
                          Сохранить выбранный
                        </Button>
                        <fetcher.Form method="POST">
                          <input type="hidden" name="intent" value="sync" />
                          <Button submit variant="primary" loading={isLoading}>
                            Синхронизировать товары
                          </Button>
                        </fetcher.Form>
                      </ButtonGroup>
                    </InlineStack>
                  </BlockStack>
                </fetcher.Form>
              </BlockStack>
            </Card>

            {/* 2. Статистика по SKU, GTIN и остаткам */}
            <Grid>
              <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3, xl: 3 }}>
                <Card padding="400">
                  <BlockStack gap="100">
                    <Text as="p" variant="bodySm" tone="subdued">Всего товаров</Text>
                    <Text as="p" variant="headingLg">{productsSummary?.total || 0}</Text>
                  </BlockStack>
                </Card>
              </Grid.Cell>
              <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3, xl: 3 }}>
                <Card padding="400">
                  <BlockStack gap="100">
                    <Text as="p" variant="bodySm" tone="subdued">Синхронизировано</Text>
                    <InlineStack gap="200" align="start" blockAlign="center">
                      <Text as="p" variant="headingLg">{productsSummary?.synced || 0}</Text>
                      <Badge tone="success">ОК</Badge>
                    </InlineStack>
                  </BlockStack>
                </Card>
              </Grid.Cell>
              <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3, xl: 3 }}>
                <Card padding="400">
                  <BlockStack gap="100">
                    <Text as="p" variant="bodySm" tone="subdued">Без SKU</Text>
                    <InlineStack gap="200" align="start" blockAlign="center">
                      <Text as="p" variant="headingLg">{productsSummary?.missingSku || 0}</Text>
                      {productsSummary?.missingSku > 0 && <Badge tone="critical">Требует внимания</Badge>}
                    </InlineStack>
                  </BlockStack>
                </Card>
              </Grid.Cell>
              <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3, xl: 3 }}>
                <Card padding="400">
                  <BlockStack gap="100">
                    <Text as="p" variant="bodySm" tone="subdued">Привязано GTIN</Text>
                    <Text as="p" variant="headingLg">{productsSummary?.withGtin || 0}</Text>
                  </BlockStack>
                </Card>
              </Grid.Cell>
            </Grid>

            {/* 3. Остатки по локациям (складам) */}
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Остатки по локациям и складам
                </Text>
                <DataTable
                  columnContentTypes={["text", "text", "numeric", "numeric"]}
                  headings={["Локация Shopify", "Склад Odoo", "Позиций", "Общий остаток"]}
                  rows={locationsSummary?.map((loc) => [
                    loc.shopifyLocationName,
                    loc.odooWarehouseName,
                    loc.totalItems,
                    loc.totalStock,
                  ]) || []}
                />
              </BlockStack>
            </Card>

            {/* 4. Таблица товаров и GTIN */}
            <Card padding="0">
              <Box padding="400">
                <Text as="h2" variant="headingMd">
                  Список товаров и сопоставление GTIN
                </Text>
              </Box>
              <IndexTable
                resourceName={{ singular: "товар", plural: "товары" }}
                itemCount={productList?.length || 0}
                selectable={false}
                headings={[
                  { title: "Товар" },
                  { title: "SKU" },
                  { title: "GTIN / Баркод" },
                  { title: "Локация" },
                  { title: "Остаток Odoo" },
                  { title: "Статус" },
                ]}
              >
                {productList?.map((item, index) => (
                  <IndexTable.Row id={item.id} key={item.id} position={index}>
                    <IndexTable.Cell>
                      <Text variant="bodyMd" fontWeight="bold">
                        {item.title}
                      </Text>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      {item.sku ? (
                        <Text as="span" variant="bodyCode">{item.sku}</Text>
                      ) : (
                        <Badge tone="critical">Нет SKU</Badge>
                      )}
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      {item.gtin ? (
                        <Text as="span" variant="bodyCode">{item.gtin}</Text>
                      ) : (
                        <Text as="span" tone="subdued">—</Text>
                      )}
                    </IndexTable.Cell>
                    <IndexTable.Cell>{item.locationName}</IndexTable.Cell>
                    <IndexTable.Cell>{item.stockQty}</IndexTable.Cell>
                    <IndexTable.Cell>
                      {item.isSynced ? (
                        <Badge tone="success">Синхронизирован</Badge>
                      ) : (
                        <Badge tone="attention">Ожидает</Badge>
                      )}
                    </IndexTable.Cell>
                  </IndexTable.Row>
                ))}
              </IndexTable>
            </Card>
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};