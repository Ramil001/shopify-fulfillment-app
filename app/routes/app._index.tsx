import { useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import {
  Page,
  Layout,
  Card,
  Button,
  Select,
  BlockStack,
  InlineStack,
  Text,
  Box,
  Badge,
  DataTable,
  IndexTable,
  Grid,
} from "@shopify/polaris";

import { authenticate } from "../shopify.server";

// --- КОНФИГУРАЦИЯ API ФУЛФИЛМЕНТА ---
const FULFILLMENT_API_URL = "https://api.fulfillment.software";
// ВАЖНО: перенесите ключ в переменную окружения, не храните в исходном коде
const FULFILLMENT_API_KEY = process.env.FULFILLMENT_API_KEY || "3f05b43e7b9223e22f3de9b6c94b7df5db073f6ed281ac9e9179a8597e7a1c12";

// GraphQL-запрос для получения товаров в loader
const SHOPIFY_PRODUCTS_QUERY = `#graphql
  query getProductsWithVariants {
    products(first: 50) {
      nodes {
        id
        title
        variants(first: 20) {
          nodes {
            id
            title
            sku
            barcode
            inventoryQuantity
            inventoryItem {
              id
            }
          }
        }
      }
    }
  }
`;

// --- Вспомогательная функция: запрос остатков к API Фулфилмента ---
async function fetchFulfillmentStocks(skus: string[], groupBy: string[]) {
  const res = await fetch(`${FULFILLMENT_API_URL}/api/v1/stocks/availability`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Fulfillment-API-Key": FULFILLMENT_API_KEY,
    },
    body: JSON.stringify({
      filters: { skus },
      group_by: groupBy,
      include_reserved: true,
    }),
  });

  if (!res.ok) {
    console.error("Ошибка API Фулфилмента:", await res.text());
    return [];
  }

  const json = await res.json();
  return json.data || [];
}

// --- LOADER: Чтение и сопоставление остатков ---
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);

  let rawProducts: any[] = [];

  try {
    const shopifyRes = await admin.graphql(SHOPIFY_PRODUCTS_QUERY);
    const shopifyJson = await shopifyRes.json();
    rawProducts = shopifyJson.data?.products?.nodes || [];
  } catch (err) {
    console.error("Ошибка при запросе к Shopify API:", err);
  }

  const allVariants: any[] = [];
  rawProducts.forEach((prod: any) => {
    prod.variants?.nodes?.forEach((variant: any) => {
      allVariants.push({
        productId: prod.id,
        productTitle: prod.title,
        variantId: variant.id,
        variantTitle: variant.title,
        sku: variant.sku,
        gtin: variant.barcode,
        shopifyStock: variant.inventoryQuantity,
        inventoryItemId: variant.inventoryItem?.id,
      });
    });
  });

  const skus = allVariants
    .map((v) => v.sku)
    .filter((sku): sku is string => Boolean(sku && sku.trim() !== ""));

  // Итоговый (суммарный по всем складам) остаток на SKU — для сравнения с Shopify
  const fulfillmentStocksMap: Record<string, { available: number; reserved: number }> = {};
  // Разбивка по складам — только для карточки "Остатки по складам"
  const locationsSummaryMap: Record<string, { totalItems: number; totalStock: number }> = {};

  if (skus.length > 0) {
    try {
      // 1. Агрегированный остаток по product_id (без разбивки по складам)
      const totalItems = await fetchFulfillmentStocks(skus, ["product_id"]);
      totalItems.forEach((item: any) => {
        if (item.product_sku) {
          fulfillmentStocksMap[item.product_sku] = {
            available: item.available || 0,
            reserved: item.reserved || 0,
          };
        }
      });

      // 2. Разбивка по складам — отдельным запросом, только для отображения
      const byLocationItems = await fetchFulfillmentStocks(skus, ["location_id", "product_id"]);
      byLocationItems.forEach((item: any) => {
        const locName = item.location_name || "Odoo Lager";
        if (!locationsSummaryMap[locName]) {
          locationsSummaryMap[locName] = { totalItems: 0, totalStock: 0 };
        }
        locationsSummaryMap[locName].totalItems += 1;
        locationsSummaryMap[locName].totalStock += item.available || 0;
      });
    } catch (err) {
      console.error("Не удалось связаться с API Фулфилмента:", err);
    }
  }

  const total = allVariants.length;
  const missingSku = allVariants.filter((v) => !v.sku).length;
  const withGtin = allVariants.filter((v) => Boolean(v.gtin)).length;
  const synced = allVariants.filter(
    (v) => v.sku && fulfillmentStocksMap[v.sku] && fulfillmentStocksMap[v.sku].available === v.shopifyStock
  ).length;

  const productList = allVariants.map((v) => {
    const fulStock = v.sku ? fulfillmentStocksMap[v.sku] : null;
    const odooQty = fulStock ? fulStock.available : null; // сумма по всем складам
    const isSynced = fulStock !== null && odooQty === v.shopifyStock;

    return {
      id: v.variantId,
      title: `${v.productTitle}${v.variantTitle !== "Default Title" ? ` - ${v.variantTitle}` : ""}`,
      sku: v.sku || null,
      gtin: v.gtin || null,
      shopifyStock: v.shopifyStock,
      odooStock: odooQty,
      isSynced,
    };
  });

  const locationsSummary = Object.entries(locationsSummaryMap).map(([locName, stat]) => ({
    shopifyLocationName: "Shopify-Shop",
    odooWarehouseName: locName,
    totalItems: stat.totalItems,
    totalStock: stat.totalStock,
  }));

  return {
    isLoggedIn: true,
    selectedFulfillment: "odoo_main",
    fulfillmentOptions: [
      { label: "Odoo Hauptlager", value: "odoo_main" },
      { label: "Odoo Nebenlager", value: "odoo_secondary" },
    ],
    productsSummary: {
      total,
      synced,
      missingSku,
      withGtin,
    },
    locationsSummary,
    productList,
  };
};

// --- ACTION: Единая функция обновления остатков в Shopify ---
export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "sync") {
    try {
      // 1. Получаем первую активную локацию
      const locRes = await admin.graphql(`#graphql
        query getLocations {
          locations(first: 10) {
            nodes {
              id
              name
              isActive
            }
          }
        }
      `);
      const locData = await locRes.json();
      const locations = locData.data?.locations?.nodes || [];
      const locationId = locations.length > 0 ? locations[0].id : null;

      if (!locationId) {
        return { success: false, message: "Es wurde kein aktiver Standort in Shopify gefunden!" };
      }

      const shopifyRes = await admin.graphql(`#graphql
        query getVariantsAndInventory {
          productVariants(first: 250) {
            nodes {
              sku
              inventoryItem {
                id
                inventoryLevel(locationId: "${locationId}") {
                  quantities(names: ["available"]) {
                    quantity
                  }
                }
              }
            }
          }
        }
      `);

      const shopifyData = await shopifyRes.json();
      const variants = shopifyData.data?.productVariants?.nodes || [];
      const skus = variants.map((v: any) => v.sku).filter(Boolean);

      if (skus.length === 0) {
        return { success: false, message: "Keine Produkte mit SKU zur Synchronisierung vorhanden." };
      }

      // 3. Получаем свежие остатки из Фулфилмент API — агрегированные по product_id
      //    (без группировки по локациям, т.к. в Shopify пишем в одну локацию суммарно)
      const fulItems = await fetchFulfillmentStocks(skus, ["product_id"]);

      const stockBySku: Record<string, number> = {};
      fulItems.forEach((item: any) => {
        if (item.product_sku) {
          stockBySku[item.product_sku] = item.available || 0;
        }
      });

      const quantitiesToSet = variants
        .filter((v: any) => v.sku && stockBySku[v.sku] !== undefined)
        .map((v: any) => {
          // Получаем текущий остаток из GraphQL-ответа
          const currentQty = v.inventoryItem?.inventoryLevel?.quantities?.[0]?.quantity ?? 0;

          return {
            inventoryItemId: v.inventoryItem.id,
            locationId: locationId,
            quantity: Number(stockBySku[v.sku]),            // Новое количество из Odoo (сумма по всем складам)
            changeFromQuantity: Number(currentQty),         // Текущее количество в Shopify
          };
        });

      if (quantitiesToSet.length === 0) {
        return { success: false, message: "Keine übereinstimmenden SKUs zwischen Shopify und Fulfillment gefunden." };
      }

      // 5. Выполняем GraphQL-мутацию с директивой @idempotent(key: ...)
      const idempotencyKey = crypto.randomUUID();

      const updateRes = await admin.graphql(
        `#graphql
        mutation inventorySetQuantities($input: InventorySetQuantitiesInput!, $idempotencyKey: String!) {
          inventorySetQuantities(input: $input) @idempotent(key: $idempotencyKey) {
            inventoryAdjustmentGroup {
              createdAt
              reason
              changes {
                name
                delta
              }
            }
            userErrors {
              field
              message
            }
          }
        }`,
        {
          variables: {
            input: {
              name: "available",
              reason: "correction",
              quantities: quantitiesToSet,
            },
            idempotencyKey,
          },
        }
      );
      const updateResult = await updateRes.json();
      const errors = updateResult.data?.inventorySetQuantities?.userErrors;

      if (errors && errors.length > 0) {
        return { success: false, message: `Shopify-Fehler: ${errors[0].message}` };
      }

      return {
        success: true,
        message: `Synchronisierung erfolgreich! Aktualisierte Produkte in Shopify: ${quantitiesToSet.length}`,
      };
    } catch (err: any) {
      console.error("Sync Error:", err);
      return { success: false, message: `Synchronisierungsfehler: ${err.message}` };
    }
  }

  return null;
};

// --- ИНТЕРФЕЙС СТРАНИЦЫ ---
export default function Index() {
  const loaderData = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();

  const { productsSummary, locationsSummary, productList } = loaderData;
  const [selectedFulfillment, setSelectedFulfillment] = useState("odoo_main");
  const isLoading = fetcher.state === "submitting";

  return (
    <Page title="Odoo-Fulfillment-Software-Integration">
      <Layout>
        <Layout.Section>
          <BlockStack gap="500">
            {/* Уведомление о результате синхронизации */}
            {fetcher.data?.message && (
              <Box padding="400" background={fetcher.data.success ? "bg-fill-success-secondary" : "bg-fill-critical-secondary"}>
                <Text as="p" fontWeight="bold">
                  {fetcher.data.message}
                </Text>
              </Box>
            )}

            {/* 1. Блок запуска синхронизации */}
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Synchronisierungsquelle
                </Text>
                <InlineStack align="space-between" blockAlign="center">
                  <Box width="300px">
                    <Select
                      label="Odoo-Lager auswählen"
                      labelHidden
                      options={loaderData.fulfillmentOptions}
                      value={selectedFulfillment}
                      onChange={setSelectedFulfillment}
                    />
                  </Box>
                  <fetcher.Form method="POST">
                    <input type="hidden" name="intent" value="sync" />
                    <Button submit variant="primary" loading={isLoading}>
                      Produkte synchronisieren
                    </Button>
                  </fetcher.Form>
                </InlineStack>
              </BlockStack>
            </Card>

            {/* 2. Статистика */}
            <Grid>
              <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3, xl: 3 }}>
                <Card padding="400">
                  <BlockStack gap="100">
                    <Text as="p" variant="bodySm" tone="subdued">Produkte gesamt</Text>
                    <Text as="p" variant="headingLg">{productsSummary?.total || 0}</Text>
                  </BlockStack>
                </Card>
              </Grid.Cell>
              <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3, xl: 3 }}>
                <Card padding="400">
                  <BlockStack gap="100">
                    <Text as="p" variant="bodySm" tone="subdued">Synchronisiert</Text>
                    <InlineStack gap="200" align="start" blockAlign="center">
                      <Text as="p" variant="headingLg">{productsSummary?.synced || 0}</Text>
                      <Badge tone="success">OK</Badge>
                    </InlineStack>
                  </BlockStack>
                </Card>
              </Grid.Cell>
              <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3, xl: 3 }}>
                <Card padding="400">
                  <BlockStack gap="100">
                    <Text as="p" variant="bodySm" tone="subdued">Ohne SKU</Text>
                    <InlineStack gap="200" align="start" blockAlign="center">
                      <Text as="p" variant="headingLg">{productsSummary?.missingSku || 0}</Text>
                      {productsSummary?.missingSku > 0 && <Badge tone="critical">Handlungsbedarf</Badge>}
                    </InlineStack>
                  </BlockStack>
                </Card>
              </Grid.Cell>
              <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3, xl: 3 }}>
                <Card padding="400">
                  <BlockStack gap="100">
                    <Text as="p" variant="bodySm" tone="subdued">Mit GTIN verknüpft</Text>
                    <Text as="p" variant="headingLg">{productsSummary?.withGtin || 0}</Text>
                  </BlockStack>
                </Card>
              </Grid.Cell>
            </Grid>

            {/* 3. Склады */}
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Bestände nach Odoo-Lagern
                </Text>
                <DataTable
                  columnContentTypes={["text", "text", "numeric", "numeric"]}
                  headings={["Shopify-Standort", "Odoo-Lager", "Positionen", "Gesamtbestand"]}
                  rows={locationsSummary?.map((loc) => [
                    loc.shopifyLocationName,
                    loc.odooWarehouseName,
                    loc.totalItems,
                    loc.totalStock,
                  ]) || []}
                />
              </BlockStack>
            </Card>

            {/* 4. Таблица сравнения остатков (сумма по всем складам Odoo) */}
            <Card padding="0">
              <Box padding="400">
                <Text as="h2" variant="headingMd">
                  Bestandsvergleich und Synchronisierung
                </Text>
              </Box>
              <IndexTable
                resourceName={{ singular: "Produkt", plural: "Produkte" }}
                itemCount={productList?.length || 0}
                selectable={false}
                headings={[
                  { title: "Produkt" },
                  { title: "SKU" },
                  { title: "GTIN / Barcode" },
                  { title: "Bestand in Shopify" },
                  { title: "Bestand in Odoo (Summe aller Lager)" },
                  { title: "Status" },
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
                        <Badge tone="critical">Keine SKU</Badge>
                      )}
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      {item.gtin ? (
                        <Text as="span" variant="bodyCode">{item.gtin}</Text>
                      ) : (
                        <Text as="span" tone="subdued">—</Text>
                      )}
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <Text as="span" fontWeight="bold">{item.shopifyStock}</Text>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      {item.odooStock !== null ? (
                        <Text as="span" fontWeight="bold" tone="success">{item.odooStock}</Text>
                      ) : (
                        <Text as="span" tone="subdued">Nicht in Odoo</Text>
                      )}
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      {item.isSynced ? (
                        <Badge tone="success">Synchronisiert</Badge>
                      ) : (
                        <Badge tone="warning">Abweichung</Badge>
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