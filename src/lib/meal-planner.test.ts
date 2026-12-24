import {
  buildShoppingList,
  countPlannedMeals,
  createEmptyMealPlannerWeek,
  ensureMealPlannerWeek,
  startOfPlannerWeek,
  toDateKey,
} from "./meal-planner";
import { RecipeListItem } from "./types";

function createRecipe(overrides: Partial<RecipeListItem>): RecipeListItem {
  return {
    id: "recipe-1",
    title: "Test recipe",
    shortDescription: "Short description",
    ingredients: ["Eggs", "Milk"],
    preparationTime: "20 min",
    servings: "2",
    averageRating: 4.5,
    ratingsCount: 8,
    types: [],
    postedByRecommendedUser: false,
    author: {
      id: "user-1",
      firstName: "Test",
      lastName: "User",
      username: "tester",
      email: "test@example.com",
      isAdmin: false,
      isRecommended: false,
      avatarUrl: null,
    },
    ...overrides,
  };
}

describe("meal planner utilities", () => {
  it("calculates Monday as the start of the planner week", () => {
    expect(toDateKey(startOfPlannerWeek(new Date(2026, 8, 2)))).toBe("2026-08-31");
    expect(toDateKey(startOfPlannerWeek(new Date(2026, 8, 6)))).toBe("2026-08-31");
  });

  it("creates an empty week with seven days and empty slots", () => {
    const week = createEmptyMealPlannerWeek("2026-08-31");

    expect(week.days).toHaveLength(7);
    expect(week.days[0]).toMatchObject({
      date: "2026-08-31",
      meals: {
        breakfast: null,
        lunch: null,
        dinner: null,
        snack: null,
      },
      note: "",
    });
    expect(week.days[6].date).toBe("2026-09-06");
  });

  it("normalizes malformed stored weeks against the requested range", () => {
    const week = ensureMealPlannerWeek(
      {
        weekStart: "2020-01-01",
        days: [
          {
            date: "2026-09-01",
            meals: { breakfast: "recipe-a", lunch: 12, dinner: null, snack: "recipe-b" },
            note: "Prep veggies",
          },
        ],
      },
      "2026-08-31",
    );

    expect(week.weekStart).toBe("2026-08-31");
    expect(week.days[1]).toMatchObject({
      date: "2026-09-01",
      meals: {
        breakfast: "recipe-a",
        lunch: null,
        dinner: null,
        snack: "recipe-b",
      },
      note: "Prep veggies",
    });
    expect(week.days[0].note).toBe("");
  });

  it("counts planned meals and aggregates ingredients across repeated recipes", () => {
    const week = createEmptyMealPlannerWeek("2026-08-31");
    week.days[0].meals.breakfast = "recipe-1";
    week.days[0].meals.lunch = "recipe-2";
    week.days[1].meals.dinner = "recipe-1";

    const recipes = [
      createRecipe({ id: "recipe-1", title: "Omelette", ingredients: ["Eggs", "Milk", "Butter"] }),
      createRecipe({ id: "recipe-2", title: "Pasta", ingredients: ["Pasta", "Butter", "Tomato"] }),
    ];

    expect(countPlannedMeals(week)).toBe(3);

    const shoppingList = buildShoppingList(week, recipes);
    expect(shoppingList[0]).toMatchObject({
      ingredient: "Butter",
      count: 3,
      recipeTitles: ["Omelette", "Pasta"],
    });
    expect(shoppingList.find((item) => item.ingredient === "Eggs")?.count).toBe(2);
  });
});
