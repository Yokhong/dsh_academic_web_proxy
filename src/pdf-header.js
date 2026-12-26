// Runs in an owned, time-limited worker, without a PDF URL or a network loader.
import { parentPort, workerData } from 'node:worker_threads';
import { getDocument, VerbosityLevel } from 'unpdf/pdfjs';

const clean = s => s.normalize('NFKC').replace(/\s+/gu, ' ').trim();
const doiLine = /^(?:doi\s*:\s*(?:https?:\/\/(?:dx\.)?doi\.org\/)?|https?:\/\/(?:dx\.)?doi\.org\/)(10\.\d{4,9}\/[a-z0-9._;()/:+-]{1,480})$/iu;
const notArticle = /\b(?:supplement(?:al|ary)?(?:\s+(?:information|material|data))?|supporting information|references|bibliography|correction|erratum|corrigendum|retraction)\b/iu;
const section = /^(?:article|letter|review|research article|original article|research|brief communication|open access|report|perspective|abstract)$/iu;

function extract(items, [left, bottom, right, top]) {
  const height = top - bottom;
  if (items.length > 6000 || height <= 0 || right <= left) return null;
  const rows = [], identifiers = new Set();
  let length = 0;
  // Page content streams can put the title after both columns of body text.
  // Use the actual baseline, never the first DOI encountered in stream order.
  for (const item of items) {
    if (!item.str?.trim()) continue;
    if ((length += item.str.length) > 65536) return null;
    const value = clean(item.str);
    const [a, b, c, d, x, y] = item.transform;
    if (a <= 0 || d <= 0 || Math.abs(b) > 0.1 || Math.abs(c) > 0.1 || x < left - 1 || x >= right || y > top || y < bottom) continue;
    const depth = (top - y) / height;
    if (depth > 0.4) continue;
    if (notArticle.test(value)) return null;
    const doi = doiLine.exec(value)?.[1]?.toLowerCase();
    if (doi) {
      if (depth > 0.32 || /[.;:]$/u.test(doi) || (doi.match(/\(/g)?.length ?? 0) !== (doi.match(/\)/g)?.length ?? 0)) return null;
      identifiers.add(doi); continue;
    }
    // An unlabelled, split or unsupported identifier is ambiguous, not a prefix match.
    if (/\b10\.\d{4,9}\//u.test(value)) return null;
    if (item.height < 7 || item.height > 60) continue;
    if (rows.length >= 200) return null;
    rows.push({ value, x, y, size: item.height, depth });
  }
  if (identifiers.size !== 1) return null;
  const large = rows.filter(row => row.depth < 0.33 && row.size >= 13 && !section.test(row.value) && /\p{L}/u.test(row.value));
  const maximum = Math.max(...large.map(row => row.size));
  const titleRows = large.filter(row => row.size >= maximum * 0.94).sort((a,b) => Math.abs(a.y-b.y) < 1 ? a.x-b.x : b.y-a.y);
  if (!titleRows.length || titleRows.length > 16 || titleRows[0].y - titleRows.at(-1).y > maximum * 3.6) return null;
  const title = clean(titleRows.map(row => row.value).join(' '));
  if (title.length > 1000 || title.replace(/[^\p{N}\p{L}]/gu, '').length < 10 || notArticle.test(title)) return null;
  // A nearby byline is optional and never used by itself to prove identity.
  const baseline = titleRows.at(-1).y;
  const byline = rows.filter(row => row.y < baseline - 3 && baseline - row.y <= 42 && row.size < maximum * 0.85)
    .sort((a,b) => Math.abs(a.y-b.y) < 1 ? a.x-b.x : b.y-a.y)[0];
  const name = byline?.value.split(/[,;&]|\sand\s/iu,1)[0].trim() ?? '';
  const author = /^[\p{L}\p{M}.'’\-]+(?: [\p{L}\p{M}.'’\-]+){1,5}$/u.test(name) && name.length < 120 ? name : '';
  return { title, doi: [...identifiers][0], author };
}

async function read() {
  const task = getDocument({ data: workerData, isEvalSupported: false, useWorkerFetch: false,
    useSystemFonts: false, disableFontFace: true, useWasm: false, disableAutoFetch: true,
    stopAtErrors: true, verbosity: VerbosityLevel.ERRORS });
  try {
    const document = await task.promise;
    const page = await document.getPage(1);
    if (page.rotate !== 0) return null;
    return extract((await page.getTextContent()).items, page.view);
  } finally { await task.destroy(); }
}

if (parentPort && workerData instanceof Uint8Array) parentPort.postMessage(await read().catch(() => null));
