import { expect, test, type Page, type Response } from "@playwright/test";

const ASSET = /\.(?:js|css|svg|png|webmanifest|json)$|manifest\.json|favicon|apple-touch-icon|icon/i;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("gminozgadka_help_seen", "1");
    localStorage.setItem("wpg-theme", "light");
  });
});

test("strona główna ładuje się bez błędów krytycznych", async ({ page }) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const assetFailures: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("response", (response) => noteAssetFailure(response, assetFailures));

  const response = await page.goto("/");
  expect(response?.status(), "odpowiedź strony głównej").toBe(200);
  await expect(page).toHaveTitle(/Gminozgadka/);
  await expect(page.getByRole("heading", { level: 1, name: "Gminozgadka" })).toBeVisible();

  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  expect(assetFailures, assetFailures.join("\n")).toEqual([]);
  const ownConsole = consoleErrors.filter((line) => !/favicon|chrome-extension|Download the React DevTools/i.test(line));
  expect(ownConsole, ownConsole.join("\n")).toEqual([]);
});

test("mapa województw ma 16 konturów, viewBox i przełącznik nazw", async ({ page }) => {
  await page.goto("/");
  const map = page.getByRole("group", { name: "Mapa województw Polski" });
  await expect(map).toBeVisible();
  await expect(map.locator("path")).toHaveCount(16);

  const geometry = await map.evaluate((node) => {
    const svg = node as SVGSVGElement;
    const view = svg.viewBox.baseVal;
    const paths = [...svg.querySelectorAll("path")];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const path of paths) {
      const box = path.getBBox();
      minX = Math.min(minX, box.x);
      minY = Math.min(minY, box.y);
      maxX = Math.max(maxX, box.x + box.width);
      maxY = Math.max(maxY, box.y + box.height);
    }
    return {
      viewBox: svg.getAttribute("viewBox"),
      width: view.width,
      height: view.height,
      minX,
      minY,
      maxX,
      maxY,
    };
  });

  expect(geometry.viewBox).toBe("0 0 640 720");
  expect(geometry.minX).toBeGreaterThanOrEqual(-1);
  expect(geometry.minY).toBeGreaterThanOrEqual(-1);
  expect(geometry.maxX).toBeLessThanOrEqual(geometry.width + 1);
  expect(geometry.maxY).toBeLessThanOrEqual(geometry.height + 1);

  const toggle = page.getByRole("button", { name: /Nazwy:/ });
  await expect(toggle).toHaveText(/Nazwy:\s*WŁ/);
  const labelsOn = await map.locator("text").count();
  expect(labelsOn).toBeGreaterThan(0);
  await toggle.click();
  await expect(toggle).toHaveText(/Nazwy:\s*WYŁ/);
  await expect(map.locator("text")).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveText(/Nazwy:\s*WŁ/);
  await expect.poll(async () => map.locator("text").count()).toBeGreaterThan(0);
});

test("rozgrywka przechodzi trzy etapy aż do ekranu wyniku", async ({ page }) => {
  await page.goto("/");
  await burnMapStage(page, "Zgadnij województwo", 5, "Mapa województw Polski");
  await expect(page.getByRole("heading", { name: "Zgadnij powiat" })).toBeVisible();

  await burnMapStage(page, "Zgadnij powiat", 5, "Mapa powiatów");
  await burnMapStage(page, "Zgadnij gminę", 5, "Mapa gmin");

  await expect(page.getByRole("button", { name: "Udostępnij wynik" })).toBeVisible();
  await expect(page.locator("span").filter({ hasText: /^\/ 1000 pkt$/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Kompendium wiedzy" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Porównanie z Polską (Dane GUS)" })).toBeVisible();
  await expect(page.getByText(/Następna zagadka|Nowa zagadka na Dzień/)).toBeVisible();
  const reportButtons = await page.getByRole("button", { name: /Zgłoś błąd/ }).count();
  test.info().annotations.push({ type: "przyciski-zgos-blad", description: String(reportButtons) });

  const host = new URL(page.url()).host;
  const share = await page.locator("pre").innerText();
  expect(share).toContain(host);
  expect(share).not.toContain("gminozgadka.pl");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("etykiety powiatów grodzkich i obwarzankowych się nie nakładają", async ({ page }) => {
  await page.goto("/?dev=1&puzzle=piekoszow");
  const country = page.getByRole("group", { name: "Mapa województw Polski" });
  await expect(country).toBeVisible();
  const countryOverlaps = await overlappingLabels(country);
  expect(countryOverlaps, JSON.stringify(countryOverlaps)).toEqual([]);

  await page.getByRole("button", { name: "świętokrzyskie", exact: true }).click();
  await page.getByRole("button", { name: /Strzelam w:/ }).click();
  await expect(page.getByRole("heading", { name: "Zgadnij powiat" })).toBeVisible();
  const map = page.getByRole("group", { name: "Mapa powiatów" });
  await expect(map).toBeVisible();
  const overlaps = await overlappingLabels(map);
  expect(overlaps, JSON.stringify(overlaps)).toEqual([]);
});

test("modale i archiwum otwierają się i zamykają klawiszem Escape", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "Jak grać?" }).click();
  const help = page.getByRole("dialog", { name: "Jak grać?" });
  await expect(help).toBeVisible();
  await expect(help.getByRole("heading", { name: "Jak grać?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();

  await page.getByRole("button", { name: "Twoje statystyki" }).click();
  const stats = page.getByRole("dialog", { name: "Twoje statystyki" });
  await expect(stats).toBeVisible();
  await stats.getByText("Przenieś postępy na inne urządzenie (Kopia zapasowa)").click();
  await expect(stats.getByRole("button", { name: "Skopiuj kod postępu" })).toBeVisible();
  await expect(stats.getByRole("button", { name: "Wczytaj postępy" })).toBeVisible();
  await expect(stats.getByRole("textbox", { name: "Wklej kod postępu" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(stats).toBeHidden();

  await page.getByRole("button", { name: "Archiwum" }).click();
  await expect(page.getByRole("heading", { name: "Archiwum" })).toBeVisible();
  const tomorrow = warsawTomorrow();
  await expect(page.getByRole("button", { name: new RegExp(escapeRegExp(tomorrow)) })).toHaveCount(0);
  const rows = page.locator("ul button");
  await expect(rows.first()).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Zgadnij województwo" })).toBeVisible();

  await page.getByRole("button", { name: "Zgłoś błąd w tropie / danych" }).click();
  const feedback = page.getByRole("dialog", { name: "Zgłoś błąd w tropie lub danych" });
  await expect(feedback).toBeVisible();
  const send = feedback.getByRole("button", { name: "Wyślij zgłoszenie" });
  await expect(send).toBeDisabled();
  await feedback.getByRole("button", { name: "Błąd techniczny / problem z działaniem gry" }).click();
  await feedback.getByPlaceholder("Opisz, co dokładnie wymaga poprawy.").fill("za krótko");
  await expect(send).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(feedback).toBeHidden();
});

test("tryb ciemny nie rozpycha strony w poziomie, a stopka zostaje na miejscu", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Włącz tryb ciemny" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);

  const coffee = page.getByRole("link", { name: /Kup mi kawę/ });
  await coffee.scrollIntoViewIfNeeded();
  await expect(coffee).toBeVisible();
  await expect(coffee).toHaveAttribute("href", "https://buycoffee.to/michal-bogacz");

  const layout = await page.evaluate(() => {
    const link = document.querySelector('a[href="https://buycoffee.to/michal-bogacz"]');
    const rect = link?.getBoundingClientRect();
    const header = document.querySelector("header")?.getBoundingClientRect();
    const centerX = rect ? rect.left + rect.width / 2 : 0;
    const centerY = rect ? rect.top + rect.height / 2 : 0;
    const hit = document.elementFromPoint(centerX, centerY);
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      linkTop: rect?.top ?? -1,
      linkBottom: rect?.bottom ?? -1,
      linkLeft: rect?.left ?? -1,
      linkRight: rect?.right ?? -1,
      headerBottom: header?.bottom ?? 0,
      hitLink: Boolean(link && hit && (hit === link || link.contains(hit))),
    };
  });

  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  expect(layout.linkTop).toBeGreaterThanOrEqual(0);
  expect(layout.linkBottom).toBeLessThanOrEqual(layout.innerHeight + 1);
  expect(layout.linkLeft).toBeGreaterThanOrEqual(-1);
  expect(layout.linkRight).toBeLessThanOrEqual(layout.innerWidth + 1);
  expect(layout.linkTop).toBeGreaterThan(layout.headerBottom);
  expect(layout.hitLink).toBe(true);
});

async function burnMapStage(page: Page, heading: string, limit: number, mapName: string) {
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  const map = page.getByRole("group", { name: mapName });
  for (let shot = 0; shot < limit; shot += 1) {
    const chip = page.locator(".max-h-72 button:enabled").first();
    const name = ((await chip.innerText()).split("\n")[0] ?? "").trim();
    await chip.click();
    const shotButton = page.getByRole("button", { name: /Strzelam w:/ });
    await expect(shotButton).toContainText(name);
    await shotButton.click();
    await expect(page.getByText(/\d[\d\s]*\s*km/).filter({ visible: true }).first()).toBeVisible();
    const stillHere = await page.getByRole("heading", { name: heading }).isVisible();
    if (!stillHere) return;
    await expect(page.getByText(new RegExp(`Próba \\d+ z ${limit}`)).first()).toBeVisible();
    await expect.poll(async () => map.locator("path[fill]").count()).toBeGreaterThan(shot);
  }
  const reveal = page.getByRole("button", { name: "Pokaż odpowiedź i przejdź dalej" });
  await expect(reveal).toBeVisible();
  await reveal.click();
}

async function overlappingLabels(map: ReturnType<Page["getByRole"]>) {
  return map.evaluate((node) => {
    const boxes = [...node.querySelectorAll("text")]
      .map((label) => {
        const rect = label.getBoundingClientRect();
        return { text: (label.textContent ?? "").trim(), x: rect.x, y: rect.y, w: rect.width, h: rect.height };
      })
      .filter((box) => box.text && box.w > 0 && box.h > 0);
    const hits: string[] = [];
    for (let left = 0; left < boxes.length; left += 1) {
      for (let right = left + 1; right < boxes.length; right += 1) {
        const a = boxes[left];
        const b = boxes[right];
        const width = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const height = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (width <= 2 || height <= 2) continue;
        const area = width * height;
        const smaller = Math.min(a.w * a.h, b.w * b.h);
        if (area / smaller >= 0.35) hits.push(`${a.text} / ${b.text}`);
      }
    }
    return hits;
  });
}

function noteAssetFailure(response: Response, bucket: string[]) {
  const status = response.status();
  if (status !== 404 && status !== 500) return;
  const url = new URL(response.url());
  const type = response.request().resourceType();
  const interesting = type === "script" || type === "stylesheet" || ASSET.test(url.pathname);
  if (!interesting) return;
  if (!/gminozagadka\.vercel\.app|localhost|127\.0\.0\.1/.test(url.host)) return;
  bucket.push(`${status} ${url.pathname}`);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function warsawTomorrow(): string {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [year, month, day] = today.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  const [y, m, d] = next.toISOString().slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}
