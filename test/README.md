# Frontend Unit Tests

This app now uses Jest + React Testing Library for unit tests.

## What is covered

- Core hooks/providers: `src/lib/auth.tsx`, `src/lib/useTranslation.ts`
- API utility behavior and caching: `src/lib/api.ts`
- Reusable UI components:
  - `src/components/Avatar.tsx`
  - `src/components/RecipeTypeBadges.tsx`
  - `src/components/StarRating.tsx`
  - `src/components/Toast.tsx`
  - `src/components/RecipeTypeMultiSelect.tsx`

## Run tests

```powershell
npm run test
npm run test:watch
npm run test:coverage
```

## Notes

- SCSS modules are mapped via `identity-obj-proxy`.
- Global test setup lives in `jest.setup.ts`.
- Jest config is in `jest.config.js`.

