import { spawn } from 'child_process';
import { mkdir, stat, access } from 'fs/promises';
import path from 'path';

const FACE_CROPS_DIR = process.env.FACE_CROPS_DIR || '/app/data/face_crops';
const CROP_SIZE = 256; // Output size for face thumbnails
const PADDING_RATIO = 0.2; // 20% padding around detected face

/**
 * Run a command with spawn (no shell interpretation, safe for special characters)
 */
function runCommand(cmd: string, args: string[], timeout = 30000): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';

    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`Command timed out after ${timeout}ms`));
    }, timeout);

    proc.stdout?.on('data', (data) => { stdout += data.toString(); });
    proc.stderr?.on('data', (data) => { stderr += data.toString(); });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve(stdout);
      } else {
        reject(new Error(`Command failed with code ${code}: ${stderr}`));
      }
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/**
 * Get image dimensions using ffprobe
 */
async function getImageDimensions(imagePath: string): Promise<{ width: number; height: number }> {
  const output = await runCommand('ffprobe', [
    '-v', 'error',
    '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height',
    '-of', 'json',
    imagePath
  ]);

  const data = JSON.parse(output);
  const stream = data.streams?.[0];
  if (!stream?.width || !stream?.height) {
    throw new Error(`Could not get dimensions for ${imagePath}`);
  }
  return { width: stream.width, height: stream.height };
}

interface CropFaceOptions {
  sourcePath: string;
  bbox: [number, number, number, number]; // [x1, y1, x2, y2]
  digestId: number;
  frameIndex: number;
  faceIndex: number;
  padding?: number; // Override default padding ratio
  size?: number; // Override default crop size
}

interface CropFaceResult {
  cropPath: string;
  success: boolean;
  error?: string;
}

/**
 * Crop a single face from a source frame image.
 *
 * @param options - Cropping options including source path, bounding box, and identifiers
 * @returns Path to the cropped face image
 */
export async function cropFace(options: CropFaceOptions): Promise<CropFaceResult> {
  const {
    sourcePath,
    bbox,
    digestId,
    frameIndex,
    faceIndex,
    padding = PADDING_RATIO,
    size = CROP_SIZE,
  } = options;

  try {
    // Verify source file exists
    await access(sourcePath);

    // Get source image dimensions
    const { width: imgWidth, height: imgHeight } = await getImageDimensions(sourcePath);

    // Calculate crop region with padding
    const [x1, y1, x2, y2] = bbox;
    const faceWidth = x2 - x1;
    const faceHeight = y2 - y1;

    // Add padding to make the crop square and add context
    const maxDim = Math.max(faceWidth, faceHeight);
    const padAmount = Math.round(maxDim * padding);

    // Calculate padded crop region (centered, square)
    const cropSize = maxDim + (padAmount * 2);
    const centerX = x1 + faceWidth / 2;
    const centerY = y1 + faceHeight / 2;

    let cropX = Math.round(centerX - cropSize / 2);
    let cropY = Math.round(centerY - cropSize / 2);
    let cropW = Math.round(cropSize);
    let cropH = Math.round(cropSize);

    // Clamp to image boundaries
    cropX = Math.max(0, cropX);
    cropY = Math.max(0, cropY);
    cropW = Math.min(cropW, imgWidth - cropX);
    cropH = Math.min(cropH, imgHeight - cropY);

    // Ensure minimum crop size
    if (cropW < 10 || cropH < 10) {
      throw new Error(`Crop region too small: ${cropW}x${cropH}`);
    }

    // Create output directory
    const outputDir = path.join(FACE_CROPS_DIR, digestId.toString());
    await mkdir(outputDir, { recursive: true });

    // Generate output filename
    const outputFilename = `${frameIndex}_${faceIndex}.jpg`;
    const outputPath = path.join(outputDir, outputFilename);

    // Use ffmpeg to crop and resize
    // crop=w:h:x:y, scale to target size, output as JPEG
    await runCommand('ffmpeg', [
      '-y', // Overwrite output
      '-i', sourcePath,
      '-vf', `crop=${cropW}:${cropH}:${cropX}:${cropY},scale=${size}:${size}:force_original_aspect_ratio=increase,crop=${size}:${size}`,
      '-q:v', '2', // JPEG quality (2 = high quality)
      outputPath
    ], 30000);

    // Verify output was created
    await stat(outputPath);

    return {
      cropPath: outputPath,
      success: true,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      cropPath: '',
      success: false,
      error: message,
    };
  }
}

interface FaceData {
  bbox: [number, number, number, number];
  embedding: number[];
  gender: number;
  age: number;
  detScore: number;
}

interface CropAllFacesOptions {
  sourcePath: string;
  faces: FaceData[];
  digestId: number;
  frameIndex: number;
}

interface CropAllFacesResult {
  results: Array<{
    faceIndex: number;
    cropPath: string;
    success: boolean;
    error?: string;
  }>;
  successCount: number;
  failureCount: number;
}

/**
 * Crop all faces from a single frame.
 *
 * @param options - Options including source path, face data array, and identifiers
 * @returns Results for each face crop operation
 */
export async function cropAllFacesFromFrame(options: CropAllFacesOptions): Promise<CropAllFacesResult> {
  const { sourcePath, faces, digestId, frameIndex } = options;

  const results = await Promise.all(
    faces.map(async (face, faceIndex) => {
      const result = await cropFace({
        sourcePath,
        bbox: face.bbox,
        digestId,
        frameIndex,
        faceIndex,
      });
      return {
        faceIndex,
        ...result,
      };
    })
  );

  const successCount = results.filter(r => r.success).length;
  const failureCount = results.filter(r => !r.success).length;

  return {
    results,
    successCount,
    failureCount,
  };
}

/**
 * Get the relative path for serving face crops via API
 * Converts absolute path to API-friendly relative path
 */
export function getFaceCropServePath(absolutePath: string): string {
  // Convert /app/data/face_crops/123/0_0.jpg to /api/faces/crops/123/0_0.jpg
  const relativePath = absolutePath.replace(FACE_CROPS_DIR, '');
  return `/api/faces/crops${relativePath}`;
}

/**
 * Ensure the face crops directory exists
 */
export async function ensureFaceCropsDir(): Promise<void> {
  await mkdir(FACE_CROPS_DIR, { recursive: true });
}
