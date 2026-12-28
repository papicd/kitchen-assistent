/** @jest-environment node */

import { knownIngredientOtherNames, recognizeIngredient } from './ingredient-recognition';

describe('Serbian ingredient recognition', () => {
  it('provides verified grammatical forms and dialects without preparation phrases', () => {
    expect(knownIngredientOtherNames('Mlijeko')).toEqual(['mlijeka', 'mleko', 'mleka']);
    expect(knownIngredientOtherNames('Ulje')).toContain('ulja');
    expect(knownIngredientOtherNames('Voda')).not.toContain('mlaka voda');
    expect(knownIngredientOtherNames('Nepoznato')).toEqual([]);
  });

  it.each([
    ['Brašno: 250 g', 'Brašno', 250, 'g'],
    ['Mlijeko: 110 ml', 'Mlijeko', 110, 'ml'],
    ['Kvasac: 4 g', 'Kvasac', 4, 'g'],
    ['Šećer: 1 kašičica', 'Šećer', 1, 'kašičica'],
    ['So: 1 kašičica (oko 5 g)', 'So', 1, 'kašičica'],
    ['Jaje: 2', 'Jaje', 2, null],
    ['Puter: 30 g', 'Puter', 30, 'g'],
    ['Brašno (Tip 00 ili T-400 oštro/glatko u razmeri 50:50): 300 g', 'Brašno', 300, 'g'],
    ['Voda (hladna): 210 ml (70% hidratacije za maksimalnu vazdušastost)', 'Voda', 210, 'ml'],
    ['So: 8 g (oko 1 ravna kašičica)', 'So', 8, 'g'],
    ['6 jaja', 'Jaje', 6, null],
    ['2 komada jaja', 'Jaje', 2, 'komad'],
    ['200g brašna', 'Brašno', 200, 'g'],
    ['Pola kesice praška za pecivo', 'Prašak za pecivo', 0.5, 'kesica'],
    ['100g šećera', 'Šećer', 100, 'g'],
    ['0,5 l slatke pavlake', 'Slatka pavlaka', 0.5, 'l'],
    ['1 konzerva kondenzovanog mlijeka', 'Kondenzovano mlijeko', 1, 'konzerva'],
    ['0,5 l mlijeka', 'Mlijeko', 0.5, 'l'],
    ['Konzerva tune 150 g', 'Tuna', 150, 'g'],
    ['200 g ajvara', 'Ajvar', 200, 'g'],
    ['100 g kukuruza šećerca', 'Kukuruz šećerac', 100, 'g'],
    ['2 kisela krastavca', 'Kiseli krastavac', 2, null],
    ['500 grama brasna', 'Brašno', 500, 'g'],
    ['1 kesica kvasca', 'Kvasac', 1, 'kesica'],
    ['80 ml ulja', 'Ulje', 80, 'ml'],
    ['250 ml mlake vode', 'Voda', 250, 'ml'],
    ['So', 'So', null, null],
    ['200 grama biljnog sira', 'Biljni sir', 200, 'g'],
    ['Majoneza za premazivanje', 'Majoneza', null, null],
    ['Margarin', 'Margarin', null, null],
    ['Karamel premaz', 'Karamel premaz', null, null],
  ])('recognizes %s', (originalText, name, quantity, symbol) => {
    const result = recognizeIngredient(originalText);
    expect(result).toMatchObject({ recognized: true, originalText, ingredient: { name }, quantity, unit: symbol ? { symbol } : null });
  });

  it('returns canonical units and preserves whitespace without cataloging preparation notes', () => {
    expect(recognizeIngredient('  500 grama brasna  ')).toEqual({
      recognized: true,
      originalText: '  500 grama brasna  ',
      ingredient: { name: 'Brašno', variant: null },
      quantity: 500,
      unit: { symbol: 'g', name: 'gram' },
    });
    expect(recognizeIngredient('Brašno (Tip 00 ili T-400 oštro/glatko u razmeri 50:50): 300 g'))
      .toMatchObject({ ingredient: { name: 'Brašno', variant: null } });
    expect(recognizeIngredient('250 ml mlake vode')).toMatchObject({ ingredient: { name: 'Voda', variant: null } });
    expect(recognizeIngredient('Voda (hladna): 210 ml (70% hidratacije za maksimalnu vazdušastost)'))
      .toMatchObject({ ingredient: { name: 'Voda', variant: null } });
  });

  it.each([
    'Sveži kvasac: 1',
    '5 g (ili jedva 0',
    '5 g suvog kvasca)',
    'Maslinovo ulje: 1 kašičica (opciono',
    'za malo mekoće)',
    '',
    '200 g nepoznatog brašna',
    '200 g brašna i 100 g šećera',
    '200 g brašno (integralno)',
    'Brašno (s bademima): 200 g',
    'Jaje: 2 komada nečega',
    'Jaje: 0',
    'Jaje: -2',
    'Brašno: 1,',
    'Brašno: 3 g: nešto',
    'Voda (hladna (veoma)): 1 l',
    'šo',
    '200 g šećerca',
  ])('does not guess %s', (originalText) => {
    expect(recognizeIngredient(originalText)).toEqual({ recognized: false, originalText });
  });
});
