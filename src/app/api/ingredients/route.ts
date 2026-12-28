import { connectDB } from '../../../server/db';
import { handleRequest, HttpError } from '../../../server/http';
import { Ingredient } from '../../../server/models';
import { searchIngredients } from '../../../server/ingredient-search';

export const runtime = 'nodejs';

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 20;
const MAX_QUERY_LENGTH = 100;

export async function GET(request: Request) {
  return handleRequest(async () => {
    const params = new URL(request.url).searchParams;
    const query = (params.get('q') ?? '').trim().normalize('NFC');
    const limitParam = params.get('limit');
    if (query.length > MAX_QUERY_LENGTH || /[\u0000-\u001f\u007f]/.test(query)) {
      throw new HttpError(400, 'Neispravan upit');
    }
    if (limitParam !== null && !/^\d{1,6}$/.test(limitParam)) {
      throw new HttpError(400, 'Neispravan limit');
    }
    const limit = limitParam === null
      ? DEFAULT_LIMIT
      : Math.max(1, Math.min(MAX_LIMIT, Number(limitParam)));
    if (Array.from(query).length < 2) return Response.json([]);

    await connectDB();
    const ingredients = Ingredient.find({})
      .select('name variant normalizedName otherNames').lean().cursor({ batchSize: 200 });
    return Response.json(await searchIngredients(ingredients, query, limit));
  });
}
