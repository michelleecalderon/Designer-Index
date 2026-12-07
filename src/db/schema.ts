import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { ResourceMeta } from '../shared/constants.ts';

// Stores authenticated users synchronized from Firebase Authentication.
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Core table for the designer workbench: links, GitHub repos, prompts, notes, palettes, font pairings, and UI components.
export const resources = pgTable(
  'resources',
  {
    id: serial('id').primaryKey(),
    itemType: text('item_type').notNull(), // 'link' | 'repo' | 'prompt' | 'note'
    title: text('title').notNull(),
    description: text('description').notNull(),
    category: text('category').notNull(),
    pricing: text('pricing').notNull().default('Free'), // 'Free' | 'Freemium' | 'Paid' | 'N/A'
    tags: text('tags').array().notNull().default([]),
    url: text('url'),
    repoUrl: text('repo_url'),
    content: text('content'),
    meta: jsonb('meta').$type<ResourceMeta | null>(),
    isPublic: boolean('is_public').notNull().default(true),
    usageCount: integer('usage_count').notNull().default(0),
    lastUsedAt: timestamp('last_used_at'),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('resources_public_created_idx').on(
      table.isPublic,
      table.createdAt,
      table.id
    ),
    index('resources_created_idx').on(table.createdAt, table.id),
    index('resources_usage_idx').on(
      table.isPublic,
      table.usageCount,
      table.lastUsedAt,
      table.createdAt,
      table.id
    ),
    index('resources_category_idx').on(
      table.isPublic,
      table.category,
      table.createdAt,
      table.id
    ),
    index('resources_item_type_idx').on(
      table.isPublic,
      table.itemType,
      table.createdAt,
      table.id
    ),
    index('resources_tags_gin_idx').using('gin', table.tags),
    index('resources_url_idx').on(table.url),
    index('resources_repo_url_idx').on(table.repoUrl),
    index('resources_title_idx').on(table.title),
  ]
);

// Shared multi-instance rate limiter for public AI semantic search and admin AI classification.
export const searchRateLimits = pgTable(
  'search_rate_limits',
  {
    ipKey: text('ip_key').primaryKey(),
    windowStart: timestamp('window_start').notNull(),
    hitCount: integer('hit_count').notNull().default(1),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('search_rate_limits_updated_idx').on(table.updatedAt)]
);

// Shared multi-instance TTL cache for public AI semantic search responses.
export const aiSearchCache = pgTable(
  'ai_search_cache',
  {
    queryKey: text('query_key').primaryKey(),
    matchedIds: integer('matched_ids').array().notNull().default([]),
    summary: text('summary').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('ai_search_cache_expires_idx').on(table.expiresAt)]
);

export const usersRelations = relations(users, ({ many }) => ({
  resources: many(resources),
}));

export const resourcesRelations = relations(resources, ({ one }) => ({
  author: one(users, {
    fields: [resources.userId],
    references: [users.id],
  }),
}));
