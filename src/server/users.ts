import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { AuditLog, Notification, Recipe, User } from './models';
import { getJwtSecret, HttpError } from './http';
import { buildAccentInsensitivePattern } from './search-normalization';
import { isReservedEmail, isSuperAdmin } from './super-admin';

type Auth = { id: string; isAdmin: boolean; isSuperAdmin?: boolean };
type Body = Record<string, unknown>;
type PublicUser = { _id: unknown; firstName: string; lastName: string; username: string; email: string; isAdmin?: boolean; isSuperAdmin?: boolean; isRecommended?: boolean; avatarUrl?: string | null };
type Collection = { _id: unknown; name: string; recipeIds: Types.ObjectId[] };

function oid(id: string) {
  if (!/^[a-f\d]{24}$/i.test(id)) throw new HttpError(400, 'Neispravan ID');
  return new Types.ObjectId(id);
}
function publicUser(user: PublicUser) {
  return { id: String(user._id), firstName: user.firstName, lastName: user.lastName, username: user.username, email: user.email, isAdmin: user.isAdmin === true || isSuperAdmin(user), isSuperAdmin: isSuperAdmin(user), isRecommended: user.isRecommended ?? false, avatarUrl: user.avatarUrl ?? null };
}
function collectionOutput(c: Collection) {
  return { id: String(c._id), name: c.name, recipeIds: (c.recipeIds ?? []).map(String) };
}
function pageParam(query: URLSearchParams, name: string, fallback: number, max = Number.MAX_SAFE_INTEGER) {
  const value = query.get(name);
  if (value === null || value === '') return fallback;
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) throw new HttpError(400, 'Neispravna stranica ili limit');
  return Math.min(Number(value), max);
}
function collectionName(value: unknown) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) throw new HttpError(400, 'Naziv kolekcije je obavezan');
  if (name.length > 80) throw new HttpError(400, 'Naziv kolekcije moze imati najvise 80 karaktera');
  return name;
}
function uniqueName(collections: Collection[], name: string, except?: string) {
  if (collections.some(c => String(c._id) !== except && c.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) {
    throw new HttpError(409, 'Kolekcija sa ovim nazivom vec postoji');
  }
}
function requireAdmin(auth: Auth | null): Auth {
  if (!auth) throw new HttpError(401, 'Morate biti prijavljeni');
  if (!auth.isAdmin) throw new HttpError(403, 'Samo admin ima pristup ovoj akciji');
  return auth;
}
async function getUser(id: string) {
  const user = await User.findById(oid(id));
  if (!user) throw new HttpError(404, 'Korisnik nije pronadjen');
  return user;
}
async function publicProfile(id: string, viewerId?: string) {
  const user = await getUser(id);
  const [recipeCount, followersCount, viewer] = await Promise.all([
    Recipe.countDocuments({ createdBy: user._id }), User.countDocuments({ following: user._id }),
    viewerId ? User.findById(viewerId).select('following').lean() : null,
  ]);
  return { ...publicUser(user), recipeCount, followingCount: (user.following ?? []).length, followersCount, isFollowing: !!viewer?.following?.some(entry => String(entry) === String(user._id)) };
}
async function attachActors<T extends { actor: { id: string } }>(items: T[]) {
  const ids = [...new Set(items.map(item => item.actor.id))].filter(id => /^[a-f\d]{24}$/i.test(id));
  const actors = await User.find({ _id: { $in: ids } }).lean();
  const map = new Map(actors.map(user => [String(user._id), publicUser(user)]));
  return items.map(item => ({ ...item, actor: map.get(item.actor.id) ?? { id: item.actor.id, firstName: 'Nepoznat', lastName: '', username: 'korisnik', email: '', isAdmin: false, isRecommended: false, avatarUrl: null } }));
}
async function listUsers(query: URLSearchParams) {
  const text = (query.get('query') ?? '').trim();
  const limit = pageParam(query, 'limit', 10, 50);
  const page = pageParam(query, 'page', 1);
  const filter = text ? { $or: ['firstName', 'lastName', 'username'].map(key => ({ [key]: { $regex: buildAccentInsensitivePattern(text), $options: 'i' } })) } : {};
  const total = await User.countDocuments(filter);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const users = await User.find(filter).sort({ createdAt: 1 }).skip((safePage - 1) * limit).limit(limit).lean();
  const counts = await Recipe.aggregate<{ _id: Types.ObjectId; count: number }>([{ $match: { createdBy: { $in: users.map(user => user._id) } } }, { $group: { _id: '$createdBy', count: { $sum: 1 } } }]);
  const map = new Map(counts.map(c => [String(c._id), c.count]));
  return { items: users.map(user => ({ ...publicUser(user), recipeCount: map.get(String(user._id)) ?? 0 })), total, page: safePage, limit, totalPages, hasMore: safePage < totalPages, query: text };
}
async function updateProfile(userId: string, body: Body) {
  const user = await getUser(userId);
  for (const key of ['firstName', 'lastName', 'username', 'email', 'avatarUrl', 'currentPassword', 'newPassword']) {
    if (body[key] !== undefined && typeof body[key] !== 'string' && !(key === 'avatarUrl' && body[key] === null)) throw new HttpError(400, 'Neispravan zahtev');
  }
  const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : undefined;
  const lastName = typeof body.lastName === 'string' ? body.lastName.trim() : undefined;
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : undefined;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined;
  if (firstName === '') throw new HttpError(400, 'Ime je obavezno');
  if (lastName === '') throw new HttpError(400, 'Prezime je obavezno');
  if (username === '') throw new HttpError(400, 'Korisnicko ime je obavezno');
  if (email === '') throw new HttpError(400, 'Email je obavezan');
  if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'Email nije ispravan');
  if (email && email !== user.email.trim().toLowerCase() && (isReservedEmail(email) || isReservedEmail(user.email) || user.isSuperAdmin === true)) {
    throw new HttpError(403, 'Email je rezervisan');
  }
  let avatar: string | null | undefined;
  if (body.avatarUrl !== undefined) {
    const raw = typeof body.avatarUrl === 'string' ? body.avatarUrl.trim() : '';
    avatar = null;
    if (raw) {
      try {
        const url = new URL(raw);
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
        avatar = url.toString();
      } catch { throw new HttpError(400, 'Avatar URL nije ispravan'); }
    }
  }
  if (body.newPassword) {
    const password = body.newPassword as string;
    if (password.length < 2) throw new HttpError(400, 'Nova lozinka mora imati najmanje 2 karaktera');
    if (!await bcrypt.compare(typeof body.currentPassword === 'string' ? body.currentPassword : '', user.password)) throw new HttpError(401, 'Trenutna lozinka nije ispravna');
    user.password = await bcrypt.hash(password, 10);
  }
  const conditions = [...(email ? [{ email }] : []), ...(username ? [{ username }] : [])];
  if (conditions.length && await User.exists({ _id: { $ne: user._id }, $or: conditions })) throw new HttpError(409, 'Email ili korisnicko ime je vec u upotrebi');
  if (firstName !== undefined) user.firstName = firstName;
  if (lastName !== undefined) user.lastName = lastName;
  if (username !== undefined) user.username = username;
  if (email !== undefined) user.email = email;
  if (avatar !== undefined) user.avatarUrl = avatar;
  const secret = getJwtSecret();
  try { await user.save(); } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) throw new HttpError(409, 'Email ili korisnicko ime je vec u upotrebi');
    throw error;
  }
  const result = publicUser(user);
  const token = jwt.sign({ sub: result.id, firstName: result.firstName, lastName: result.lastName, username: result.username, email: result.email, isAdmin: result.isAdmin, isSuperAdmin: result.isSuperAdmin, isRecommended: result.isRecommended, avatarUrl: result.avatarUrl }, secret, { expiresIn: '1d', algorithm: 'HS256' });
  return { token, user: result };
}
async function collections(method: string, path: string[], body: Body, userId: string) {
  const user = await getUser(userId);
  const list = user.recipeCollections ?? [];
  if (path.length === 2 && method === 'GET') return list.map(collectionOutput);
  if (path.length === 2 && method === 'POST') {
    const name = collectionName(body.name);
    uniqueName(list, name);
    list.push({ _id: new Types.ObjectId(), name, recipeIds: [] });
    await user.save();
    return collectionOutput(list[list.length - 1]);
  }
  if (path.length < 3) throw new HttpError(404, 'Not found');
  oid(path[2]);
  const collection = list.find(c => String(c._id) === path[2]);
  if (!collection) throw new HttpError(404, 'Kolekcija nije pronadjena');
  if (path.length === 3 && method === 'PATCH') {
    const name = collectionName(body.name);
    uniqueName(list, name, path[2]);
    collection.name = name;
    await user.save();
    return collectionOutput(collection);
  }
  if (path.length === 3 && method === 'DELETE') {
    list.splice(list.findIndex(c => String(c._id) === path[2]), 1);
    await user.save();
    return { success: true };
  }
  if (path.length === 4 && path[3] === 'recipes' && method === 'POST') {
    const id = oid(typeof body.recipeId === 'string' ? body.recipeId : '');
    if (!await Recipe.exists({ _id: id })) throw new HttpError(404, 'Recept nije pronadjen');
    if (!collection.recipeIds.some(entry => String(entry) === String(id))) collection.recipeIds.push(id);
    if (!user.savedRecipes.some(entry => String(entry) === String(id))) user.savedRecipes.push(id);
    await user.save();
    return collectionOutput(collection);
  }
  if (path.length === 5 && path[3] === 'recipes' && method === 'DELETE') {
    const id = oid(path[4]);
    collection.recipeIds = collection.recipeIds.filter(entry => String(entry) !== String(id));
    await user.save();
    return collectionOutput(collection);
  }
  throw new HttpError(404, 'Not found');
}
async function feed(userId: string) {
  const user = await getUser(userId);
  const ids = user.following ?? [];
  if (!ids.length) return [];
  const set = new Set(ids.map(String));
  const recipes = await Recipe.find({ $or: [{ createdBy: { $in: ids } }, { 'ratings.userId': { $in: ids } }, { 'comments.userId': { $in: ids } }] }).lean();
  const events: { id: string; type: string; createdAt: string; actor: { id: string }; recipe: { id: string; title: string }; ratingValue?: number; commentText?: string }[] = [];
  for (const recipe of recipes) {
    const id = String(recipe._id);
    const ref = { id, title: recipe.title };
    if (set.has(String(recipe.createdBy))) events.push({ id: `recipe:${id}`, type: 'recipe_created', createdAt: (recipe.createdAt ?? new Date()).toISOString(), actor: { id: String(recipe.createdBy) }, recipe: ref });
    for (const rating of recipe.ratings ?? []) if (set.has(String(rating.userId))) events.push({ id: `rating:${id}:${rating.userId}`, type: 'recipe_rated', createdAt: (rating.createdAt ?? recipe.updatedAt ?? new Date()).toISOString(), actor: { id: String(rating.userId) }, recipe: ref, ratingValue: rating.value });
    for (const comment of recipe.comments ?? []) if (set.has(String(comment.userId))) events.push({ id: `comment:${id}:${comment._id ?? comment.userId}`, type: 'recipe_commented', createdAt: (comment.createdAt ?? new Date()).toISOString(), actor: { id: String(comment.userId) }, recipe: ref, commentText: comment.text });
  }
  return attachActors(events.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 40));
}
function notificationOutput(item: { _id: unknown; type: string; createdAt?: Date; isRead: boolean; actorUserId: unknown; recipeId?: unknown; recipeTitle?: string; commentText?: string; ratingValue?: number | null }) {
  return { id: String(item._id), type: item.type, createdAt: (item.createdAt ?? new Date()).toISOString(), isRead: Boolean(item.isRead), actor: { id: String(item.actorUserId) }, ...(item.recipeId ? { recipe: { id: String(item.recipeId), title: item.recipeTitle } } : {}), ...(item.commentText ? { commentText: item.commentText } : {}), ...(typeof item.ratingValue === 'number' ? { ratingValue: item.ratingValue } : {}) };
}
async function notifications(method: string, path: string[], userId: string) {
  if (method === 'GET' && path.length === 2) {
    const [items, unreadCount] = await Promise.all([Notification.find({ userId }).sort({ createdAt: -1 }).limit(50).lean(), Notification.countDocuments({ userId, isRead: false })]);
    return { items: await attachActors(items.map(notificationOutput)), unreadCount };
  }
  if (method === 'PATCH' && path.length === 3 && path[2] === 'read-all') {
    await Notification.updateMany({ userId, isRead: false }, { $set: { isRead: true, readAt: new Date() } });
    return { success: true };
  }
  if (method === 'PATCH' && path.length === 4 && path[3] === 'read') {
    const item = await Notification.findOneAndUpdate({ _id: oid(path[2]), userId }, { $set: { isRead: true, readAt: new Date() } }, { returnDocument: 'after' }).lean();
    if (!item) throw new HttpError(404, 'Obavestenje nije pronadjeno');
    return (await attachActors([notificationOutput(item)]))[0];
  }
  throw new HttpError(404, 'Not found');
}
async function adminStats() {
  const week = new Date();
  week.setDate(week.getDate() - 7);
  const [totalUsers, totalRecipes, adminUsers, recommendedUsers, newUsersThisWeek, newRecipesThisWeek] = await Promise.all([User.countDocuments(), Recipe.countDocuments(), User.countDocuments({ isAdmin: true }), User.countDocuments({ isRecommended: true }), User.countDocuments({ createdAt: { $gte: week } }), Recipe.countDocuments({ createdAt: { $gte: week } })]);
  return { totalUsers, totalRecipes, adminUsers, recommendedUsers, newUsersThisWeek, newRecipesThisWeek };
}
async function auditLogs(query: URLSearchParams) {
  const limit = pageParam(query, 'limit', 20, 100);
  const requested = pageParam(query, 'page', 1);
  const total = await AuditLog.countDocuments();
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(requested, totalPages);
  const items = await AuditLog.find().sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean();
  return { items: items.map(entry => ({ id: String(entry._id), adminId: entry.adminId, adminUsername: entry.adminUsername, action: entry.action, targetId: entry.targetId ?? null, targetName: entry.targetName ?? null, createdAt: entry.createdAt })), total, page, limit, totalPages };
}
async function adminComments(query: URLSearchParams) {
  const limit = pageParam(query, 'limit', 20, 100);
  const page = pageParam(query, 'page', 1);
  if (!Number.isSafeInteger((page - 1) * limit)) throw new HttpError(400, 'Neispravna stranica ili limit');
  const [result] = await Recipe.aggregate<{
    items: { _id: Types.ObjectId; title: string; commentIndex: number; comments: { _id?: Types.ObjectId; userId?: Types.ObjectId; text?: string }; date: Date; author?: PublicUser[] }[];
    count: { total: number }[];
  }>([
    { $unwind: { path: '$comments', includeArrayIndex: 'commentIndex' } },
    { $set: { date: { $convert: { input: { $ifNull: ['$comments.createdAt', '$createdAt'] }, to: 'date', onError: new Date(0), onNull: new Date(0) } } } },
    { $sort: { date: -1, _id: -1, commentIndex: -1 } },
    { $facet: {
      count: [{ $count: 'total' }],
      items: [
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $set: { authorId: { $convert: { input: '$comments.userId', to: 'objectId', onError: null, onNull: null } } } },
        { $lookup: { from: User.collection.name, localField: 'authorId', foreignField: '_id', as: 'author' } },
        { $project: { title: 1, comments: 1, commentIndex: 1, date: 1, author: 1 } },
      ],
    } },
  ]);
  const total = result?.count[0]?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    items: (result?.items ?? []).map(item => ({
      id: item.comments._id ? String(item.comments._id) : `${item._id}:${item.commentIndex}`,
      text: item.comments.text ?? '',
      createdAt: item.date.toISOString(),
      author: item.author?.[0] ? publicUser(item.author[0]) : { id: item.comments.userId ? String(item.comments.userId) : '', firstName: 'Nepoznat', lastName: '', username: 'korisnik', email: '', isAdmin: false, isSuperAdmin: false, isRecommended: false, avatarUrl: null },
      recipe: { id: String(item._id), title: item.title },
    })),
    total, page, limit, totalPages, hasMore: page < totalPages,
  };
}
async function changeRole(id: string, kind: 'admin' | 'recommendation', body: Body, actor: Auth) {
  const targetId = oid(id);
  if (String(targetId) === actor.id) throw new HttpError(403, kind === 'admin' ? 'Admin ne moze menjati sopstveni admin status' : 'Admin ne moze preporuciti sopstveni nalog');
  const key = kind === 'admin' ? 'isAdmin' : 'isRecommended';
  if (typeof body[key] !== 'boolean') throw new HttpError(400, 'Neispravna vrednost');
  const value = body[key] as boolean;
  const filter = kind === 'admin' && !value ? { _id: targetId, isSuperAdmin: { $ne: true } } : { _id: targetId };
  const [user, admin] = await Promise.all([User.findOneAndUpdate(filter, { $set: { [key]: value } }, { returnDocument: 'after' }), User.findById(actor.id).select('username').lean()]);
  if (!user) {
    if (kind === 'admin' && !value && await User.exists({ _id: targetId })) throw new HttpError(403, 'Super admin se ne moze ukloniti');
    throw new HttpError(404, 'Korisnik nije pronadjen');
  }
  if (kind === 'recommendation') await Recipe.updateMany({ createdBy: user._id }, { $set: { postedByRecommendedUser: value } });
  try {
    await AuditLog.create({ adminId: actor.id, adminUsername: admin?.username ?? '', action: kind === 'admin' ? (value ? 'set_admin' : 'remove_admin') : (value ? 'set_recommended' : 'remove_recommended'), targetId: String(user._id), targetName: `@${user.username}` });
  } catch (error) {
    console.error('Failed to write user audit entry:', error);
  }
  return { ...publicUser(user), recipeCount: await Recipe.countDocuments({ createdBy: user._id }) };
}

export async function executeUsers(method: string, path: string[], query: URLSearchParams, body: Body, auth: Auth | null) {
  if (method === 'GET' && path.length === 1 && path[0] !== 'me' && path[0] !== 'admin') return publicProfile(path[0], auth?.id);
  if (!auth) throw new HttpError(401, 'Morate biti prijavljeni');
  if (method === 'GET' && path.length === 0) { requireAdmin(auth); return listUsers(query); }
  if (path[0] === 'admin' && path.length === 2 && method === 'GET') {
    requireAdmin(auth);
    if (path[1] === 'comments') {
      if (!auth.isSuperAdmin) throw new HttpError(403, 'Samo super admin ima pristup ovoj akciji');
      return adminComments(query);
    }
    if (path[1] === 'stats') return adminStats();
    if (path[1] === 'audit-log') return auditLogs(query);
  }
  if (path[0] === 'me') {
    if (path.length === 1 && method === 'PATCH') return updateProfile(auth.id, body);
    if (path.length === 2 && path[1] === 'following' && method === 'GET') {
      const user = await getUser(auth.id);
      return (await User.find({ _id: { $in: user.following ?? [] } }).lean()).map(publicUser);
    }
    if (path.length === 2 && path[1] === 'feed' && method === 'GET') return feed(auth.id);
    if (path[1] === 'collections') return collections(method, path, body, auth.id);
    if (path[1] === 'notifications') return notifications(method, path, auth.id);
  }
  if (path.length === 2 && method === 'POST' && path[1] === 'follow') {
    const targetId = oid(path[0]);
    if (String(targetId) === auth.id) throw new HttpError(403, 'Ne mozete pratiti sopstveni nalog');
    const [user, target] = await Promise.all([getUser(auth.id), User.findById(targetId)]);
    if (!target) throw new HttpError(404, 'Korisnik nije pronadjen');
    const following = !(user.following ?? []).some(id => String(id) === String(targetId));
    user.following = following ? [...(user.following ?? []), targetId] : (user.following ?? []).filter(id => String(id) !== String(targetId));
    await user.save();
    if (following) await Notification.create({ userId: targetId, actorUserId: oid(auth.id), type: 'follow' });
    return { following, user: await publicProfile(String(targetId), auth.id) };
  }
  if (path.length === 2 && method === 'PATCH' && (path[1] === 'admin' || path[1] === 'recommendation')) return changeRole(path[0], path[1], body, requireAdmin(auth));
  throw new HttpError(404, 'Not found');
}
