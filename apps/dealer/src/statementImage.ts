import { formatINR, imagesToPdf, labels, statementTotals, type PagePicture, type Statement } from "@munim/ledger-core";

/** The statement drawn as A4 page pictures (web only: needs a canvas). Same look as the printed page. */
export const PAGE_W = 1240, PAGE_H = 1754; // A4 at 150 dpi
const M = 80, NAVY = "#0b2d6b", GREEN = "#0a7a2f", GREEN_BG = "#eaf7ee", GRID = "#999999", FONT = "Arial, Helvetica, sans-serif";
const ROW = 54;

const dmy = (d: string) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;
const money = (p: number) => (p < 0 ? `− ${formatINR(-p)}` : formatINR(p));

function fit(ctx: CanvasRenderingContext2D, s: string, w: number): string {
  if (ctx.measureText(s).width <= w) return s;
  let t = s; while (t.length > 1 && ctx.measureText(t + "…").width > w) t = t.slice(0, -1);
  return t + "…";
}

export function statementPages(stmt: Statement): HTMLCanvasElement[] {
  const L = labels(stmt.lang);
  const pr = stmt.profile ?? {};
  const { goods, received } = statementTotals(stmt);
  const pages: HTMLCanvasElement[] = [];
  let c!: HTMLCanvasElement; let x!: CanvasRenderingContext2D; let y = 0;
  // columns: date | item | qty | rate | amount
  const colW = [190, 0, 160, 170, 220]; colW[1] = PAGE_W - 2 * M - (colW[0]! + colW[2]! + colW[3]! + colW[4]!);
  const colX: number[] = []; { let a = M; for (const w of colW) { colX.push(a); a += w!; } }
  const newPage = () => {
    c = document.createElement("canvas"); c.width = PAGE_W; c.height = PAGE_H; x = c.getContext("2d")!;
    x.fillStyle = "#fff"; x.fillRect(0, 0, PAGE_W, PAGE_H); x.textBaseline = "alphabetic"; pages.push(c); y = M;
  };
  const text = (s: string, px: number, py: number, o: { size?: number; bold?: boolean; color?: string; align?: CanvasTextAlign } = {}) => {
    x.font = `${o.bold ? "bold " : ""}${o.size ?? 26}px ${FONT}`; x.fillStyle = o.color ?? "#111"; x.textAlign = o.align ?? "left"; x.fillText(s, px, py);
  };
  const tableHead = () => {
    x.fillStyle = NAVY; x.fillRect(M, y, PAGE_W - 2 * M, ROW);
    const h = [L.date, L.item, L.qty, `${L.rate} (₹)`, `${L.amount} (₹)`];
    h.forEach((s, i) => text(s, i < 2 ? colX[i]! + 14 : colX[i]! + colW[i]! - 14, y + 36, { bold: true, color: "#fff", size: 25, align: i < 2 ? "left" : "right" }));
    y += ROW;
  };
  const rowBox = (bg?: string) => {
    if (bg) { x.fillStyle = bg; x.fillRect(M, y, PAGE_W - 2 * M, ROW); }
    x.strokeStyle = GRID; x.lineWidth = 1.5; x.strokeRect(M, y, PAGE_W - 2 * M, ROW);
    for (let i = 1; i < colX.length; i++) { x.beginPath(); x.moveTo(colX[i]!, y); x.lineTo(colX[i]!, y + ROW); x.stroke(); }
  };
  const row = (cells: string[], o: { bg?: string; color?: string; bold?: boolean } = {}) => {
    rowBox(o.bg);
    cells.forEach((s, i) => {
      x.font = `${o.bold ? "bold " : ""}25px ${FONT}`;
      const t = fit(x, s, colW[i]! - 28);
      text(t, i < 2 ? colX[i]! + 14 : colX[i]! + colW[i]! - 14, y + 36, { size: 25, bold: o.bold, color: o.color, align: i < 2 ? "left" : "right" });
    });
    y += ROW;
  };

  // page 1 header
  newPage();
  text(`${L.date}: ${dmy(stmt.to)}`, M, y + 14, { size: 22, color: "#444" });
  if (pr.phones) text(`Mob: ${pr.phones}`, PAGE_W - M, y + 14, { size: 22, color: "#444", align: "right" });
  y += 78;
  text(`M/s ${stmt.businessName.toUpperCase()}`, PAGE_W / 2, y, { size: 56, bold: true, color: NAVY, align: "center" }); y += 46;
  if (pr.owner) { text(`Prop. ${pr.owner}`, PAGE_W / 2, y, { size: 27, bold: true, align: "center" }); y += 38; }
  if (pr.address) { text(pr.address, PAGE_W / 2, y, { size: 26, align: "center" }); y += 38; }
  y += 6; x.strokeStyle = NAVY; x.lineWidth = 3; x.beginPath(); x.moveTo(M, y); x.lineTo(PAGE_W - M, y); x.stroke();
  x.lineWidth = 1.5; x.beginPath(); x.moveTo(M, y + 7); x.lineTo(PAGE_W - M, y + 7); x.stroke(); y += 40;
  const title = L.stmt.toUpperCase(); x.font = `bold 30px ${FONT}`;
  const tw = x.measureText(title).width + title.length * 5 + 70;
  x.strokeStyle = NAVY; x.lineWidth = 4; x.strokeRect((PAGE_W - tw) / 2, y, tw, 64);
  text(title.split("").join(" "), PAGE_W / 2, y + 43, { size: 30, bold: true, color: NAVY, align: "center" }); y += 118;
  x.font = `27px ${FONT}`; const mw = x.measureText(`${L.mTo} `).width;
  text(`${L.mTo} `, M, y, { size: 27 }); x.font = `bold 31px ${FONT}`;
  text(fit(x, stmt.partyName, PAGE_W - 2 * M - mw - 360), M + mw, y, { size: 31, bold: true });
  const per = stmt.from ? `${dmy(stmt.from)} ${L.period} ${dmy(stmt.to)}` : `${L.period} ${dmy(stmt.to)}`;
  text(per, PAGE_W - M, y, { size: 25, align: "right" }); y += 30;
  if (stmt.siteName) { text(`${L.site}: ${stmt.siteName}`, M, y + 6, { size: 22, color: "#555" }); y += 28; }
  y += 16;
  tableHead();
  row(["", L.opening, "", "", money(stmt.opening)], { bg: "#f1f4fa", bold: true });

  const summaryH = ROW * 3 + 30 + 100 + 150;
  for (const r of stmt.rows) {
    if (y + ROW > PAGE_H - M) { newPage(); tableHead(); }
    const pay = r.kind === "payment";
    const item = (r.item ?? r.text) + (r.site ? ` [${r.site}]` : "");
    row([dmy(r.date), item, r.qty ?? "", r.rate !== undefined ? formatINR(r.rate) : "", money(r.amount)], pay ? { bg: GREEN_BG, color: GREEN, bold: true } : {});
  }
  if (y + summaryH > PAGE_H - M) { newPage(); }
  // summary
  y += 30; const sw = 560, sx = PAGE_W - M - sw;
  const sumRow = (label: string, val: string, color?: string, bold?: boolean) => {
    x.strokeStyle = GRID; x.lineWidth = 1.5; x.strokeRect(sx, y, sw, ROW); x.beginPath(); x.moveTo(sx + 360, y); x.lineTo(sx + 360, y + ROW); x.stroke();
    text(label, sx + 14, y + 36, { size: 25, color, bold }); text(val, sx + sw - 14, y + 36, { size: 25, color, bold, align: "right" }); y += ROW;
  };
  sumRow(L.goods, money(goods)); sumRow(L.recv, money(-received), GREEN, true); sumRow(L.opening, money(stmt.opening));
  y += 30;
  const due = `${stmt.siteName ? L.site_bal : L.due}: ${formatINR(stmt.closing)}`; x.font = `bold 32px ${FONT}`;
  const dw = x.measureText(due).width + 60;
  x.strokeStyle = NAVY; x.lineWidth = 4; x.strokeRect(PAGE_W - M - dw, y, dw, 84);
  text(due, PAGE_W - M - dw / 2, y + 55, { size: 32, bold: true, color: NAVY, align: "center" }); y += 84 + 110;
  text(L.thanks, M, y + 30, { size: 25 });
  x.strokeStyle = "#111"; x.lineWidth = 1.5; x.beginPath(); x.moveTo(PAGE_W - M - 420, y); x.lineTo(PAGE_W - M, y); x.stroke();
  text(`${L.forWho} ${pr.owner ? `Prop. ${pr.owner}` : stmt.businessName}`, PAGE_W - M - 210, y + 36, { size: 24, align: "center" });
  return pages;
}

const blobOf = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("image failed"))), type, q));
export async function statementPngs(stmt: Statement): Promise<Blob[]> { return Promise.all(statementPages(stmt).map((c) => blobOf(c, "image/png"))); }
export async function statementPdf(stmt: Statement): Promise<Uint8Array> {
  const pics: PagePicture[] = [];
  for (const c of statementPages(stmt)) { const b = await blobOf(c, "image/jpeg", 0.88); pics.push({ jpeg: new Uint8Array(await b.arrayBuffer()), width: c.width, height: c.height }); }
  return imagesToPdf(pics);
}
