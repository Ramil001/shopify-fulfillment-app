import { useEffect, useMemo, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData, useSearchParams } from "react-router";
import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  Checkbox,
  IndexTable,
  InlineStack,
  Layout,
  Page,
  Select,
  Text,
  TextField,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import { FulfillmentApiError, getFulfillmentClient } from "../fulfillment.server";

// ---------------------------------------------------------------------------
// Типы
// ---------------------------------------------------------------------------

interface WarehouseOption {
  id: string;
  name: string | null;
  short_name: string | null;
}

interface FulfillmentOption {
  id: string;
  name: string;
  warehouses: WarehouseOption[];
}

interface VariantRow {
  id: string;
  title: string;
  sku: string | null;
  barcode: string | null;
  stock: number | null;
}

interface SelectedItem {
  title: string;
  sku: string;
  barcode: string | null;
  quantity: string;
}

type ActionData =
  | { success: true; asn: { id: string; reference: string; status: string; fulfillment: { name: string } } }
  | { success: false; error: string };

// ---------------------------------------------------------------------------
// Shopify: список товаров
// ---------------------------------------------------------------------------

const PRODUCTS_QUERY = `#graphql
  query AsnProducts($query: String) {
    products(first: 100, query: $query, sortKey: TITLE) {
      pageInfo {
        hasNextPage
      }
      nodes {
        id
        title
        variants(first: 50) {
          pageInfo {
            hasNextPage
          }
          nodes {
            id
            title
            sku
            barcode
            inventoryQuantity
          }
        }
      }
    }
  }
`;

// Поисковая строка Shopify: оставляем только безопасные символы
function buildSearchQuery(raw: string): string | null {
  const tokens = raw
    .replace(/[^\p{L}\p{N}\-_. ]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5);
  if (tokens.length === 0) return null;
  if (tokens.length === 1) {
    const t = tokens[0];
    return `title:${t}* OR sku:${t}* OR barcode:${t}*`;
  }
  return tokens.map((t) => `title:${t}*`).join(" AND ");
}

// ---------------------------------------------------------------------------
// Loader
// ---------------------------------------------------------------------------

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const client = await getFulfillmentClient(admin, request);

  const q = (new URL(request.url).searchParams.get("q") || "").slice(0, 100);

  const [shopifyJson, fulfillmentsResult] = await Promise.all([
    admin
      .graphql(PRODUCTS_QUERY, { variables: { query: buildSearchQuery(q) } })
      .then((r: Response) => r.json()),
    client
      .get<{ data: FulfillmentOption[] }>("/asn/fulfillments")
      .then((r) => ({ fulfillments: r.data ?? [], error: null as string | null }))
      .catch((err) => {
        if (err instanceof Response) throw err; // redirect на вход
        if (err instanceof FulfillmentApiError) return { fulfillments: [] as FulfillmentOption[], error: err.message };
        throw err;
      }),
  ]);

  const products = shopifyJson.data?.products?.nodes ?? [];
  let truncated = Boolean(shopifyJson.data?.products?.pageInfo?.hasNextPage);

  const variants: VariantRow[] = [];
  for (const p of products) {
    if (p.variants?.pageInfo?.hasNextPage) truncated = true;
    for (const v of p.variants?.nodes ?? []) {
      variants.push({
        id: v.id,
        title: v.title && v.title !== "Default Title" ? `${p.title} – ${v.title}` : p.title,
        sku: v.sku?.trim() || null,
        barcode: v.barcode || null,
        stock: typeof v.inventoryQuantity === "number" ? v.inventoryQuantity : null,
      });
    }
  }

  return {
    q,
    variants,
    truncated,
    fulfillments: fulfillmentsResult.fulfillments,
    fulfillmentsError: fulfillmentsResult.error,
  };
};

// ---------------------------------------------------------------------------
// Action: создать ASN
// ---------------------------------------------------------------------------

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionData> => {
  const { admin, session } = await authenticate.admin(request);
  const client = await getFulfillmentClient(admin, request);
  const formData = await request.formData();

  let payload: any;
  try {
    payload = JSON.parse(String(formData.get("payload") || ""));
  } catch {
    return { success: false, error: "Ungültige Anfrage." };
  }

  const fulfillmentId = String(payload?.fulfillment_id || "");
  const warehouseId = payload?.warehouse_id ? String(payload.warehouse_id) : undefined;
  const rawItems: any[] = Array.isArray(payload?.items) ? payload.items : [];

  if (!fulfillmentId) return { success: false, error: "Bitte wählen Sie ein Fulfillment aus." };
  if (rawItems.length === 0) return { success: false, error: "Bitte wählen Sie mindestens einen Artikel aus." };

  const items = [];
  for (const it of rawItems) {
    const sku = String(it?.sku || "").trim();
    const quantity = Number(it?.quantity);
    if (!sku) return { success: false, error: "Alle Artikel benötigen eine SKU." };
    if (!Number.isInteger(quantity) || quantity < 1) {
      return { success: false, error: `Ungültige Menge für SKU ${sku}.` };
    }
    items.push({
      sku,
      name: String(it?.name || sku),
      barcode: it?.barcode ? String(it.barcode) : undefined,
      quantity,
    });
  }

  const shop = session.shop.replace(/\.myshopify\.com$/, "");
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const reference = `ASN-${shop}-${stamp}`;

  try {
    const res = await client.post<{ data: any }>("/asn", {
      fulfillment_id: fulfillmentId,
      warehouse_id: warehouseId,
      reference,
      items,
    });
    return { success: true, asn: res.data };
  } catch (err) {
    if (err instanceof FulfillmentApiError) return { success: false, error: err.message };
    throw err;
  }
};

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

const STATUS_LABELS: Record<string, string> = {
  draft: "Entwurf – wartet auf Bestätigung durch das Fulfillment",
  waiting: "Wartet auf Bestätigung",
  confirmed: "Bestätigt",
  assigned: "Zugewiesen",
  done: "Abgeschlossen",
  cancel: "Storniert",
};

const isValidQty = (v: string) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 1_000_000;

export default function CreateASN() {
  const { variants, fulfillments, fulfillmentsError, q, truncated } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<ActionData>();
  const [searchParams, setSearchParams] = useSearchParams();

  const [fulfillmentId, setFulfillmentId] = useState(fulfillments[0]?.id ?? "");
  const [warehouseId, setWarehouseId] = useState(fulfillments[0]?.warehouses[0]?.id ?? "");
  const [selection, setSelection] = useState<Record<string, SelectedItem>>({});
  const [search, setSearch] = useState(q);

  const fulfillment = fulfillments.find((f) => f.id === fulfillmentId);
  const warehouses = fulfillment?.warehouses ?? [];

  // Поиск с задержкой; остальные параметры URL (shop, host, ...) сохраняем
  useEffect(() => {
    if (search === q) return;
    const t = setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (search.trim()) next.set("q", search.trim());
      else next.delete("q");
      setSearchParams(next, { replace: true });
    }, 400);
    return () => clearTimeout(t);
  }, [search, q, searchParams, setSearchParams]);

  // Если выбранный фулфилмент пропал из списка — берём первый
  useEffect(() => {
    if (!fulfillments.some((f) => f.id === fulfillmentId)) {
      setFulfillmentId(fulfillments[0]?.id ?? "");
    }
  }, [fulfillments, fulfillmentId]);

  useEffect(() => {
    if (!warehouses.some((w) => w.id === warehouseId)) {
      setWarehouseId(warehouses[0]?.id ?? "");
    }
  }, [warehouses, warehouseId]);

  // После успешного создания очищаем выбор
  const result = fetcher.data;
  useEffect(() => {
    if (result?.success) setSelection({});
  }, [result]);

  const selectedList = useMemo(() => Object.entries(selection), [selection]);
  const totalUnits = selectedList.reduce((sum, [, s]) => sum + (isValidQty(s.quantity) ? Number(s.quantity) : 0), 0);
  const allQtyValid = selectedList.every(([, s]) => isValidQty(s.quantity));
  const submitting = fetcher.state !== "idle";
  const canSubmit = Boolean(fulfillmentId && warehouseId) && selectedList.length > 0 && allQtyValid && !submitting;

  const toggle = (v: VariantRow, checked: boolean) => {
    setSelection((prev) => {
      const next = { ...prev };
      if (checked && v.sku) {
        next[v.id] = { title: v.title, sku: v.sku, barcode: v.barcode, quantity: prev[v.id]?.quantity ?? "1" };
      } else {
        delete next[v.id];
      }
      return next;
    });
  };

  const setQuantity = (id: string, quantity: string) =>
    setSelection((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id], quantity } } : prev));

  const handleSubmit = () => {
    const payload = {
      fulfillment_id: fulfillmentId,
      warehouse_id: warehouseId,
      items: selectedList.map(([, s]) => ({
        sku: s.sku,
        name: s.title,
        barcode: s.barcode,
        quantity: Number(s.quantity),
      })),
    };
    const fd = new FormData();
    fd.set("payload", JSON.stringify(payload));
    fetcher.submit(fd, { method: "POST" });
  };

  return (
    <Page title="Neue Lieferung ankündigen (ASN)" subtitle="Wählen Sie Artikel und ein Fulfillment für die Einlagerung.">
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {result?.success && (
              <Banner tone="success" title="ASN-Anfrage wurde erstellt">
                <p>
                  Referenz: <strong>{result.asn.reference}</strong> · Fulfillment: {result.asn.fulfillment?.name}
                </p>
                <p>Status: {STATUS_LABELS[result.asn.status] ?? result.asn.status}</p>
              </Banner>
            )}
            {result && !result.success && (
              <Banner tone="critical" title="ASN konnte nicht erstellt werden">
                <p>{result.error}</p>
              </Banner>
            )}
            {fulfillmentsError && (
              <Banner tone="critical" title="Fulfillment-Liste konnte nicht geladen werden">
                <p>{fulfillmentsError}</p>
              </Banner>
            )}
            {!fulfillmentsError && fulfillments.length === 0 && (
              <Banner tone="warning">
                <p>Es sind noch keine Fulfillment-Partner verfügbar.</p>
              </Banner>
            )}

            {/* 1. Выбор фулфилмента и отправка */}
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  1. Fulfillment auswählen
                </Text>
                <InlineStack gap="400" blockAlign="end" wrap>
                  <div style={{ minWidth: 260 }}>
                    <Select
                      label="Fulfillment"
                      options={fulfillments.map((f) => ({ label: f.name, value: f.id }))}
                      value={fulfillmentId}
                      onChange={setFulfillmentId}
                      disabled={fulfillments.length === 0}
                    />
                  </div>
                  {warehouses.length > 1 && (
                    <div style={{ minWidth: 260 }}>
                      <Select
                        label="Lager"
                        options={warehouses.map((w) => ({ label: w.name || w.short_name || w.id, value: w.id }))}
                        value={warehouseId}
                        onChange={setWarehouseId}
                      />
                    </div>
                  )}
                </InlineStack>
                {fulfillment && warehouses.length === 0 && (
                  <Banner tone="warning">
                    <p>Dieses Fulfillment hat noch kein Lager und kann keine Lieferungen annehmen.</p>
                  </Banner>
                )}
              </BlockStack>
            </Card>

            {/* 2. Выбор товаров */}
            <Card padding="0">
              <BlockStack gap="300">
                <div style={{ padding: "16px 16px 0" }}>
                  <BlockStack gap="300">
                    <Text as="h2" variant="headingMd">
                      2. Artikel auswählen
                    </Text>
                    <TextField
                      label="Suche"
                      labelHidden
                      placeholder="Nach Titel, SKU oder Barcode suchen"
                      value={search}
                      onChange={setSearch}
                      autoComplete="off"
                      clearButton
                      onClearButtonClick={() => setSearch("")}
                    />
                    {truncated && (
                      <Banner tone="info">
                        <p>Es werden nur die ersten Treffer angezeigt. Nutzen Sie die Suche, um weitere Artikel zu finden.</p>
                      </Banner>
                    )}
                  </BlockStack>
                </div>
                <IndexTable
                  resourceName={{ singular: "Artikel", plural: "Artikel" }}
                  itemCount={variants.length}
                  selectable={false}
                  headings={[
                    { title: "Auswahl" },
                    { title: "Produkt" },
                    { title: "SKU" },
                    { title: "Shopify-Bestand", alignment: "end" },
                    { title: "Menge für ASN", alignment: "end" },
                  ]}
                  emptyState={<Text as="p">Keine Artikel gefunden.</Text>}
                >
                  {variants.map((v, index) => {
                    const sel = selection[v.id];
                    return (
                      <IndexTable.Row id={v.id} key={v.id} position={index} selected={Boolean(sel)}>
                        <IndexTable.Cell>
                          <Checkbox
                            label={`${v.title} auswählen`}
                            labelHidden
                            checked={Boolean(sel)}
                            disabled={!v.sku}
                            onChange={(checked) => toggle(v, checked)}
                          />
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          <Text as="span" fontWeight="semibold">
                            {v.title}
                          </Text>
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          {v.sku ? (
                            <Text as="span" variant="bodyMd">
                              {v.sku}
                            </Text>
                          ) : (
                            <Badge tone="critical">Keine SKU</Badge>
                          )}
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          <Text as="span" alignment="end" numeric>
                            {v.stock ?? "—"}
                          </Text>
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          {sel ? (
                            <div style={{ maxWidth: 110, marginLeft: "auto" }}>
                              <TextField
                                label="Menge"
                                labelHidden
                                type="number"
                                min={1}
                                step={1}
                                autoComplete="off"
                                value={sel.quantity}
                                error={isValidQty(sel.quantity) ? undefined : "Ungültig"}
                                onChange={(val) => setQuantity(v.id, val)}
                              />
                            </div>
                          ) : null}
                        </IndexTable.Cell>
                      </IndexTable.Row>
                    );
                  })}
                </IndexTable>
              </BlockStack>
            </Card>

            {/* 3. Отправка запроса */}
            <Card>
              <InlineStack align="space-between" blockAlign="center" gap="400">
                <BlockStack gap="100">
                  <Text as="h2" variant="headingMd">
                    3. Anfrage senden
                  </Text>
                  <Text as="p" tone="subdued">
                    {selectedList.length === 0
                      ? "Noch keine Artikel ausgewählt."
                      : `${selectedList.length} Artikel · ${totalUnits} Stück${fulfillment ? ` → ${fulfillment.name}` : ""}`}
                  </Text>
                </BlockStack>
                <Button variant="primary" onClick={handleSubmit} disabled={!canSubmit} loading={submitting}>
                  Auf Fulfillment platzieren (ASN)
                </Button>
              </InlineStack>
            </Card>
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
