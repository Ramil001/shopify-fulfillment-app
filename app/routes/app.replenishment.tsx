import { Page, Layout, Card, DataTable, BlockStack, Text, Badge } from "@shopify/polaris";

export default function ReplenishmentDashboard() {
  // Мок-данные потребности (в продакшене вычисляются через ShopifyQL / Analytics)
  const recommendations = [
    { sku: "SKU-SHIRT-BLK-L", title: "Schלwarzes Oversized T-Shirt (L)", stockShopify: 5, stockOdoo: 2, avgDailySales: 1.5, daysLeft: 1, actionNeeded: "Dringend nachbestellen (30 Stk.)" },
    { sku: "SKU-HOODIE-GRY-M", title: "Grauer Hoodie (M)", stockShopify: 24, stockOdoo: 18, avgDailySales: 0.8, daysLeft: 22, actionNeeded: "Ausreichend" },
  ];

  return (
    <Page title="Bestands- und Nachbestellungsplaner">
      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">Benötigte Bestandsmenge pro Artikel (Prognose)</Text>
              <DataTable
                columnContentTypes={["text", "text", "numeric", "numeric", "text"]}
                headings={["Produkt (SKU)", "Lagerbestand Odoo", "Ø Abverkauf / Tag", "Reichweite (Tage)", "Empfehlung"]}
                rows={recommendations.map((r) => [
                  `${r.title} (${r.sku})`,
                  r.stockOdoo,
                  r.avgDailySales,
                  r.daysLeft,
                  <Badge tone={r.daysLeft < 5 ? "critical" : "success"} key={r.sku}>{r.actionNeeded}</Badge>
                ])}
              />
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}