import { normalizeSearchText } from './search-normalization';

type IngredientSearchRow = {
  _id: unknown;
  name: string;
  variant?: string | null;
  normalizedName?: string;
  otherNames?: string[] | null;
};

type RankedIngredient = { row: IngredientSearchRow; score: number };

function distanceWithin(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = Array<number>(b.length + 1).fill(max + 1);
    current[0] = i;
    for (let j = Math.max(1, i - max); j <= Math.min(b.length, i + max); j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

function compare(a: RankedIngredient, b: RankedIngredient) {
  if (a.score !== b.score) return a.score - b.score;
  const left = a.row.normalizedName ?? '';
  const right = b.row.normalizedName ?? '';
  if (left !== right) return left < right ? -1 : 1;
  const leftId = String(a.row._id);
  const rightId = String(b.row._id);
  return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
}

export async function searchIngredients(
  rows: AsyncIterable<IngredientSearchRow>,
  query: string,
  limit: number,
) {
  const normalizedQuery = normalizeSearchText(query);
  // This heuristic only broadens suggestions; aliases remain the source of explicit alternate names.
  const fuzzyQuery = normalizedQuery.replace(/ije/g, 'e');
  const queryLength = Array.from(query).length;
  const fuzzyEnabled = queryLength >= 4 && normalizedQuery.length <= 64
    && fuzzyQuery.length >= 4 && /^\p{L}+$/u.test(normalizedQuery);
  const maxDistance = queryLength >= 6 && fuzzyQuery.length >= 6 ? 2 : 1;
  const best: RankedIngredient[] = [];

  for await (const row of rows) {
    const fields = [row.name, row.variant, row.normalizedName, ...(Array.isArray(row.otherNames) ? row.otherNames : [])];
    let score = Infinity;
    for (const field of fields) {
      if (typeof field !== 'string') continue;
      const text = normalizeSearchText(field);
      if (text === normalizedQuery) score = Math.min(score, 0);
      else if (text.startsWith(normalizedQuery)) score = Math.min(score, 1);
      else if (text.includes(normalizedQuery)) score = Math.min(score, 2);
      if (!fuzzyEnabled || score < 3 || text.length > 128) continue;

      const words = text.replace(/ije/g, 'e').split(/[^\p{L}]+/u);
      for (const word of words) {
        if (!word) continue;
        const lengths = queryLength >= 5 && fuzzyQuery.length >= 5
          ? Array.from({ length: 2 * maxDistance + 1 }, (_, i) => fuzzyQuery.length - maxDistance + i).concat(word.length)
          : [word.length];
        for (const length of lengths) {
          if (length <= 0 || length > word.length) continue;
          const distance = distanceWithin(fuzzyQuery, word.slice(0, length), maxDistance);
          if (distance <= maxDistance) score = Math.min(score, 3 + distance);
        }
      }
    }
    if (!Number.isFinite(score)) continue;
    best.push({ row, score });
    best.sort(compare);
    if (best.length > limit) best.pop();
  }
  return best.map(({ row }) => ({
    id: String(row._id),
    name: [row.name, row.variant].filter(Boolean).join(' '),
  }));
}
