import { ingredientFragment } from "./ingredient-autocomplete";

it.each([
  ["200 g bra", "bra", "200 g brašno"],
  ["  1,5 kg  bra  ", "bra", "  1,5 kg  brašno  "],
  ["1/2 cup bra", "bra", "1/2 cup brašno"],
  ["pola kesice bra", "bra", "pola kesice brašno"],
  ["bra: 200 g", "bra", "brašno: 200 g"],
  ["200 g: bra", "bra", "200 g: brašno"],
  ["crni luk", "crni luk", "brašno"],
])("finds and replaces only the ingredient in %s", (text, query, expected) => {
  const fragment = ingredientFragment(text);
  expect(fragment?.query).toBe(query);
  expect(text.slice(0, fragment!.start) + "brašno" + text.slice(fragment!.end)).toBe(expected);
});

it.each(["200 g br", "200 mystery bra", "200 mystery crni luk", "bra: po ukusu", "bra, seckano", "100 g: bra: x"])(
  "does not suggest for unsupported or incomplete input %s", (text) => {
    expect(ingredientFragment(text)).toBeNull();
  },
);

it.each([
  ["2 crvena luka", "crvena luka", "2 brašno"],
  ["1 l mleko 2,8%", "mleko 2,8%", "1 l brašno"],
  ["mleko 2,8%: 1 l", "mleko 2,8%", "brašno: 1 l"],
  [" 500 g brašno  tip 500 ", "brašno  tip 500", " 500 g brašno "],
  ["200 g bra", "bra", "200 g brašno"],
])("separates the likely ingredient in %s only when guessing", (text, query, expected) => {
  const fragment = ingredientFragment(text, { guess: true });
  expect(fragment?.query).toBe(query);
  expect(text.slice(0, fragment!.start) + "brašno" + text.slice(fragment!.end)).toBe(expected);
});

it.each(["200 g br", "7up", "bra: po ukusu", "100 g: bra: x"])("finds no ingredient in %s even when guessing", (text) => {
  expect(ingredientFragment(text, { guess: true })).toBeNull();
});
