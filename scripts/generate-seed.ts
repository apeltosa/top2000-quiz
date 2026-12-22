import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildSchedule,
  generateSeedSql,
  parseScheduleCsv,
} from "../src/shared/schedule-builder.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const defaultCsvPath = path.join(
  repoRoot,
  "docs",
  "TOP 2000 list - 2026 - NPO_Radio2_Top2000_2026_Schedule.csv",
);
const defaultOutPath = path.join(repoRoot, "db", "seed.sql");

function main(): void {
  const csvPath = process.argv[2] ? path.resolve(process.argv[2]) : defaultCsvPath;
  const outPath = process.argv[3] ? path.resolve(process.argv[3]) : defaultOutPath;

  const csvText = fs.readFileSync(csvPath, "utf8");
  const rawSongs = parseScheduleCsv(csvText);

  if (rawSongs.length !== 2000) {
    throw new Error(`Expected 2000 songs in CSV, got ${rawSongs.length}`);
  }

  const scheduledSongs = buildSchedule(rawSongs);
  const sql = generateSeedSql(scheduledSongs);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, sql, "utf8");

  const first = scheduledSongs[0]!;
  const last = scheduledSongs[scheduledSongs.length - 1]!;
  console.log(
    `Generated ${outPath} with ${scheduledSongs.length} songs ` +
      `(first: #${first.rank} ${new Date(first.estimatedStartUtc * 1000).toISOString()}, ` +
      `last: #${last.rank} ${new Date(last.estimatedEndUtc * 1000).toISOString()})`,
  );
}

main();
