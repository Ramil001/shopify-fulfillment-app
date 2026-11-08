import { redirect, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { Form, useLoaderData, useActionData } from "react-router";
import { Page, Layout, Card, TextField, Button, BlockStack, Text, Banner } from "@shopify/polaris";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);
  return { connected: false };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const apiKey = formData.get("apiKey");
  const email = formData.get("email");

  // Тестовый запрос на проверку ключа в API фулфиллмента
  try {
    const res = await fetch("https://api.fulfillment.software/api/v1/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Fulfillment-API-Key": String(apiKey) },
      body: JSON.stringify({ email }),
    });

    if (!res.ok) {
      return { success: false, error: "Ungültiger API-Schlüssel oder E-Mail." };
    }

    // Сохраняем ключ (например, в Shopify Shop Metafields или сессии)
    // Здесь для примера возвращаем успех
    return { success: true, message: "Erfolgreich mit dem Fulfillment-Dienst verbunden!" };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
};

export default function FulfillmentAuth() {
  const actionData = useActionData<typeof action>();

  return (
    <Page title="Fulfillment-K अकाउंट-Verbindung">
      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">Verbinden Sie Ihr Fulfillment-System</Text>
              <Text as="p" tone="subdued">
                Geben Sie Ihre API-Zugangsdaten ein, um Bestände zu synchronisieren, ASN-Anfragen zu erstellen und Sendungen zu verfolgen.
              </Text>
              {actionData?.error && <Banner tone="critical">{actionData.error}</Banner>}
              {actionData?.success && <Banner tone="success">{actionData.message}</Banner>}
              
              <Form method="POST">
                <BlockStack gap="400">
                  <TextField label="E-Mail / Benutzername" name="email" autoComplete="email" required />
                  <TextField label="Fulfillment API-Key / Token" name="apiKey" type="password" autoComplete="off" required />
                  <Button submit variant="primary">Verbindung herstellen</Button>
                </BlockStack>
              </Form>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}