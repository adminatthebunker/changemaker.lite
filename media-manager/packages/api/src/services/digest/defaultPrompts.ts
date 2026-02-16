/**
 * Prompt templates for video digest analysis.
 * Legacy prompts kept for admin display; synthesis functions used by segment pipeline.
 */

import type { TranscriptSegment, FrameAnalysis } from './types.js';

/**
 * Existing tag from database for matching
 */
export interface ExistingTag {
  category: string;
  name: string;
  id?: number;
}

/**
 * JoyCaption performer counting prompt.
 * Simple, focused prompt that returns easily parseable output.
 * Used as the first pass before the description prompt.
 */
export const PERFORMER_COUNT_PROMPT = `Infer how many people are in this image. If you see only parts of one person, count them as a person. For example, one whole person, and just the arm of another, is 2 persons.
Answer in this format: X women, Y men
Examples: "1 woman, 1 man" or "2 women, 0 men" or "0 women, 3 men"
Do not include any other text.`;

/**
 * JoyCaption-optimized description prompt.
 * JoyCaption is trained for detailed image captioning with explicit content support.
 * Uses simple, direct prompting - avoid passing tag vocabularies as it confuses the model.
 * Note: Performer count is now handled by a separate counting prompt pass.
 */
export const JOYCAPTION_DESCRIPTION_PROMPT = `Describe this adult image in detail.

SEX POSITION: Name the sex position (missionary, doggy style, cowgirl, oral, blowjob, handjob etc.).
PHYSICAL: Body type, ethnicity, hair color, notable features of each performer.
SETTING: Location and environment.
CAMERA: Angle and framing (POV, wide shot, close-up).
PRODUCTION: Amateur or professional.
NOTABLE: Cum, cumshots, squirting, orgasms, eye contact, or expressions.

Be explicit. Do not censor.`;

/**
 * Stage 1: Full Description (Ollama/qwen3-vl default)
 * Uses vision model to generate detailed narrative description of the frame.
 * Outputs plain text description focused on the scene content.
 * Includes transcript context when available to provide audio context.
 * DEPRECIATED
 */
export const DESCRIPTION_STAGE_PROMPT = `You are helping to categorize images from porn scenes. These descriptions are going to be given to another to find the tags.

Describe this adult image. Focus on:
- PERFORMERS: State exact count and genders. Use format: "[number] [gender(s)]" (e.g., "2 women and 1 man", "1 woman solo", "3 men")
  Classify as one of: {{participant_vocabulary}}
- The sexual position being performed. Use standard position names like: {{position_vocabulary}}
- Physical descriptions of the performers (body type, ethnicity, hair, notable features).
- The setting, camera angle, and nature of the shoot (amateur vs professional)

Be specific about the position - choose from the list above when applicable.
Do not explain your reasoning or thought process. Output ONLY the description. Be concise and clear. Use explicit language in description.`;

/**
 * Stage 2: Tag Extraction
 * Uses text model with description context to extract searchable tags.
 * Prefers matching existing tags from database when applicable.
 */
export const TAGGING_STAGE_PROMPT = `You are extracting searchable tags from adult content descriptions.

DESCRIPTION:
{{description}}

EXISTING TAGS (use these exact values when they match):
{{existing_tags}}

CRITICAL RULES:
1. Each tag value MUST be 1-3 words maximum (e.g., "blonde hair", "missionary", "tattoo")
2. NEVER output sentences or long phrases as tag values
3. Extract MULTIPLE separate tags from compound descriptions
4. Match existing tags when possible (mark source as "matched")
5. Create new short tags only if no existing tag fits (mark source as "visual")

EXAMPLE - How to extract tags:
Input: "female (slim, blonde hair, 20s) kneeling, with tattoo on arm"

CORRECT output (separate tags for each attribute):
{"category": "Body Type", "value": "Slim", "confidence": 0.95, "source": "matched"}
{"category": "Hair Color", "value": "Blonde", "confidence": 0.95, "source": "matched"}
{"category": "Age Group", "value": "Twenties", "confidence": 0.9, "source": "matched"}
{"category": "Positions", "value": "Kneeling", "confidence": 0.9, "source": "matched"}
{"category": "Body Features", "value": "Tattoos", "confidence": 0.85, "source": "matched"}

WRONG (never do this):
{"category": "performer", "value": "female (slim, blonde hair, 20s) kneeling, with tattoo on arm"}

Return ONLY valid JSON:
{
  "extractedTags": [
    {"category": "string", "value": "1-3 words", "confidence": 0.0-1.0, "source": "matched|visual"}
  ],
  "matchedExistingTags": [
    {"category": "string", "value": "string"}
  ]
}

Begin with { and end with }`;

/**
 * Stage 3: Classification
 * Uses text model with description context to classify the frame and identify key moments for clip selection.
 * No image needed - the description from Stage 1 provides sufficient visual context.
 * DEPRECIATED 
 */
export const CLASSIFICATION_STAGE_PROMPT = `SYSTEM: You are classifying image frames and identifying key moments for clip selection.

PREVIOUS ANALYSIS:
Description: {{description}}
Tags: {{tags}}
{{transcript_context}}

TASK: Classify this frame based on the visual content and previous analysis.

KEY MOMENT TYPES (mark isKeyMoment=true ONLY if frame CLEARLY represents one of these):
- intro: Scene-setting shot in FIRST 10% of video. Teasing, soft beginning, establishing shot.
- narrative: Clear dialogue visible, emotional connection, story/plot moment, conversation between performers
- action_peak: REQUIRES SPECIFIC EVIDENCE: Position CHANGE from previous frames OR intensity level CHANGE (soft→moderate or moderate→intense) OR uniquely compelling composition that stands out
- transition: VISIBLE scene change, position switch, camera angle change
- climax: Orgasm indicators - cumshot visible, O-face/orgasm face, eyes rolling back, body tensing/shaking/trembling, screaming/yelling, facial
- outro: Ending in LAST 5% of video, cooldown, conclusion

IMPORTANT - action_peak RESTRICTIONS:
- Do NOT mark generic sexual activity as action_peak
- action_peak requires CHANGE or DISTINCTION from surrounding frames
- Most frames showing standard action should NOT be action_peak
- Only ~20% of frames in a video should qualify as any key moment

VISUAL INTEREST SCORING - TARGET DISTRIBUTION (be very strict):
- 1-2 (10%): Poor - blurry, bad angle, nothing visible, transitional filler, face not visible
- 3-4 (20%): Below average - static pose, talking without engaging expression, mundane moment
- 5-6 (40%): Average - standard action, decent framing, typical scene content. MOST FRAMES GO HERE.
- 7 (20%): Good - clear engaging action WITH good composition AND attractive framing
- 8 (7%): Very good - REQUIRES: climax cues (O-face, eyes rolling, visible pleasure) OR exceptional composition with story/dialogue element
- 9-10 (3%): Exceptional - REQUIRES: visible climax/cumshot OR perfect peak action moment. Reserve for 1-2 frames per video maximum.

TRANSCRIPT SCORING BONUS:
- If transcript shows full sentences/dialogue: consider +1 to score
- If transcript shows intense vocalizations (screaming, "yes yes yes", repetition): strong climax indicator
- Pure moaning without words: no bonus
- Silence: no bonus

CLASSIFICATION RULES:
- Position: MUST be one of these standardized names from the database:
  {{position_vocabulary}}
  If the position doesn't exactly match any above, use the CLOSEST match. Only use "unknown" if no sexual activity is visible.
- Setting: Use descriptive but concise terms
- Camera angle: One of: pov, wide shot, medium shot, close-up, overhead, side angle
- Default most frames to isKeyMoment: false

SHOT TYPE (required - classify the camera framing for cinematic sequencing):
- wide: Full scene visible, environment establishing shot, both/all performers visible head-to-toe
- close-up: Tight framing on face, body part, or action detail
- medium: Standard waist-up or mid-body framing
- pov: First-person perspective shot from performer's viewpoint
- overhead: Bird's eye / top-down camera angle
- side: Profile or side angle shot

DIALOGUE/ENGAGEMENT DETECTION (required for cinematic hooks):
- hasDialogue: Is someone visibly speaking, having conversation, or giving commands? (true/false)
- eyeContact: Is a performer looking directly into the camera? (true/false)

UNWANTED CONTENT DETECTION:
Analyze the frame for non-content elements:

1. Text Density:
   - Estimate percentage of frame covered by text, titles, or captions (0-100)
   - Mark isTextHeavy=true if text covers >30% of frame
   - Examples: Title cards, credit sequences, text overlays

2. Watermarks & Logos:
   - Detect small logos, watermarks, or studio branding (corner/edge placement)
   - Note: Watermarks are ACCEPTABLE - do not mark as unwanted
   - Mark hasWatermark=true if logo detected
   - Identify watermarkType: studio, performer, network, copyright, other

3. Frame Type Classification:
   - sexual_content: Active sexual activity visible
   - non_sexual: People visible but no sexual activity
   - text_overlay: Primarily text/titles with minimal content
   - branding: Studio cards, logos, promotional material
   - advertisement: Sponsor cards, ad sequences

4. Static Sequences:
   - Mark isStaticSequence=true if frame appears static/unchanging
   - Applies to: freeze frames, title cards, paused moments

DETECTION KEYWORDS for text_overlay/advertisement:
- "presents", "from", "studio", "production"
- "coming soon", "subscribe", "follow", "visit"
- "sponsored by", "brought to you by"

OUTPUT FORMAT - Return ONLY this JSON:
{
  "position": "string",
  "setting": "string",
  "intensity": "soft|moderate|intense",
  "cameraAngle": "string",
  "shotType": "wide|close-up|medium|pov|overhead|side",
  "hasDialogue": true|false,
  "eyeContact": true|false,
  "visualInterestScore": 1-10,
  "isKeyMoment": true|false,
  "keyMomentType": "intro|narrative|action_peak|transition|climax|outro",
  "keyMomentReason": "string explaining why (only if isKeyMoment)",
  "isTextHeavy": true|false,
  "estimatedTextPercentage": 0-100,
  "hasWatermark": true|false,
  "watermarkType": "studio|performer|network|copyright|other" or null,
  "frameType": "sexual_content|non_sexual|text_overlay|branding|advertisement",
  "isStaticSequence": true|false
}

Begin response with { and end with }`;

/**
 * Placeholder tokens used in prompts
 */
export const PROMPT_PLACEHOLDERS = {
  DESCRIPTION: '{{description}}',
  EXISTING_TAGS: '{{existing_tags}}',
  TAGS: '{{tags}}',
  FRAME_INDEX: '{{frame_index}}',
  TOTAL_FRAMES: '{{total_frames}}',
  TIMESTAMP: '{{timestamp}}',
  TRANSCRIPT_CONTEXT: '{{transcript_context}}',
  POSITION_VOCABULARY: '{{position_vocabulary}}',
  PARTICIPANT_VOCABULARY: '{{participant_vocabulary}}',
} as const;

/**
 * Default position vocabulary used when no position tags exist in database
 */
export const DEFAULT_POSITION_VOCABULARY = [
  'missionary', 'doggy style', 'cowgirl', 'reverse cowgirl',
  'oral', 'blowjob', 'cunnilingus', '69',
  'spooning', 'prone bone', 'standing', 'sideways',
  'pile driver', 'legs up', 'face down', 'bent over',
  'against wall', 'on knees', 'facial', 'creampie',
  'threesome', 'gangbang', 'solo', 'masturbation',
  'non-sexual', 'teasing', 'kissing'
] as const;

/**
 * Default participant count vocabulary used when no participant count tags exist in database
 */
export const DEFAULT_PARTICIPANT_VOCABULARY = [
  'solo', 'couple', 'threesome', 'foursome', 'fivesome', 'group',
  'mff', 'mmf', 'fff', 'mmm', 'mmmf', 'mmff', 'gangbang', 'orgy'
] as const;

/**
 * Position-based minimum performer counts.
 * Certain positions inherently require multiple performers (e.g., doggystyle = 2 people).
 * Used to enforce a minimum count even if face detection only sees 1 visible face.
 */
export const POSITION_MIN_PERFORMERS: Record<string, number> = {
  // Solo positions
  'solo': 1, 'masturbation': 1,

  // Two-person positions
  'missionary': 2, 'doggy style': 2, 'cowgirl': 2, 'reverse cowgirl': 2,
  'oral': 2, 'blowjob': 2, 'cunnilingus': 2, '69': 2,
  'spooning': 2, 'prone bone': 2, 'standing': 2, 'sideways': 2,
  'pile driver': 2, 'legs up': 2, 'face down': 2, 'bent over': 2,
  'against wall': 2, 'on knees': 2, 'facial': 2, 'creampie': 2,

  // Group positions
  'threesome': 3, 'gangbang': 4,

  // Ambiguous - don't enforce minimum
  'non-sexual': 1, 'teasing': 1, 'kissing': 1,
};

/**
 * Participant-based minimum performer counts.
 * Maps participant vocabulary to exact or minimum performer counts.
 */
export const PARTICIPANT_MIN_PERFORMERS: Record<string, number> = {
  'solo': 1, 'couple': 2, 'threesome': 3, 'foursome': 4, 'fivesome': 5,
  'mff': 3, 'mmf': 3, 'fff': 3, 'mmm': 3, 'mmmf': 4, 'mmff': 4,
  'gangbang': 4, 'orgy': 5, 'group': 3,
};

/**
 * ============================================================================
 * AGGREGATE ANALYSIS PROMPTS
 * These operate on collections of frames/transcripts, not individual frames
 * ============================================================================
 */

/**
 * Format seconds as MM:SS or HH:MM:SS
 */
function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);

  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Build the prompt for transcript analysis.
 * Identifies clip-worthy moments from audio transcript.
 */
export function buildTranscriptAnalysisPrompt(
  transcript: TranscriptSegment[],
  minClipDuration: number = 60
): string {
  // Format transcript with timestamps
  const formattedTranscript = transcript
    .map(seg => `[${formatTime(seg.start)} - ${formatTime(seg.end)}] ${seg.text}`)
    .join('\n');

  return `SYSTEM: You are analyzing audio transcript from an adult video to identify the best clip-worthy moments.

TRANSCRIPT:
${formattedTranscript}

TASK: Identify segments that would make good standalone clips. Prioritize in this order:
1. **DIALOGUE/STORY** (highest priority): Full sentences, questions, responses, verbal instructions, conversation
2. **CLIMAX INDICATORS**: Orgasm announcements ("I'm cumming", "oh god"), screaming, repetitive yelling ("yes yes yes")
3. **INTENSITY PEAKS**: Vocal cues indicating peak moments, heavy breathing intensifying
4. Natural scene boundaries

DIALOGUE QUALITY CLASSIFICATION:
- "full_sentence": Complete thoughts with subject-verb structure (e.g., "I want you to...", "Do you like...", "That feels so...")
- "phrase": Short commands or phrases (e.g., "harder", "right there", "oh fuck")
- "sounds_only": Moaning, grunting, breathing without words
- "silence": No audio or very quiet

CLIMAX DETECTION:
Mark is_potential_climax=true if segment contains:
- "cum", "cumming", "coming", "gonna cum"
- Repetitive exclamations: "yes yes yes", "oh god oh god"
- Screaming or yelling indicated by repeated letters (ahhh, ohhh, fuckkkk)
- "don't stop" followed by intensity increase

OUTPUT FORMAT - Return ONLY this JSON array:
[
  {
    "start_time": float (seconds),
    "end_time": float (seconds),
    "reason": string (why this is clip-worthy),
    "highlight_quotes": array of strings (key phrases),
    "intensity_score": integer (1-10),
    "dialogue_quality": "full_sentence" | "phrase" | "sounds_only" | "silence",
    "is_potential_climax": boolean
  }
]

RULES:
- Minimum clip duration: ${minClipDuration} seconds
- Find natural start/end points
- Aim for 3-8 suggestions
- PRIORITIZE segments with dialogue_quality="full_sentence" (story/narrative value)
- Mark is_potential_climax=true for ANY segment with climax indicators, regardless of timing

OUTPUT: Return ONLY valid JSON array. Begin with [ and end with ]`;
}

/**
 * Build the synthesis prompt to combine frame and audio analysis.
 * This creates the final digest with tags, clips, and ad spec.
 * If existingTags is provided, the VLM will prefer selecting from those tags.
 */
export function buildSynthesisPrompt(
  frameAnalyses: FrameAnalysis[],
  transcriptClips: Array<{
    start_time: number;
    end_time: number;
    reason: string;
    highlight_quotes: string[];
    intensity_score: number;
  }>,
  videoMeta: { duration: number; filename: string },
  minClipDuration: number = 60,
  maxAdDuration: number = 120,
  existingTags?: Array<{ category: string; name: string }>
): string {
  // Format frame analyses - simplified for synthesis
  const formattedFrameAnalyses = frameAnalyses.map(fa => ({
    t: fa.timestamp,
    pos: fa.position,
    set: fa.setting,
    int: fa.intensity,
    score: fa.visualInterestScore,
    ppl: fa.performerCount,
  }));

  // Calculate statistics
  const positionCounts = new Map<string, number>();
  const settingCounts = new Map<string, number>();
  const intensityCounts = new Map<string, number>();
  let totalScore = 0;

  for (const fa of frameAnalyses) {
    positionCounts.set(fa.position, (positionCounts.get(fa.position) ?? 0) + 1);
    settingCounts.set(fa.setting, (settingCounts.get(fa.setting) ?? 0) + 1);
    intensityCounts.set(fa.intensity, (intensityCounts.get(fa.intensity) ?? 0) + 1);
    totalScore += fa.visualInterestScore;
  }

  const topPositions = [...positionCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const topSettings = [...settingCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2);
  const avgScore = frameAnalyses.length > 0 ? (totalScore / frameAnalyses.length).toFixed(1) : '0';

  // Aggregate JoyTag tags from all frames (most reliable visual detection)
  const joytagAggregated = new Map<string, { category: string; value: string; totalConf: number; count: number }>();
  for (const fa of frameAnalyses) {
    if (!fa.joytagTags?.length) continue;
    for (const jt of fa.joytagTags) {
      const category = jt.category || 'detected';
      const value = jt.mappedValue || jt.tag;
      const key = `${category}:${value}`.toLowerCase();
      const existing = joytagAggregated.get(key);
      if (existing) {
        existing.totalConf += jt.confidence;
        existing.count++;
      } else {
        joytagAggregated.set(key, { category, value, totalConf: jt.confidence, count: 1 });
      }
    }
  }

  // Format JoyTag tags for prompt - only include tags appearing in 10%+ of frames
  const minJoytagFrames = Math.max(2, Math.ceil(frameAnalyses.length * 0.1));
  const joytagForPrompt = [...joytagAggregated.values()]
    .filter(t => t.count >= minJoytagFrames || frameAnalyses.length <= 5)
    .map(t => ({
      category: t.category,
      value: t.value,
      confidence: Math.min(1, (t.totalConf / t.count) + (t.count / frameAnalyses.length) * 0.2),
      frameCount: t.count,
    }))
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 30); // Top 30 JoyTag detections

  // COMBO DETECTION: Combine participant indicators into proper participant tags
  const soloFemaleIdx = joytagForPrompt.findIndex(t => t.category === 'participants' && t.value === 'solo female');
  const soloMaleIdx = joytagForPrompt.findIndex(t => t.category === 'participants' && t.value === 'solo male');
  const penisIdx = joytagForPrompt.findIndex(t => t.value === 'penis' || t.value.includes('penis'));

  if (soloFemaleIdx !== -1 && soloMaleIdx !== -1) {
    // 1girl + 1boy = MF
    const soloFemale = joytagForPrompt[soloFemaleIdx];
    const soloMale = joytagForPrompt[soloMaleIdx];
    const combinedConfidence = (soloFemale.confidence + soloMale.confidence) / 2;
    const combinedFrameCount = Math.max(soloFemale.frameCount, soloMale.frameCount);

    // Remove both solo tags (remove higher index first to preserve lower index)
    const indicesToRemove = [soloFemaleIdx, soloMaleIdx].sort((a, b) => b - a);
    for (const idx of indicesToRemove) {
      joytagForPrompt.splice(idx, 1);
    }

    // Add combined MF tag
    joytagForPrompt.push({
      category: 'participants',
      value: 'mf',
      confidence: combinedConfidence,
      frameCount: combinedFrameCount,
    });
  } else if (soloFemaleIdx !== -1 && penisIdx !== -1 && soloMaleIdx === -1) {
    // 1girl + penis (no 1boy) = MF (male present but not fully detected)
    const soloFemale = joytagForPrompt[soloFemaleIdx];
    const penisTag = joytagForPrompt[penisIdx];
    const combinedConfidence = (soloFemale.confidence + penisTag.confidence) / 2;
    const combinedFrameCount = Math.max(soloFemale.frameCount, penisTag.frameCount);

    // Remove solo female tag
    joytagForPrompt.splice(soloFemaleIdx, 1);

    // Add combined MF tag
    joytagForPrompt.push({
      category: 'participants',
      value: 'mf',
      confidence: combinedConfidence,
      frameCount: combinedFrameCount,
    });
  }

  let joytagSection = '';
  if (joytagForPrompt.length > 0) {
    const joytagByCategory = new Map<string, Array<{ value: string; confidence: number; frameCount: number }>>();
    for (const jt of joytagForPrompt) {
      const existing = joytagByCategory.get(jt.category) || [];
      existing.push({ value: jt.value, confidence: jt.confidence, frameCount: jt.frameCount });
      joytagByCategory.set(jt.category, existing);
    }

    const joytagLines = [...joytagByCategory.entries()]
      .map(([cat, tags]) => `  - ${cat}: ${tags.map(t => `${t.value}(${(t.confidence * 100).toFixed(0)}%)`).join(', ')}`)
      .join('\n');

    joytagSection = `
JOYTAG DETECTED TAGS (HIGH CONFIDENCE - TREAT AS AUTHORITATIVE):
${joytagLines}

CRITICAL: JoyTag visual detection is highly reliable. You MUST incorporate these detected tags into your output.
- For tags in categories: activity, position, participants, appearance, body type, clothing, hair - JoyTag is authoritative
- If JoyTag detects a tag with >70% confidence, include it in your output with similar or higher confidence
- JoyTag participant tags (solo female, lesbian, threesome, etc.) are especially reliable for performer count
`;
  }

  // Format existing tags by category for the prompt
  let existingTagsSection = '';
  if (existingTags && existingTags.length > 0) {
    const tagsByCategory = new Map<string, string[]>();
    for (const tag of existingTags) {
      const existing = tagsByCategory.get(tag.category) || [];
      existing.push(tag.name);
      tagsByCategory.set(tag.category, existing);
    }

    const categoryLines = [...tagsByCategory.entries()]
      .map(([cat, tags]) => `  - ${cat}: ${tags.join(', ')}`)
      .join('\n');

    existingTagsSection = `
EXISTING TAGS IN DATABASE (PREFER THESE):
${categoryLines}

IMPORTANT: When selecting tags, you MUST prefer using tags from the "EXISTING TAGS" list above when they match the content.
- For each tag you generate, first check if an existing tag fits the detected content
- Use the EXACT spelling and format from the existing tags list
- Only create new tag values if NO existing tag adequately describes the content
- If you use an existing tag, set confidence to 0.85 or higher to indicate a match
`;
  }

  return `SYSTEM: You are creating a final digest for an adult video. Synthesize the analysis data into tags, clip suggestions, and an ad cut specification.

VIDEO INFO:
- Duration: ${videoMeta.duration}s (${formatTime(videoMeta.duration)})
- Filename: ${videoMeta.filename}
- Frames analyzed: ${frameAnalyses.length}
- Average visual score: ${avgScore}/10

ANALYSIS SUMMARY:
- Top positions: ${topPositions.map(([p, c]) => `${p}(${c})`).join(', ') || 'unknown'}
- Settings: ${topSettings.map(([s, c]) => `${s}(${c})`).join(', ') || 'unknown'}
- Intensity distribution: ${[...intensityCounts.entries()].map(([i, c]) => `${i}:${c}`).join(', ')}
${joytagSection}${existingTagsSection}
FRAME DATA (timestamp, position, setting, intensity, score, performers):
${JSON.stringify(formattedFrameAnalyses)}

TRANSCRIPT CLIPS (if available):
${transcriptClips.length > 0 ? JSON.stringify(transcriptClips) : 'No transcript clips identified'}

TASK: Create the final digest with three components.

OUTPUT FORMAT - Return ONLY this JSON:
{
  "tags": [
    {"category": "position", "value": "string", "confidence": 0.0-1.0, "evidence": ["frame timestamps or counts"], "is_existing": true/false},
    {"category": "setting", "value": "string", "confidence": 0.0-1.0, "evidence": [], "is_existing": true/false},
    {"category": "intensity", "value": "string", "confidence": 0.0-1.0, "evidence": [], "is_existing": true/false},
    {"category": "performer_count", "value": "string", "confidence": 0.0-1.0, "evidence": [], "is_existing": true/false}
  ],
  "suggested_clips": [
    {
      "start_time": float,
      "end_time": float,
      "reason": "string",
      "type": "visual" or "audio" or "both",
      "interest_score": 1-10,
      "tags": ["relevant", "tags"]
    }
  ],
  "ad_cut_spec": {
    "total_duration": integer (target ${maxAdDuration}s),
    "suggested_title": "catchy title based on content",
    "clips": [{"start_time": float, "end_time": float, "order": 1}]
  }
}

RULES:
1. Tags: Include at least position, setting, intensity, performer_count. Confidence based on frame agreement.
   - HIGHEST PRIORITY: JoyTag detected tags are authoritative. Include all JoyTag tags with >60% confidence.
   - JoyTag categories (activity, position, participants, appearance, body type, clothing) override other sources.${existingTags?.length ? '\n   - Prefer matching existing tags from the database list when they align with JoyTag detections. Set is_existing=true if using an existing tag.' : ''}
2. Suggested clips: ${minClipDuration}-180 seconds each. 3-6 clips.
   - CRITICAL: Prioritize VARIETY - select clips from DIFFERENT positions AND different settings
   - Each clip should showcase a different position or setting combination when possible
   - Include the position and setting in each clip's tags array
   - Prioritize high visual scores but ensure diversity
3. Ad cut: Select best moments totaling ~${maxAdDuration}s. MUST include variety of positions/settings. Start strong, build, peak, end memorably.

OUTPUT: Return ONLY valid JSON. Begin with { and end with }`;
}
