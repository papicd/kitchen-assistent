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
