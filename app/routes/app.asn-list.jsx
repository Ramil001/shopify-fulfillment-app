import { useLoaderData } from "react-router";
import { Page, Card, DataTable, Button, Badge, BlockStack } from "@shopify/polaris";

export async function loader() {
  // Здесь загрузка списка ваших заявок из БД
  const requests = [
    { id: "101", title: "Поставка №1 (Лето)", status: "approved", date: "2026-06-01" },
    { id: "102", title: "Поставка №2 (Осень)", status: "pending", date: "2026-06-05" },
  ];
  
  // В React Router v7 можно возвращать обычный объект данных напрямую
  return { requests };
}

export default function AsnList() {
  const { requests } = useLoaderData();

  const rows = requests.map((req) => [
    `#${req.id}`,
    req.title,
    req.date,
    <Badge tone={req.status === "approved" ? "success" : "attention"}>
      {req.status === "approved" ? "Одобрено" : "На рассмотрении"}
    </Badge>,
    req.status === "approved" ? (
      <Button 
        url={`/app/asn-pdf/${req.id}`} 
        target="_blank"
        primary
      >
        Скачать штрихкоды (PDF)
      </Button>
    ) : (
      <Button disabled>Ожидает одобрения</Button>
    )
  ]);

  return (
    <Page title="Список заявок ASN и маркировка">
      <BlockStack gap="500">
        <Card>
          <DataTable
            columnContentTypes={['text', 'text', 'text', 'text', 'text']}
            headings={['ID Заявки', 'Название', 'Дата', 'Статус', 'Действия']}
            rows={rows}
          />
        </Card>
      </BlockStack>
    </Page>
  );
}