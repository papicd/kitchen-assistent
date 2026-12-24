import mongoose from 'mongoose';

const cache = globalThis as typeof globalThis & {
  kitchenMongoPromise?: Promise<typeof mongoose>;
};

function mongoUri(): string {
  const explicit = process.env.MONGODB_URI?.trim();
  if (explicit) return explicit;
  if ((process.env.MONGO_ENV ?? 'local').trim().toLowerCase() === 'atlas') {
    const atlas = process.env.MONGODB_ATLAS_URI?.trim();
    if (!atlas) throw new Error('MONGO_ENV=atlas requires MONGODB_ATLAS_URI');
    return atlas;
  }
  return process.env.MONGODB_LOCAL_URI?.trim() ?? 'mongodb://127.0.0.1:27017/new-folder';
}

export async function connectDB(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return mongoose;
  if (!cache.kitchenMongoPromise) {
    cache.kitchenMongoPromise = mongoose.connect(mongoUri(), {
      autoIndex: false,
      autoCreate: false,
    });
  }
  const promise = cache.kitchenMongoPromise;
  try {
    return await promise;
  } finally {
    if (cache.kitchenMongoPromise === promise) cache.kitchenMongoPromise = undefined;
  }
}
