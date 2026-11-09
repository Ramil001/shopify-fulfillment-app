import { useState, useMemo } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useFetcher } from "react-router";
import { authenticate } from "../shopify.server";
import {
  Page,
  Layout,
  Card,
  Button,
  DataTable,
  TextField,
  BlockStack,
  Text,
  Badge,
  Banner,
  Checkbox,
  Select,
  Thumbnail,
  InlineStack,
  Divider,
  Icon
} from "@shopify/polaris";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  
  const response = await admin.graphql(`#graphql
    query {
      products(first: 50) {
        nodes {
          id
          title
          featuredImage {
            url
            altText
          }
          variants(first: 10) {
            nodes {
              id
              title
              sku
              inventoryQuantity
              image {
                url
              }
            }
          }
        }
      }
    }
  `);
  const json = await response.json();
  const rawProducts = json.data?.products?.nodes || [];

  // Flatten items for table display
  const items: Array<{
    id: string;
    productTitle: string;
    variantTitle: string;
    sku: string;
    imageUrl: string;
    inventoryQuantity: number;
  }> = [];

  rawProducts.forEach((p: any) => {
    p.variants.nodes.forEach((v: any) => {
      items.push({
        id: v.id,
        productTitle: p.title,
        variantTitle: v.title === "Default Title" ? "" : v.title,
        sku: v.sku ? v.sku.trim() : "",
        imageUrl: v.image?.url || p.featuredImage?.url || "https://cdn.shopify.com/s/files/1/0533/2089/files/placeholder-images-image_large.png",
        inventoryQuantity: v.inventoryQuantity ?? 0,
      });
    });
  });

  // Mock partners list
  const partners = [
    { label: "Выберите фулфиллмент партнера...", value: "" },
    { label: "Fulfillment Partner Europe (Берлин, DE)", value: "partner_eu_1" },
    { label: "Global Logistics Hub (Варшава, PL)", value: "partner_pl_2" },
    { label: "Nova Fulfillment (Киев, UA)", value: "partner_ua_1" },
  ];

  return { items, partners };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const batchData = JSON.parse(String(formData.get("batchPayload") || "{}"));

  try {
    // В реальной интеграции отправка на API партнера
    const batchId = "BATCH-" + Math.floor(100000 + Math.random() * 900000);
    const ssccCodes = batchData.items.map((_: any, idx: number) => `SSCC-380${Date.now().toString().slice(-6)}${idx + 1}`);

    return {
      success: true,
      batchId,
      partnerId: batchData.partnerId,
      itemsCount: batchData.items.length,
      ssccCodes,
      message: `Батч товаров успешно создан и передан фулфиллмент партнеру #${batchData.partnerId}`
    };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
};

export default function CreateASN() {
  const { items, partners } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();

  const [step, setStep] = useState<1 | 2>(1);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [skuEdits, setSkuEdits] = useState<Record<string, string>>({});
  const [selectedPartner, setSelectedPartner] = useState<string>("");
  const [validationError, setValidationError] = useState<string | null>(null);

  // Check unique SKUs helper
  const getItemSku = (item: typeof items[0]) => {
    return skuEdits[item.id] !== undefined ? skuEdits[item.id] : item.sku;
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedItemIds(items.map((i) => i.id));
    } else {
      setSelectedItemIds([]);
    }
  };

  const handleSelectItem = (id: string, checked: boolean) => {
    if (checked) {
      setSelectedItemIds([...selectedItemIds, id]);
    } else {
      setSelectedItemIds(selectedItemIds.filter((itemId) => itemId !== id));
    }
  };

  const handleQtyChange = (id: string, val: string) => {
    const num = Math.max(0, parseInt(val, 10) || 0);
    setQuantities((prev) => ({ ...prev, [id]: num }));
  };

  const handleSkuChange = (id: string, val: string) => {
    setSkuEdits((prev) => ({ ...prev, [id]: val.trim() }));
  };

  const validateStep1 = () => {
    setValidationError(null);

    if (selectedItemIds.length === 0) {
      setValidationError("Выберите хотя бы один товар для включения в батч.");
      return false;
    }

    const selectedItems = items.filter((i) => selectedItemIds.includes(i.id));
    const skus = new Set<string>();

    for (const item of selectedItems) {
      const sku = getItemSku(item);
      if (!sku || sku.trim() === "") {
        setValidationError(`У товара "${item.productTitle} ${item.variantTitle}" обязательно должно быть заполнено SKU!`);
        return false;
      }
      if (skus.has(sku)) {
        setValidationError(`SKU "${sku}" дублируется среди выбранных товаров! SKU должно быть уникальным.`);
        return false;
      }
      skus.add(sku);

      const qty = quantities[item.id] || 0;
      if (qty <= 0) {
        setValidationError(`Укажите количество для отправки больше 0 для товара SKU: ${sku}`);
        return false;
      }
    }

    return true;
  };

  const handleProceedToStep2 = () => {
    if (validateStep1()) {
      setStep(2);
    }
  };

  const handleFinalSubmit = () => {
    if (!selectedPartner) {
      setValidationError("Пожалуйста, выберите фулфиллмент партнера из списка.");
      return;
    }

    const batchItems = selectedItemIds.map((id) => {
      const item = items.find((i) => i.id === id)!;
      return {
        id: item.id,
        title: `${item.productTitle} ${item.variantTitle}`.trim(),
        sku: getItemSku(item),
        quantity: quantities[item.id],
      };
    });

    const payload = {
      partnerId: selectedPartner,
      items: batchItems,
      createdAt: new Date().toISOString(),
    };

    const formData = new FormData();
    formData.append("batchPayload", JSON.stringify(payload));
    fetcher.submit(formData, { method: "POST" });
  };

  const selectedCount = selectedItemIds.length;
  const allSelected = items.length > 0 && selectedCount === items.length;

  return (
    <Page
      title="Создание ASN и батча товаров"
      subtitle={step === 1 ? "Шаг 1: Выбор товаров и количества" : "Шаг 2: Выбор фулфиллмент партнера"}
      backAction={step === 2 ? { onAction: () => setStep(1) } : undefined}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="500">
            {fetcher.data?.success && (
              <Banner tone="success" title="Батч товаров успешно создан!">
                <p>Номер батча: <strong>{fetcher.data.batchId}</strong></p>
                <p>Количество позиций: {fetcher.data.itemsCount}</p>
                <p>Партнер: {fetcher.data.partnerId}</p>
              </Banner>
            )}

            {validationError && (
              <Banner tone="critical" onDismiss={() => setValidationError(null)}>
                {validationError}
              </Banner>
            )}

            {step === 1 && (
              <Card padding="0">
                <BlockStack gap="400">
                  <div style={{ padding: "16px 16px 0 16px" }}>
                    <InlineStack align="space-between" blockAlign="center">
                      <Text as="h2" variant="headingMd">
                        Список товаров для отправки ({selectedCount} выбрано)
                      </Text>
                      <Button variant="primary" onClick={handleProceedToStep2} disabled={selectedCount === 0}>
                        Перейти к выбору партнера →
                      </Button>
                    </InlineStack>
                  </div>

                  <DataTable
                    columnContentTypes={["text", "text", "text", "text", "numeric", "numeric"]}
                    headings={[
                      <Checkbox
                        key="select-all"
                        label=""
                        checked={allSelected}
                        onChange={handleSelectAll}
                      />,
                      "Фото",
                      "Название товара",
                      "SKU (Обязательно & Уникально)",
                      "Доступно в Shopify",
                      "Количество к отправке",
                    ]}
                    rows={items.map((item) => {
                      const isSelected = selectedItemIds.includes(item.id);
                      const currentSku = getItemSku(item);
                      const isSkuEmpty = !currentSku;

                      return [
                        <Checkbox
                          key={`chk-${item.id}`}
                          label=""
                          checked={isSelected}
                          onChange={(val) => handleSelectItem(item.id, val)}
                        />,
                        <Thumbnail
                          key={`img-${item.id}`}
                          source={item.imageUrl}
                          alt={item.productTitle}
                          size="small"
                        />,
                        <div key={`title-${item.id}`}>
                          <Text as="span" fontWeight="bold">
                            {item.productTitle}
                          </Text>
                          {item.variantTitle && (
                            <Text as="p" variant="bodySm" tone="subdued">
                              Вариант: {item.variantTitle}
                            </Text>
                          )}
                        </div>,
                        <TextField
                          key={`sku-${item.id}`}
                          label="SKU"
                          labelHidden
                          value={currentSku}
                          onChange={(val) => handleSkuChange(item.id, val)}
                          error={isSelected && isSkuEmpty ? "SKU не должно быть пустым" : undefined}
                          autoComplete="off"
                        />,
                        item.inventoryQuantity,
                        <TextField
                          key={`qty-${item.id}`}
                          label="Количество"
                          labelHidden
                          type="number"
                          min={0}
                          value={String(quantities[item.id] ?? 0)}
                          onChange={(val) => handleQtyChange(item.id, val)}
                          disabled={!isSelected}
                        />,
                      ];
                    })}
                  />

                  <div style={{ padding: "0 16px 16px 16px" }}>
                    <InlineStack align="end">
                      <Button variant="primary" onClick={handleProceedToStep2} disabled={selectedCount === 0}>
                        Перейти к выбору партнера →
                      </Button>
                    </InlineStack>
                  </div>
                </BlockStack>
              </Card>
            )}

            {step === 2 && (
              <Card padding="500">
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">Подтверждение батча и выбор партнера</Text>
                  
                  <Banner tone="info">
                    Сформирован батч из <strong>{selectedCount} товаров</strong>.
                  </Banner>

                  <BlockStack gap="200">
                    <Text as="h3" fontWeight="bold">Состав батча:</Text>
                    {items
                      .filter((i) => selectedItemIds.includes(i.id))
                      .map((item) => (
                        <InlineStack key={item.id} align="space-between">
                          <Text as="span">• {item.productTitle} ({getItemSku(item)})</Text>
                          <Text as="span" fontWeight="bold">Количество: {quantities[item.id]}</Text>
                        </InlineStack>
                      ))}
                  </BlockStack>

                  <Divider />

                  <Select
                    label="Выбор фулфиллмент партнера"
                    options={partners}
                    onChange={(val) => setSelectedPartner(val)}
                    value={selectedPartner}
                  />

                  <InlineStack gap="300" align="end">
                    <Button onClick={() => setStep(1)}>← Назад к товарам</Button>
                    <Button
                      variant="primary"
                      onClick={handleFinalSubmit}
                      loading={fetcher.state === "submitting"}
                      disabled={!selectedPartner}
                    >
                      Создать ASN и передать партнеру
                    </Button>
                  </InlineStack>
                </BlockStack>
              </Card>
            )}
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}