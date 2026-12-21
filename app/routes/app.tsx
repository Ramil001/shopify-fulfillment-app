import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, Outlet, redirect, useLoaderData, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { Box, Button, InlineStack, Text } from "@shopify/polaris";

import { authenticate } from "../shopify.server";
import { LOGIN_PATH, readConnection } from "../fulfillment.server";

// Страницы, доступные без входа в Fulfillment-аккаунт
const PUBLIC_PATHS = [LOGIN_PATH, "/app/logout"];

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);

  // Шаг 1 — авторизация: пока нет подтверждённого входа, дальше экрана входа не пускаем
  const connection = await readConnection(admin);
  if (!connection && !PUBLIC_PATHS.includes(url.pathname)) {
    throw redirect(`${LOGIN_PATH}${url.search}`);
  }

  return {
    // eslint-disable-next-line no-undef
    apiKey: process.env.SHOPIFY_API_KEY || "",
    email: connection?.user.email ?? null,
  };
};

export default function App() {
  const { apiKey, email } = useLoaderData<typeof loader>();

  return (
    <AppProvider embedded apiKey={apiKey}>
      {email && (
        <s-app-nav>
          <s-link href="/app/asn-create">ASN / Lieferung</s-link>
          <s-link href="/app/orders-tracking">Bestellungen</s-link>
          <s-link href="/app/replenishment">Nachbestellungen</s-link>
          <s-link href="/app/stock-sync">Bestandsabgleich</s-link>
        </s-app-nav>
      )}
      {email && (
        <Box paddingBlock="200" paddingInline="400">
          <InlineStack align="end" blockAlign="center" gap="300">
            <Text as="span" tone="subdued" variant="bodySm">
              Angemeldet als {email}
            </Text>
            <Form method="post" action="/app/logout">
              <Button submit variant="plain">
                Abmelden
              </Button>
            </Form>
          </InlineStack>
        </Box>
      )}
      <Outlet />
    </AppProvider>
  );
}

// Shopify needs React Router to catch some thrown responses, so that their headers are included in the response.
export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
