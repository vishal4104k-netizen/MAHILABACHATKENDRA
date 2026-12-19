import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../src/config/prisma.js';
import { importGujaratCsvContent } from '../src/services/geoImportService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultCsvPath = path.resolve(__dirname, '../data/gujarat-lgd-master.csv');

async function main() {
  const targetPath = process.argv[2] ? path.resolve(process.argv[2]) : defaultCsvPath;
  if (!fs.existsSync(targetPath)) {
    throw new Error(`Master CSV file not found at ${targetPath}`);
  }
  console.log(`Importing Gujarat LGD master data from ${targetPath}...`);
  const content = fs.readFileSync(targetPath, 'utf8');
  const summary = await importGujaratCsvContent(content);
  console.log('Import summary:', JSON.stringify(summary, null, 2));
}

main()
  .catch((err) => {
    console.error('Import failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
