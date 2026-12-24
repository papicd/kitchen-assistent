import { RecipeListItem } from "./types";

export const MEAL_PLANNER_SLOTS = ["breakfast", "lunch", "dinner", "snack"] as const;

export type MealPlannerSlot = (typeof MEAL_PLANNER_SLOTS)[number];

export type MealPlannerDay = {
  date: string;
  meals: Record<MealPlannerSlot, string | null>;
  note: string;
};

export type MealPlannerWeek = {
  weekStart: string;
  days: MealPlannerDay[];
};

export type MealPlannerState = {
  weeks: Record<string, MealPlannerWeek>;
};

export type ShoppingListItem = {
  ingredient: string;
  count: number;
  recipeTitles: string[];
};

const WEEK_LENGTH = 7;

export function getMealPlannerStorageKey(userId: string) {
  return `meal-planner:${userId}:v1`;
}

export function createDateFromKey(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map((value) => Number.parseInt(value, 10));
  return new Date(year, month - 1, day);
}

export function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDays(date: Date, amount: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

export function startOfPlannerWeek(date: Date) {
  const start = new Date(date);
  start.setHours(12, 0, 0, 0);
  const day = start.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diff);
  return start;
}

export function createEmptyMealPlannerWeek(weekStart: string): MealPlannerWeek {
  const base = createDateFromKey(weekStart);

  return {
    weekStart,
    days: Array.from({ length: WEEK_LENGTH }, (_, index) => ({
      date: toDateKey(addDays(base, index)),
      meals: {
        breakfast: null,
        lunch: null,
        dinner: null,
        snack: null,
      },
      note: "",
    })),
  };
}

export function ensureMealPlannerWeek(raw: unknown, weekStart: string): MealPlannerWeek {
  const fallback = createEmptyMealPlannerWeek(weekStart);

  if (!raw || typeof raw !== "object") {
    return fallback;
  }

  const candidate = raw as Partial<MealPlannerWeek>;
  const byDate = new Map(
    Array.isArray(candidate.days)
      ? candidate.days
          .filter((day): day is MealPlannerDay => Boolean(day && typeof day === "object" && typeof day.date === "string"))
          .map((day) => [day.date, day])
      : [],
  );

  return {
    weekStart,
    days: fallback.days.map((day) => {
      const existing = byDate.get(day.date);
      return {
        date: day.date,
        meals: {
          breakfast: typeof existing?.meals?.breakfast === "string" ? existing.meals.breakfast : null,
          lunch: typeof existing?.meals?.lunch === "string" ? existing.meals.lunch : null,
          dinner: typeof existing?.meals?.dinner === "string" ? existing.meals.dinner : null,
          snack: typeof existing?.meals?.snack === "string" ? existing.meals.snack : null,
        },
        note: typeof existing?.note === "string" ? existing.note : "",
      };
    }),
  };
}

export function countPlannedMeals(week: MealPlannerWeek) {
  return week.days.reduce(
    (total, day) =>
      total + MEAL_PLANNER_SLOTS.reduce((slotTotal, slot) => slotTotal + (day.meals[slot] ? 1 : 0), 0),
    0,
  );
}

export function getPlannedRecipeIds(week: MealPlannerWeek) {
  return week.days.flatMap((day) =>
    MEAL_PLANNER_SLOTS.map((slot) => day.meals[slot]).filter((value): value is string => Boolean(value)),
  );
}

export function buildShoppingList(week: MealPlannerWeek, recipes: RecipeListItem[]): ShoppingListItem[] {
  const recipeById = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const summary = new Map<string, ShoppingListItem>();

  getPlannedRecipeIds(week).forEach((recipeId) => {
    const recipe = recipeById.get(recipeId);
    if (!recipe) {
      return;
    }

    recipe.ingredients.forEach((ingredient) => {
      const normalized = ingredient.trim().toLocaleLowerCase();
      if (!normalized) {
        return;
      }

      const existing = summary.get(normalized);
      if (existing) {
        existing.count += 1;
        if (!existing.recipeTitles.includes(recipe.title)) {
          existing.recipeTitles.push(recipe.title);
        }
        return;
      }

      summary.set(normalized, {
        ingredient: ingredient.trim(),
        count: 1,
        recipeTitles: [recipe.title],
      });
    });
  });

  return [...summary.values()].sort((left, right) => {
    if (right.count !== left.count) {
      return right.count - left.count;
    }

    return left.ingredient.localeCompare(right.ingredient, "sr");
  });
}
