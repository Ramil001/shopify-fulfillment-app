import { type LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { Page, Layout, Card, IndexTable, Text, Badge, BlockStack } from "@shopify/polaris";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);

  // Получаем последние заказы из Shopify
  const res = await admin.graphql(`#graphql
    query {
      orders(first: 10, sortKey: CREATED_AT, reverse: true) {
        nodes {
          id
          name
          displayFulfillmentStatus
          createdAt
          totalPriceSet {
            shopMoney {
              amount
              currencyCode
            }
          }
        }
      }
    }
  `);
  const jsonRes = await res.json();
  const shopifyOrders = jsonRes.data?.orders?.nodes || [];

  // Можно также подтянуть статусы отгрузки из Fulfillment API
  return { orders: shopifyOrders };
};

export default function OrdersTracking() {
  const { orders } = useLoaderData<typeof loader>();

  return (
    <Page title="Fulfillment Bestellstatus & Tracking">
      <Layout>
        <Layout.Section>
          <Card padding="0">
            <IndexTable
              resourceName={{ singular: "Bestellung", plural: "Bestellungen" }}
              itemCount={orders.length}
              selectable={false}
              headings={[
                { title: "Bestellnummer" },
                { title: "Datum" },
                { title: "Gesamtbetrag" },
                { title: "Fulfillment-Status" },
                { title: "Tracking / Sendungsverfolgung" },
              ]}
            >
              {orders.map((order: any, index: number) => (
                <IndexTable.Row id={order.id} key={order.id} position={index}>
                  <IndexTable.Cell><Text fontWeight="bold">{order.name}</Text></IndexTable.Cell>
                  <IndexTable.Cell>{new Date(order.createdAt).toLocaleDateString()}</IndexTable.Cell>
                  <IndexTable.Cell>{order.totalPriceSet.shopMoney.amount} {order.totalPriceSet.shopMoney.currencyCode}</IndexTable.Cell>
                  <IndexTable.Cell>
                    <Badge tone={order.displayFulfillmentStatus === "FULFILLED" ? "success" : "attention"}>
                      {order.displayFulfillmentStatus}
                    </Badge>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <Text tone="subdued">DHL / Nova Poshta (wird geladen...)</Text>
                  </IndexTable.Cell>
                </IndexTable.Row>
              ))}
            </IndexTable>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}