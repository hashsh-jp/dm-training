import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

type OsmElement = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: {
    lat?: number;
    lon?: number;
  };
  tags?: Record<string, string>;
};

type RawFile = {
  fetchedAt?: string;
  data?: {
    elements?: OsmElement[];
  };
};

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
  tags: Record<string, string>;
};

function normalizeWhitespace(value: string | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function buildAddress(tags: Record<string, string>): string {
  const full = normalizeWhitespace(tags["addr:full"] ?? tags.address);
  if (full) return full;

  return [
    tags["addr:province"] ?? tags["addr:prefecture"],
    tags["addr:city"],
    tags["addr:suburb"],
    tags["addr:quarter"],
    tags["addr:neighbourhood"],
    tags["addr:block_number"],
    tags["addr:housenumber"],
  ]
    .map(normalizeWhitespace)
    .filter(Boolean)
    .join("");
}

function getName(tags: Record<string, string>): string {
  return normalizeWhitespace(tags.name ?? tags["name:ja"] ?? tags.operator ?? tags.brand);
}

function normalizeElement(element: OsmElement): CompanyRecord | null {
  const tags = element.tags ?? {};
  const name = getName(tags);
  if (!name) return null;

  return {
    sourceId: `${element.type}/${element.id}`,
    osmType: element.type,
    osmId: element.id,
    name,
    address: buildAddress(tags),
    postcode: normalizeWhitespace(tags["addr:postcode"]),
    phone: normalizeWhitespace(tags.phone ?? tags["contact:phone"]),
    website: normalizeWhitespace(tags.website ?? tags["contact:website"]),
    lat: element.lat ?? element.center?.lat ?? null,
    lon: element.lon ?? element.center?.lon ?? null,
    tags,
  };
}

async function latestRawFile(): Promise<string> {
  const rawDir = path.resolve("data/raw");
  const files = (await readdir(rawDir))
    .filter((file) => file.startsWith("osm-") && file.endsWith(".json"))
    .sort();

  const latest = files.at(-1);
  if (!latest) {
    throw new Error("No raw file found. Run npm run fetch first.");
  }

  return path.join(rawDir, latest);
}

async function main() {
  const inputPath = process.argv.includes("--input")
    ? path.resolve(process.argv[process.argv.indexOf("--input") + 1])
    : await latestRawFile();

  const raw = JSON.parse(await readFile(inputPath, "utf8")) as RawFile;
  const elements = raw.data?.elements ?? [];
  const records = elements
    .map(normalizeElement)
    .filter((record): record is CompanyRecord => record !== null);

  const outputDir = path.resolve("data/processed");
  const outputPath = path.join(outputDir, "companies.json");

  await mkdir(outputDir, { recursive: true });
  await writeFile(outputPath, JSON.stringify({ inputPath, normalizedAt: new Date().toISOString(), records }, null, 2));

  console.log(`Saved ${records.length} normalized records to ${outputPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
