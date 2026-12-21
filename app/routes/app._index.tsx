import type { LoaderFunctionArgs } from "react-router";
import { redirect } from "react-router";
import { authenticate } from "../shopify.server";

// Главная страница приложения — создание ASN
// (неавторизованных пользователей раньше перехватывает загрузчик app.tsx)
export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);
  throw redirect(`/app/asn-create${new URL(request.url).search}`);
};
