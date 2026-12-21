import type { ActionFunctionArgs } from "react-router";
import { redirect } from "react-router";
import { authenticate } from "../shopify.server";
import { clearConnection, LOGIN_PATH, readConnection, revokeRefreshToken } from "../fulfillment.server";

export const loader = async () => redirect("/app");

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const connection = await readConnection(admin);
  if (connection) await revokeRefreshToken(connection.refresh_token);
  await clearConnection(admin);
  return redirect(LOGIN_PATH);
};
