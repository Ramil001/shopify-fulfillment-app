import { redirect } from "react-router";

/**
 * Клиент API фулфилмента для Shopify-приложения.
 *
 * - вход по email + код (OTP): requestLoginCode / verifyLoginCode
 * - токены хранятся в приватном (app-owned) metafield магазина
 * - access-токен живёт 15 минут: клиент обновляет его заранее (по exp) и один раз повторяет
 *   запрос, если сервер всё же ответил 401
 */

export const API_URL = (
  process.env.FULFILLMENT_API_URL || "https://api.fulfillment.software/api/v1"
).replace(/\/+$/, "");

export const LOGIN_PATH = "/app/login";

const METAFIELD_NAMESPACE = "$app:fulfillment_auth";
const METAFIELD_KEY = "session";
const REFRESH_SKEW_SECONDS = 60;

export interface FulfillmentUser {
  id: string | number;
  email: string;
}

export interface StoredConnection {
  access_token: string;
  refresh_token: string;
  user: FulfillmentUser;
  connected_at: string;
}

export class FulfillmentApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// Хранилище подключения (metafield магазина)
// ---------------------------------------------------------------------------

export async function readConnection(admin: any): Promise<StoredConnection | null> {
  const res = await admin.graphql(`#graphql
    query GetFulfillmentAuth {
      shop {
        metafield(namespace: "${METAFIELD_NAMESPACE}", key: "${METAFIELD_KEY}") {
          value
        }
      }
    }
  `);
  const json = await res.json();
  const raw = json.data?.shop?.metafield?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredConnection;
    return parsed?.access_token && parsed?.refresh_token ? parsed : null;
  } catch {
    return null;
  }
}

async function getShopId(admin: any): Promise<string> {
  const res = await admin.graphql(`#graphql
    query GetShopId {
      shop {
        id
      }
    }
  `);
  const json = await res.json();
  return json.data.shop.id;
}

export async function saveConnection(admin: any, connection: StoredConnection): Promise<void> {
  const shopId = await getShopId(admin);
  const res = await admin.graphql(
    `#graphql
      mutation SaveFulfillmentAuth($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          userErrors {
            field
            message
          }
        }
      }
    `,
    {
      variables: {
        metafields: [
          {
            ownerId: shopId,
            namespace: METAFIELD_NAMESPACE,
            key: METAFIELD_KEY,
            type: "json",
            value: JSON.stringify(connection),
          },
        ],
      },
    },
  );
  const json = await res.json();
  const errors = json.data?.metafieldsSet?.userErrors || [];
  if (errors.length > 0) {
    throw new Error(errors.map((e: { message: string }) => e.message).join(", "));
  }
}

export async function clearConnection(admin: any): Promise<void> {
  const shopId = await getShopId(admin);
  await admin.graphql(
    `#graphql
      mutation DeleteFulfillmentAuth($metafields: [MetafieldIdentifierInput!]!) {
        metafieldsDelete(metafields: $metafields) {
          userErrors {
            field
            message
          }
        }
      }
    `,
    {
      variables: {
        metafields: [{ ownerId: shopId, namespace: METAFIELD_NAMESPACE, key: METAFIELD_KEY }],
      },
    },
  );
}

// ---------------------------------------------------------------------------
// Вход по email-коду
// ---------------------------------------------------------------------------

export function mapAuthError(statusCode?: string, fallback?: string): string {
  switch (statusCode) {
    case "EXPIRED":
      return "Der Code ist abgelaufen oder wurde nicht gefunden. Bitte fordern Sie einen neuen Code an.";
    case "TOO_MANY_ATTEMPTS":
      return "Zu viele Fehlversuche. Bitte fordern Sie einen neuen Code an.";
    case "INVALID_CODE":
      return "Ungültiger Bestätigungscode.";
    case "BLOCKED":
      return "Dieses Konto wurde deaktiviert.";
    default:
      return fallback || "Ein Fehler ist aufgetreten. Bitte versuchen Sie es erneut.";
  }
}

async function postJson(path: string, body: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

/** Шаг 1: отправить код на email */
export async function requestLoginCode(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { ok, status, data } = await postJson("/auth/authenticate", { email });
  if (!ok || data.status !== "PENDING_VERIFICATION") {
    console.warn(`[login] request code failed: HTTP ${status}`, JSON.stringify(data));
    return { ok: false, error: mapAuthError(data?.status, data?.error || "Code konnte nicht gesendet werden.") };
  }
  return { ok: true };
}

/** Шаг 2: проверить код. При успехе возвращает токены. */
export async function verifyLoginCode(
  email: string,
  code: string,
): Promise<{ ok: true; connection: StoredConnection } | { ok: false; error: string }> {
  const { ok, status, data } = await postJson("/auth/authenticate", { email, code });
  if (!ok || data.status !== "AUTHENTICATED") {
    console.warn(`[login] verify code failed: HTTP ${status}`, JSON.stringify(data));
    return { ok: false, error: mapAuthError(data?.status, data?.error) };
  }
  return {
    ok: true,
    connection: {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      user: data.user,
      connected_at: new Date().toISOString(),
    },
  };
}

/** Завершить сессию и на сервере тоже (ошибки не критичны) */
export async function revokeRefreshToken(refreshToken: string): Promise<void> {
  try {
    await postJson("/auth/logout", { refresh_token: refreshToken });
  } catch {
    /* сеть недоступна — локально всё равно выходим */
  }
}

// ---------------------------------------------------------------------------
// Авторизованные запросы к API
// ---------------------------------------------------------------------------

function tokenExpiresSoon(token: string): boolean {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    if (typeof payload.exp !== "number") return false;
    return payload.exp - Math.floor(Date.now() / 1000) < REFRESH_SKEW_SECONDS;
  } catch {
    return true;
  }
}

export interface FulfillmentClient {
  user: FulfillmentUser;
  get<T = any>(path: string): Promise<T>;
  post<T = any>(path: string, body: unknown): Promise<T>;
}

/**
 * Возвращает клиент с валидным access-токеном.
 * Если пользователь не вошёл или сессия умерла — делает redirect на экран входа.
 */
export async function getFulfillmentClient(admin: any, request: Request): Promise<FulfillmentClient> {
  // search-параметры (shop, host, embedded) сохраняем, иначе embedded-приложение потеряет контекст
  const toLogin = () => redirect(`${LOGIN_PATH}${new URL(request.url).search}`);

  let connection = await readConnection(admin);
  if (!connection) throw toLogin();

  let refreshing: Promise<void> | null = null;

  const refresh = async () => {
    // Параллельные запросы делят одно обновление: refresh-токен одноразовый
    if (!refreshing) {
      refreshing = (async () => {
        const { ok, status, data } = await postJson("/auth/refresh", { refresh_token: connection!.refresh_token });
        if (!ok || data.status !== "AUTHENTICATED") {
          console.warn(`[fulfillment] token refresh failed: HTTP ${status}`, data?.status ?? data?.error ?? "");
          await clearConnection(admin).catch(() => {});
          throw toLogin();
        }
        connection = {
          ...connection!,
          access_token: data.access_token,
          refresh_token: data.refresh_token,
          user: data.user ?? connection!.user,
        };
        await saveConnection(admin, connection);
      })().finally(() => {
        refreshing = null;
      });
    }
    return refreshing;
  };

  if (tokenExpiresSoon(connection.access_token)) {
    await refresh();
  }

  const callApi = async (method: string, path: string, body?: unknown, retried = false): Promise<any> => {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${connection!.access_token}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (res.status === 401 && !retried) {
      await refresh();
      return callApi(method, path, body, true);
    }

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const message =
        json?.error?.message || (typeof json?.error === "string" ? json.error : null) || json?.message || `API-Fehler (${res.status})`;
      throw new FulfillmentApiError(message, res.status, json?.error?.code);
    }
    return json;
  };

  return {
    user: connection.user,
    get: (path) => callApi("GET", path),
    post: (path, body) => callApi("POST", path, body),
  };
}
