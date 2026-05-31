import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

type CompanyRecord = {
  sourceId: string;
  osmType: string;
  osmId: number;
  name: string;
  address: string;
  postcode: string;
  phone: string;
  website: string;
  lat: number | null;
  lon: number | null;
};

type ProcessedFile = {
  records?: CompanyRecord[];
};

type LookupMode = "none" | "browser";

type Args = {
  input: string;
  output: string;
  lookup: LookupMode;
  limit: number;
  delayMs: number;
  headed: boolean;
};

type HoujinMatch = {
  corporateNumber: string;
  name: string;
  address: string;
  status: string;
  source: string;
};

function parseArgs(argv: string[]): Args {
  const args: Args = {
    input: "data/processed/companies.json",
    output: "data/output/companies.csv",
    lookup: "none",
    limit: 20,
    delayMs: 2000,
    headed: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];

    if (arg === "--input" && next) {
      args.input = next;
      i += 1;
    } else if (arg === "--output" && next) {
      args.output = next;
      i += 1;
    } else if (arg === "--lookup" && next) {
      if (next !== "none" && next !== "browser") {
        throw new Error("--lookup must be none or browser");
      }
      args.lookup = next;
      i += 1;
    } else if (arg === "--limit" && next) {
      args.limit = Number.parseInt(next, 10);
      i += 1;
    } else if (arg === "--delay-ms" && next) {
      args.delayMs = Number.parseInt(next, 10);
      i += 1;
    } else if (arg === "--headed") {
      args.headed = true;
    }
  }

  return args;
}

function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function normalizeCompanyName(name: string): string {
  return name
    .replace(/株式会社|有限会社|合同会社|合資会社|合名会社/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseHoujinResult(bodyText: string): Omit<HoujinMatch, "status" | "source"> | null {
  const lines = bodyText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length; i += 1) {
    const corporateNumber = lines[i].match(/\b\d{13}\b/)?.[0];
    if (!corporateNumber) continue;

    const sameLineParts = lines[i]
      .replace(corporateNumber, "")
      .split("\t")
      .map((part) => part.trim())
      .filter(Boolean);

    if (sameLineParts.length >= 2) {
      return {
        corporateNumber,
        name: sameLineParts[0],
        address: sameLineParts[1],
      };
    }

    const nextTableLine = lines.slice(i + 1, i + 4).find((line) => line.includes("\t") && !line.includes("履歴等"));
    if (nextTableLine) {
      const parts = nextTableLine
        .split("\t")
        .map((part) => part.trim())
        .filter(Boolean);

      if (parts.length >= 2) {
        return {
          corporateNumber,
          name: parts[0],
          address: parts[1],
        };
      }
    }

    return {
      corporateNumber,
      name: "",
      address: "",
    };
  }

  return null;
}

async function lookupWithBrowser(records: CompanyRecord[], limit: number, delayMs: number, headed: boolean): Promise<Map<string, HoujinMatch>> {
  const matches = new Map<string, HoujinMatch>();
  const browser = await chromium.launch({ headless: !headed });
  const page = await browser.newPage();

  try {
    for (const record of records.slice(0, limit)) {
      const query = normalizeCompanyName(record.name);
      if (!query) continue;

      await page.goto("https://www.houjin-bangou.nta.go.jp/", { waitUntil: "domcontentloaded" });
      await page.locator("#corp_name").fill(query);
      await page.locator("#search_condition").click();
      await page.waitForLoadState("domcontentloaded");
      await page.waitForTimeout(1000);

      const bodyText = await page.locator("body").innerText();
      const result = parseHoujinResult(bodyText);

      matches.set(record.sourceId, {
        corporateNumber: result?.corporateNumber ?? "",
        name: result?.name ?? "",
        address: result?.address ?? "",
        status: result?.corporateNumber ? "candidate" : "not_found",
        source: "houjin-browser",
      });

      await page.waitForTimeout(delayMs);
    }
  } finally {
    await browser.close();
  }

  return matches;
}

function toCsv(records: CompanyRecord[], matches: Map<string, HoujinMatch>): string {
  const headers = [
    "source_id",
    "osm_type",
    "osm_id",
    "name",
    "address",
    "postcode",
    "phone",
    "website",
    "lat",
    "lon",
    "corporate_number",
    "houjin_name",
    "houjin_address",
    "match_status",
    "match_source",
  ];

  const rows = records.map((record) => {
    const match = matches.get(record.sourceId);
    return [
      record.sourceId,
      record.osmType,
      record.osmId,
      record.name,
      record.address,
      record.postcode,
      record.phone,
      record.website,
      record.lat,
      record.lon,
      match?.corporateNumber ?? "",
      match?.name ?? "",
      match?.address ?? "",
      match?.status ?? "not_checked",
      match?.source ?? "",
    ].map(csvEscape);
  });

  return [headers, ...rows].map((row) => row.join(",")).join("\n");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const processed = JSON.parse(await readFile(path.resolve(args.input), "utf8")) as ProcessedFile;
  const records = processed.records ?? [];
  const matches = args.lookup === "browser" ? await lookupWithBrowser(records, args.limit, args.delayMs, args.headed) : new Map<string, HoujinMatch>();
  const outputPath = path.resolve(args.output);

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${toCsv(records, matches)}\n`);

  console.log(`Saved ${records.length} records to ${outputPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
