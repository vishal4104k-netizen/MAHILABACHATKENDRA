import prisma from '../config/prisma.js';

const DISTRICT_GUJARATI_NAMES = {
  ahmadabad: 'અમદાવાદ',
  ahmedabad: 'અમદાવાદ',
  amreli: 'અમરેલી',
  anand: 'આણંદ',
  aravalli: 'અરવલ્લી',
  arvalli: 'અરવલ્લી',
  'banas kantha': 'બનાસકાંઠા',
  banaskantha: 'બનાસકાંઠા',
  bharuch: 'ભરૂચ',
  bhavnagar: 'ભાવનગર',
  botad: 'બોટાદ',
  chhotaudepur: 'છોટા ઉદેપુર',
  'chhota udepur': 'છોટા ઉદેપુર',
  dohad: 'દાહોદ',
  dahod: 'દાહોદ',
  dang: 'ડાંગ',
  dangs: 'ડાંગ',
  'devbhumi dwarka': 'દેવભૂમિ દ્વારકા',
  gandhinagar: 'ગાંધીનગર',
  'gir somnath': 'ગીર સોમનાથ',
  jamnagar: 'જામનગર',
  junagadh: 'જૂનાગઢ',
  kachchh: 'કચ્છ',
  kutch: 'કચ્છ',
  kheda: 'ખેડા',
  mahisagar: 'મહિસાગર',
  mahesana: 'મહેસાણા',
  mehsana: 'મહેસાણા',
  morbi: 'મોરબી',
  narmada: 'નર્મદા',
  navsari: 'નવસારી',
  'panch mahals': 'પંચમહાલ',
  panchmahal: 'પંચમહાલ',
  patan: 'પાટણ',
  porbandar: 'પોરબંદર',
  rajkot: 'રાજકોટ',
  'sabar kantha': 'સાબરકાંઠા',
  sabarkantha: 'સાબરકાંઠા',
  surat: 'સુરત',
  surendranagar: 'સુરેન્દ્રનગર',
  tapi: 'તાપી',
  vadodara: 'વડોદરા',
  valsad: 'વલસાડ',
};

export function parseCsvLine(line) {
  const res = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === ',' && !inQuotes) {
      res.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  res.push(cur.trim());
  return res;
}

/**
 * Imports or updates Gujarat District -> Taluka -> Village master data from CSV content.
 * Preserves all existing groups, users, and financial records.
 */
export async function importGujaratCsvContent(csvContent) {
  const lines = csvContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error('CSV must contain a header row and at least one data row');
  }

  const headerCols = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idx = {
    districtCode: headerCols.indexOf('districtcode'),
    districtName: headerCols.indexOf('districtname'),
    districtNameGu: headerCols.indexOf('districtnamegu'),
    talukaCode: headerCols.indexOf('talukacode'),
    talukaName: headerCols.indexOf('talukaname'),
    talukaNameGu: headerCols.indexOf('talukanamegu'),
    villageCode: headerCols.indexOf('villagecode'),
    villageName: headerCols.indexOf('villagename'),
    villageNameGu: headerCols.indexOf('villagenamegu'),
  };

  if (
    idx.districtCode === -1 ||
    idx.districtName === -1 ||
    idx.talukaCode === -1 ||
    idx.talukaName === -1 ||
    idx.villageCode === -1 ||
    idx.villageName === -1
  ) {
    throw new Error(
      'CSV header must include districtCode, districtName, talukaCode, talukaName, villageCode, villageName'
    );
  }

  const summary = {
    districts: { inserted: 0, updated: 0, skipped: 0 },
    talukas: { inserted: 0, updated: 0, skipped: 0 },
    villages: { inserted: 0, updated: 0, skipped: 0 },
    failed: [],
  };

  const districtCache = new Map();
  const talukaCache = new Map();

  // Preload existing districts & talukas for fast idempotent lookup
  const existingDistricts = await prisma.district.findMany();
  for (const d of existingDistricts) {
    districtCache.set(d.code, d);
    districtCache.set(`name:${d.name.toLowerCase()}`, d);
  }

  const existingTalukas = await prisma.taluka.findMany();
  for (const tk of existingTalukas) {
    talukaCache.set(tk.code, tk);
    talukaCache.set(`${tk.districtId}:${tk.name.toLowerCase()}`, tk);
  }

  const existingVillages = await prisma.village.findMany({
    select: { id: true, code: true, talukaId: true, name: true },
  });
  const villageByCode = new Map(existingVillages.map((v) => [v.code, v]));
  const villageByTalukaName = new Map(
    existingVillages.map((v) => [`${v.talukaId}:${v.name.toLowerCase()}`, v])
  );

  const villagesToInsert = [];

  for (let i = 1; i < lines.length; i += 1) {
    try {
      const cols = parseCsvLine(lines[i]);
      const dCode = cols[idx.districtCode]?.slice(0, 20);
      const dName = cols[idx.districtName]?.slice(0, 120);
      const dNameGu =
        (idx.districtNameGu !== -1 ? cols[idx.districtNameGu] : null) ||
        DISTRICT_GUJARATI_NAMES[dName?.toLowerCase()] ||
        null;

      const tCode = cols[idx.talukaCode]?.slice(0, 20);
      const tName = cols[idx.talukaName]?.slice(0, 120);
      const tNameGu = idx.talukaNameGu !== -1 ? cols[idx.talukaNameGu] || null : null;

      const vCode = cols[idx.villageCode]?.slice(0, 20);
      const vName = cols[idx.villageName]?.slice(0, 120);
      const vNameGu = idx.villageNameGu !== -1 ? cols[idx.villageNameGu] || null : null;

      if (!dCode || !dName || !tCode || !tName || !vCode || !vName) {
        summary.failed.push({ row: i + 1, reason: 'Missing required code or name' });
        continue;
      }

      // 1. District
      let district = districtCache.get(dCode) || districtCache.get(`name:${dName.toLowerCase()}`);
      if (!district) {
        district = await prisma.district.create({
          data: { code: dCode, name: dName, nameGu: dNameGu, isActive: true },
        });
        districtCache.set(district.code, district);
        districtCache.set(`name:${district.name.toLowerCase()}`, district);
        summary.districts.inserted += 1;
      } else if (dNameGu && district.nameGu !== dNameGu) {
        district = await prisma.district.update({
          where: { id: district.id },
          data: { nameGu: dNameGu },
        });
        districtCache.set(district.code, district);
        districtCache.set(`name:${district.name.toLowerCase()}`, district);
        summary.districts.updated += 1;
      }

      // 2. Taluka
      let taluka =
        talukaCache.get(tCode) || talukaCache.get(`${district.id}:${tName.toLowerCase()}`);
      if (!taluka) {
        taluka = await prisma.taluka.create({
          data: {
            districtId: district.id,
            code: tCode,
            name: tName,
            nameGu: tNameGu,
            isActive: true,
          },
        });
        talukaCache.set(taluka.code, taluka);
        talukaCache.set(`${district.id}:${taluka.name.toLowerCase()}`, taluka);
        summary.talukas.inserted += 1;
      } else if (tNameGu && taluka.nameGu !== tNameGu) {
        taluka = await prisma.taluka.update({
          where: { id: taluka.id },
          data: { nameGu: tNameGu },
        });
        talukaCache.set(taluka.code, taluka);
        talukaCache.set(`${district.id}:${taluka.name.toLowerCase()}`, taluka);
        summary.talukas.updated += 1;
      }

      // 3. Village (queue for batch insert if new)
      const existingV =
        villageByCode.get(vCode) || villageByTalukaName.get(`${taluka.id}:${vName.toLowerCase()}`);
      if (!existingV) {
        const record = {
          talukaId: taluka.id,
          code: vCode,
          name: vName,
          nameGu: vNameGu,
          isActive: true,
        };
        villagesToInsert.push(record);
        villageByCode.set(vCode, record);
        villageByTalukaName.set(`${taluka.id}:${vName.toLowerCase()}`, record);
      } else {
        summary.villages.skipped += 1;
      }
    } catch (err) {
      summary.failed.push({ row: i + 1, reason: err.message });
    }
  }

  // Batch insert new villages in chunks of 1000
  const CHUNK_SIZE = 1000;
  for (let start = 0; start < villagesToInsert.length; start += CHUNK_SIZE) {
    const chunk = villagesToInsert.slice(start, start + CHUNK_SIZE);
    const res = await prisma.village.createMany({
      data: chunk,
      skipDuplicates: true,
    });
    summary.villages.inserted += res.count;
  }

  return summary;
}
