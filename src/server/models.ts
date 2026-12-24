import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const options = { timestamps: true, autoIndex: false, autoCreate: false } as const;
const objectId = Schema.Types.ObjectId;

const recipeCollectionSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  recipeIds: { type: [{ type: objectId, ref: 'Recipe' }], default: [] },
});

const userSchema = new Schema({
  firstName: { type: String, required: true, trim: true },
  lastName: { type: String, required: true, trim: true },
  username: { type: String, required: true, unique: true, lowercase: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  passwordResetTokenHash: { type: String, default: null },
  passwordResetExpiresAt: { type: Date, default: null },
  isAdmin: { type: Boolean, default: false },
  isSuperAdmin: { type: Boolean, default: false, immutable: true },
  isRecommended: { type: Boolean, default: false },
  savedRecipes: { type: [{ type: objectId, ref: 'Recipe' }], default: [] },
  following: { type: [{ type: objectId, ref: 'User' }], default: [] },
  recipeCollections: { type: [recipeCollectionSchema], default: [] },
  avatarUrl: { type: String, default: null },
}, options);

const recipeSchema = new Schema({
  title: { type: String, required: true, trim: true },
  shortDescription: { type: String, required: true, trim: true },
  description: { type: String, trim: true, default: '' },
  ingredients: { type: [String], default: [] },
  ingredientIds: { type: [{ type: objectId, ref: 'Ingredient' }], default: [] },
  steps: { type: [String], default: [] },
  preparationTime: { type: String, trim: true, default: '' },
  servings: { type: String, trim: true, default: '' },
  typeIds: { type: [{ type: objectId, ref: 'RecipeType' }], default: [] },
  media: { type: [{
    type: { type: String, enum: ['image', 'video', 'pdf'], required: true },
    url: { type: String, required: true },
  }], default: [] },
  links: { type: [{ label: { type: String, required: true }, url: { type: String, required: true } }], default: [] },
  ratings: { type: [{
    userId: { type: objectId, ref: 'User', required: true },
    value: { type: Number, min: 1, max: 5, required: true },
    createdAt: { type: Date, default: Date.now },
  }], default: [] },
  comments: { type: [{
    userId: { type: objectId, ref: 'User', required: true },
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    createdAt: { type: Date, default: Date.now },
  }], default: [] },
  postedByRecommendedUser: { type: Boolean, default: false },
  createdBy: { type: objectId, ref: 'User', required: true },
  source: {
    provider: { type: String, trim: true },
    externalId: { type: String, trim: true },
    url: { type: String, trim: true },
  },
}, options);
recipeSchema.index(
  { 'source.provider': 1, 'source.externalId': 1 },
  { unique: true, partialFilterExpression: { 'source.externalId': { $exists: true } } },
);

const recipeTypeSchema = new Schema({
  name: { type: String, required: true, trim: true, unique: true },
  description: { type: String, trim: true, default: '', maxlength: 500 },
  color: { type: String, required: true, trim: true, minlength: 4, maxlength: 7 },
}, options);

const ingredientSchema = new Schema({
  name: { type: String, required: true, trim: true },
  normalizedName: { type: String, required: true, unique: true },
}, options);

const notificationSchema = new Schema({
  userId: { type: objectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: ['comment', 'followed_author_post', 'follow', 'recipe_rated', 'recipe_saved', 'saved_recipe_updated'], required: true },
  actorUserId: { type: objectId, ref: 'User', required: true },
  recipeId: { type: objectId, ref: 'Recipe', default: null },
  recipeTitle: { type: String, trim: true, default: '' },
  commentText: { type: String, trim: true, default: '' },
  ratingValue: { type: Number, default: null },
  isRead: { type: Boolean, default: false },
  readAt: { type: Date, default: null },
}, options);
notificationSchema.index({ userId: 1, createdAt: -1 });

const messageSchema = new Schema({
  senderId: { type: objectId, ref: 'User', required: true, index: true },
  recipientId: { type: objectId, ref: 'User', required: true, index: true },
  text: { type: String, required: true, trim: true, maxlength: 2000 },
  isRead: { type: Boolean, default: false },
}, options);
messageSchema.index({ senderId: 1, recipientId: 1, createdAt: -1 });
messageSchema.index({ recipientId: 1, isRead: 1 });

const auditLogSchema = new Schema({
  adminId: { type: String, required: true },
  adminUsername: { type: String, required: true },
  action: { type: String, required: true },
  targetId: { type: String, default: null },
  targetName: { type: String, default: null },
}, options);

export const User = (mongoose.models.User ?? mongoose.model('User', userSchema)) as Model<InferSchemaType<typeof userSchema>>;
export const Recipe = (mongoose.models.Recipe ?? mongoose.model('Recipe', recipeSchema)) as Model<InferSchemaType<typeof recipeSchema>>;
export const RecipeType = (mongoose.models.RecipeType ?? mongoose.model('RecipeType', recipeTypeSchema)) as Model<InferSchemaType<typeof recipeTypeSchema>>;
export const Ingredient = (mongoose.models.Ingredient ?? mongoose.model('Ingredient', ingredientSchema)) as Model<InferSchemaType<typeof ingredientSchema>>;
export const Notification = (mongoose.models.Notification ?? mongoose.model('Notification', notificationSchema)) as Model<InferSchemaType<typeof notificationSchema>>;
export const Message = (mongoose.models.Message ?? mongoose.model('Message', messageSchema)) as Model<InferSchemaType<typeof messageSchema>>;
export const AuditLog = (mongoose.models.AuditLog ?? mongoose.model('AuditLog', auditLogSchema)) as Model<InferSchemaType<typeof auditLogSchema>>;
