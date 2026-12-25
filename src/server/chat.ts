import { Types } from 'mongoose';
import { Message, User } from './models';
import { HttpError } from './http';
import { buildAccentInsensitivePattern } from './search-normalization';

function objectId(id: string) {
  if (!/^[a-f\d]{24}$/i.test(id)) throw new HttpError(400, 'Nevažeći ID korisnika.');
  return new Types.ObjectId(id);
}

function pagination(value: string | null, fallback: number, max = Number.MAX_SAFE_INTEGER) {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) {
    throw new HttpError(400, 'Neispravna stranica ili limit');
  }
  return Math.min(Number(value), max);
}

function formatMessage(m: { _id: unknown; senderId: unknown; recipientId: unknown; text: string; isRead: boolean; createdAt?: Date }) {
  return { id: String(m._id), senderId: String(m.senderId), recipientId: String(m.recipientId), text: m.text, isRead: m.isRead, createdAt: m.createdAt };
}

function formatUser(u: { _id: unknown; firstName: string; lastName: string; username: string; avatarUrl?: string | null }) {
  return { id: String(u._id), firstName: u.firstName, lastName: u.lastName, username: u.username, avatarUrl: u.avatarUrl ?? null };
}

export async function executeChat(method: string, path: string[], query: URLSearchParams, body: Record<string, unknown>, userId: string) {
  const userOid = objectId(userId);
  if (method === 'GET' && path.length === 1 && path[0] === 'recipients') {
    const page = pagination(query.get('page'), 1);
    const limit = pagination(query.get('limit'), 20, 50);
    const skip = (page - 1) * limit;
    if (!Number.isSafeInteger(skip)) throw new HttpError(400, 'Neispravna stranica ili limit');
    const text = (query.get('query') ?? '').trim().replace(/\s+/g, ' ');
    const pattern = buildAccentInsensitivePattern(text);
    const filter = {
      _id: { $ne: userOid },
      ...(text ? {
        $or: [
          ...['firstName', 'lastName', 'username'].map(key => ({ [key]: { $regex: pattern, $options: 'i' } })),
          { $expr: { $regexMatch: {
            input: { $concat: [{ $ifNull: ['$firstName', ''] }, ' ', { $ifNull: ['$lastName', ''] }] },
            regex: pattern,
            options: 'i',
          } } },
        ],
      } : {}),
    };
    const users = await User.find(filter).select('firstName lastName username avatarUrl')
      .sort({ firstName: 1, lastName: 1, username: 1, _id: 1 }).skip(skip).limit(limit + 1).lean();
    return { items: users.slice(0, limit).map(formatUser), hasMore: users.length > limit };
  }
  if (method === 'POST' && path.length === 1 && path[0] === 'messages') {
    const recipient = objectId(typeof body.recipientId === 'string' ? body.recipientId : '');
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) throw new HttpError(400, 'Poruka ne može biti prazna.');
    if (text.length > 2000) throw new HttpError(400, 'Poruka ne može biti duža od 2000 znakova.');
    if (!await User.exists({ _id: recipient })) throw new HttpError(404, 'Korisnik nije pronađen.');
    return formatMessage(await Message.create({ senderId: userOid, recipientId: recipient, text }));
  }
  if (method === 'GET' && path.length === 1 && path[0] === 'conversations') {
    const conversations = await Message.aggregate([
      { $match: { $or: [{ senderId: userOid }, { recipientId: userOid }] } },
      { $addFields: { otherUserId: { $cond: [{ $eq: ['$senderId', userOid] }, '$recipientId', '$senderId'] } } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: '$otherUserId', lastMessage: { $first: '$$ROOT' }, unreadCount: { $sum: { $cond: [{ $and: [{ $eq: ['$recipientId', userOid] }, { $eq: ['$isRead', false] }] }, 1, 0] } } } },
      { $lookup: { from: User.collection.name, localField: '_id', foreignField: '_id', as: 'user' } },
      { $unwind: '$user' }, { $sort: { 'lastMessage.createdAt': -1 } },
    ]);
    return { conversations: conversations.map(c => ({ user: formatUser(c.user), lastMessage: formatMessage(c.lastMessage), unreadCount: c.unreadCount })), totalUnread: conversations.reduce((sum, c) => sum + c.unreadCount, 0) };
  }
  if (method === 'GET' && path.length === 2 && path[0] === 'conversations') {
    const other = objectId(path[1]);
    const page = pagination(query.get('page'), 1);
    const limit = pagination(query.get('limit'), 50, 100);
    const otherUser = await User.findById(other).select('firstName lastName username avatarUrl').lean();
    if (!otherUser) throw new HttpError(404, 'Korisnik nije pronađen.');
    const messages = await Message.find({ $or: [{ senderId: userOid, recipientId: other }, { senderId: other, recipientId: userOid }] })
      .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean();
    await Message.updateMany({ senderId: other, recipientId: userOid, isRead: false }, { $set: { isRead: true } });
    return { messages: messages.reverse().map(formatMessage), otherUser: formatUser(otherUser) };
  }
  throw new HttpError(404, 'Not found');
}
