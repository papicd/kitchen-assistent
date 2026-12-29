export type User = {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  isAdmin: boolean;
  isSuperAdmin?: boolean;
  isRecommended: boolean;
  avatarUrl?: string | null;
};

export type AdminUser = User & {
  recipeCount: number;
  followingCount?: number;
  followersCount?: number;
  isFollowing?: boolean;
};

export type PaginatedAdminUsers = {
  items: AdminUser[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
  query: string;
};

export type AuthResponse = {
  token: string;
  user: User;
};

export type Media = {
  type: 'image' | 'video' | 'pdf';
  url: string;
};

export type Link = {
  label: string;
  url: string;
};

export type RecipeType = {
  id: string;
  name: string;
  description?: string;
  color: string;
};

export type Ingredient = {
  id: string;
  name: string;
};

export type IngredientType = {
  id: string;
  name: string;
};

export type IngredientTypeSummary = IngredientType & {
  ingredientCount: number;
};

export type AdminIngredientTypes = {
  items: IngredientTypeSummary[];
  untypedCount: number;
};

export type CatalogIngredient = Ingredient & {
  typeId: string | null;
};

export type PaginatedCatalogIngredients = {
  items: CatalogIngredient[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

export type IngredientInput = {
  name: string;
  variant: string | null;
  typeId: string | null;
  otherNames: string[];
};

export type IngredientDetails = IngredientInput & {
  id: string;
};

export type PaginatedIngredients = {
  items: IngredientDetails[];
  types: IngredientType[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

export type RecipeAuthor = {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  isAdmin: boolean;
  isRecommended: boolean;
  avatarUrl?: string | null;
};

export type RecipeCollection = {
  id: string;
  name: string;
  recipeIds: string[];
};

export type ActivityFeedItem = {
  id: string;
  type: 'recipe_created' | 'recipe_rated' | 'recipe_commented';
  createdAt: string;
  actor: RecipeAuthor;
  recipe: {
    id: string;
    title: string;
  };
  ratingValue?: number;
  commentText?: string;
};

export type UserNotification = {
  id: string;
  type:
    | 'comment'
    | 'followed_author_post'
    | 'follow'
    | 'recipe_rated'
    | 'recipe_saved'
    | 'saved_recipe_updated'
    | 'ingredient_review';
  createdAt: string;
  isRead: boolean;
  actor: RecipeAuthor;
  recipe?: {
    id: string;
    title: string;
  };
  commentText?: string;
  ratingValue?: number;
};

export type NotificationsResponse = {
  items: UserNotification[];
  unreadCount: number;
};

export type RecipeComment = {
  id: string;
  text: string;
  createdAt: string;
  isRecipeOwner: boolean;
  author: RecipeAuthor;
};

export type RecipeListItem = {
  id: string;
  title: string;
  shortDescription: string;
  ingredients: string[];
  preparationTime: string;
  servings: string;
  matchedGroceries?: number;
  averageRating: number;
  ratingsCount: number;
  types: RecipeType[];
  postedByRecommendedUser: boolean;
  currentUserRating?: number;
  author: RecipeAuthor;
  media?: Media[];
};

export type RecipeDetails = Omit<RecipeListItem, 'currentUserRating'> & {
  description: string;
  steps: string[];
  createdBy: string;
  currentUserRating: number | null;
  comments: RecipeComment[];
  links?: Link[];
};

export type RecipeSort = 'newest' | 'rating' | 'quickest';

export type RecipeBrowseFilters = {
  query?: string;
  groceries?: string;
  typeIds?: string[];
  minRating?: number;
  maxPreparationMinutes?: number;
  recommendedOnly?: boolean;
  page?: number;
  limit?: number;
  sort?: RecipeSort;
};

export type RecipeBrowseResponse = {
  items: RecipeListItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
};

export type ChatMessage = {
  id: string;
  senderId: string;
  recipientId: string;
  text: string;
  isRead: boolean;
  createdAt: string;
};

export type ChatUser = {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  avatarUrl?: string | null;
};

export type ChatRecipientsResponse = {
  items: ChatUser[];
  hasMore: boolean;
};

export type ChatConversation = {
  user: ChatUser;
  lastMessage: ChatMessage;
  unreadCount: number;
};

export type ChatConversationsResponse = {
  conversations: ChatConversation[];
  totalUnread: number;
};

export type ChatConversationResponse = {
  messages: ChatMessage[];
  otherUser: ChatUser;
};

export type AuditLogEntry = {
  id: string;
  adminId: string;
  adminUsername: string;
  action: string;
  targetId: string | null;
  targetName: string | null;
  createdAt: string;
};

export type PaginatedAuditLog = {
  items: AuditLogEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

export type AdminComment = {
  id: string;
  text: string;
  createdAt: string;
  author: User;
  recipe: { id: string; title: string };
};

export type PaginatedAdminComments = {
  items: AdminComment[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
};

export type AdminStats = {
  totalUsers: number;
  totalRecipes: number;
  adminUsers: number;
  recommendedUsers: number;
  newUsersThisWeek: number;
  newRecipesThisWeek: number;
};
