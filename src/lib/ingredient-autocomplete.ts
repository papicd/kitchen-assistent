const NUMBER = String.raw`(?:\d+(?:[.,]\d+)?(?:\s+\d+\/\d+|\/\d+)?|[¼½¾⅓⅔⅛⅜⅝⅞]|pola(?=\s|$))`;
const UNIT = String.raw`(?:kg|g|gr|mg|l|ml|dl|cl|oz|lb|lbs|cup|cups|tbsp|tsp|tablespoons?|teaspoons?|kilogram(?:a|i)?|gram(?:a|i)?|mililitar|mililitara|litar|litra|litara|kašik(?:a|e|u)|kašičic(?:a|e|u)|kasic(?:a|e|u)|kasicic(?:a|e|u)|kesic(?:a|e|u)|konzerv(?:a|e|u)|solj(?:a|e)|šolj(?:a|e)|kom(?:ad|ada)?|komad(?:a|i)?|prstohvat)`;
const quantity = new RegExp(String.raw`^${NUMBER}(?:\s*${UNIT}\.?)?$`, "iu");
const quantityStart = new RegExp(String.raw`^${NUMBER}`, "iu");
const unitStart = new RegExp(String.raw`^${UNIT}\.?(?=\s)`, "iu");
const namePattern = /^[\p{L}\p{M}]+(?:[ '-][\p{L}\p{M}]+)*$/u;

export type IngredientFragment = { query: string; start: number; end: number };

/**
 * Finds the ingredient name in a line of a recipe. Suggestions replace that text, so by default it is only
 * returned when it can be separated without guessing. With `guess`, it can also be several words after a number
 * without a known unit ("2 crvena luka") or contain other characters ("1 l mleko 2,8%").
 */
export function ingredientFragment(value: string, { guess = false } = {}): IngredientFragment | null {
  let start = 0;
  let end = value.length;
  const colon = value.indexOf(":");
  if (colon !== -1) {
    if (value.indexOf(":", colon + 1) !== -1) return null;
    const before = value.slice(0, colon).trim();
    const after = value.slice(colon + 1).trim();
    if (quantity.test(before)) start = colon + 1;
    else if (quantity.test(after)) end = colon;
    else return null;
  } else {
    const leading = value.match(/^\s*/)?.[0].length ?? 0;
    const number = value.slice(leading).match(quantityStart)?.[0];
    if (number) {
      let offset = leading + number.length;
      const spaces = value.slice(offset).match(/^\s*/)?.[0].length ?? 0;
      offset += spaces;
      const unit = value.slice(offset).match(unitStart)?.[0];
      if (unit) {
        offset += unit.length;
      } else if (!spaces || (!guess && /\s/.test(value.slice(offset).trim()))) {
        return null;
      }
      start = offset;
    }
  }
  while (start < end && /\s/u.test(value[start])) start++;
  while (end > start && /\s/u.test(value[end - 1])) end--;
  const query = value.slice(start, end);
  if ((!guess && !namePattern.test(query)) || (query.match(/\p{L}/gu)?.length ?? 0) < 3) return null;
  return { query, start, end };
}
