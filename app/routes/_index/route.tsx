import type { LoaderFunctionArgs } from "react-router";
import { Form, redirect, useLoaderData } from "react-router";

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

export default function App() {
  const { showForm } = useLoaderData<typeof loader>();

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>Fulfillment Software für Shopify</h1>
        <p className={styles.text}>
          Geben Sie die Domain Ihres Shops ein, um die App zu öffnen. Die Anmeldung beim Fulfillment-Konto
          erfolgt danach per E-Mail-Code.
        </p>

        {showForm && (
          <Form className={styles.form} method="post" action="/auth/login">
            <label className={styles.label}>
              <span>Shop domain</span>
              <input className={styles.input} type="text" name="shop" required />
              <span>z. B. my-shop-domain.myshopify.com</span>
            </label>
            <button className={styles.button} type="submit">
              Öffnen
            </button>
          </Form>
        )}

        <ul className={styles.list}>
          <li>
            <strong>ASN / Lieferankündigung</strong>. Artikel auswählen, Fulfillment wählen, Einlagerung anfragen.
          </li>
          <li>
            <strong>Bestandsabgleich</strong>. Aktuelle Bestände aus dem Fulfillment-System.
          </li>
        </ul>
      </div>
    </div>
  );
}
