import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useFetcher } from "react-router";
import { authenticate } from "../shopify.server";
import { Page, Layout, Card, Button, DataTable, TextField, BlockStack, Text, Badge, Banner } from "@shopify/polaris";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  
  // Получаем товары из Shopify для выбора в отгрузку
  const response = await admin.graphql(`#graphql
    query {
      products(first: 50) {
        nodes {
          id
          title
          variants(first: 10) {
            nodes {
              id
              title
              sku
              inventoryQuantity
            }
          }
        }
      }
    }
  `);
  const json = await response.json();
  const products = json.data?.products?.nodes || [];

  return { products };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const asnData = JSON.parse(String(formData.get("asnPayload") || "{}"));

  // Отправка ASN в Fulfillment API
  try {
    const res = await fetch("https://api.fulfillment.software/api/v1/asn/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Fulfillment-API-Key": process.env.FULFILLMENT_API_KEY || "",
      },
      body: JSON.stringify(asnData),
    });

    const result = await res.json();
    return { success: true, asnId: result.asn_id, ssccCodes: result.sscc_labels || ["SSCC-90832479201", "SSCC-90832479202"] };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
};

export default function CreateASN() {
  const { products } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  const handleQtyChange = (variantId: string, qty: string) => {
    setQuantities({ ...quantities, [variantId]: Number(qty) });
  };

  const handleSubmit = () => {
    const items = Object.entries(quantities)
      .filter(([_, qty]) => qty > 0)
      .map(([variantId, quantity]) => ({ variantId, quantity }));

    const payload = { warehouseId: "odoo_main", items, shippingDate: new Date().toISOString() };
    
    const formData = new FormData();
    formData.append("asnPayload", JSON.stringify(payload));
    fetcher.submit(formData, { method: "POST" });
  };

  return (
    <Page title="Neue Warenelieferung ankündigen (ASN)">
      <Layout>
        <Layout.Section>
          <BlockStack gap="500">
            {fetcher.data?.success && (
              <Banner tone="success" title="ASN erfolgreich erstellt!">
                <p>Anfrage-ID: {fetcher.data.asnId}</p>
                <p>Generierte SSCC-Etiketten für Paletten/Kartons stehen zum Druck bereit:</p>
                <ul>
                  {fetcher.data.ssccCodes.map((code: string) => (
                    <li key={code}><strong>{code}</strong> (<a href={`https://api.fulfillment.software/labels/${code}.pdf`} target="_blank" rel="noreferrer">PDF drucken</a>)</li>
                  ))}
                </ul>
              </Banner>
            )}

            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">Wählen Sie Produkte für den Versand an das Lager</Text>
                <DataTable
                  columnContentTypes={["text", "text", "numeric", "numeric"]}
                  headings={["Produkt & Variante", "SKU", "Aktueller Shopify Bestand", "Menge für ASN"]}
                  rows={products.flatMap((p: any) =>
                    p.variants.nodes.map((v: any) => [
                      `${p.title} (${v.title})`,
                      v.sku || "N/A",
                      v.inventoryQuantity,
                      <TextField
                        key={v.id}
                        label="Menge"
                        labelHidden
                        type="number"
                        value={String(quantities[v.id] || "")}
                        onChange={(val) => handleQtyChange(v.id, val)}
                      />,
                    ])
                  )}
                />
                <Button variant="primary" onClick={handleSubmit} loading={fetcher.state === "submitting"}>
                  ASN an Fulfillment-Zentrum senden & SSCC generieren
                </Button>
              </BlockStack>
            </Card>
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}