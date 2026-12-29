/** @jest-environment node */

import { findIngredientByName } from './ingredient-names';
import { Ingredient } from './models';

jest.mock('./models', () => ({ Ingredient: { findOne: jest.fn() } }));

const patterns = () => {
  const [filter] = jest.mocked(Ingredient.findOne).mock.lastCall as unknown as [{ $or: Record<string, { $in: RegExp[] }>[] }];
  expect(filter.$or.map((clause) => Object.keys(clause))).toEqual([['normalizedName'], ['otherNames']]);
  expect(filter.$or[0].normalizedName.$in).toEqual(filter.$or[1].otherNames.$in);
  return filter.$or[0].normalizedName.$in;
};

beforeEach(() => {
  jest.mocked(Ingredient.findOne).mockReturnValue({ lean: async () => ({ _id: 'found' }) } as never);
});

it('matches whole names regardless of case, Serbian accents and repeated spaces', async () => {
  await expect(findIngredientByName(['žuti  sir'])).resolves.toEqual({ _id: 'found' });
  const [pattern] = patterns();
  for (const name of ['žuti sir', 'Zuti sir', 'ŽUTI   SIR']) expect(name).toMatch(pattern);
  for (const name of ['mladi žuti sir', 'žuti sirup', 'žutisir']) expect(name).not.toMatch(pattern);
});

it('treats special characters literally and leaves out oversized text', async () => {
  await findIngredientByName(['mleko 2.8% (sveže)', 'a'.repeat(257)]);
  expect(patterns()).toHaveLength(1);
  expect('Mleko 2.8% (sveze)').toMatch(patterns()[0]);
  expect('Mleko 298% (sveze)').not.toMatch(patterns()[0]);
});
