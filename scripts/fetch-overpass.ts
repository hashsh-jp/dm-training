import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

type Args = {
  bbox: string;
  tags: string[];
  timeout: string;
  endpoint: string;
};

function parseArgs(argv: string[]): Args {
  const args: Args = {
    bbox: "",
    tags: [],
    timeout: "60",
    endpoint: process.env.OVERPASS_ENDPOINT ?? "https://overpass-api.de/api/interpreter",
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];

    if (arg === "--bbox" && next) {
      args.bbox = next;
      i += 1;
    } else if (arg === "--tag" && next) {
      args.tags.push(next);
      i += 1;
    } else if (arg === "--timeout" && next) {
      args.timeout = next;
      i += 1;
    } else if (arg === "--endpoint" && next) {
      args.endpoint = next;
      i += 1;
    }
  }

  if (!args.bbox) {
    throw new Error("Missing --bbox. Example: --bbox 35.651,139.692,35.733,139.809");
  }

  if (args.tags.length === 0) {
    args.tags = ["office=company", "shop=*", "amenity=*"];
  }

  return args;
}

function buildTagFilter(tag: string): string {
  const [key, value] = tag.split("=");
  if (!key || value === undefined) {
    throw new Error(`Invalid --tag value: ${tag}. Use key=value, for example office=company.`);
  }

  return value === "*" ? `["${key}"]` : `["${key}"="${value}"]`;
}

function buildQuery(args: Args): string {
  const filters = args.tags.map(buildTagFilter);
  const statements = filters
    .flatMap((filter) => [
      `node${filter}(${args.bbox});`,
      `way${filter}(${args.bbox});`,
      `relation${filter}(${args.bbox});`,
    ])
    .join("\n  ");

  return `[out:json][timeout:${args.timeout}];
(
  ${statements}
);
out center tags;`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const query = buildQuery(args);
  const response = await fetch(args.endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
      "user-agent": "dm-training-data/0.1 (+training use)",
    },
    body: new URLSearchParams({ data: query }),
  });

  if (!response.ok) {
    throw new Error(`Overpass request failed: ${response.status} ${response.statusText}`);
  }

  const json = await response.json();
  const outputDir = path.resolve("data/raw");
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outputPath = path.join(outputDir, `osm-${timestamp}.json`);

  await mkdir(outputDir, { recursive: true });
  await writeFile(outputPath, JSON.stringify({ query, args, fetchedAt: new Date().toISOString(), data: json }, null, 2));

  console.log(`Saved ${json.elements?.length ?? 0} elements to ${outputPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
