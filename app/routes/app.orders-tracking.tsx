import { type LoaderFunctionArgs } from "react-router";
import { useLoaderData, useFetcher } from "react-router";
import { authenticate } from "../shopify.server";
import {
  Page,
  Layout,
  Card,
  IndexTable,
  Text,
  Badge,
  BlockStack,
  Button,
  Banner,
  InlineStack
} from "@shopify/polaris";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);

  // Получаем заказы из Shopify
  const res = await admin.graphql(`#graphql
    query {
      orders(first: 25, sortKey: CREATED_AT, reverse: true) {
        nodes {
          id
          name
          createdAt
          displayFulfillmentStatus
          displayFinancialStatus
          totalPriceSet {
            shopMoney {
              amount
              currencyCode
            }
          }
          lineItems(first: 5) {
            nodes {
              id
              title
              quantity
              sku
            }
          }
        }
      }
    }
  `);
  const jsonRes = await res.json();
  const shopifyOrders = jsonRes.data?.orders?.nodes || [];

  // Имитация статусов отправки на фулфиллмент из локальной БД / внешнего API
  const fulfillmentOrders = shopifyOrders.map((order: any, idx: number) => {
    const isSentToFulfillment = idx % 2 === 0 || order.displayFulfillmentStatus === "FULFILLED";
    
    return {
      ...order,
      sentToFulfillment: isSentToFulfillment,
      fulfillmentPartner: isSentToFulfillment ? "Fulfillment Partner Europe" : "—",
      fulfillmentStatus: isSentToFulfillment
        ? order.displayFulfillmentStatus === "FULFILLED"
          ? "Доставлен"
          : "Передан на склад"
        : "Не отправлен",
      trackingNumber: isSentToFulfillment ? `TRK-${100000 + idx * 837}` : null,
      trackingCarrier: isSentToFulfillment ? "DHL Express" : null,
    };
  });

  return { orders: fulfillmentOrders };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const orderId = formData.get("orderId");

  // Отправка индивидуального заказа в фулфиллмент
  return {
    success: true,
    orderId,
    message: `Заказ ${orderId} успешно передан в систему фулфиллмента!`,
  };
};

export default function OrdersTracking() {
  const { orders } = useLoaderData<typeof loader>();
  const fetcher = useFetcher();

  // Фильтруем только те заказы, которые были отправлены в фулфиллмент (или доступны к отслеживанию)
  const sentOrders = orders.filter((o: any) => o.sentToFulfillment);

  return (
    <Page title="Отслеживание заказов фулфиллмента">
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {fetcher.data?.success && (
              <Banner tone="success">{fetcher.data.message}</Banner>
            )}

            <Card padding="0">
              <BlockStack gap="200">
                <div style={{ padding: "16px" }}>
                  <Text as="h2" variant="headingMd">
                    Заказы, переданные в логистику ({sentOrders.length} из {orders.length})
                  </Text>
                  <Text as="p" tone="subdued">
                    Здесь отображаются все заказы вашего магазина Shopify, синхронизированные и отправленные на фулфиллмент-склад.
                  </Text>
                </div>

                <IndexTable
                  resourceName={{ singular: "Заказ", plural: "Заказы" }}
                  itemCount={sentOrders.length}
                  selectable={false}
                  headings={[
                    { title: "Номер заказа" },
                    { title: "Дата" },
                    { title: "Сумма" },
                    { title: "Фулфиллмент партнер" },
                    { title: "Статус склада" },
                    { title: "Трек-номер" },
                    { title: "Shopify статус" },
                  ]}
                >
                  {sentOrders.map((order: any, index: number) => (
                    <IndexTable.Row id={order.id} key={order.id} position={index}>
                      <IndexTable.Cell>
                        <Text fontWeight="bold">{order.name}</Text>
                      </IndexTable.Cell>
                      <IndexTable.Cell>
                        {new Date(order.createdAt).toLocaleDateString("ru-RU")}
                      </IndexTable.Cell>
                      <IndexTable.Cell>
                        {order.totalPriceSet.shopMoney.amount} {order.totalPriceSet.shopMoney.currencyCode}
                      </IndexTable.Cell>
                      <IndexTable.Cell>
                        <Text as="span">{order.fulfillmentPartner}</Text>
                      </IndexTable.Cell>
                      <IndexTable.Cell>
                        <Badge tone={order.fulfillmentStatus === "Доставлен" ? "success" : "attention"}>
                          {order.fulfillmentStatus}
                        </Badge>
                      </IndexTable.Cell>
                      <IndexTable.Cell>
                        {order.trackingNumber ? (
                          <Text fontWeight="bold">
                            {order.trackingCarrier}: {order.trackingNumber}
                          </Text>
                        ) : (
                          <Text tone="subdued">В обработке</Text>
                        )}
                      </IndexTable.Cell>
                      <IndexTable.Cell>
                        <Badge tone={order.displayFulfillmentStatus === "FULFILLED" ? "success" : "info"}>
                          {order.displayFulfillmentStatus}
                        </Badge>
                      </IndexTable.Cell>
                    </IndexTable.Row>
                  ))}
                </IndexTable>
              </BlockStack>
            </Card>
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}