/**
 * Pipeline Templates
 *
 * Pre-defined pipeline templates for common AI workflows.
 * These are seeded to the database on startup.
 */

import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import { eq } from 'drizzle-orm';
import type { ResourceCategory, PipelineStepType } from '../db/schema.js';

interface TemplateStep {
  name: string;
  stepType: PipelineStepType;
  dependsOn: string[];
  config?: Record<string, unknown>;
  resourceCategory: ResourceCategory;
  vramRequired: number;
  requiredContainers: string[];
}

interface TemplateDefinition {
  name: string;
  displayName: string;
  description: string;
  steps: TemplateStep[];
}

/**
 * Pre-defined pipeline templates
 */
export const PIPELINE_TEMPLATES: TemplateDefinition[] = [
  {
    name: 'full_digest',
    displayName: 'Full Video Digest',
    description: 'Complete video analysis: frame extraction, scene detection, vision analysis, transcription, and synthesis',
    steps: [
      {
        name: 'extract_frames',
        stepType: 'frame_extraction',
        dependsOn: [],
        config: { frameInterval: 30, frameCount: 20 },
        resourceCategory: 'cpu',
        vramRequired: 0,
        requiredContainers: [],
      },
      {
        name: 'detect_scenes',
        stepType: 'scene_detection',
        dependsOn: ['extract_frames'],
        resourceCategory: 'cpu',
        vramRequired: 0,
        requiredContainers: ['scene-detection'],
      },
      {
        name: 'transcribe_audio',
        stepType: 'transcription',
        dependsOn: [],
        resourceCategory: 'gpu_ai',
        vramRequired: 2000,
        requiredContainers: ['whisper'],
      },
      {
        name: 'analyze_frames',
        stepType: 'vision_analysis',
        dependsOn: ['extract_frames', 'transcribe_audio'],
        resourceCategory: 'gpu_ai',
        vramRequired: 5000,
        requiredContainers: ['face-recognition', 'yolo-detection', 'joytag'],
      },
      {
        name: 'synthesize_results',
        stepType: 'synthesis',
        dependsOn: ['analyze_frames', 'transcribe_audio', 'detect_scenes'],
        resourceCategory: 'gpu_ai',
        vramRequired: 4000,
        requiredContainers: ['ollama'],
      },
    ],
  },
  {
    name: 'quick_digest',
    displayName: 'Quick Video Digest',
    description: 'Fast video analysis with fewer frames, no transcription',
    steps: [
      {
        name: 'extract_frames',
        stepType: 'frame_extraction',
        dependsOn: [],
        config: { frameInterval: 60, frameCount: 10 },
        resourceCategory: 'cpu',
        vramRequired: 0,
        requiredContainers: [],
      },
      {
        name: 'detect_scenes',
        stepType: 'scene_detection',
        dependsOn: [],
        resourceCategory: 'cpu',
        vramRequired: 0,
        requiredContainers: ['scene-detection'],
      },
      {
        name: 'analyze_frames',
        stepType: 'vision_analysis',
        dependsOn: ['extract_frames'],
        resourceCategory: 'gpu_ai',
        vramRequired: 5000,
        requiredContainers: ['face-recognition', 'yolo-detection', 'joytag'],
      },
      {
        name: 'synthesize_results',
        stepType: 'synthesis',
        dependsOn: ['analyze_frames', 'detect_scenes'],
        resourceCategory: 'gpu_ai',
        vramRequired: 4000,
        requiredContainers: ['ollama'],
      },
    ],
  },
  {
    name: 'quick_tag',
    displayName: 'Quick Tag Generation',
    description: 'Fast tag generation using JoyTag with minimal frame extraction',
    steps: [
      {
        name: 'extract_frames',
        stepType: 'frame_extraction',
        dependsOn: [],
        config: { frameInterval: 60, frameCount: 5 },
        resourceCategory: 'cpu',
        vramRequired: 0,
        requiredContainers: [],
      },
      {
        name: 'generate_tags',
        stepType: 'tag_generation',
        dependsOn: ['extract_frames'],
        config: { threshold: 0.4, topK: 30 },
        resourceCategory: 'gpu_ai',
        vramRequired: 2000,
        requiredContainers: ['joytag'],
      },
    ],
  },
  {
    name: 'detailed_tag',
    displayName: 'Detailed Tag Generation',
    description: 'Thorough tag generation with more frames and lower threshold',
    steps: [
      {
        name: 'extract_frames',
        stepType: 'frame_extraction',
        dependsOn: [],
        config: { frameInterval: 20, frameCount: 30 },
        resourceCategory: 'cpu',
        vramRequired: 0,
        requiredContainers: [],
      },
      {
        name: 'generate_tags',
        stepType: 'tag_generation',
        dependsOn: ['extract_frames'],
        config: { threshold: 0.3, topK: 50 },
        resourceCategory: 'gpu_ai',
        vramRequired: 2000,
        requiredContainers: ['joytag'],
      },
    ],
  },
  {
    name: 'scene_analysis',
    displayName: 'Scene Analysis Only',
    description: 'Detect scene cuts in video for clip boundaries',
    steps: [
      {
        name: 'extract_frames',
        stepType: 'frame_extraction',
        dependsOn: [],
        config: { frameInterval: 10, frameCount: 50 },
        resourceCategory: 'cpu',
        vramRequired: 0,
        requiredContainers: [],
      },
      {
        name: 'detect_scenes',
        stepType: 'scene_detection',
        dependsOn: [],
        resourceCategory: 'cpu',
        vramRequired: 0,
        requiredContainers: ['scene-detection'],
      },
    ],
  },
  {
    name: 'transcription_only',
    displayName: 'Transcription Only',
    description: 'Extract and transcribe audio from video',
    steps: [
      {
        name: 'transcribe_audio',
        stepType: 'transcription',
        dependsOn: [],
        resourceCategory: 'gpu_ai',
        vramRequired: 2000,
        requiredContainers: ['whisper'],
      },
    ],
  },
  {
    name: 'vision_only',
    displayName: 'Vision Analysis Only',
    description: 'Analyze video frames without transcription or synthesis',
    steps: [
      {
        name: 'extract_frames',
        stepType: 'frame_extraction',
        dependsOn: [],
        config: { frameInterval: 30, frameCount: 20 },
        resourceCategory: 'cpu',
        vramRequired: 0,
        requiredContainers: [],
      },
      {
        name: 'analyze_frames',
        stepType: 'vision_analysis',
        dependsOn: ['extract_frames'],
        resourceCategory: 'gpu_ai',
        vramRequired: 5000,
        requiredContainers: ['face-recognition', 'yolo-detection', 'joytag'],
      },
    ],
  },
  {
    name: 'tag_and_scene',
    displayName: 'Tags + Scene Detection',
    description: 'Generate tags and detect scenes in parallel',
    steps: [
      {
        name: 'extract_frames',
        stepType: 'frame_extraction',
        dependsOn: [],
        config: { frameInterval: 30, frameCount: 20 },
        resourceCategory: 'cpu',
        vramRequired: 0,
        requiredContainers: [],
      },
      {
        name: 'detect_scenes',
        stepType: 'scene_detection',
        dependsOn: [],
        resourceCategory: 'cpu',
        vramRequired: 0,
        requiredContainers: ['scene-detection'],
      },
      {
        name: 'generate_tags',
        stepType: 'tag_generation',
        dependsOn: ['extract_frames'],
        resourceCategory: 'gpu_ai',
        vramRequired: 2000,
        requiredContainers: ['joytag'],
      },
    ],
  },
];

/**
 * Seed pipeline templates to the database
 * Uses upsert to update existing templates or insert new ones
 */
export async function seedPipelineTemplates(): Promise<void> {
  console.log('[PipelineTemplates] Seeding pipeline templates...');

  for (const template of PIPELINE_TEMPLATES) {
    try {
      // Check if template exists
      const existing = await db.query.pipelineTemplates.findFirst({
        where: (t, { eq }) => eq(t.name, template.name),
      });

      if (existing) {
        // Update existing template
        await db.update(schema.pipelineTemplates)
          .set({
            displayName: template.displayName,
            description: template.description,
            steps: template.steps,
            updatedAt: new Date(),
          })
          .where(eq(schema.pipelineTemplates.name, template.name));
        console.log(`[PipelineTemplates] Updated template: ${template.name}`);
      } else {
        // Insert new template
        await db.insert(schema.pipelineTemplates).values({
          name: template.name,
          displayName: template.displayName,
          description: template.description,
          steps: template.steps,
        });
        console.log(`[PipelineTemplates] Created template: ${template.name}`);
      }
    } catch (err) {
      console.error(`[PipelineTemplates] Failed to seed template ${template.name}:`, err);
    }
  }

  console.log(`[PipelineTemplates] Seeded ${PIPELINE_TEMPLATES.length} templates`);
}

/**
 * Get all template names
 */
export function getTemplateNames(): string[] {
  return PIPELINE_TEMPLATES.map(t => t.name);
}

/**
 * Get template definition by name
 */
export function getTemplate(name: string): TemplateDefinition | undefined {
  return PIPELINE_TEMPLATES.find(t => t.name === name);
}
