import { db } from './index.js';
import * as schema from './schema.js';
import { count } from 'drizzle-orm';

/**
 * Extended tag seed data with Danbooru/JoyTag compatible tags.
 * Includes all standard NSFW tags from Danbooru taxonomy plus
 * additional categories for AI vision model compatibility.
 *
 * Categories are organized for both human browsing and JoyTag mapping.
 */
const TAG_SEED_DATA: Record<string, string[]> = {
  // === BODY & APPEARANCE ===
  'Body Type': [
    // Original
    'Petite', 'Slim', 'Athletic', 'Fit', 'Curvy', 'Thick', 'BBW', 'SSBBW',
    'Muscular', 'Skinny', 'Hourglass', 'Pear Shaped', 'Tall', 'Short',
    // Danbooru additions
    'Plump', 'Chubby', 'Slender', 'Toned', 'Wide Hips', 'Thick Thighs',
    'Big Tits', 'Huge Tits', 'Medium Tits', 'Small Tits', 'Flat Chest',
    'Big Ass', 'Huge Ass'
  ],
  'Ethnicity': [
    'Caucasian', 'Latina', 'Ebony', 'Asian', 'Japanese', 'Korean', 'Chinese',
    'Indian', 'Middle Eastern', 'Mixed Race', 'European', 'Russian', 'Czech',
    'Brazilian', 'Colombian', 'Filipino', 'Thai', 'Vietnamese',
    // Danbooru additions
    'Dark Skin', 'Pale Skin', 'Tan', 'Interracial'
  ],
  'Hair Color': [
    'Blonde', 'Brunette', 'Redhead', 'Black Hair', 'Auburn', 'Pink Hair',
    'Blue Hair', 'Purple Hair', 'Rainbow Hair', 'Gray Hair', 'Bald',
    'Highlights', 'Ombre',
    // Danbooru additions
    'Green Hair', 'White Hair', 'Grey Hair', 'Multicolor Hair', 'Two-Tone Hair'
  ],
  'Hair Style': [
    // New category from Danbooru
    'Long Hair', 'Short Hair', 'Medium Hair', 'Very Long Hair',
    'Ponytail', 'Pigtails', 'Twintails', 'Braids', 'Braid',
    'Curly Hair', 'Straight Hair', 'Wavy Hair', 'Bangs', 'Side Bangs',
    'Messy Hair', 'Wet Hair', 'Hair Bun', 'Updo'
  ],
  'Eye Color': [
    // New category from Danbooru
    'Blue Eyes', 'Green Eyes', 'Brown Eyes', 'Hazel Eyes', 'Gray Eyes',
    'Amber Eyes', 'Heterochromia', 'Red Eyes', 'Purple Eyes'
  ],
  'Age Group': [
    'Teen 18+', 'College Age', 'Twenties', 'Thirties', 'MILF', 'Cougar',
    'Mature', 'Granny',
    // Danbooru performer type additions
    'Young', 'College', 'GILF', 'DILF'
  ],
  'Breast Size': [
    'Flat Chest', 'Small Tits', 'Medium Tits', 'Big Tits', 'Huge Tits',
    'Massive Tits', 'Natural Tits', 'Fake Tits', 'Saggy Tits', 'Perky Tits',
    'Puffy Nipples', 'Large Areolas', 'Inverted Nipples',
    // Danbooru additions
    'Gigantic Breasts'
  ],
  'Body Features': [
    'Big Ass', 'Small Ass', 'Bubble Butt', 'Pawg', 'Thick Thighs', 'Long Legs',
    'Abs', 'Pierced Nipples', 'Pierced Pussy', 'Pierced Clit',
    'Belly Button Piercing', 'Tattoos', 'Full Sleeve Tattoo', 'Back Tattoo',
    'No Tattoos', 'Freckles', 'Tan Lines', 'Pale Skin', 'Dark Skin',
    'Oiled Body', 'Sweaty', 'Hairy', 'Hairy Pussy', 'Trimmed Pussy',
    'Shaved Pussy', 'Landing Strip', 'Bush', 'Innie Pussy', 'Outie Pussy',
    'Large Labia', 'Pregnant', 'Lactating', 'Big Lips', 'DSL', 'Braces',
    'Gap Teeth',
    // Danbooru additions
    'Full Body Tattoo', 'Piercing', 'Piercings', 'Nipple Piercing',
    'Tongue Piercing', 'Belly Piercing', 'Genital Piercing', 'Beauty Mark',
    'Mole', 'Glasses'
  ],
  'Genitalia': [
    'Big Dick', 'Monster Cock', 'BWC', 'BBC', 'Average Dick', 'Small Dick',
    'Curved Dick', 'Thick Dick', 'Uncut', 'Circumcised', 'Veiny Dick',
    'Big Balls', 'Tight Pussy', 'Wet Pussy', 'Pink Pussy', 'Puffy Pussy',
    'Meaty Pussy', 'Gaping Pussy',
    // Danbooru additions
    'Penis', 'Erection', 'Huge Cock', 'Big Cock'
  ],

  // === POSITIONS ===
  'Positions': [
    'Missionary', 'Doggy Style', 'Cowgirl', 'Reverse Cowgirl', 'Spooning',
    'Standing', 'Prone Bone', 'Side Fuck', 'Sideways', 'Legs Up', 'Pile Driver',
    'Amazon', 'Face Sitting', '69', 'Suspended', 'Against Wall', 'On Table',
    'Bent Over', 'Lotus', 'Scissoring', 'Kneeling', 'On Knees', 'Face Down',
    'Oral', 'Solo', 'Non-Sexual', 'Teasing', 'Kissing', 'Undressing',
    // Danbooru additions
    'From Behind', 'Girl On Top', 'Side By Side', 'Mating Press',
    'Piledriver', 'Straddling', 'Lap Sitting', 'All Fours', 'On Back'
  ],

  // === ACTIVITIES & ACTS ===
  'Acts': [
    'Vaginal', 'Handjob', 'Fingering', 'Fisting', 'Masturbation',
    'Mutual Masturbation', 'Squirting', 'Creampie', 'Double Penetration',
    'Triple Penetration', 'Gangbang', 'Orgy', 'Lesbian', 'Gay', 'Bisexual',
    'Straight', 'Titfuck', 'Footjob', 'Grinding', 'Dry Humping', 'Kissing',
    'Making Out', 'Foreplay', 'Teasing', 'Stripping', 'Lap Dance', 'Massage',
    'Oiled',
    // Danbooru additions
    'Sex', 'Vaginal Penetration', 'Assjob', 'Thighjob', 'Tribbing',
    'French Kiss', 'Groping', 'Interracial', 'Airtight', 'Orgasm'
  ],
  'Oral': [
    'Blowjob', 'Deepthroat', 'Face Fuck', 'Gagging', 'Ball Sucking',
    'Cunnilingus', 'Pussy Eating', 'Rimjob', 'Ass Licking', 'Double Blowjob',
    'Sloppy Blowjob', 'POV Blowjob', 'Throatpie', 'Swallow', 'Spitting',
    // Danbooru additions
    'Fellatio', 'Irrumatio', 'Facefuck', 'Pussy Licking', 'Anilingus', 'Rimming'
  ],
  'Anal': [
    'Anal', 'Anal Creampie', 'Anal Gape', 'ATM', 'Double Anal', 'Anal Fisting',
    'Anal Toys', 'Butt Plug', 'Anal Beads', 'Anal Fingering', 'First Anal',
    'Rough Anal', 'Painal', 'Prolapse', 'Enema',
    // Danbooru additions
    'Anal Penetration'
  ],
  'Finishing': [
    'Cumshot', 'Facial', 'Cum in Mouth', 'Cum on Tits', 'Cum on Ass',
    'Cum on Feet', 'Cum on Body', 'Creampie', 'Anal Creampie',
    'Multiple Cumshots', 'Multiple Creampies', 'Cum Swallow', 'Cum Play',
    'Cum Kiss', 'Snowball', 'Gokkun', 'Bukkake', 'Cum Covered',
    'Internal Cumshot', 'Throatpie', 'Pull Out', 'No Cumshot', 'Female Orgasm',
    'Male Orgasm', 'Squirt', 'Cum Drip',
    // Danbooru additions
    'Cum', 'Ejaculation', 'Cum On Face', 'Cum Inside', 'Cumdrip', 'Cum Swap',
    'Snowballing', 'Female Ejaculation'
  ],

  // === PARTICIPANTS ===
  'Participant Count': [
    'Solo', 'Couple', 'Threesome', 'Foursome', 'Fivesome', 'Group', 'MFF',
    'MMF', 'FFF', 'MMM', 'MMMF', 'MMFF', 'Gangbang', 'Orgy', 'Bukkake',
    // Danbooru additions
    'Solo Female', 'Solo Male', 'Lesbian', 'Gay', 'MF', 'Hetero',
    'Multiple Girls', 'Multiple Boys', 'Group Sex'
  ],

  // === SETTINGS ===
  'Settings': [
    'Bedroom', 'Living Room', 'Kitchen', 'Bathroom', 'Shower', 'Bath', 'Pool',
    'Outdoors', 'Beach', 'Garden', 'Car', 'Public', 'Office', 'Gym', 'Hotel',
    'Couch', 'Stairs', 'Balcony', 'Jacuzzi', 'Sauna', 'Studio Set', 'Dungeon',
    'Locker Room', 'Dorm Room', 'Camping', 'Forest',
    // Danbooru additions
    'Bed', 'Bathtub', 'Sofa', 'Desk', 'Outdoor', 'Outside', 'Poolside',
    'Swimming Pool', 'Vehicle Interior', 'Hotel Room', 'Nature', 'Classroom',
    'Prison', 'Massage Parlor', 'Strip Club', 'Stage'
  ],

  // === CAMERA & POV ===
  'Camera': [
    // New category from Danbooru for JoyTag compatibility
    'POV', 'First Person View', 'Close-Up', 'Selfie', 'Eye Contact',
    'Looking At Viewer', 'Overhead', 'From Above', 'From Below', 'Side View',
    'From Side', 'Wide Shot', 'Medium Shot', 'Extreme Close-Up'
  ],

  // === PRODUCTION ===
  'Production Style': [
    'Professional', 'Amateur', 'Homemade', 'POV', 'Gonzo', 'Glamcore', 'VR',
    '4K', 'HD', 'Casting', 'Behind the Scenes', 'Compilation', 'Music Video',
    'Interview', 'Documentary', 'Solo', 'Selfie', 'Webcam', 'OnlyFans', 'Fansly',
    // Danbooru additions
    'Photo', 'Realistic', 'Photorealistic', 'High Resolution', 'Best Quality'
  ],

  // === CLOTHING ===
  'Clothing': [
    'Lingerie', 'Stockings', 'Thigh Highs', 'Pantyhose', 'High Heels', 'Boots',
    'Bikini', 'Swimsuit', 'Uniform', 'Schoolgirl', 'Nurse', 'Maid', 'Secretary',
    'Cheerleader', 'Cosplay', 'Latex', 'Leather', 'Lace', 'Corset',
    'Garter Belt', 'Thong', 'G-String', 'Bodystocking', 'Naked', 'Topless',
    'Yoga Pants', 'Leggings', 'Shorts', 'Skirt', 'Dress', 'Glasses', 'Choker',
    'Collar',
    // Danbooru additions
    'Nude', 'Bottomless', 'Underwear', 'Panties', 'Bra', 'Fishnet', 'Bodysuit',
    'Miniskirt', 'Jeans', 'School Uniform', 'Nurse Outfit', 'Maid Outfit',
    'Bunny Outfit', 'One-Piece Swimsuit', 'Wet Clothes', 'Blindfold', 'Mask',
    'Heels'
  ],

  // === KINKS & FETISH ===
  'Kinks': [
    'BDSM', 'Bondage', 'Rope Bondage', 'Handcuffs', 'Blindfold', 'Gag',
    'Ball Gag', 'Spanking', 'Slapping', 'Choking', 'Hair Pulling', 'Domination',
    'Submission', 'Femdom', 'Maledom', 'Humiliation', 'Degradation', 'Rough',
    'Hardcore', 'Gentle', 'Passionate', 'Romantic', 'Sensual', 'Foot Fetish',
    'Foot Worship', 'Feet', 'Toe Sucking', 'Pantie Stuffing', 'Spit',
    'Face Slapping', 'Pegging', 'Strap-On', 'Cuckold', 'Hotwife', 'Voyeur',
    'Exhibitionist', 'Caught', 'JOI', 'CEI', 'Edging', 'Ruined Orgasm',
    'Multiple Orgasms', 'Forced Orgasm', 'Orgasm Denial', 'Vibrator', 'Dildo',
    'Toy Play', 'Machine', 'Double Dildo',
    // Danbooru additions
    'Tied Up', 'Restrained', 'Dominant', 'Submissive', 'Roleplay', 'Step Fantasy',
    'Strapon', 'Facesitting', 'Gaping', 'Toys', 'Sex Toy', 'Oiled', 'Oil',
    'Wet', 'Drool', 'Gagging', 'Barefoot', 'Ass Worship', 'Breast Worship',
    'Foot Focus', 'Ass Focus', 'Breast Focus'
  ],

  // === INTENSITY & MOOD ===
  'Intensity': [
    // New category from Danbooru for JoyTag compatibility
    'Rough', 'Rough Sex', 'Gentle', 'Passionate', 'Romantic', 'Aggressive',
    'Hard', 'Fast', 'Slow', 'Sensual', 'Teasing', 'Intense', 'Soft', 'Tender'
  ],

  // === EXPRESSIONS & REACTIONS ===
  'Expression': [
    // New category from Danbooru for JoyTag compatibility
    'Ahegao', 'Open Mouth', 'Tongue Out', 'Moaning', 'Screaming', 'Afterglow',
    'Exhausted', 'Smiling', 'Happy', 'Seductive', 'Shy', 'Embarrassed',
    'Crying', 'Tears', 'O-Face', 'Pleasure', 'Ecstasy', 'Bliss',
    'Rolling Eyes', 'Trembling', 'Biting Lip', 'Gasping'
  ],

  // === SCENARIO ===
  'Scenario': [
    'Stepmom', 'Stepdad', 'Stepsister', 'Stepbrother', 'Stepfamily', 'Boss',
    'Employee', 'Teacher', 'Student', 'Babysitter', 'Neighbor', 'Roommate',
    'Best Friend', 'Ex Girlfriend', 'Stranger', 'Delivery Guy', 'Plumber',
    'Doctor', 'Patient', 'Massage Therapist', 'Personal Trainer', 'Landlord',
    'Sugar Daddy', 'Sugar Baby', 'Escort', 'Stripper', 'Bride', 'Wedding',
    'Cheating', 'Affair', 'First Time', 'Virgin', 'Seduction', 'Blackmail',
    'Revenge', 'Punishment', 'Wake Up', 'Morning Sex', 'Quickie', 'Date Night',
    'Pick Up', 'Public Sex', 'Risky', 'Party', 'Truth or Dare',
    // Danbooru additions
    'Voyeurism', 'Exhibitionism', 'Cuckolding'
  ]
};

// Category display order - organized by semantic grouping
const CATEGORY_ORDER = [
  // Appearance (body & looks)
  'Body Type', 'Ethnicity', 'Hair Color', 'Hair Style', 'Eye Color',
  'Age Group', 'Breast Size', 'Body Features', 'Genitalia',
  // Actions & positions
  'Positions', 'Acts', 'Oral', 'Anal', 'Finishing',
  // Participants
  'Participant Count',
  // Context
  'Settings', 'Camera', 'Production Style', 'Clothing',
  // Mood & reaction
  'Intensity', 'Expression', 'Kinks', 'Scenario',
  // JoyTag extended categories
  'Franchise',       // Character/series tags (touhou, fate, etc.)
  'Art Style',       // Drawing/photo styles (monochrome, sketch, etc.)
  'JoyTag General',  // Catch-all for remaining uncategorized JoyTag tags
];

/**
 * Seeds default NSFW tags into the database if none exist.
 * Called on API startup to ensure tags are available.
 */
export async function seedTags(): Promise<void> {
  try {
    // Check if tags already exist
    const [{ value: tagCount }] = await db
      .select({ value: count() })
      .from(schema.tags);

    if (tagCount > 0) {
      console.log(`Tags already seeded (${tagCount} tags exist). Use updateTags() to add new tags.`);
      return;
    }

    console.log('Seeding default tags...');

    // Insert categories first
    const categoryIds: Record<string, number> = {};

    for (let i = 0; i < CATEGORY_ORDER.length; i++) {
      const categoryName = CATEGORY_ORDER[i];
      const [inserted] = await db
        .insert(schema.tagCategories)
        .values({
          name: categoryName,
          displayOrder: i + 1
        })
        .returning({ id: schema.tagCategories.id });

      categoryIds[categoryName] = inserted.id;
    }

    // Insert tags for each category
    let totalTags = 0;
    for (const [categoryName, tagNames] of Object.entries(TAG_SEED_DATA)) {
      const categoryId = categoryIds[categoryName];
      if (!categoryId) {
        console.warn(`Category "${categoryName}" not found, skipping tags`);
        continue;
      }

      const tagValues = tagNames.map((name, index) => ({
        categoryId,
        name,
        displayOrder: index + 1
      }));

      await db.insert(schema.tags).values(tagValues);
      totalTags += tagNames.length;
    }

    console.log(`Seeded ${CATEGORY_ORDER.length} categories and ${totalTags} tags`);
  } catch (error) {
    console.error('Failed to seed tags:', error);
    // Don't throw - allow API to start even if seeding fails
  }
}

/**
 * Incrementally update tags - adds new categories and tags without removing existing ones.
 * Use this to add Danbooru/JoyTag compatible tags to an existing database.
 */
export async function updateTags(): Promise<{
  newCategories: number;
  newTags: number;
  existingCategories: number;
  existingTags: number;
}> {
  const stats = { newCategories: 0, newTags: 0, existingCategories: 0, existingTags: 0 };

  try {
    console.log('Updating tags with Danbooru/JoyTag compatible taxonomy...');

    // Get existing categories
    const existingCategories = await db
      .select({ id: schema.tagCategories.id, name: schema.tagCategories.name })
      .from(schema.tagCategories);

    const categoryMap: Record<string, number> = {};
    for (const cat of existingCategories) {
      categoryMap[cat.name] = cat.id;
    }

    // Add missing categories
    const maxOrder = existingCategories.length;
    for (let i = 0; i < CATEGORY_ORDER.length; i++) {
      const categoryName = CATEGORY_ORDER[i];
      if (!categoryMap[categoryName]) {
        const [inserted] = await db
          .insert(schema.tagCategories)
          .values({
            name: categoryName,
            displayOrder: maxOrder + i + 1
          })
          .returning({ id: schema.tagCategories.id });

        categoryMap[categoryName] = inserted.id;
        stats.newCategories++;
        console.log(`  Added category: ${categoryName}`);
      } else {
        stats.existingCategories++;
      }
    }

    // Get existing tags per category
    const existingTags = await db
      .select({
        id: schema.tags.id,
        name: schema.tags.name,
        categoryId: schema.tags.categoryId
      })
      .from(schema.tags);

    const tagsByCategory: Record<number, Set<string>> = {};
    for (const tag of existingTags) {
      if (!tagsByCategory[tag.categoryId]) {
        tagsByCategory[tag.categoryId] = new Set();
      }
      tagsByCategory[tag.categoryId].add(tag.name.toLowerCase());
    }

    // Add missing tags to each category
    for (const [categoryName, tagNames] of Object.entries(TAG_SEED_DATA)) {
      const categoryId = categoryMap[categoryName];
      if (!categoryId) {
        console.warn(`  Category "${categoryName}" not found, skipping`);
        continue;
      }

      const existingTagsInCategory = tagsByCategory[categoryId] || new Set();
      const maxTagOrder = existingTagsInCategory.size;

      const newTagValues: Array<{ categoryId: number; name: string; displayOrder: number }> = [];

      for (let i = 0; i < tagNames.length; i++) {
        const tagName = tagNames[i];
        if (!existingTagsInCategory.has(tagName.toLowerCase())) {
          newTagValues.push({
            categoryId,
            name: tagName,
            displayOrder: maxTagOrder + newTagValues.length + 1
          });
        } else {
          stats.existingTags++;
        }
      }

      if (newTagValues.length > 0) {
        await db.insert(schema.tags).values(newTagValues);
        stats.newTags += newTagValues.length;
        console.log(`  Added ${newTagValues.length} tags to ${categoryName}`);
      }
    }

    console.log(`Update complete: ${stats.newCategories} new categories, ${stats.newTags} new tags`);
    console.log(`  (${stats.existingCategories} categories and ${stats.existingTags} tags already existed)`);

    return stats;
  } catch (error) {
    console.error('Failed to update tags:', error);
    throw error;
  }
}

/**
 * Force reseed all tags - WARNING: This clears all existing tags!
 * Only use if you want to completely reset the tag database.
 */
export async function reseedTags(): Promise<void> {
  console.log('WARNING: Clearing all existing tags and reseeding...');

  try {
    // Delete all existing tags first (cascade will handle junction tables)
    await db.delete(schema.tags);
    await db.delete(schema.tagCategories);

    console.log('Cleared existing tags');

    // Now run normal seed
    // Reset count check by calling implementation directly
    console.log('Seeding fresh tags...');

    const categoryIds: Record<string, number> = {};

    for (let i = 0; i < CATEGORY_ORDER.length; i++) {
      const categoryName = CATEGORY_ORDER[i];
      const [inserted] = await db
        .insert(schema.tagCategories)
        .values({
          name: categoryName,
          displayOrder: i + 1
        })
        .returning({ id: schema.tagCategories.id });

      categoryIds[categoryName] = inserted.id;
    }

    let totalTags = 0;
    for (const [categoryName, tagNames] of Object.entries(TAG_SEED_DATA)) {
      const categoryId = categoryIds[categoryName];
      if (!categoryId) {
        console.warn(`Category "${categoryName}" not found, skipping tags`);
        continue;
      }

      const tagValues = tagNames.map((name, index) => ({
        categoryId,
        name,
        displayOrder: index + 1
      }));

      await db.insert(schema.tags).values(tagValues);
      totalTags += tagNames.length;
    }

    console.log(`Reseeded ${CATEGORY_ORDER.length} categories and ${totalTags} tags`);
  } catch (error) {
    console.error('Failed to reseed tags:', error);
    throw error;
  }
}
