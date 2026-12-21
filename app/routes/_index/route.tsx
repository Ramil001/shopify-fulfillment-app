import type { LoaderFunctionArgs } from "react-router";
import { redirect } from "react-router";

// У корня сайта нет собственной страницы:
// из Shopify admin (есть ?shop=...) — сразу в приложение, иначе — на стандартный вход Shopify.
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  throw redirect("/auth/login");
};
