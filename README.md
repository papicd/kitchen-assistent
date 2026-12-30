# Kitchen Assistent

A responsive Next.js application with built-in API route handlers and the
MongoDB models used by the original kitchen application. No NestJS service or
mobile application is required.

## Getting started

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and set `MONGODB_URI` to the same
   database URI **and database name** used by the original application. The
   example uses its default local database.
3. Set `JWT_SECRET` to the existing application's secret to keep its tokens
   compatible. Use a strong secret in production.
4. Run `npm run dev` and open `http://localhost:3000`.

The application reads and writes the configured database directly. It does not
copy data, seed accounts, run backfills, or create database indexes at startup.
Back up the database before using the replacement for writes. Existing indexes
should be retained.

The ingredient catalog uses `ingredients` (`name`, `normalizedName`,
`otherNames`, optional `variant` and `typeId`), `ingredienttypes` (`name`, `normalizedName`) and
`measurementunits` (`name`, `normalizedName`, `symbol`).
These collections are separate from recipe ingredient text and quantities.
The normalized ingredient name identifies the complete ingredient including
its variant, while existing unclassified ingredients may omit `typeId`.
Normalized names use trimmed, NFC-normalized Serbian lowercase text. Recipe
ingredients remain free text. A conservative Serbian dictionary recognizes
known forms and units when recipes are saved; uncertain entries are queued
for admin review and notifications rather than automatically cataloged.
Recognition is limited to known forms and does not automatically classify
ingredient types. If ingredient processing fails, the saved recipe is retained
and the author is warned.

Admins manage ingredient types on the "Tipovi sastojaka" tab of the admin
panel (`/admin/users`), where each catalog ingredient can also be given a type.
Deleting a type keeps its ingredients and leaves them without a type.

Logged-in users can browse the catalog on the "Sastojci" page
(`/ingredients`). Admins can also add, edit and delete ingredients there, with
any number of alternate names. Deleting an ingredient does not change recipes.
Ingredients from the built-in dictionary are added again when a saved recipe
uses them.

`otherNames` stores verified alternate spellings and grammatical forms, such
as `mleko` and `mlijeka` for `Mlijeko`. Ingredient suggestions search those
names as well as the main name, tolerate Serbian diacritics and limited
misspellings, and display the canonical name. Similar spelling does not prove
two ingredients are the same: approximate matches are suggestions only.
Ingredients in saved recipes are recognized by the same names, so each name,
main or alternate, can belong to only one ingredient.

The app does not create database indexes at startup. Provision unique
`normalizedName` indexes on `ingredients`, `ingredienttypes`, and
`measurementunits`; a unique `{ recipeId: 1, normalizedRawText: 1 }` index on
`ingredientreviews`; and a unique `{ userId: 1, ingredientReviewId: 1 }` index
on `notifications` with partial filter
`{ ingredientReviewId: { $type: "objectId" } }`.

The user-recipes page reads current recipes from `recipes`, excluding recipes
by `admin`. The one-time `recepti_korisnika` copy of existing user recipes is a
snapshot and is not synchronized with later changes.

Users can edit and delete their own recipe comments, and admins can delete any
comment. Super admins can also delete comments from the "Svi komentari" tab of
the admin panel. The recipe author's notification follows these changes, and
deleting another user's comment is recorded in the audit log.

Authentication, recipes, users, chat, notifications, and contact endpoints are
served under `/api` by Next.js. The browser uses same-origin API requests.

## Email

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASS` to send password
reset and contact messages. Optionally set `SMTP_SECURE`, `CONTACT_FROM_EMAIL`
and `CONTACT_TO_EMAIL`. Set `PASSWORD_RESET_URL` to the public reset-password
page in production. In development, password reset can expose a reset link when
`ENABLE_DEV_PASSWORD_RESET_LINK` is enabled. Never enable that behavior in
production or commit `.env.local`.

## Commands

- `npm run dev` starts the development server.
- `npm run build` builds the application.
- `npm start` starts the production server after building.
- `npm test` runs the existing Jest tests.

## One-off TheMealDB import

`scripts\import-themealdb.cjs` uses the free public TheMealDB first-letter
search endpoint (`a`–`z`) and public lookup by ID for existing recipes absent
from those results. This is **not** a guarantee of the provider's full
database: full listing is a premium feature and results can change. It obtains
public recipe data, asks OpenAI to translate it into Serbian (preferably Latin),
and imports it into the configured MongoDB database. Translation quality and
language cannot be guaranteed by structural validation; review the results.
OpenAI usage can incur charges. Never commit credentials.

1. Back up the target database and verify the URI and database name. The script
   uses the same resolution as the app: `MONGODB_URI`, otherwise
   `MONGODB_ATLAS_URI` when `MONGO_ENV=atlas`, otherwise `MONGODB_LOCAL_URI`
   (default `mongodb://127.0.0.1:27017/new-folder`). It loads Next.js `.env*`
   files from the current directory; shell environment variables take priority.
   Run from the project root on Node 20 or later.
2. Set `OPENAI_API_KEY` and `OPENAI_MODEL` to credentials and a chat
   completions model supporting JSON object output. Exactly one existing user
   with username `admin` and existing recipe types are required.
   No account is created or changed.
3. Set `THEMEALDB_TYPE_MAP` to a JSON object mapping controlled classification
   labels to **exact existing Serbian recipe type names**. This complete
   example uses the reported existing types (verify spelling and case first):

   ```json
   {"dorucak":"dorucak","glavno_jelo":"glavno jelo","predjelo":"predjelo","pasta":"pasta","pizze":"pizze","slatka_jela":"slatka jela","vegetarijanska_hrana":"vegetarijanska hrana","veganska_hrana":"veganska hrana","dodaci_jelima":"dodaci jelima","prilozi":"prilozi","posna_hrana":"Posna hrana","riba_i_morski_plodovi":"riba i morski plodovi","supe_i_corbe":"supe i čorbe","salate":"salate"}
   ```

   Set the JSON as a single environment variable, for example in PowerShell:
   `$env:THEMEALDB_TYPE_MAP = '<JSON above>'` (replace the placeholder with
   the complete JSON). Invalid mappings abort; unmapped classifications fail
   the individual recipe and are reported for a later retry. Recipes without
   a clear classification are reported rather than saved with an empty type
   or forced into an unrelated type. Diet and seafood labels require
   particular care, and model output should be reviewed. Database-derived
   type names are never sent to OpenAI; some fixed labels happen to match
   the names of existing types.
4. First run `node scripts\import-themealdb.cjs --dry-run`. This reads MongoDB,
   calls TheMealDB and OpenAI and incurs API usage, but makes no DB changes,
   creates no indexes, and cannot verify index creation or write permissions.
   Review its summary. Then run `node scripts\import-themealdb.cjs` to write.

The script sends only public recipe title, instructions, category, area,
ingredients and measurements to OpenAI; it does not send existing database
recipes or other private database contents. It validates response structure
and resolves classification labels locally against the database before writing.
It preserves public image/source/video links and leaves unknown timing and
servings empty.

Writes require permission to create unique indexes on recipe source
provider/external ID and ingredient normalized name. Index creation can be
expensive or fail on a populated production database, especially if duplicate
values or incompatible indexes already exist; resolve these manually before
proceeding. The script does not delete or merge anything. It relies on those
database-enforced indexes for concurrent runs and inserts; recipes are inserted
only once, and ingredient creation is an idempotent upsert. A crash can leave
unreferenced ingredient records, but rerunning safely reuses them. Application
startup deliberately does not create these indexes. Ingredient documents use
`name`, `normalizedName` and timestamps; `normalizedName` is computed as
`name.trim().normalize('NFC').toLocaleLowerCase('sr')`.

Existing TheMealDB recipe documents are never modified. The script translates
the public corresponding MealDB entries to add their ingredients to the
catalog; it does not attach ingredient IDs to existing recipes. New recipes
receive ingredient IDs alongside their free-form strings. Entries unavailable
through both free search and public ID lookup cannot be cataloged this way;
the summary counts these and exits nonzero. Public ingredients may have
changed since an older recipe was imported. There is no safe automatic
reconciliation of private free-form ingredients, pre-existing partial/stale
IDs, or records lacking usable external IDs; review and repair these manually.
Different Serbian spellings or inflections may produce separate ingredient
records.

Each failed recipe is reported, processing continues, and any failures or
unavailable existing recipes cause a nonzero exit status. Fix the
cause and rerun: existing recipes remain unchanged and their public ingredients
are translated again and upserted, while incomplete recipes are retried.
Network failures use bounded retries. The operation is not transactional:
back up first, inspect the output, and do not assume a failed run rolled back.
