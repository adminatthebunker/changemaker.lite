/**
 * Default prompt templates for multi-stage VLM analysis.
 * Shared between API (execution) and Admin UI (display).
 */

/**
 * Stage 1: Full Description
 * Uses vision model to generate detailed narrative description of the frame.
 * Outputs plain text description focused on the scene content.
 */
export const DESCRIPTION_STAGE_PROMPT = `You are helping to categorize images. These descriptions are going to be given to another to find the tags.

Video filename: {{video_name}}

Describe this adult image. Focus on:
- The sexual act or position being performed. Focus on this - the sex act is most important.
- Physical descriptions of the performers (body type, hair, notable features)
- The setting and camera angle

The user has made tags in the system. Try to match the image with any of these tags. The tags are just for context, the scene may not show them.

{{existing_tags}}

Write a clear, direct description. No JSON, no formatting - just plain text.`;

/**
 * Stage 2: Tag Extraction
 * Uses text model with description context to extract searchable tags.
 * Prefers matching existing tags from database when applicable.
 */
export const TAGGING_STAGE_PROMPT = `SYSTEM: You are extracting searchable tags from adult content. Your goal is to select accurate tags that match an existing taxonomy when possible.

DESCRIPTION FROM PREVIOUS ANALYSIS:
{{description}}

EXISTING TAGS IN DATABASE (prefer these when applicable):
{{existing_tags}}

TASK: Extract tags from the description. For each tag:
1. Check if it matches an existing tag from the database list
2. If matched, use the EXACT spelling and mark source as "matched"
3. If no match exists, create a new tag and mark source as "visual" or "inferred"


EXAMPLE OUTPUT FORMAT - Return ONLY this JSON:
{
  "extractedTags": [
    {"category": "position", "value": "string", "confidence": 0.0-1.0, "source": "matched|visual|inferred"}
  ],
  "matchedExistingTags": [
    {"category": "string", "value": "string"}
  ]
}

Begin response with { and end with }`;

/**
 * Stage 3: Classification
 * Uses vision model to classify the frame and identify key moments for clip selection.
 */
export const CLASSIFICATION_STAGE_PROMPT = `SYSTEM: You are classifying image frames and identifying key moments for clip selection.

PREVIOUS ANALYSIS:
Description: {{description}}
Tags: {{tags}}

TASK: Classify this frame based on the visual content and previous analysis.

KEY MOMENT TYPES (mark isKeyMoment=true if frame represents):
- intro: Scene-setting, teasing, soft beginning
- action_peak: High-energy moment, distinctive position, peak action
- transition: Scene change, position switch, notable transition
- climax: Orgasm, peak intensity, culmination moment
- outro: Ending, cooldown, conclusion

CLASSIFICATION RULES:
- Position: Use standardized names (missionary, doggy style, cowgirl, reverse cowgirl, etc.)
- Setting: Use descriptive but concise terms
- Camera angle: One of: pov, wide shot, medium shot, close-up, overhead, side angle
- A frame is a "key moment" if it represents a distinctive visual or narrative point

OUTPUT FORMAT - Return ONLY this JSON:
{
  "position": "string",
  "setting": "string",
  "intensity": "soft|moderate|intense",
  "cameraAngle": "string",
  "visualInterestScore": 1-10,
  "isKeyMoment": true|false,
  "keyMomentType": "intro|action_peak|transition|climax|outro",
  "keyMomentReason": "string explaining why (only if isKeyMoment)"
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
  VIDEO_NAME: '{{video_name}}',
} as const;

/**
 * Synthesis Stage Template
 * This is a template showing the structure of the synthesis prompt.
 * The actual prompt is built dynamically with video metadata and frame analysis results.
 * Placeholders show where dynamic data is inserted.
 */
export const SYNTHESIS_STAGE_TEMPLATE = `SYSTEM: You are creating a final digest for an adult video. Synthesize the analysis data into tags, clip suggestions, and an ad cut specification.

VIDEO INFO:
- Duration: {{video_duration}}s ({{video_duration_formatted}})
- Filename: {{video_filename}}
- Frames analyzed: {{frame_count}}
- Average visual score: {{avg_score}}/10

ANALYSIS SUMMARY:
- Top positions: {{top_positions}}
- Settings: {{top_settings}}
- Intensity distribution: {{intensity_distribution}}

EXISTING TAGS IN DATABASE (PREFER THESE):
{{existing_tags_by_category}}

IMPORTANT: When selecting tags, you MUST prefer using tags from the "EXISTING TAGS" list above when they match the content.
- For each tag you generate, first check if an existing tag fits the detected content
- Use the EXACT spelling and format from the existing tags list
- Only create new tag values if NO existing tag adequately describes the content
- If you use an existing tag, set confidence to 0.85 or higher to indicate a match

FRAME DATA (timestamp, position, setting, intensity, score, performers):
{{frame_analyses_json}}

TRANSCRIPT CLIPS (if available):
{{transcript_clips_json}}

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
    "total_duration": integer (target {{max_ad_duration}}s),
    "suggested_title": "catchy title based on content",
    "clips": [{"start_time": float, "end_time": float, "order": 1}]
  }
}

RULES:
1. Tags: Include at least position, setting, intensity, performer_count. Confidence based on frame agreement.
   - CRITICAL: Prefer matching existing tags from the database list above. Set is_existing=true if using an existing tag.
2. Suggested clips: {{min_clip_duration}}-180 seconds each. 3-6 clips.
   - CRITICAL: Prioritize VARIETY - select clips from DIFFERENT positions AND different settings
   - Each clip should showcase a different position or setting combination when possible
   - Include the position and setting in each clip's tags array
   - Prioritize high visual scores but ensure diversity
3. Ad cut: Select best moments totaling ~{{max_ad_duration}}s. MUST include variety of positions/settings. Start strong, build, peak, end memorably.

OUTPUT: Return ONLY valid JSON. Begin with { and end with }`;

/**
 * Info about the synthesis prompt (which is dynamically generated)
 */
export const SYNTHESIS_PROMPT_INFO = {
  description: 'Combines all frame analyses into final tags, clips, and ad cut specification. This prompt is built dynamically with video metadata and frame analysis results.',
  isDynamic: true,
  template: SYNTHESIS_STAGE_TEMPLATE,
};

/**
 * Convenient object containing all default prompts
 */
export const DEFAULT_PROMPTS = {
  descriptionStage: DESCRIPTION_STAGE_PROMPT,
  taggingStage: TAGGING_STAGE_PROMPT,
  classificationStage: CLASSIFICATION_STAGE_PROMPT,
  synthesisInfo: SYNTHESIS_PROMPT_INFO,
} as const;

export type DefaultPrompts = typeof DEFAULT_PROMPTS;
