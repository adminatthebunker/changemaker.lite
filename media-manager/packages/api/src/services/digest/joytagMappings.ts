/**
 * JoyTag to Taxonomy Mappings
 *
 * Maps Danbooru-style tags from JoyTag to the internal tag system.
 * Provides direct mappings for high-priority tags and category inference for unmapped tags.
 */

export interface MappedTag {
  category: string;
  value: string;
  /** Confidence multiplier (0-1) for this mapping */
  confidenceMultiplier?: number;
}

/**
 * Direct mapping from Danbooru tags to internal categories.
 * Format: danbooru_tag => { category, value }
 *
 * Tags use Danbooru naming convention (underscores instead of spaces).
 */
export const DANBOORU_TO_TAXONOMY: Record<string, MappedTag> = {
  // === PARTICIPANT COUNT ===
  // NOTE: When both 1girl AND 1boy are detected together, they are combined into 'mf'
  // in defaultPrompts.ts (combo detection logic in buildSynthesisPrompt)
  '1girl': { category: 'participants', value: 'solo female' },
  '1boy': { category: 'participants', value: 'solo male' },
  '2girls': { category: 'participants', value: 'lesbian' },
  '2boys': { category: 'participants', value: 'gay' },
  '3girls': { category: 'participants', value: 'group' },
  'multiple_girls': { category: 'participants', value: 'group' },
  'multiple_boys': { category: 'participants', value: 'group' },
  'group_sex': { category: 'participants', value: 'group' },
  'threesome': { category: 'participants', value: 'threesome' },
  'foursome': { category: 'participants', value: 'foursome' },
  'gangbang': { category: 'participants', value: 'gangbang' },
  'orgy': { category: 'participants', value: 'orgy' },
  // Direct MF mappings (rare in JoyTag output but supported)
  '1boy_1girl': { category: 'participants', value: 'mf' },
  '1girl_1boy': { category: 'participants', value: 'mf' },
  'hetero': { category: 'participants', value: 'mf' },
  'heterosexual': { category: 'participants', value: 'mf' },

  // Male presence indicators (used in combo detection with 1girl)
  // NOTE: penis + 1girl (no 1boy) is combined into 'mf' by defaultPrompts.ts
  'penis': { category: 'body', value: 'penis' },
  'erection': { category: 'body', value: 'penis' },

  // === POSITIONS ===
  'doggystyle': { category: 'position', value: 'doggy style' },
  'doggy_style': { category: 'position', value: 'doggy style' },
  'from_behind': { category: 'position', value: 'doggy style' },
  'missionary': { category: 'position', value: 'missionary' },
  'missionary_position': { category: 'position', value: 'missionary' },
  'cowgirl_position': { category: 'position', value: 'cowgirl' },
  'girl_on_top': { category: 'position', value: 'cowgirl' },
  'reverse_cowgirl': { category: 'position', value: 'reverse cowgirl' },
  'reverse_cowgirl_position': { category: 'position', value: 'reverse cowgirl' },
  'prone_bone': { category: 'position', value: 'prone bone' },
  'standing_sex': { category: 'position', value: 'standing' },
  'standing': { category: 'position', value: 'standing' },
  'spooning': { category: 'position', value: 'side by side' },
  'spoons': { category: 'position', value: 'side by side' },
  'side_by_side': { category: 'position', value: 'side by side' },
  '69': { category: 'position', value: '69' },
  'sixty-nine': { category: 'position', value: '69' },
  'amazon_position': { category: 'position', value: 'amazon' },
  'lotus_position': { category: 'position', value: 'lotus' },
  'mating_press': { category: 'position', value: 'mating press' },
  'suspended_congress': { category: 'position', value: 'suspended' },
  'pile_driver': { category: 'position', value: 'piledriver' },
  'straddling': { category: 'position', value: 'straddling' },
  'lap_sitting': { category: 'position', value: 'lap sitting' },
  'kneeling': { category: 'position', value: 'kneeling' },
  'all_fours': { category: 'position', value: 'all fours' },
  'on_back': { category: 'position', value: 'on back' },
  'bent_over': { category: 'position', value: 'bent over' },

  // === ORAL ===
  'fellatio': { category: 'activity', value: 'blowjob' },
  'blowjob': { category: 'activity', value: 'blowjob' },
  'oral': { category: 'activity', value: 'oral' },
  'deepthroat': { category: 'activity', value: 'deepthroat' },
  'deep_throat': { category: 'activity', value: 'deepthroat' },
  'irrumatio': { category: 'activity', value: 'facefuck' },
  'face_fuck': { category: 'activity', value: 'facefuck' },
  'cunnilingus': { category: 'activity', value: 'cunnilingus' },
  'pussy_licking': { category: 'activity', value: 'cunnilingus' },
  'anilingus': { category: 'activity', value: 'rimming' },
  'rimjob': { category: 'activity', value: 'rimming' },

  // === PENETRATION ===
  'vaginal': { category: 'activity', value: 'vaginal' },
  'vaginal_penetration': { category: 'activity', value: 'vaginal' },
  'sex': { category: 'activity', value: 'sex' },
  'anal': { category: 'activity', value: 'anal' },
  'anal_penetration': { category: 'activity', value: 'anal' },
  'double_penetration': { category: 'activity', value: 'double penetration' },
  'triple_penetration': { category: 'activity', value: 'triple penetration' },
  'airtight': { category: 'activity', value: 'airtight' },

  // === MANUAL ===
  'handjob': { category: 'activity', value: 'handjob' },
  'hand_job': { category: 'activity', value: 'handjob' },
  'fingering': { category: 'activity', value: 'fingering' },
  'fisting': { category: 'activity', value: 'fisting' },
  'masturbation': { category: 'activity', value: 'masturbation' },
  'mutual_masturbation': { category: 'activity', value: 'mutual masturbation' },

  // === OTHER ACTS ===
  'paizuri': { category: 'activity', value: 'titfuck' },
  'titfuck': { category: 'activity', value: 'titfuck' },
  'titjob': { category: 'activity', value: 'titfuck' },
  'footjob': { category: 'activity', value: 'footjob' },
  'assjob': { category: 'activity', value: 'assjob' },
  'thighjob': { category: 'activity', value: 'thighjob' },
  'tribadism': { category: 'activity', value: 'tribbing' },
  'scissoring': { category: 'activity', value: 'scissoring' },
  'kissing': { category: 'activity', value: 'kissing' },
  'french_kiss': { category: 'activity', value: 'french kiss' },
  'groping': { category: 'activity', value: 'groping' },
  'spanking': { category: 'activity', value: 'spanking' },

  // === FINISHES ===
  'cum': { category: 'activity', value: 'cumshot' },
  'cumshot': { category: 'activity', value: 'cumshot' },
  'ejaculation': { category: 'activity', value: 'cumshot' },
  'facial': { category: 'activity', value: 'facial' },
  'cum_on_face': { category: 'activity', value: 'facial' },
  'cum_in_mouth': { category: 'activity', value: 'cum in mouth' },
  'cum_on_body': { category: 'activity', value: 'cum on body' },
  'cum_on_breasts': { category: 'activity', value: 'cum on tits' },
  'cum_on_ass': { category: 'activity', value: 'cum on ass' },
  'creampie': { category: 'activity', value: 'creampie' },
  'anal_creampie': { category: 'activity', value: 'anal creampie' },
  'cum_inside': { category: 'activity', value: 'creampie' },
  'internal_cumshot': { category: 'activity', value: 'creampie' },
  'cumdrip': { category: 'activity', value: 'cum drip' },
  'cum_drip': { category: 'activity', value: 'cum drip' },
  'swallowing': { category: 'activity', value: 'swallow' },
  'cum_swap': { category: 'activity', value: 'cum swap' },
  'snowballing': { category: 'activity', value: 'snowballing' },

  // === HAIR COLOR ===
  'blonde_hair': { category: 'appearance', value: 'blonde' },
  'brunette': { category: 'appearance', value: 'brunette' },
  'brown_hair': { category: 'appearance', value: 'brunette' },
  'black_hair': { category: 'appearance', value: 'black hair' },
  'red_hair': { category: 'appearance', value: 'redhead' },
  'redhead': { category: 'appearance', value: 'redhead' },
  'pink_hair': { category: 'appearance', value: 'pink hair' },
  'blue_hair': { category: 'appearance', value: 'blue hair' },
  'purple_hair': { category: 'appearance', value: 'purple hair' },
  'green_hair': { category: 'appearance', value: 'green hair' },
  'white_hair': { category: 'appearance', value: 'white hair' },
  'grey_hair': { category: 'appearance', value: 'grey hair' },
  'multicolored_hair': { category: 'appearance', value: 'multicolor hair' },
  'two-tone_hair': { category: 'appearance', value: 'two-tone hair' },

  // === HAIR LENGTH/STYLE ===
  'long_hair': { category: 'appearance', value: 'long hair' },
  'short_hair': { category: 'appearance', value: 'short hair' },
  'medium_hair': { category: 'appearance', value: 'medium hair' },
  'very_long_hair': { category: 'appearance', value: 'very long hair' },
  'ponytail': { category: 'appearance', value: 'ponytail' },
  'twintails': { category: 'appearance', value: 'pigtails' },
  'pigtails': { category: 'appearance', value: 'pigtails' },
  'braided_hair': { category: 'appearance', value: 'braids' },
  'braid': { category: 'appearance', value: 'braids' },
  'curly_hair': { category: 'appearance', value: 'curly hair' },
  'straight_hair': { category: 'appearance', value: 'straight hair' },
  'wavy_hair': { category: 'appearance', value: 'wavy hair' },

  // === BODY TYPE ===
  'large_breasts': { category: 'body type', value: 'big tits' },
  'huge_breasts': { category: 'body type', value: 'huge tits' },
  'gigantic_breasts': { category: 'body type', value: 'huge tits' },
  'medium_breasts': { category: 'body type', value: 'medium tits' },
  'small_breasts': { category: 'body type', value: 'small tits' },
  'flat_chest': { category: 'body type', value: 'flat chest' },
  'big_ass': { category: 'body type', value: 'big ass' },
  'huge_ass': { category: 'body type', value: 'huge ass' },
  'thick_thighs': { category: 'body type', value: 'thick thighs' },
  'wide_hips': { category: 'body type', value: 'wide hips' },
  'curvy': { category: 'body type', value: 'curvy' },
  'slim': { category: 'body type', value: 'slim' },
  'slender': { category: 'body type', value: 'slim' },
  'skinny': { category: 'body type', value: 'skinny' },
  'petite': { category: 'body type', value: 'petite' },
  'plump': { category: 'body type', value: 'plump' },
  'chubby': { category: 'body type', value: 'chubby' },
  'fat': { category: 'body type', value: 'bbw' },
  'bbw': { category: 'body type', value: 'bbw' },
  'muscular': { category: 'body type', value: 'muscular' },
  'muscular_female': { category: 'body type', value: 'muscular' },
  'abs': { category: 'body type', value: 'fit' },
  'toned': { category: 'body type', value: 'fit' },
  'athletic': { category: 'body type', value: 'athletic' },
  'tall': { category: 'body type', value: 'tall' },
  'short': { category: 'body type', value: 'short' },

  // === AGE/TYPE ===
  'milf': { category: 'performer type', value: 'milf' },
  'mature': { category: 'performer type', value: 'mature' },
  'gilf': { category: 'performer type', value: 'gilf' },
  'teen': { category: 'performer type', value: 'teen' },
  'young': { category: 'performer type', value: 'young' },
  'college': { category: 'performer type', value: 'college' },
  'cougar': { category: 'performer type', value: 'cougar' },
  'dilf': { category: 'performer type', value: 'dilf' },

  // === SKIN/ETHNICITY ===
  'dark_skin': { category: 'appearance', value: 'dark skin' },
  'dark-skinned_female': { category: 'appearance', value: 'dark skin' },
  'dark-skinned_male': { category: 'appearance', value: 'dark skin' },
  'pale_skin': { category: 'appearance', value: 'pale skin' },
  'tan': { category: 'appearance', value: 'tan' },
  'tanned': { category: 'appearance', value: 'tan' },
  'interracial': { category: 'activity', value: 'interracial' },

  // === BODY MODS ===
  'tattoo': { category: 'appearance', value: 'tattoo' },
  'tattoos': { category: 'appearance', value: 'tattoos' },
  'full_body_tattoo': { category: 'appearance', value: 'full body tattoo' },
  'piercing': { category: 'appearance', value: 'piercing' },
  'piercings': { category: 'appearance', value: 'piercings' },
  'nipple_piercing': { category: 'appearance', value: 'nipple piercing' },
  'tongue_piercing': { category: 'appearance', value: 'tongue piercing' },
  'navel_piercing': { category: 'appearance', value: 'belly piercing' },
  'genital_piercing': { category: 'appearance', value: 'genital piercing' },

  // === EYE COLOR ===
  'blue_eyes': { category: 'appearance', value: 'blue eyes' },
  'green_eyes': { category: 'appearance', value: 'green eyes' },
  'brown_eyes': { category: 'appearance', value: 'brown eyes' },
  'hazel_eyes': { category: 'appearance', value: 'hazel eyes' },

  // === FACIAL FEATURES ===
  'freckles': { category: 'appearance', value: 'freckles' },
  'mole': { category: 'appearance', value: 'beauty mark' },
  'beauty_mark': { category: 'appearance', value: 'beauty mark' },
  'glasses': { category: 'appearance', value: 'glasses' },

  // === CLOTHING STATE ===
  'nude': { category: 'clothing', value: 'nude' },
  'naked': { category: 'clothing', value: 'nude' },
  'topless': { category: 'clothing', value: 'topless' },
  'bottomless': { category: 'clothing', value: 'bottomless' },
  'lingerie': { category: 'clothing', value: 'lingerie' },
  'bikini': { category: 'clothing', value: 'bikini' },
  'underwear': { category: 'clothing', value: 'underwear' },
  'panties': { category: 'clothing', value: 'panties' },
  'bra': { category: 'clothing', value: 'bra' },
  'stockings': { category: 'clothing', value: 'stockings' },
  'thighhighs': { category: 'clothing', value: 'thigh highs' },
  'garter_belt': { category: 'clothing', value: 'garter belt' },
  'high_heels': { category: 'clothing', value: 'heels' },
  'boots': { category: 'clothing', value: 'boots' },
  'fishnet': { category: 'clothing', value: 'fishnet' },
  'bodysuit': { category: 'clothing', value: 'bodysuit' },
  'corset': { category: 'clothing', value: 'corset' },
  'dress': { category: 'clothing', value: 'dress' },
  'skirt': { category: 'clothing', value: 'skirt' },
  'miniskirt': { category: 'clothing', value: 'miniskirt' },
  'shorts': { category: 'clothing', value: 'shorts' },
  'jeans': { category: 'clothing', value: 'jeans' },
  'uniform': { category: 'clothing', value: 'uniform' },
  'cosplay': { category: 'clothing', value: 'cosplay' },
  'maid': { category: 'clothing', value: 'maid outfit' },
  'school_uniform': { category: 'clothing', value: 'school uniform' },
  'nurse': { category: 'clothing', value: 'nurse outfit' },
  'cheerleader': { category: 'clothing', value: 'cheerleader' },
  'bunny_girl': { category: 'clothing', value: 'bunny outfit' },
  'swimsuit': { category: 'clothing', value: 'swimsuit' },
  'one-piece_swimsuit': { category: 'clothing', value: 'one-piece swimsuit' },
  'wet_clothes': { category: 'clothing', value: 'wet clothes' },
  'collar': { category: 'clothing', value: 'collar' },
  'choker': { category: 'clothing', value: 'choker' },
  'blindfold': { category: 'clothing', value: 'blindfold' },
  'mask': { category: 'clothing', value: 'mask' },

  // === SETTINGS ===
  'bedroom': { category: 'setting', value: 'bedroom' },
  'bed': { category: 'setting', value: 'bedroom' },
  'bathroom': { category: 'setting', value: 'bathroom' },
  'shower': { category: 'setting', value: 'shower' },
  'bathtub': { category: 'setting', value: 'bathtub' },
  'kitchen': { category: 'setting', value: 'kitchen' },
  'living_room': { category: 'setting', value: 'living room' },
  'couch': { category: 'setting', value: 'couch' },
  'sofa': { category: 'setting', value: 'couch' },
  'office': { category: 'setting', value: 'office' },
  'desk': { category: 'setting', value: 'office' },
  'outdoors': { category: 'setting', value: 'outdoor' },
  'outside': { category: 'setting', value: 'outdoor' },
  'beach': { category: 'setting', value: 'beach' },
  'pool': { category: 'setting', value: 'pool' },
  'poolside': { category: 'setting', value: 'pool' },
  'swimming_pool': { category: 'setting', value: 'pool' },
  'car': { category: 'setting', value: 'car' },
  'vehicle_interior': { category: 'setting', value: 'car' },
  'gym': { category: 'setting', value: 'gym' },
  'locker_room': { category: 'setting', value: 'locker room' },
  'hotel_room': { category: 'setting', value: 'hotel' },
  'hotel': { category: 'setting', value: 'hotel' },
  'balcony': { category: 'setting', value: 'balcony' },
  'garden': { category: 'setting', value: 'garden' },
  'forest': { category: 'setting', value: 'nature' },
  'nature': { category: 'setting', value: 'nature' },
  'public': { category: 'setting', value: 'public' },
  'classroom': { category: 'setting', value: 'classroom' },
  'prison': { category: 'setting', value: 'prison' },
  'dungeon': { category: 'setting', value: 'dungeon' },
  'massage_parlor': { category: 'setting', value: 'massage' },
  'strip_club': { category: 'setting', value: 'strip club' },
  'stage': { category: 'setting', value: 'stage' },

  // === CAMERA/POV ===
  'pov': { category: 'camera', value: 'pov' },
  'first_person_view': { category: 'camera', value: 'pov' },
  'close-up': { category: 'camera', value: 'close-up' },
  'selfie': { category: 'camera', value: 'selfie' },
  'looking_at_viewer': { category: 'camera', value: 'eye contact' },
  'eye_contact': { category: 'camera', value: 'eye contact' },
  'from_above': { category: 'camera', value: 'overhead' },
  'from_below': { category: 'camera', value: 'from below' },
  'from_side': { category: 'camera', value: 'side view' },

  // === INTENSITY/MOOD ===
  'rough': { category: 'intensity', value: 'rough' },
  'rough_sex': { category: 'intensity', value: 'rough' },
  'gentle': { category: 'intensity', value: 'gentle' },
  'passionate': { category: 'intensity', value: 'passionate' },
  'romantic': { category: 'intensity', value: 'romantic' },
  'aggressive': { category: 'intensity', value: 'aggressive' },
  'hard': { category: 'intensity', value: 'hard' },
  'fast': { category: 'intensity', value: 'fast' },
  'slow': { category: 'intensity', value: 'slow' },
  'sensual': { category: 'intensity', value: 'sensual' },
  'teasing': { category: 'intensity', value: 'teasing' },

  // === KINK/FETISH ===
  'bdsm': { category: 'kink', value: 'bdsm' },
  'bondage': { category: 'kink', value: 'bondage' },
  'handcuffs': { category: 'kink', value: 'handcuffs' },
  'rope': { category: 'kink', value: 'rope bondage' },
  'tied_up': { category: 'kink', value: 'tied up' },
  'restrained': { category: 'kink', value: 'restrained' },
  'dominant': { category: 'kink', value: 'dominant' },
  'submissive': { category: 'kink', value: 'submissive' },
  'femdom': { category: 'kink', value: 'femdom' },
  'maledom': { category: 'kink', value: 'maledom' },
  'humiliation': { category: 'kink', value: 'humiliation' },
  'degradation': { category: 'kink', value: 'degradation' },
  'role_play': { category: 'kink', value: 'roleplay' },
  'voyeurism': { category: 'kink', value: 'voyeur' },
  'exhibitionism': { category: 'kink', value: 'exhibitionist' },
  'cuckolding': { category: 'kink', value: 'cuckold' },
  'hotwife': { category: 'kink', value: 'hotwife' },
  'cheating': { category: 'kink', value: 'cheating' },
  'incest': { category: 'kink', value: 'step fantasy' },
  'step_fantasy': { category: 'kink', value: 'step fantasy' },
  'strap-on': { category: 'kink', value: 'strapon' },
  'strapon': { category: 'kink', value: 'strapon' },
  'pegging': { category: 'kink', value: 'pegging' },
  'face_sitting': { category: 'kink', value: 'facesitting' },
  'facesitting': { category: 'kink', value: 'facesitting' },
  'squirting': { category: 'kink', value: 'squirting' },
  'female_ejaculation': { category: 'kink', value: 'squirting' },
  'gaping': { category: 'kink', value: 'gaping' },
  'prolapse': { category: 'kink', value: 'prolapse' },
  'toy': { category: 'kink', value: 'toys' },
  'sex_toy': { category: 'kink', value: 'toys' },
  'dildo': { category: 'kink', value: 'dildo' },
  'vibrator': { category: 'kink', value: 'vibrator' },
  'butt_plug': { category: 'kink', value: 'butt plug' },
  'oiled': { category: 'kink', value: 'oiled' },
  'oil': { category: 'kink', value: 'oiled' },
  'wet': { category: 'kink', value: 'wet' },
  'spit': { category: 'kink', value: 'spit' },
  'saliva': { category: 'kink', value: 'spit' },
  'drool': { category: 'kink', value: 'drool' },
  'gagging': { category: 'kink', value: 'gagging' },
  'choking': { category: 'kink', value: 'choking' },
  'hair_pulling': { category: 'kink', value: 'hair pulling' },
  'slapping': { category: 'kink', value: 'slapping' },
  'feet': { category: 'kink', value: 'foot fetish' },
  'foot_focus': { category: 'kink', value: 'foot fetish' },
  'barefoot': { category: 'kink', value: 'barefoot' },
  'ass_focus': { category: 'kink', value: 'ass worship' },
  'breast_focus': { category: 'kink', value: 'breast worship' },
  'big_penis': { category: 'kink', value: 'big cock' },
  'huge_penis': { category: 'kink', value: 'huge cock' },
  'monster_cock': { category: 'kink', value: 'monster cock' },

  // === EXPRESSIONS/REACTIONS ===
  'ahegao': { category: 'expression', value: 'ahegao' },
  'open_mouth': { category: 'expression', value: 'open mouth' },
  'tongue_out': { category: 'expression', value: 'tongue out' },
  'moaning': { category: 'expression', value: 'moaning' },
  'screaming': { category: 'expression', value: 'screaming' },
  'orgasm': { category: 'activity', value: 'orgasm' },
  'afterglow': { category: 'expression', value: 'afterglow' },
  'exhausted': { category: 'expression', value: 'exhausted' },
  'smiling': { category: 'expression', value: 'smiling' },
  'happy': { category: 'expression', value: 'happy' },
  'seductive': { category: 'expression', value: 'seductive' },
  'shy': { category: 'expression', value: 'shy' },
  'embarrassed': { category: 'expression', value: 'embarrassed' },
  'crying': { category: 'expression', value: 'crying' },
  'tears': { category: 'expression', value: 'tears' },

  // === QUALITY INDICATORS (lower weight) ===
  'highres': { category: 'quality', value: 'high resolution', confidenceMultiplier: 0.5 },
  'absurdres': { category: 'quality', value: 'very high resolution', confidenceMultiplier: 0.5 },
  'best_quality': { category: 'quality', value: 'best quality', confidenceMultiplier: 0.5 },
  'photo': { category: 'format', value: 'photo', confidenceMultiplier: 0.5 },
  'realistic': { category: 'format', value: 'realistic', confidenceMultiplier: 0.5 },
  'photorealistic': { category: 'format', value: 'photorealistic', confidenceMultiplier: 0.5 },
};

/**
 * Tags to ignore (meta tags, quality indicators, etc.)
 */
export const IGNORED_TAGS = new Set([
  'simple_background',
  'white_background',
  'grey_background',
  'black_background',
  'gradient_background',
  'blurry_background',
  'watermark',
  'signature',
  'artist_name',
  'copyright',
  'character_name',
  'text',
  'speech_bubble',
  'english_text',
  'japanese_text',
  'translation_request',
  'commentary',
  'commentary_request',
  'original',
  'source_request',
  'bad_id',
  'bad_pixiv_id',
  'bad_twitter_id',
  'duplicate',
  'revision',
  'sample',
  'cropped',
  'border',
  'letterboxed',
  'pillarboxed',
  'censored',
  'mosaic_censoring',
  'bar_censor',
  'light_censor',
  'convenient_censoring',
  'lowres',
  'scan',
  'screencap',
  'animated',
  'animated_gif',
  'video',
  'sound',
  'webm',
  'mp4',
]);

/**
 * Category inference based on tag patterns (original)
 */
const CATEGORY_PATTERNS: Array<{ pattern: RegExp; category: string }> = [
  { pattern: /_hair$/, category: 'appearance' },
  { pattern: /_eyes$/, category: 'appearance' },
  { pattern: /_skin$/, category: 'appearance' },
  { pattern: /_breasts$/, category: 'body type' },
  { pattern: /_ass$/, category: 'body type' },
  { pattern: /_thighs$/, category: 'body type' },
  { pattern: /_position$/, category: 'position' },
  { pattern: /^cum_/, category: 'activity' },
  { pattern: /_sex$/, category: 'activity' },
  { pattern: /_penetration$/, category: 'activity' },
  { pattern: /_job$/, category: 'activity' },
];

/**
 * Extended category patterns for comprehensive JoyTag coverage.
 * Used by joytagSeeder.ts to categorize ALL tags from top_tags.txt.
 * Patterns are checked in order - first match wins.
 */
export const EXTENDED_CATEGORY_PATTERNS: Array<{ pattern: RegExp; category: string }> = [
  // === HAIR COLOR ===
  { pattern: /^(blonde|brunette|black|red|pink|blue|purple|green|white|grey|gray|brown|silver|orange|aqua|multicolored|two-tone|gradient|streaked)_hair$/, category: 'Hair Color' },
  { pattern: /_hair_color$/, category: 'Hair Color' },

  // === HAIR STYLE ===
  { pattern: /(ponytail|twintails|pigtails|braid|braided|braids|bun|updo|bangs|sidelocks|ahoge|hair_ornament|hair_ribbon|hair_bow|hair_flower|hair_clip|hair_tie|hairband|headband)/, category: 'Hair Style' },
  { pattern: /^(short|medium|long|very_long|absurdly_long)_hair$/, category: 'Hair Style' },
  { pattern: /_(hair|hairstyle)$/, category: 'Hair Style' },
  { pattern: /^(messy|wet|curly|straight|wavy|spiky|drill|hime_cut|bob_cut|pixie_cut)_hair$/, category: 'Hair Style' },

  // === EYE COLOR ===
  { pattern: /^(blue|green|brown|hazel|gray|grey|amber|red|purple|yellow|pink|orange|aqua|heterochromia|multicolored)_eyes$/, category: 'Eye Color' },
  { pattern: /_eyes$/, category: 'Eye Color' },

  // === BODY TYPE ===
  { pattern: /(large|huge|gigantic|medium|small|flat|perky|saggy)_(breasts|chest)$/, category: 'Body Type' },
  { pattern: /(big|huge|small|bubble|fat|plump)_(ass|butt)$/, category: 'Body Type' },
  { pattern: /(thick|slim|wide|narrow)_(thighs|hips|waist)$/, category: 'Body Type' },
  { pattern: /^(curvy|slim|slender|petite|plump|chubby|muscular|athletic|skinny|fat|bbw|hourglass|pear_shaped|tall|short|toned|fit)$/, category: 'Body Type' },
  { pattern: /_breasts$/, category: 'Body Type' },
  { pattern: /_body$/, category: 'Body Type' },

  // === SKIN/ETHNICITY ===
  { pattern: /(dark|pale|tan|tanned|fair|light|brown)_skin$/, category: 'Ethnicity' },
  { pattern: /^dark-skinned_(female|male)$/, category: 'Ethnicity' },
  { pattern: /^interracial$/, category: 'Ethnicity' },

  // === BODY FEATURES ===
  { pattern: /(tattoo|piercing|freckles|mole|beauty_mark|scar|birthmark)/, category: 'Body Features' },
  { pattern: /_(navel|belly|abs|nipples?|areola|collarbone)/, category: 'Body Features' },
  { pattern: /^(pregnant|lactating|sweaty|oiled|wet_body)$/, category: 'Body Features' },
  { pattern: /hairy/, category: 'Body Features' },

  // === GENITALIA ===
  { pattern: /^(penis|vagina|vulva|pussy|cock|dick|testicles|balls)$/, category: 'Genitalia' },
  { pattern: /_(penis|pussy|vagina)$/, category: 'Genitalia' },
  { pattern: /^(erection|foreskin|circumcised|uncircumcised)$/, category: 'Genitalia' },
  { pattern: /^(big|huge|small|monster|thick|veiny)_(penis|cock|dick)$/, category: 'Genitalia' },

  // === POSITIONS ===
  { pattern: /_position$/, category: 'Positions' },
  { pattern: /^(doggystyle|missionary|cowgirl|reverse_cowgirl|prone_bone|spooning|mating_press|amazon|lotus|suspended|piledriver|standing_sex)$/, category: 'Positions' },
  { pattern: /^(straddling|lap_sitting|kneeling|all_fours|on_back|bent_over|spread_legs|legs_up)$/, category: 'Positions' },
  { pattern: /^(sitting|standing|lying|squatting|kneeling)$/, category: 'Positions' },
  { pattern: /^(from_behind|girl_on_top|on_top|on_bottom)$/, category: 'Positions' },

  // === ORAL ===
  { pattern: /^(fellatio|blowjob|cunnilingus|rimjob|anilingus|deepthroat|irrumatio|facefuck)$/, category: 'Oral' },
  { pattern: /^(licking|sucking)_(penis|pussy|nipple|balls)$/, category: 'Oral' },
  { pattern: /_(licking|sucking)$/, category: 'Oral' },
  { pattern: /^tongue_(out|kiss)$/, category: 'Oral' },

  // === ANAL ===
  { pattern: /^anal/, category: 'Anal' },
  { pattern: /_(anal|anus)$/, category: 'Anal' },
  { pattern: /^(butt_plug|anal_beads|anal_fingering|anal_fisting|prolapse|gape|gaping)$/, category: 'Anal' },

  // === ACTS ===
  { pattern: /_penetration$/, category: 'Acts' },
  { pattern: /_sex$/, category: 'Acts' },
  { pattern: /_job$/, category: 'Acts' },
  { pattern: /^(vaginal|sex|penetration|insertion)$/, category: 'Acts' },
  { pattern: /^(handjob|footjob|titjob|paizuri|boobjob|assjob|thighjob|fingering|fisting|masturbation)$/, category: 'Acts' },
  { pattern: /^(double_penetration|triple_penetration|gangbang|orgy|group_sex|threesome|foursome)$/, category: 'Acts' },
  { pattern: /^(tribbing|scissoring|grinding|humping|dry_humping)$/, category: 'Acts' },
  { pattern: /^(groping|fondling|spanking|slapping)$/, category: 'Acts' },

  // === FINISHING ===
  { pattern: /^cum/, category: 'Finishing' },
  { pattern: /_cumshot$/, category: 'Finishing' },
  { pattern: /^(ejaculation|orgasm|creampie|facial|bukkake)$/, category: 'Finishing' },
  { pattern: /^(squirting|female_ejaculation)$/, category: 'Finishing' },
  { pattern: /cum_(in|on|inside|drip|swap|covered)/, category: 'Finishing' },

  // === PARTICIPANT COUNT ===
  { pattern: /^[0-9]+(girl|boy|other)s?$/, category: 'Participant Count' },
  { pattern: /^(solo|couple|multiple_girls|multiple_boys|group)$/, category: 'Participant Count' },
  { pattern: /^(1girl|1boy|2girls|2boys|3girls|3boys|4girls|5girls|6\+girls)$/, category: 'Participant Count' },
  { pattern: /^(male_focus|female_focus)$/, category: 'Participant Count' },
  { pattern: /^(mmf|mff|fff|mmm|mfmf)$/, category: 'Participant Count' },

  // === SETTINGS ===
  { pattern: /^(bedroom|bathroom|kitchen|living_room|office|gym|hotel|pool|beach|forest|garden|balcony|rooftop|classroom|prison|dungeon)$/, category: 'Settings' },
  { pattern: /^(indoors|outdoors|outside|nature|urban|rural)$/, category: 'Settings' },
  { pattern: /_(room|interior)$/, category: 'Settings' },
  { pattern: /^(bed|couch|sofa|desk|table|chair|floor|wall|shower|bathtub|car|vehicle)$/, category: 'Settings' },

  // === CAMERA/POV ===
  { pattern: /^(pov|first_person_view|selfie)$/, category: 'Camera' },
  { pattern: /^(close-up|close_up|wide_shot|medium_shot)$/, category: 'Camera' },
  { pattern: /^(from_above|from_below|from_side|from_behind|looking_at_viewer|eye_contact)$/, category: 'Camera' },
  { pattern: /^(overhead|birds_eye|worms_eye)$/, category: 'Camera' },
  { pattern: /^(cowboy_shot|full_body|upper_body|lower_body|portrait)$/, category: 'Camera' },

  // === PRODUCTION STYLE ===
  { pattern: /^(photo|photorealistic|realistic|highres|absurdres|best_quality|high_resolution)$/, category: 'Production Style' },
  { pattern: /^(professional|amateur|homemade|selfie|webcam)$/, category: 'Production Style' },

  // === CLOTHING ===
  { pattern: /^(nude|naked|topless|bottomless|clothed|dressed)$/, category: 'Clothing' },
  { pattern: /_uniform$/, category: 'Clothing' },
  { pattern: /_outfit$/, category: 'Clothing' },
  { pattern: /_dress$/, category: 'Clothing' },
  { pattern: /^(lingerie|bikini|swimsuit|underwear|panties|bra|stockings|thighhighs|pantyhose|garter|corset|bodysuit)$/, category: 'Clothing' },
  { pattern: /^(skirt|dress|shorts|jeans|pants|shirt|blouse|jacket|coat|sweater|hoodie)$/, category: 'Clothing' },
  { pattern: /^(high_heels|boots|sandals|barefoot|shoes)$/, category: 'Clothing' },
  { pattern: /^(school_uniform|maid|nurse|cheerleader|police|military|bunny_girl|playboy_bunny)$/, category: 'Clothing' },
  { pattern: /^(fishnet|lace|leather|latex|spandex|wet_clothes)$/, category: 'Clothing' },
  { pattern: /^(collar|choker|necklace|earrings|bracelet|ring|anklet)$/, category: 'Clothing' },
  { pattern: /^(blindfold|mask|glasses|sunglasses)$/, category: 'Clothing' },
  { pattern: /^(hat|cap|crown|tiara|ribbon|bow|headwear)$/, category: 'Clothing' },
  { pattern: /^(gloves|arm_warmers|leg_warmers|sleeves)$/, category: 'Clothing' },

  // === INTENSITY/MOOD ===
  { pattern: /^(rough|rough_sex|gentle|passionate|romantic|aggressive|hard|fast|slow|sensual|teasing|intense|soft|tender)$/, category: 'Intensity' },

  // === EXPRESSION ===
  { pattern: /^(ahegao|open_mouth|tongue_out|moaning|screaming|smiling|crying|blushing|embarrassed|shy)$/, category: 'Expression' },
  { pattern: /^(happy|sad|angry|surprised|scared|disgusted|seductive|lustful|pleasure|ecstasy)$/, category: 'Expression' },
  { pattern: /^(rolling_eyes|trembling|drooling|panting|sweating|tears)$/, category: 'Expression' },
  { pattern: /^(blush|flushed|red_face)$/, category: 'Expression' },

  // === KINKS ===
  { pattern: /^(bdsm|bondage|tied_up|restrained|handcuffs|rope|chains)$/, category: 'Kinks' },
  { pattern: /^(dominant|submissive|femdom|maledom|humiliation|degradation)$/, category: 'Kinks' },
  { pattern: /^(voyeur|voyeurism|exhibitionist|exhibitionism|public_sex)$/, category: 'Kinks' },
  { pattern: /^(cuckold|hotwife|cheating|ntr)$/, category: 'Kinks' },
  { pattern: /^(foot_fetish|foot_worship|feet|footjob|toe_sucking)$/, category: 'Kinks' },
  { pattern: /^(toy|sex_toy|dildo|vibrator|butt_plug|onahole)$/, category: 'Kinks' },
  { pattern: /^(oiled|oil|wet|drool|saliva|spit)$/, category: 'Kinks' },
  { pattern: /^(gagging|choking|hair_pulling|face_slapping)$/, category: 'Kinks' },
  { pattern: /^(strap-on|strapon|pegging)$/, category: 'Kinks' },
  { pattern: /^(gaping|prolapse|fisting)$/, category: 'Kinks' },

  // === SCENARIO ===
  { pattern: /^(teacher|student|boss|employee|doctor|nurse|patient|maid|butler)$/, category: 'Scenario' },
  { pattern: /^(step|incest|family|mother|father|sister|brother|daughter|son)/, category: 'Scenario' },
  { pattern: /^(cheating|affair|seduction|blackmail|revenge|punishment)$/, category: 'Scenario' },
  { pattern: /^(first_time|virgin|wedding|honeymoon|date)$/, category: 'Scenario' },

  // === FRANCHISE (character/series tags) ===
  // Tags with parentheses containing series name: character_name_(series_name)
  { pattern: /_\([a-z0-9_]+\)$/, category: 'Franchise' },
  // Known franchise prefixes
  { pattern: /^(touhou|kantai_collection|kancolle|fate|pokemon|azur_lane|genshin_impact|hololive|vocaloid|idolmaster|love_live|girls_und_panzer|fire_emblem|arknights|blue_archive|honkai|nijisanji|virtual_youtuber)/, category: 'Franchise' },

  // === ART STYLE ===
  { pattern: /^(monochrome|greyscale|sketch|lineart|watercolor|oil_painting|traditional_media|digital_media|3d|cg|rendered)$/, category: 'Art Style' },
  { pattern: /_\(medium\)$/, category: 'Art Style' },
  { pattern: /^(comic|manga|anime|cartoon|realistic|photorealistic)$/, category: 'Art Style' },
  { pattern: /^(censored|mosaic_censoring|bar_censor|uncensored)$/, category: 'Art Style' },
  { pattern: /^(animated|animation|video|gif)$/, category: 'Art Style' },
];

/**
 * Map a JoyTag to the internal taxonomy.
 */
export function mapJoyTagToTaxonomy(
  tag: string,
  confidence: number
): MappedTag | null {
  // Check if tag should be ignored
  if (IGNORED_TAGS.has(tag)) {
    return null;
  }

  // Check direct mapping
  const directMapping = DANBOORU_TO_TAXONOMY[tag];
  if (directMapping) {
    return {
      ...directMapping,
      confidenceMultiplier: directMapping.confidenceMultiplier ?? 1.0,
    };
  }

  // Try pattern-based category inference
  for (const { pattern, category } of CATEGORY_PATTERNS) {
    if (pattern.test(tag)) {
      // Convert underscore to space for value
      const value = tag.replace(/_/g, ' ');
      return { category, value };
    }
  }

  // Return as uncategorized for potential suggestion
  const value = tag.replace(/_/g, ' ');
  return { category: 'uncategorized', value };
}

/**
 * Map multiple JoyTag results to taxonomy.
 */
export function mapJoyTagsToTaxonomy(
  tags: Array<{ tag: string; confidence: number }>
): Array<{ category: string; value: string; confidence: number; source: 'joytag' }> {
  const results: Array<{ category: string; value: string; confidence: number; source: 'joytag' }> = [];

  for (const { tag, confidence } of tags) {
    const mapping = mapJoyTagToTaxonomy(tag, confidence);
    if (mapping) {
      const adjustedConfidence = confidence * (mapping.confidenceMultiplier ?? 1.0);
      results.push({
        category: mapping.category,
        value: mapping.value,
        confidence: adjustedConfidence,
        source: 'joytag',
      });
    }
  }

  return results;
}

// ============================================================================
// KEY MOMENT DETECTION (for fast pipeline without LLM)
// ============================================================================

/**
 * All position tags from the taxonomy for detecting position changes
 */
export const POSITION_TAGS = new Set([
  'doggystyle', 'doggy_style', 'from_behind',
  'missionary', 'missionary_position',
  'cowgirl_position', 'girl_on_top',
  'reverse_cowgirl', 'reverse_cowgirl_position',
  'prone_bone',
  'standing_sex', 'standing',
  'spooning', 'spoons', 'side_by_side',
  '69', 'sixty-nine',
  'amazon_position',
  'lotus_position',
  'mating_press',
  'suspended_congress',
  'pile_driver',
  'straddling',
  'lap_sitting',
  'kneeling',
  'all_fours',
  'on_back',
  'bent_over',
]);

/**
 * STRICT: Only tags showing ACTUAL ejaculation/cum evidence.
 * Used for high-precision climax moment detection.
 * Does NOT include expression-only tags (ahegao, rolling_eyes, etc.)
 */
export const STRICT_CLIMAX_TAGS = new Set([
  // Male ejaculation evidence
  'cum', 'cumshot', 'ejaculation',
  'facial', 'cum_on_face',
  'cum_in_mouth',
  'cum_on_body', 'cum_on_breasts', 'cum_on_ass',
  'creampie', 'anal_creampie', 'cum_inside', 'internal_cumshot',
  'cumdrip', 'cum_drip',
  // Female ejaculation evidence
  'squirting', 'female_ejaculation',
]);

/**
 * Expression tags that SUGGEST climax but aren't direct evidence.
 * Can be used as secondary signals when combined with other factors.
 */
export const CLIMAX_EXPRESSION_TAGS = new Set([
  'orgasm',
  'ahegao',
  'rolling_eyes',
  'trembling',
]);

/**
 * Climax/orgasm indicator tags (includes expressions - LEGACY/BROAD)
 */
export const CLIMAX_TAGS = new Set([
  ...STRICT_CLIMAX_TAGS,
  ...CLIMAX_EXPRESSION_TAGS,
]);

/**
 * Intense activity tags (indicate action peaks)
 */
export const INTENSE_TAGS = new Set([
  'rough', 'rough_sex',
  'aggressive',
  'hard',
  'fast',
  'screaming',
  'gagging',
  'choking',
  'deepthroat', 'deep_throat',
  'irrumatio', 'face_fuck',
  'hair_pulling',
  'slapping',
  'spanking',
  'mating_press',
]);

/**
 * Soft/intro activity tags
 */
export const SOFT_TAGS = new Set([
  'gentle',
  'romantic',
  'slow',
  'sensual',
  'teasing',
  'kissing',
  'french_kiss',
  'groping',
  'undressing',
]);

/**
 * Tags that indicate eye contact / engagement
 */
export const ENGAGEMENT_TAGS = new Set([
  'looking_at_viewer',
  'eye_contact',
  'pov',
  'first_person_view',
  'selfie',
]);

export interface JoyTagInput {
  tag: string;
  confidence: number;
}

export interface KeyMomentAnalysis {
  /** True if position changed from previous frame */
  isPositionChange: boolean;
  /** True if climax indicators are present */
  isClimaxIndicator: boolean;
  /** Detected position name (normalized) or null */
  positionName: string | null;
  /** Type of climax indicator (cumshot, facial, orgasm, etc.) or null */
  climaxType: string | null;
  /** Intensity level derived from tags */
  intensity: 'soft' | 'moderate' | 'intense';
  /** True if performer is looking at camera */
  hasEyeContact: boolean;
  /** Raw position tags detected */
  positionTags: string[];
  /** Confidence scores for detected elements */
  confidences: {
    position: number;
    climax: number;
    intensity: number;
    eyeContact: number;
  };
}

/**
 * Detect key moments from JoyTag outputs without LLM.
 * Compares current frame tags with previous frame to detect changes.
 *
 * @param currentTags - JoyTag results for current frame
 * @param previousTags - JoyTag results for previous frame (null if first frame)
 * @returns Key moment analysis with position, climax, intensity info
 */
export function detectKeyMomentsFromJoyTag(
  currentTags: JoyTagInput[],
  previousTags: JoyTagInput[] | null
): KeyMomentAnalysis {
  // Extract position tags from current frame
  const currentPositions = currentTags.filter(t => POSITION_TAGS.has(t.tag));
  const currentPositionTags = currentPositions.map(t => t.tag);
  const currentPositionConfidence = currentPositions.length > 0
    ? Math.max(...currentPositions.map(t => t.confidence))
    : 0;

  // Get best position (highest confidence)
  const bestPosition = currentPositions.length > 0
    ? currentPositions.sort((a, b) => b.confidence - a.confidence)[0]
    : null;
  const positionName = bestPosition
    ? (DANBOORU_TO_TAXONOMY[bestPosition.tag]?.value ?? bestPosition.tag.replace(/_/g, ' '))
    : null;

  // Check for position change
  let isPositionChange = false;
  if (previousTags && bestPosition) {
    const prevPositions = previousTags.filter(t => POSITION_TAGS.has(t.tag));
    const prevBestPosition = prevPositions.length > 0
      ? prevPositions.sort((a, b) => b.confidence - a.confidence)[0]
      : null;

    if (prevBestPosition) {
      // Position changed if different tag
      isPositionChange = bestPosition.tag !== prevBestPosition.tag;
    } else {
      // Position appeared where there was none
      isPositionChange = true;
    }
  }

  // Check for climax indicators
  const climaxMatches = currentTags.filter(t => CLIMAX_TAGS.has(t.tag));
  const isClimaxIndicator = climaxMatches.length > 0;
  const climaxConfidence = climaxMatches.length > 0
    ? Math.max(...climaxMatches.map(t => t.confidence))
    : 0;
  const climaxType = climaxMatches.length > 0
    ? climaxMatches.sort((a, b) => b.confidence - a.confidence)[0].tag.replace(/_/g, ' ')
    : null;

  // Determine intensity
  const intenseMatches = currentTags.filter(t => INTENSE_TAGS.has(t.tag));
  const softMatches = currentTags.filter(t => SOFT_TAGS.has(t.tag));
  const intenseConfidence = intenseMatches.length > 0
    ? Math.max(...intenseMatches.map(t => t.confidence))
    : 0;
  const softConfidence = softMatches.length > 0
    ? Math.max(...softMatches.map(t => t.confidence))
    : 0;

  let intensity: 'soft' | 'moderate' | 'intense' = 'moderate';
  if (intenseConfidence > 0.4 && intenseConfidence > softConfidence) {
    intensity = 'intense';
  } else if (softConfidence > 0.4 && softConfidence > intenseConfidence) {
    intensity = 'soft';
  }

  // Check for eye contact / engagement
  const engagementMatches = currentTags.filter(t => ENGAGEMENT_TAGS.has(t.tag));
  const hasEyeContact = engagementMatches.length > 0;
  const eyeContactConfidence = engagementMatches.length > 0
    ? Math.max(...engagementMatches.map(t => t.confidence))
    : 0;

  return {
    isPositionChange,
    isClimaxIndicator,
    positionName,
    climaxType,
    intensity,
    hasEyeContact,
    positionTags: currentPositionTags,
    confidences: {
      position: currentPositionConfidence,
      climax: climaxConfidence,
      intensity: Math.max(intenseConfidence, softConfidence),
      eyeContact: eyeContactConfidence,
    },
  };
}

/**
 * Calculate a visual interest score from JoyTag analysis without LLM.
 * Replaces the LLM-based visual interest scoring.
 *
 * @param analysis - Key moment analysis from detectKeyMomentsFromJoyTag
 * @param frameIndex - Position in video (0 = start)
 * @param totalFrames - Total frames in video
 * @returns Score 1-10
 */
export function calculateVisualInterestScore(
  analysis: KeyMomentAnalysis,
  frameIndex: number,
  totalFrames: number
): number {
  let score = 5; // Base score (average)

  // Position changes are interesting (+2)
  if (analysis.isPositionChange) {
    score += 2;
  }

  // Climax indicators are very interesting (+3)
  if (analysis.isClimaxIndicator) {
    score += 3;
  }

  // Eye contact adds engagement (+1)
  if (analysis.hasEyeContact) {
    score += 1;
  }

  // Intense activity is more visually interesting (+1)
  if (analysis.intensity === 'intense') {
    score += 1;
  }

  // Position detection with high confidence (+1)
  if (analysis.confidences.position > 0.6) {
    score += 1;
  }

  // Early frames (intro) get slight boost for scene setting
  const progressRatio = frameIndex / totalFrames;
  if (progressRatio < 0.1) {
    score += 0.5;
  }

  // Late frames (potential climax) get slight boost
  if (progressRatio > 0.85) {
    score += 0.5;
  }

  return Math.min(10, Math.max(1, Math.round(score)));
}

/**
 * Determine key moment type from JoyTag analysis.
 * Returns the type of key moment or null if not a key moment.
 *
 * @param analysis - Key moment analysis
 * @param frameIndex - Position in video
 * @param totalFrames - Total frames
 * @param visualInterestScore - Calculated visual interest score
 * @returns Key moment type or null
 */
export function determineKeyMomentType(
  analysis: KeyMomentAnalysis,
  frameIndex: number,
  totalFrames: number,
  visualInterestScore: number
): 'intro' | 'action_peak' | 'transition' | 'climax' | 'outro' | null {
  // Must have visual interest score >= 7 to be a key moment
  if (visualInterestScore < 7) {
    return null;
  }

  const progressRatio = frameIndex / totalFrames;

  // Climax detection (highest priority)
  if (analysis.isClimaxIndicator) {
    return 'climax';
  }

  // Position change = transition
  if (analysis.isPositionChange) {
    return 'transition';
  }

  // Intro (first 10%)
  if (progressRatio < 0.1) {
    return 'intro';
  }

  // Outro (last 5%)
  if (progressRatio > 0.95) {
    return 'outro';
  }

  // Action peak (intense + high score)
  if (analysis.intensity === 'intense' && visualInterestScore >= 8) {
    return 'action_peak';
  }

  return null;
}

/**
 * Analyze a sequence of frames and identify diverse clips to select.
 * Uses position diversity and visual interest scoring.
 *
 * @param frameAnalyses - Array of key moment analyses for each frame
 * @param targetClips - Number of clips to select
 * @returns Indices of frames to select as clips
 */
export function selectDiverseClipsFromAnalysis(
  frameAnalyses: Array<{
    index: number;
    timestamp: number;
    analysis: KeyMomentAnalysis;
    score: number;
  }>,
  targetClips: number
): number[] {
  if (frameAnalyses.length <= targetClips) {
    return frameAnalyses.map(f => f.index);
  }

  const selected: number[] = [];
  const selectedPositions = new Set<string>();

  // 1. Always include first frame (intro)
  if (frameAnalyses.length > 0) {
    selected.push(frameAnalyses[0].index);
    if (frameAnalyses[0].analysis.positionName) {
      selectedPositions.add(frameAnalyses[0].analysis.positionName);
    }
  }

  // 2. Find climax frame (highest climax confidence in last 50%)
  const lateFrames = frameAnalyses.filter(
    (_, i) => i >= frameAnalyses.length * 0.5
  );
  const climaxFrame = lateFrames
    .filter(f => f.analysis.isClimaxIndicator)
    .sort((a, b) => b.analysis.confidences.climax - a.analysis.confidences.climax)[0];

  if (climaxFrame && !selected.includes(climaxFrame.index)) {
    selected.push(climaxFrame.index);
  }

  // 3. Select position change frames with position diversity
  const positionChanges = frameAnalyses
    .filter(f => f.analysis.isPositionChange && !selected.includes(f.index))
    .filter(f => f.analysis.positionName && !selectedPositions.has(f.analysis.positionName));

  for (const frame of positionChanges) {
    if (selected.length >= targetClips) break;
    selected.push(frame.index);
    if (frame.analysis.positionName) {
      selectedPositions.add(frame.analysis.positionName);
    }
  }

  // 4. Fill remaining with highest scoring diverse frames
  const remaining = frameAnalyses
    .filter(f => !selected.includes(f.index))
    .sort((a, b) => b.score - a.score);

  for (const frame of remaining) {
    if (selected.length >= targetClips) break;
    // Prefer frames with new positions
    if (frame.analysis.positionName && selectedPositions.has(frame.analysis.positionName)) {
      continue; // Skip if position already selected
    }
    selected.push(frame.index);
    if (frame.analysis.positionName) {
      selectedPositions.add(frame.analysis.positionName);
    }
  }

  // 5. If still need more, add any high-scoring frames
  if (selected.length < targetClips) {
    for (const frame of remaining) {
      if (selected.length >= targetClips) break;
      if (!selected.includes(frame.index)) {
        selected.push(frame.index);
      }
    }
  }

  // Sort by timestamp to maintain chronological order
  selected.sort((a, b) => {
    const frameA = frameAnalyses.find(f => f.index === a);
    const frameB = frameAnalyses.find(f => f.index === b);
    return (frameA?.timestamp ?? 0) - (frameB?.timestamp ?? 0);
  });

  return selected;
}
