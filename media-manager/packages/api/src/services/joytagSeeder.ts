/**
 * JoyTag Seeder Service
 *
 * Seeds ALL 5,812 tags from the JoyTag top_tags.txt file into the database.
 * Uses DANBOORU_TO_TAXONOMY for explicit mappings and EXTENDED_CATEGORY_PATTERNS
 * for pattern-based categorization of remaining tags.
 */

import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';
import { db, schema } from '../db/index.js';
import { eq, count, inArray } from 'drizzle-orm';
import {
  DANBOORU_TO_TAXONOMY,
  IGNORED_TAGS,
  EXTENDED_CATEGORY_PATTERNS,
} from './digest/joytagMappings.js';

// Path to JoyTag tags file (primary path matches Docker mount)
const JOYTAG_TAGS_PATH =
  process.env.JOYTAG_TAGS_PATH ||
  '/app/models/joytag/top_tags.txt';

// Alternative paths to check
const ALTERNATIVE_PATHS = [
  '/media-manager/models/joytag/top_tags.txt',
  '/models/joytag/top_tags.txt',
  './models/joytag/top_tags.txt',
];

export interface JoyTagSeedOptions {
  /** Preview without inserting */
  dryRun?: boolean;
  /** Skip tags that already exist (default: true) */
  skipExisting?: boolean;
  /** Only seed specific categories (for testing) */
  onlyCategories?: string[];
}

export interface JoyTagSeedResult {
  /** Total tags in source file */
  totalSourceTags: number;
  /** Tags that were already in DB */
  alreadyExists: number;
  /** Tags inserted */
  newTagsAdded: number;
  /** Tags skipped (ignored or filtered) */
  skipped: number;
  /** Tags per category */
  categoryCounts: Record<string, number>;
  /** Errors encountered */
  errors: string[];
  /** Dry run mode */
  dryRun: boolean;
}

export interface JoyTagStatusResult {
  /** Whether JoyTag tags have been seeded */
  seeded: boolean;
  /** Total JoyTag tags in database */
  totalJoyTagsInDb: number;
  /** Whether source file exists */
  sourceFileExists: boolean;
  /** Source file path */
  sourceFilePath: string;
  /** Total tags in source file */
  totalSourceTags: number;
  /** Categories with JoyTag tags */
  categoriesWithTags: Record<string, number>;
}

/**
 * Map internal category names from DANBOORU_TO_TAXONOMY to database category names.
 * The mappings use lowercase internal names that need to be mapped to proper case.
 */
const INTERNAL_TO_DB_CATEGORY: Record<string, string> = {
  // Lowercase internal -> Proper case DB name
  'participants': 'Participant Count',
  'position': 'Positions',
  'activity': 'Acts',
  'body type': 'Body Type',
  'body': 'Body Features',
  'appearance': 'Body Features', // Hair, eyes, skin go to Body Features or specific categories
  'performer type': 'Age Group',
  'clothing': 'Clothing',
  'setting': 'Settings',
  'camera': 'Camera',
  'intensity': 'Intensity',
  'kink': 'Kinks',
  'expression': 'Expression',
  'quality': 'Production Style',
  'format': 'Production Style',
  'uncategorized': 'JoyTag General',
};

/**
 * More specific mapping for appearance-related tags
 */
function mapAppearanceToCategory(tagName: string): string {
  if (/_hair$/.test(tagName)) {
    // Check if it's a color or style
    if (/^(blonde|brunette|black|red|pink|blue|purple|green|white|grey|gray|brown|silver|orange|aqua|multicolored|two-tone)_hair$/.test(tagName)) {
      return 'Hair Color';
    }
    return 'Hair Style';
  }
  if (/_eyes$/.test(tagName)) {
    return 'Eye Color';
  }
  if (/_skin$/.test(tagName)) {
    return 'Ethnicity';
  }
  return 'Body Features';
}

/**
 * Convert a tag name from underscore format to display format.
 * Example: "long_hair" -> "Long Hair"
 */
function formatTagName(tag: string): string {
  return tag
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Categorize a single JoyTag tag.
 * Returns the category name or null if the tag should be skipped.
 */
export function categorizeJoyTag(tag: string): string | null {
  // Check if tag should be ignored
  if (IGNORED_TAGS.has(tag)) {
    return null;
  }

  // Check direct mapping first
  const directMapping = DANBOORU_TO_TAXONOMY[tag];
  if (directMapping) {
    const internalCategory = directMapping.category;
    // Handle appearance specially
    if (internalCategory === 'appearance') {
      return mapAppearanceToCategory(tag);
    }
    return INTERNAL_TO_DB_CATEGORY[internalCategory] || internalCategory;
  }

  // Try extended pattern matching
  for (const { pattern, category } of EXTENDED_CATEGORY_PATTERNS) {
    if (pattern.test(tag)) {
      return category;
    }
  }

  // Default to JoyTag General
  return 'JoyTag General';
}

/**
 * Find the path to the JoyTag tags file.
 */
async function findTagsFilePath(): Promise<string | null> {
  // Try primary path first
  if (existsSync(JOYTAG_TAGS_PATH)) {
    return JOYTAG_TAGS_PATH;
  }

  // Try alternative paths
  for (const path of ALTERNATIVE_PATHS) {
    if (existsSync(path)) {
      return path;
    }
  }

  return null;
}

/**
 * Read all tags from the JoyTag top_tags.txt file.
 */
async function readJoyTagFile(filePath: string): Promise<string[]> {
  const content = await readFile(filePath, 'utf-8');
  return content
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/**
 * Get or create a category by name.
 * Returns the category ID.
 */
async function getOrCreateCategory(
  categoryName: string,
  existingCategories: Map<string, number>,
  maxDisplayOrder: number,
  dryRun: boolean
): Promise<{ id: number; isNew: boolean }> {
  // Check if category exists
  const existingId = existingCategories.get(categoryName);
  if (existingId) {
    return { id: existingId, isNew: false };
  }

  if (dryRun) {
    // In dry run, return a fake ID
    const fakeId = -1 * (existingCategories.size + 1);
    existingCategories.set(categoryName, fakeId);
    return { id: fakeId, isNew: true };
  }

  // Create new category
  const [inserted] = await db
    .insert(schema.tagCategories)
    .values({
      name: categoryName,
      displayOrder: maxDisplayOrder + existingCategories.size + 1,
    })
    .returning({ id: schema.tagCategories.id });

  existingCategories.set(categoryName, inserted.id);
  return { id: inserted.id, isNew: true };
}

/**
 * Check the status of JoyTag seeding.
 */
export async function getJoyTagSeedStatus(): Promise<JoyTagStatusResult> {
  const filePath = await findTagsFilePath();
  const sourceFileExists = filePath !== null;

  let totalSourceTags = 0;
  if (sourceFileExists && filePath) {
    const tags = await readJoyTagFile(filePath);
    totalSourceTags = tags.length;
  }

  // Get categories with their tag counts
  const categories = await db
    .select({
      id: schema.tagCategories.id,
      name: schema.tagCategories.name,
    })
    .from(schema.tagCategories);

  const categoriesWithTags: Record<string, number> = {};
  let totalJoyTagsInDb = 0;

  // Count tags per category
  for (const cat of categories) {
    const [{ value: tagCount }] = await db
      .select({ value: count() })
      .from(schema.tags)
      .where(eq(schema.tags.categoryId, cat.id));

    if (tagCount > 0) {
      categoriesWithTags[cat.name] = tagCount;
      totalJoyTagsInDb += tagCount;
    }
  }

  // Consider seeded if we have more than 1000 tags (the curated seed has ~700)
  const seeded = totalJoyTagsInDb > 1000;

  return {
    seeded,
    totalJoyTagsInDb,
    sourceFileExists,
    sourceFilePath: filePath || JOYTAG_TAGS_PATH,
    totalSourceTags,
    categoriesWithTags,
  };
}

/**
 * Seed ALL JoyTag tags from top_tags.txt into the database.
 */
export async function seedAllJoyTags(
  options: JoyTagSeedOptions = {}
): Promise<JoyTagSeedResult> {
  const { dryRun = false, skipExisting = true, onlyCategories } = options;

  const result: JoyTagSeedResult = {
    totalSourceTags: 0,
    alreadyExists: 0,
    newTagsAdded: 0,
    skipped: 0,
    categoryCounts: {},
    errors: [],
    dryRun,
  };

  try {
    // Find the tags file
    const filePath = await findTagsFilePath();
    if (!filePath) {
      result.errors.push(`JoyTag tags file not found. Tried: ${JOYTAG_TAGS_PATH}, ${ALTERNATIVE_PATHS.join(', ')}`);
      return result;
    }

    console.log(`Reading JoyTag tags from: ${filePath}`);

    // Read all tags
    const allTags = await readJoyTagFile(filePath);
    result.totalSourceTags = allTags.length;
    console.log(`Found ${allTags.length} tags in source file`);

    // Get existing categories
    const existingCategoriesRows = await db
      .select({
        id: schema.tagCategories.id,
        name: schema.tagCategories.name,
        displayOrder: schema.tagCategories.displayOrder,
      })
      .from(schema.tagCategories);

    const existingCategories = new Map<string, number>();
    let maxDisplayOrder = 0;
    for (const cat of existingCategoriesRows) {
      existingCategories.set(cat.name, cat.id);
      if (cat.displayOrder && cat.displayOrder > maxDisplayOrder) {
        maxDisplayOrder = cat.displayOrder;
      }
    }

    console.log(`Found ${existingCategories.size} existing categories`);

    // Get existing tags (normalized to lowercase for comparison)
    const existingTagsRows = await db
      .select({
        name: schema.tags.name,
        categoryId: schema.tags.categoryId,
      })
      .from(schema.tags);

    // Map of lowercase tag name -> set of category IDs it exists in
    const existingTagMap = new Map<string, Set<number>>();
    for (const tag of existingTagsRows) {
      const normalizedName = tag.name.toLowerCase();
      if (!existingTagMap.has(normalizedName)) {
        existingTagMap.set(normalizedName, new Set());
      }
      existingTagMap.get(normalizedName)!.add(tag.categoryId);
    }

    console.log(`Found ${existingTagsRows.length} existing tags`);

    // Categorize all tags
    const tagsByCategory = new Map<string, Array<{ original: string; formatted: string }>>();

    for (const tag of allTags) {
      const category = categorizeJoyTag(tag);

      if (!category) {
        result.skipped++;
        continue;
      }

      // Filter by onlyCategories if specified
      if (onlyCategories && !onlyCategories.includes(category)) {
        result.skipped++;
        continue;
      }

      if (!tagsByCategory.has(category)) {
        tagsByCategory.set(category, []);
      }

      tagsByCategory.get(category)!.push({
        original: tag,
        formatted: formatTagName(tag),
      });
    }

    console.log(`Categorized tags into ${tagsByCategory.size} categories`);

    // Process each category
    for (const [categoryName, tags] of tagsByCategory) {
      // Get or create category
      const { id: categoryId, isNew: isNewCategory } = await getOrCreateCategory(
        categoryName,
        existingCategories,
        maxDisplayOrder,
        dryRun
      );

      if (isNewCategory) {
        console.log(`  Created new category: ${categoryName}`);
      }

      // Filter out existing tags in this category
      const newTags: Array<{ original: string; formatted: string }> = [];
      const existingCategoryTags = new Set<string>();

      // Get existing tags in this category (case-insensitive)
      for (const [tagName, categoryIds] of existingTagMap) {
        if (categoryIds.has(categoryId)) {
          existingCategoryTags.add(tagName);
        }
      }

      for (const tag of tags) {
        const normalizedName = tag.formatted.toLowerCase();

        if (skipExisting && existingCategoryTags.has(normalizedName)) {
          result.alreadyExists++;
          continue;
        }

        // Also check if the original underscore name matches
        if (skipExisting && existingCategoryTags.has(tag.original.toLowerCase())) {
          result.alreadyExists++;
          continue;
        }

        newTags.push(tag);
      }

      // Insert new tags
      if (newTags.length > 0) {
        if (!dryRun) {
          // Get current max display order for this category
          const existingTagsInCategory = await db
            .select({ displayOrder: schema.tags.displayOrder })
            .from(schema.tags)
            .where(eq(schema.tags.categoryId, categoryId));

          const maxTagOrder = existingTagsInCategory.reduce(
            (max, t) => Math.max(max, t.displayOrder || 0),
            0
          );

          // Batch insert in chunks of 100
          const chunkSize = 100;
          for (let i = 0; i < newTags.length; i += chunkSize) {
            const chunk = newTags.slice(i, i + chunkSize);
            const values = chunk.map((tag, index) => ({
              categoryId,
              name: tag.formatted,
              displayOrder: maxTagOrder + i + index + 1,
            }));

            await db.insert(schema.tags).values(values);
          }
        }

        result.newTagsAdded += newTags.length;
        result.categoryCounts[categoryName] =
          (result.categoryCounts[categoryName] || 0) + newTags.length;

        console.log(`  ${categoryName}: ${newTags.length} new tags`);
      }
    }

    console.log(`\nSeeding complete:`);
    console.log(`  Total source tags: ${result.totalSourceTags}`);
    console.log(`  Already existed: ${result.alreadyExists}`);
    console.log(`  New tags added: ${result.newTagsAdded}`);
    console.log(`  Skipped (ignored): ${result.skipped}`);
    console.log(`  Dry run: ${dryRun}`);

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    result.errors.push(errorMessage);
    console.error('Error seeding JoyTag tags:', errorMessage);
  }

  return result;
}

/**
 * Preview categorization of all JoyTag tags without inserting.
 * Useful for debugging category assignments.
 */
export async function previewJoyTagCategorization(): Promise<{
  categoryCounts: Record<string, number>;
  samplesByCategory: Record<string, string[]>;
  uncategorizedSample: string[];
  totalTags: number;
}> {
  const filePath = await findTagsFilePath();
  if (!filePath) {
    throw new Error('JoyTag tags file not found');
  }

  const allTags = await readJoyTagFile(filePath);
  const categoryCounts: Record<string, number> = {};
  const samplesByCategory: Record<string, string[]> = {};
  const uncategorizedSample: string[] = [];

  for (const tag of allTags) {
    const category = categorizeJoyTag(tag);

    if (!category) {
      // Tag is in IGNORED_TAGS
      continue;
    }

    categoryCounts[category] = (categoryCounts[category] || 0) + 1;

    if (!samplesByCategory[category]) {
      samplesByCategory[category] = [];
    }

    // Keep first 10 samples per category
    if (samplesByCategory[category].length < 10) {
      samplesByCategory[category].push(tag);
    }

    if (category === 'JoyTag General' && uncategorizedSample.length < 50) {
      uncategorizedSample.push(tag);
    }
  }

  return {
    categoryCounts,
    samplesByCategory,
    uncategorizedSample,
    totalTags: allTags.length,
  };
}
