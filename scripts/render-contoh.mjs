// Render contoh pipeline Python (bebek di sawah, ±15 detik) tanpa Claude/login.
// Jalankan: npm run render:contoh  ->  work/contoh-bebek.mp4
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { checkPrerequisites, formatPrereqReport, runPipeline } = require("../lib/pipeline.js");
const { config } = require("../lib/config.js");

const check = checkPrerequisites();
console.log(formatPrereqReport(check));
if (!check.ok) process.exit(1);

const storyboardPath = path.join(config.projectRoot, "contoh-storyboard.json");
const outputPath = path.resolve(process.env.CONTOH_OUT ?? "./work/contoh-bebek.mp4");
await runPipeline({
  storyboardPath,
  outputPath,
  workDir: path.join(config.workDir, "contoh-bebek-pipeline"),
  onLine: (line) => console.log(line),
});
console.log("[CONTOH] selesai:", outputPath);
