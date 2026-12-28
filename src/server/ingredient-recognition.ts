export type RecognizedUnit = {
  symbol: string;
  name: string;
};

export type IngredientRecognitionResult =
  | {
      recognized: true;
      originalText: string;
      ingredient: { name: string; variant: string | null };
      quantity: number | null;
      unit: RecognizedUnit | null;
    }
  | { recognized: false; originalText: string };

type IngredientEntry = { name: string; forms: string[] };

// Only explicitly listed forms are accepted; suffix stripping would invent ingredients.
const ingredients: IngredientEntry[] = [
  { name: 'Brašno', forms: ['brašno', 'brašna', 'brasno', 'brasna'] },
  { name: 'Mlijeko', forms: ['mlijeko', 'mlijeka', 'mleko', 'mleka'] },
  { name: 'Kvasac', forms: ['kvasac', 'kvasca'] },
  { name: 'Sveži kvasac', forms: ['sveži kvasac', 'svežeg kvasca'] },
  { name: 'Suvi kvasac', forms: ['suvi kvasac', 'suvog kvasca'] },
  { name: 'Šećer', forms: ['šećer', 'šećera'] },
  { name: 'So', forms: ['so', 'soli'] },
  { name: 'Jaje', forms: ['jaje', 'jaja'] },
  { name: 'Puter', forms: ['puter', 'putera'] },
  { name: 'Voda', forms: ['voda', 'vode', 'mlaka voda', 'mlake vode'] },
  { name: 'Maslinovo ulje', forms: ['maslinovo ulje', 'maslinovog ulja'] },
  { name: 'Ulje', forms: ['ulje', 'ulja'] },
  { name: 'Prašak za pecivo', forms: ['prašak za pecivo', 'praška za pecivo'] },
  { name: 'Slatka pavlaka', forms: ['slatka pavlaka', 'slatke pavlake'] },
  { name: 'Kondenzovano mlijeko', forms: ['kondenzovano mlijeko', 'kondenzovanog mlijeka', 'kondenzovano mleko', 'kondenzovanog mleka'] },
  { name: 'Tuna', forms: ['tuna', 'tune'] },
  { name: 'Ajvar', forms: ['ajvar', 'ajvara'] },
  { name: 'Kukuruz šećerac', forms: ['kukuruz šećerac', 'kukuruza šećerca'] },
  { name: 'Kiseli krastavac', forms: ['kiseli krastavac', 'kisela krastavca', 'kiselih krastavaca'] },
  { name: 'Biljni sir', forms: ['biljni sir', 'biljnog sira'] },
  { name: 'Majoneza', forms: ['majoneza', 'majoneze', 'majoneza za premazivanje'] },
  { name: 'Margarin', forms: ['margarin', 'margarina'] },
  { name: 'Karamel premaz', forms: ['karamel premaz', 'karamel premaza'] },
];

const units: { unit: RecognizedUnit; forms: string[] }[] = [
  { unit: { symbol: 'g', name: 'gram' }, forms: ['g', 'gr', 'gram', 'grama', 'grami'] },
  { unit: { symbol: 'kg', name: 'kilogram' }, forms: ['kg', 'kilogram', 'kilograma'] },
  { unit: { symbol: 'ml', name: 'mililitar' }, forms: ['ml', 'mililitar', 'mililitara'] },
  { unit: { symbol: 'l', name: 'litar' }, forms: ['l', 'litar', 'litra', 'litara'] },
  { unit: { symbol: 'kašičica', name: 'kašičica' }, forms: ['kašičica', 'kašičice', 'kašičicu'] },
  { unit: { symbol: 'kašika', name: 'kašika' }, forms: ['kašika', 'kašike', 'kašiku'] },
  { unit: { symbol: 'kesica', name: 'kesica' }, forms: ['kesica', 'kesice', 'kesicu'] },
  { unit: { symbol: 'konzerva', name: 'konzerva' }, forms: ['konzerva', 'konzerve', 'konzervu'] },
  { unit: { symbol: 'komad', name: 'komad' }, forms: ['kom', 'komad', 'komada', 'komadi'] },
];

function normalize(value: string): string {
  return value.trim().normalize('NFC').toLocaleLowerCase('sr').replace(/\s+/g, ' ');
}

export function knownIngredientOtherNames(name: string): string[] {
  const entry = ingredients.find((item) => normalize(item.name) === normalize(name));
  if (!entry) return [];
  const preparationPhrases = new Set(['mlaka voda', 'mlake vode', 'majoneza za premazivanje']);
  return entry.forms.filter((form) =>
    normalize(form) !== normalize(entry.name) && !preparationPhrases.has(normalize(form)));
}

const ingredientByForm = new Map(
  ingredients.flatMap((entry) => entry.forms.map((form) => [normalize(form), entry] as const)),
);
const unitByForm = new Map(
  units.flatMap(({ unit, forms }) => forms.map((form) => [normalize(form), unit] as const)),
);
const unitPattern = [...unitByForm.keys()].sort((a, b) => b.length - a.length).join('|');
const quantityPattern = '(?:\\d+(?:[.,]\\d+)?|pola)';
const prefixPattern = new RegExp(`^(${quantityPattern})\\s*(${unitPattern})?(?:\\s+|$)(.*)$`);
const amountPattern = new RegExp(`^(${quantityPattern})(?:\\s*(${unitPattern}))?$`);

/**
 * Recognizes only complete, explicitly known Serbian ingredient phrases.
 * The original text is never modified, including annotations and whitespace.
 */
export function recognizeIngredient(originalText: string): IngredientRecognitionResult {
  const unrecognized: IngredientRecognitionResult = { recognized: false, originalText };
  let text = normalize(originalText);
  if (!text) return unrecognized;

  const notes: string[] = [];
  text = text.replace(/\(([^()]*)\)/g, (_, note: string) => {
    notes.push(normalize(note));
    return ' ';
  }).replace(/\s+/g, ' ').trim();
  if (/[()]/.test(text)) return unrecognized;

  let ingredientText = '';
  let amountText: string | undefined;
  let unitText: string | undefined;
  const colonParts = text.split(':');
  if (colonParts.length > 2) return unrecognized;
  if (colonParts.length === 2) {
    ingredientText = colonParts[0].trim();
    const amount = colonParts[1].trim().match(amountPattern);
    if (!amount) return unrecognized;
    [, amountText, unitText] = amount;
  } else {
    // A weighed can specifies net weight; retain the complete can wording in originalText.
    const weighedCan = text.match(/^konzerva\s+(tune)\s+(\d+(?:[.,]\d+)?)\s*(g|gr|grama)$/);
    if (weighedCan) {
      [, ingredientText, amountText, unitText] = weighedCan;
    } else {
      const prefix = text.match(prefixPattern);
      if (prefix) {
        [, amountText, unitText, ingredientText] = prefix;
      } else {
        ingredientText = text;
      }
    }
  }

  const entry = ingredientByForm.get(ingredientText.trim());
  if (!entry) return unrecognized;
  const unit = unitText ? unitByForm.get(unitText) : null;
  if (unitText && !unit) return unrecognized;
  const quantity = amountText === undefined ? null : amountText === 'pola' ? 0.5 : Number(amountText.replace(',', '.'));
  if (quantity !== null && (!Number.isFinite(quantity) || quantity <= 0)) return unrecognized;
  // Yeast without a unit is ambiguous and can be a decimal split across entries.
  if (quantity !== null && !unit && ['Kvasac', 'Sveži kvasac', 'Suvi kvasac'].includes(entry.name)) return unrecognized;

  for (const note of notes) {
    if (
      !(entry.name === 'Brašno' && note === 'tip 00 ili t-400 oštro/glatko u razmeri 50:50') &&
      !(entry.name === 'Voda' && note === 'hladna') &&
      !(entry.name === 'Voda' && note === '70% hidratacije za maksimalnu vazdušastost') &&
      !(entry.name === 'So' && ['oko 5 g', 'oko 1 ravna kašičica'].includes(note))
    ) {
      return unrecognized;
    }
  }

  return {
    recognized: true,
    originalText,
    ingredient: { name: entry.name, variant: null },
    quantity,
    unit: unit ?? null,
  };
}
