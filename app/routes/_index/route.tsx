import type { LoaderFunctionArgs, ActionFunctionArgs } from "react-router";
import { redirect, Form, useLoaderData, useActionData } from "react-router";

import { login } from "../../shopify.server";
import styles from "./styles.module.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  // Если в URL уже есть shop, перенаправляем внутрь приложения
  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { showForm: Boolean(login) };
};

// Добавляем action для обработки отправки формы
export const action = async ({ request }: ActionFunctionArgs) => {
  const formData = await request.formData();
  const shop = formData.get("shop");
  
  // Раскомментируйте, если ваше API требует пароль или токен
  // const password = formData.get("password");

  if (!shop) {
    return { error: "Поле Shop domain обязательно для заполнения" };
  }

  try {
    // ЗАМЕНИТЕ URL на точный эндпоинт авторизации из вашей документации api.fulfillment.software
    const response = await fetch("https://api.fulfillment.software/api/v1/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({ 
        shop: shop,
        // password: password 
      }),
    });

    if (!response.ok) {
      const errorData = await response.json();
      return { error: errorData.message || "Ошибка авторизации в Fulfillment API" };
    }

    const data = await response.json();
    
    // Здесь вы получаете токен от вашего API. 
    // Обычно его нужно сохранить в сессию (session storage) браузера или куки.
    const token = data.token; 

    // После успешной авторизации перенаправляем пользователя в приложение
    return redirect(`/app?shop=${shop}`);

  } catch (error) {
    return { error: "Не удалось подключиться к серверу авторизации" };
  }
};

export default function App() {
  const { showForm } = useLoaderData<typeof loader>();
  // useActionData позволяет получить ошибки, возвращенные из функции action
  const actionData = useActionData<typeof action>();

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>Интеграция с Fulfillment Software</h1>
        <p className={styles.text}>
          Введите данные вашего магазина для подключения к системе фулфилмента.
        </p>
        
        {showForm && (
          // Убрали action="/auth/login", чтобы форма отправлялась на текущий роут
          <Form className={styles.form} method="post">
            {/* Блок вывода ошибки от API */}
            {actionData?.error && (
              <div style={{ color: "red", marginBottom: "1rem" }}>
                {actionData.error}
              </div>
            )}

            <label className={styles.label}>
              <span>Shop domain</span>
              <input className={styles.input} type="text" name="shop" required />
              <span>e.g: my-shop-domain.myshopify.com</span>
            </label>

            {/* Если API требует пароль, добавьте это поле:
            <label className={styles.label}>
              <span>API Password / Token</span>
              <input className={styles.input} type="password" name="password" required />
            </label>
            */}

            <button className={styles.button} type="submit">
              Log in
            </button>
          </Form>
        )}
        
        <ul className={styles.list}>
          <li>
            <strong>Синхронизация заказов</strong>. Автоматическая передача заказов в fulfillment.software.
          </li>
          <li>
            <strong>Обновление остатков</strong>. Актуальные данные об инвентаре напрямую из системы.
          </li>
        </ul>
      </div>
    </div>
  );
}