import type { ScriptConfig } from '../components/ScriptModal';

export const SCRIPT_CONFIGS: Record<string, ScriptConfig> = {
  organize_studio: {
    id: 'organize_studio',
    title: 'Organize by Studio',
    description: 'Normalize filenames, extract metadata (duration, quality, orientation), and organize files into studio directories.',
    jobType: 'organize_studio',
    fields: [],
    color: 'green',
  },

  reencode_streaming: {
    id: 'reencode_streaming',
    title: 'Reencode for Streaming',
    description: 'Re-encode video files to H.265/HEVC for optimal streaming. Uses GPU acceleration when available.',
    jobType: 'reencode_streaming',
    fields: [
      {
        name: 'dryRun',
        label: 'Dry Run',
        type: 'toggle',
        defaultValue: false,
        description: 'Preview what would be encoded without making changes',
      },
      {
        name: 'forceCpu',
        label: 'Force CPU Encoding',
        type: 'toggle',
        defaultValue: false,
        description: 'Skip GPU/NVENC and use CPU encoding (libx265)',
      },
      {
        name: 'debug',
        label: 'Debug Mode',
        type: 'toggle',
        defaultValue: false,
        description: 'Show verbose ffmpeg output and GPU diagnostics',
      },
      {
        name: 'skipHevc',
        label: 'Skip HEVC Files',
        type: 'toggle',
        defaultValue: true,
        description: 'Skip files already encoded in H.265/HEVC',
      },
      {
        name: 'forceAll',
        label: 'Force Re-encode All',
        type: 'toggle',
        defaultValue: false,
        description: 'Re-encode all files, even if already HEVC',
      },
      {
        name: 'targetDir',
        label: 'Target Directory',
        type: 'select',
        options: [], // Populated dynamically
        description: 'Process only files in a specific directory (optional)',
      },
    ],
    color: 'orange',
  },

  compile_random: {
    id: 'compile_random',
    title: 'Random Compilation',
    description: 'Create random horizontal and vertical compilations from GIF clips.',
    jobType: 'compile_random',
    fields: [
      {
        name: 'clipCount',
        label: 'Clip Count',
        type: 'select',
        options: [
          { label: '30 clips', value: 30 },
          { label: '60 clips', value: 60 },
          { label: '100 clips', value: 100 },
        ],
        defaultValue: 100,
      },
      {
        name: 'excludedDirs',
        label: 'Exclude Directories',
        type: 'multiselect',
        options: [], // Populated dynamically from API
        defaultValue: [],
        description: 'Select studios or creators to exclude from this compilation',
      },
    ],
    color: 'gray',
  },

  compile_quad: {
    id: 'compile_quad',
    title: 'Quad Compilation (with overlay)',
    description: 'Create a 4K compilation with 4 horizontal videos in a 2x2 grid and a center overlay with crossfade transitions.',
    jobType: 'compile_quad',
    fields: [
      {
        name: 'duration',
        label: 'Target Duration',
        type: 'select',
        options: [
          { label: '30 minutes', value: 30 },
          { label: '45 minutes', value: 45 },
          { label: '60 minutes', value: 60 },
          { label: '90 minutes', value: 90 },
          { label: '120 minutes', value: 120 },
        ],
        defaultValue: 60,
        required: true,
      },
      {
        name: 'overlaySource',
        label: 'Overlay Source',
        type: 'select',
        options: [], // Populated dynamically from API
        required: true,
        description: 'Select studio for center overlay videos',
      },
      {
        name: 'excludedDirs',
        label: 'Exclude Directories',
        type: 'multiselect',
        options: [], // Populated dynamically from API
        defaultValue: [],
        description: 'Select studios or creators to exclude from this compilation',
      },
    ],
    color: 'gray',
  },

  compile_quad_horizontal: {
    id: 'compile_quad_horizontal',
    title: 'Quad Horizontal (2x2 Grid)',
    description: 'Create a 4K compilation with 4 horizontal videos in a 2x2 grid layout.',
    jobType: 'compile_quad_horizontal',
    fields: [
      {
        name: 'clipSets',
        label: 'Clip Sets (4 videos each)',
        type: 'select',
        options: [
          { label: '30 sets (120 clips)', value: 30 },
          { label: '60 sets (240 clips)', value: 60 },
          { label: '100 sets (400 clips)', value: 100 },
        ],
        defaultValue: 100,
      },
      {
        name: 'excludedDirs',
        label: 'Exclude Directories',
        type: 'multiselect',
        options: [], // Populated dynamically from API
        defaultValue: [],
        description: 'Select studios or creators to exclude from this compilation',
      },
    ],
    color: 'gray',
  },

  compile_triple_vertical: {
    id: 'compile_triple_vertical',
    title: 'Triple Vertical',
    description: 'Create a 4K compilation with 3 vertical videos side by side.',
    jobType: 'compile_triple_vertical',
    fields: [
      {
        name: 'clipSets',
        label: 'Clip Sets (3 videos each)',
        type: 'select',
        options: [
          { label: '30 sets (90 clips)', value: 30 },
          { label: '60 sets (180 clips)', value: 60 },
          { label: '100 sets (300 clips)', value: 100 },
        ],
        defaultValue: 100,
      },
      {
        name: 'excludedDirs',
        label: 'Exclude Directories',
        type: 'multiselect',
        options: [], // Populated dynamically from API
        defaultValue: [],
        description: 'Select studios or creators to exclude from this compilation',
      },
    ],
    color: 'gray',
  },

  compile_mega: {
    id: 'compile_mega',
    title: 'Mega Compilation',
    description: 'Create a 4K compilation with 3 vertical columns of stacked videos and a center horizontal overlay with crossfade transitions.',
    jobType: 'compile_mega',
    fields: [
      {
        name: 'duration',
        label: 'Target Duration',
        type: 'select',
        options: [
          { label: '30 minutes', value: 30 },
          { label: '45 minutes', value: 45 },
          { label: '60 minutes', value: 60 },
          { label: '90 minutes', value: 90 },
          { label: '120 minutes', value: 120 },
        ],
        defaultValue: 60,
        required: true,
      },
      {
        name: 'overlaySource',
        label: 'Overlay Source',
        type: 'select',
        options: [], // Populated dynamically from API
        required: true,
        description: 'Select studio for center overlay videos',
      },
      {
        name: 'excludedDirs',
        label: 'Exclude Directories',
        type: 'multiselect',
        options: [], // Populated dynamically from API
        defaultValue: [],
        description: 'Select studios or creators to exclude from this compilation',
      },
    ],
    color: 'gray',
  },

  compile_gif: {
    id: 'compile_gif',
    title: 'GIF Compilations',
    description: 'Create compilations for GIF creator directories. Generates both horizontal and vertical compilations per creator.',
    jobType: 'compile_gif',
    fields: [
      {
        name: 'creator',
        label: 'Creator',
        type: 'select',
        options: [{ label: 'All Creators', value: 'all' }], // Extended dynamically
        defaultValue: 'all',
      },
      {
        name: 'excludedDirs',
        label: 'Exclude Creators',
        type: 'multiselect',
        options: [], // Populated dynamically from API
        defaultValue: [],
        description: 'Select creators to exclude from this compilation',
        showWhen: { field: 'creator', values: ['all'] },
      },
    ],
    color: 'gray',
  },

  generate_gif: {
    id: 'generate_gif',
    title: 'GIF Generation',
    description: 'Cut a source video into segments and organize as GIFs. Auto-detects orientation (H/V) and saves to local/gifs/<video-name>/horizontal or vertical.',
    jobType: 'generate_gif',
    fields: [
      {
        name: 'videoPath',
        label: 'Source Video',
        type: 'select',
        options: [], // Populated dynamically from API
        required: true,
        description: 'Select a video from the local library to cut into GIF segments',
      },
      {
        name: 'segmentDuration',
        label: 'Segment Duration',
        type: 'select',
        options: [
          { label: '30 seconds', value: 30 },
          { label: '45 seconds', value: 45 },
          { label: '59 seconds (default)', value: 59 },
          { label: '90 seconds', value: 90 },
          { label: '120 seconds', value: 120 },
        ],
        defaultValue: 59,
        description: 'Duration of each segment',
      },
    ],
    color: 'purple',
  },
};

// Helper to get primary action scripts (colored buttons at top)
export const PRIMARY_SCRIPTS = ['organize_studio', 'reencode_streaming'];

// Helper to get compilation scripts
export const COMPILATION_SCRIPTS = [
  'compile_random',
  'compile_quad',
  'compile_quad_horizontal',
  'compile_triple_vertical',
  'compile_mega',
  'compile_gif',
  'generate_gif',
];
