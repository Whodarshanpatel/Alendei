const { connectDB } = require('../config/db');
const env = require('../config/env');
const { importFromDirectory } = require('../services/import.service');

async function run() {
  const reset = process.argv.includes('--reset');
  await connectDB();
  console.log(`[SEED] Connected to ${env.mongoUri}`);
  console.log(`[SEED] Reading .xlsx files from ${env.datasetDir} (reset=${reset})...`);

  const report = await importFromDirectory(env.datasetDir, { reset });
  console.log(`\n=== Import Complete ===`);
  console.log(`Files processed : ${report.filesProcessed}`);
  console.log(`Rows processed  : ${report.totalProcessed}`);
  console.log(`Inserted        : ${report.totalInserted}`);
  console.log(`Updated         : ${report.totalUpdated}`);
  console.log(`\nPer-file breakdown:`);
  report.fileReports.forEach((f) => {
    console.log(`  ${f.file.padEnd(20)} rows=${String(f.rows).padStart(3)}  +${f.inserted} / ~${f.updated}`);
  });
  process.exit(0);
}

run().catch((err) => {
  console.error('[SEED ERROR]', err);
  process.exit(1);
});
