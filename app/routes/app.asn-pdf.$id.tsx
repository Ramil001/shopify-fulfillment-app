import type { LoaderFunctionArgs } from "react-router";
import PDFDocument from "pdfkit";
import bwipjs from "bwip-js";

export async function loader({ params }: LoaderFunctionArgs) {
  const { id } = params;

  const asnRequest = {
    id: id || "101",
    trackingNumber: "ASN-2026-0001",
    date: "01.12.2026",
    recipient: "Odoo Hauptlager Leipzig",
    recipientAddress: "Industriestraße 12, 04159 Leipzig, DE",
    sender: "Ramil Belevtzov GmbH",
    totalPositions: 3,
    totalUnits: 55,
    items: [
      { sku: "SHIRT-BLK-M", title: "Black T-Shirt (Medium) - Bio...", gtin: "4006381333931", quantity: 30 },
      { sku: "HOODIE-GRAU-XL", title: "Hoodie Grau XL", gtin: "", quantity: 20 },
      { sku: "CAP-1", title: "Kepka «Kyyiv»", gtin: "036000291452", quantity: 5 },
    ]
  };

  if (!asnRequest) {
    return Response.json({ error: "Заявка не найдена" }, { status: 404 });
  }

  const doc = new PDFDocument({ size: 'A4', margin: 25 });
  const chunks: Buffer[] = [];

  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const pdfBuffer = await new Promise<Buffer>(async (resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", (err) => reject(err));

    const pageWidth = 595.28 - 50;

    // =========================================================================
    // СТРАНИЦА 1: ГЛАВНЫЙ ДОКУМЕНТ (PACKLISTE)
    // =========================================================================
    doc.rect(25, 25, pageWidth, 75).fill("#111111");
    doc.fillColor("#888888").fontSize(8).font("Helvetica-Bold").text("WARENEINGANG  ·  LIEFERAVIS  ·  INBOUND NOTICE", 40, 37);
    doc.fillColor("#ffffff").fontSize(20).font("Helvetica-Bold").text("Packliste", 40, 50);
    doc.fontSize(12).font("Helvetica").text(asnRequest.trackingNumber, 40, 75);

    try {
      const headerBarcode = await bwipjs.toBuffer({
        bcid: 'code128',
        text: asnRequest.trackingNumber,
        scale: 2,
        height: 12,
        includetext: false,
      });
      doc.image(headerBarcode, 400, 37, { width: 150 });
    } catch (e) {}

    let currentY = 115;

    doc.fillColor("#666666").fontSize(8).font("Helvetica-Bold").text("AN · EMPFÄNGER", 25, currentY);
    doc.fillColor("#000000").fontSize(10).font("Helvetica-Bold").text(asnRequest.recipient, 25, currentY + 12);
    doc.fontSize(9).font("Helvetica").fillColor("#333333").text(asnRequest.recipientAddress, 25, currentY + 26);

    doc.fillColor("#666666").fontSize(8).font("Helvetica-Bold").text("VON · ABSENDER", 310, currentY);
    doc.fillColor("#000000").fontSize(10).font("Helvetica-Bold").text(asnRequest.sender, 310, currentY + 12);

    currentY += 55;

    const boxW = 110;
    const boxH = 38;
    const boxes = [
      { label: "ERWARTET AM", val: asnRequest.date },
      { label: "POSITIONEN", val: String(asnRequest.totalPositions) },
      { label: "EINHEITEN", val: String(asnRequest.totalUnits) },
      { label: "KARTONS", val: "6" },
    ];

    boxes.forEach((b, idx) => {
      const bx = 25 + idx * 118;
      doc.rect(bx, currentY, boxW, boxH).fillAndStroke("#f2f2f2", "#e0e0e0");
      doc.fillColor("#777777").fontSize(7).font("Helvetica-Bold").text(b.label, bx + 6, currentY + 5);
      doc.fillColor("#000000").fontSize(11).font("Helvetica-Bold").text(b.val, bx + 6, currentY + 16);
    });

    currentY += 50;

    doc.fillColor("#000000").fontSize(11).font("Helvetica-Bold").text("Artikelübersicht", 25, currentY);
    currentY += 15;

    doc.rect(25, currentY, pageWidth, 18).fill("#111111");
    doc.fillColor("#ffffff").fontSize(8).font("Helvetica-Bold");
    doc.text("#", 32, currentY + 5);
    doc.text("SKU", 55, currentY + 5);
    doc.text("ARTIKEL", 160, currentY + 5);
    doc.text("GTIN", 360, currentY + 5);
    doc.text("MENGE", 480, currentY + 5);
    currentY += 18;

    doc.font("Helvetica").fontSize(8).fillColor("#000000");
    asnRequest.items.forEach((item, idx) => {
      const rowBg = idx % 2 === 0 ? "#ffffff" : "#fafafa";
      doc.rect(25, currentY, pageWidth, 22).fill(rowBg);
      
      doc.fillColor("#000000");
      doc.text(String(idx + 1), 32, currentY + 7);
      doc.text(item.sku, 55, currentY + 7, { width: 95, ellipsis: true });
      doc.text(item.title, 160, currentY + 7, { width: 190, ellipsis: true });
      doc.text(item.gtin || "—", 360, currentY + 7);
      doc.text(String(item.quantity), 480, currentY + 7);

      currentY += 22;
    });

    // =========================================================================
    // СТРАНИЦА 2+: СЕТКА ЭТИКЕТОК ПО 2 В РЯД (ЕДИНЫЙ СТАНДАРТ РАЗМЕРОВ)
    // =========================================================================
    doc.addPage();
    
    doc.fontSize(12).font("Helvetica-Bold").text("WARENMARKEN & ETIKETTEN (2-Spaltig)", 25, 15);

    const colWidth = 265;   
    const colGap = 15;      
    const rowHeight = 175;  
    const startX = 25;
    let startY = 35;

    // Размножаем для демонстрации сетки
    const labelsToPrint = [...asnRequest.items, ...asnRequest.items];

    for (let i = 0; i < labelsToPrint.length; i++) {
      const item = labelsToPrint[i];
      
      const col = i % 2;
      const row = Math.floor(i / 2);

      if (col === 0 && i > 0) {
        startY += rowHeight + 10;
      }

      if (startY + rowHeight > 800) {
        doc.addPage();
        startY = 25;
      }

      const boxX = startX + col * (colWidth + colGap);
      const boxY = startY;

      // Рамка ячейки этикетки
      doc.rect(boxX, boxY, colWidth, rowHeight).strokeColor("#444444").lineWidth(1).stroke();

      // Шапка ячейки
      doc.rect(boxX, boxY, colWidth, 18).fill("#eeeeee");
      doc.fillColor("#000000").fontSize(7).font("Helvetica-Bold");
      doc.text(`ETIKETTE · POS #${(i % asnRequest.items.length) + 1}`, boxX + 6, boxY + 5);
      doc.text(`ASN: ${asnRequest.id}`, boxX + colWidth - 70, boxY + 5, { width: 65, align: "right" });

      // Текстовая информация
      doc.fontSize(9).font("Helvetica-Bold").text(item.title, boxX + 6, boxY + 24, { width: colWidth - 12, height: 24, ellipsis: true });
      doc.fontSize(8).font("Helvetica").fillColor("#444444");
      doc.text(`SKU: ${item.sku}`, boxX + 6, boxY + 50);
      doc.text(`GTIN: ${item.gtin || "—"}`, boxX + 6, boxY + 62);
      doc.fontSize(9).font("Helvetica-Bold").fillColor("#000000");
      doc.text(`Menge: ${item.quantity} Stk.`, boxX + 6, boxY + 76);

      try {
        const barcodeText = item.gtin && item.gtin.trim() !== "" ? item.gtin : item.sku;

        // Генерируем чистый штрихкод БЕЗ встроенного текста
        const barcodeBuffer = await bwipjs.toBuffer({
          bcid: 'code128',
          text: barcodeText,
          scale: 2,
          height: 28,          // Фиксированная высота полос штрихкода
          includetext: false,  // Отключаем автоматический текст библиотеки
        });

        const barcodeWidth = 220;
        const barcodeHeight = 32;
        const barcodeX = boxX + (colWidth - barcodeWidth) / 2;
        const barcodeY = boxY + 92;

        // Вставляем картинку штрихкода строго заданного размера
        doc.image(barcodeBuffer, barcodeX, barcodeY, { width: barcodeWidth, height: barcodeHeight });

        // Рендерим текст под штрихкодом вручную единым аккуратным шрифтом
        doc.fontSize(8.5).font("Courier-Bold").fillColor("#000000");
        doc.text(barcodeText, boxX, barcodeY + barcodeHeight + 4, { width: colWidth, align: 'center' });
      } catch (err) {
        doc.fontSize(8).fillColor('red').text("[Barcode Error]", boxX + 10, boxY + 110);
      }
    }

    doc.end();
  });

  return new Response(pdfBuffer, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Packliste-ASN-${id}.pdf"`,
    },
  });
}