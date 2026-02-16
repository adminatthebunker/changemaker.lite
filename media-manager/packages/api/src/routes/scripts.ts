import { FastifyInstance } from 'fastify';
import { readdirSync, statSync } from 'fs';
import { join } from 'path';

interface Creator {
  name: string;
  horizontalCount: number;
  verticalCount: number;
}

interface Directory {
  name: string;
  path: string;
}

export async function scriptsRoutes(fastify: FastifyInstance) {
  // Get list of GIF creators for dropdown
  fastify.get('/creators', async () => {
    const gifsDir = process.env.GIFS_PATH || '/media/gifs';
    const creators: Creator[] = [];

    try {
      const entries = readdirSync(gifsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.name.startsWith('.')) {
          const creatorPath = join(gifsDir, entry.name);
          let horizontalCount = 0;
          let verticalCount = 0;

          try {
            const horizontalPath = join(creatorPath, 'horizontal');
            horizontalCount = readdirSync(horizontalPath)
              .filter(f => f.endsWith('.mp4')).length;
          } catch {
            // horizontal directory doesn't exist
          }

          try {
            const verticalPath = join(creatorPath, 'vertical');
            verticalCount = readdirSync(verticalPath)
              .filter(f => f.endsWith('.mp4')).length;
          } catch {
            // vertical directory doesn't exist
          }

          if (horizontalCount > 0 || verticalCount > 0) {
            creators.push({
              name: entry.name,
              horizontalCount,
              verticalCount
            });
          }
        }
      }
    } catch (err) {
      console.error('Error reading creators:', err);
    }

    return creators.sort((a, b) => a.name.localeCompare(b.name));
  });

  // Get available directories for reencode --dir option
  fastify.get('/directories', async () => {
    const libraryDir = process.env.SOURCE_LIBRARY || '/media/studios';
    const directories: Directory[] = [];

    try {
      const entries = readdirSync(libraryDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.name.startsWith('.')) {
          // Skip special directories
          if (['scripts'].includes(entry.name)) {
            continue;
          }
          directories.push({
            name: entry.name,
            path: join(libraryDir, entry.name)
          });
        }
      }
    } catch (err) {
      console.error('Error reading directories:', err);
    }

    return directories.sort((a, b) => a.name.localeCompare(b.name));
  });

  // Get available overlay sources for compilation scripts (subdirectories of gifs folder)
  fastify.get('/overlay-sources', async () => {
    const gifsDir = process.env.GIFS_PATH || '/media/gifs';
    const sources: { name: string; count: number }[] = [];

    try {
      const entries = readdirSync(gifsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.name.startsWith('.')) {
          // Count total videos in this directory (including subdirectories)
          let totalCount = 0;
          const dirPath = join(gifsDir, entry.name);

          try {
            // Check horizontal subdirectory
            const horizontalPath = join(dirPath, 'horizontal');
            totalCount += readdirSync(horizontalPath).filter(f => f.endsWith('.mp4')).length;
          } catch { /* no horizontal dir */ }

          try {
            // Check vertical subdirectory
            const verticalPath = join(dirPath, 'vertical');
            totalCount += readdirSync(verticalPath).filter(f => f.endsWith('.mp4')).length;
          } catch { /* no vertical dir */ }

          // Also count videos directly in the directory
          try {
            totalCount += readdirSync(dirPath).filter(f => f.endsWith('.mp4')).length;
          } catch { /* couldn't read */ }

          sources.push({
            name: entry.name,
            count: totalCount
          });
        }
      }
    } catch (err) {
      console.error('Error reading overlay sources:', err);
    }

    return sources.sort((a, b) => b.count - a.count);
  });

  // Get combined list of studios and creators for exclusion multi-select
  fastify.get('/exclusion-options', async () => {
    const libraryDir = process.env.SOURCE_LIBRARY || '/media/studios';
    const gifsDir = process.env.GIFS_PATH || '/media/gifs';

    interface ExclusionOption {
      name: string;
      type: 'studio' | 'creator';
      videoCount: number;
    }

    const options: ExclusionOption[] = [];

    // Add studio directories
    try {
      const entries = readdirSync(libraryDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.name.startsWith('.')) {
          if (['scripts'].includes(entry.name)) continue;
          options.push({
            name: entry.name,
            type: 'studio',
            videoCount: 0
          });
        }
      }
    } catch (err) {
      console.error('Error reading studios for exclusion options:', err);
    }

    // Add GIF creators
    try {
      const entries = readdirSync(gifsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.name.startsWith('.')) {
          let count = 0;
          try {
            const hPath = join(gifsDir, entry.name, 'horizontal');
            count += readdirSync(hPath).filter(f => f.endsWith('.mp4')).length;
          } catch { /* no horizontal dir */ }
          try {
            const vPath = join(gifsDir, entry.name, 'vertical');
            count += readdirSync(vPath).filter(f => f.endsWith('.mp4')).length;
          } catch { /* no vertical dir */ }

          if (count > 0) {
            options.push({
              name: entry.name,
              type: 'creator',
              videoCount: count
            });
          }
        }
      }
    } catch (err) {
      console.error('Error reading creators for exclusion options:', err);
    }

    return options.sort((a, b) => a.name.localeCompare(b.name));
  });

  // Get list of local videos for GIF generation source selection
  fastify.get('/local-videos', async (request) => {
    const query = request.query as {
      limit?: string;
      offset?: string;
      search?: string;
    };

    const limit = Math.min(parseInt(query.limit || '100'), 500);
    const offset = parseInt(query.offset || '0');
    const searchTerm = query.search?.toLowerCase() || '';

    interface LocalVideo {
      path: string;
      filename: string;
      directory: string;
      directoryType: string;
      durationSeconds?: number;
      quality?: string;
      orientation?: string;
    }

    const videos: LocalVideo[] = [];

    // Define local directories to scan
    const localDirs = [
      { type: 'Studios', path: process.env.SOURCE_LIBRARY || '/media/studios' },
      { type: 'Private', path: process.env.PRIVATE_PATH || '/media/private' },
      { type: 'Inbox', path: process.env.INBOX_PATH || '/media/inbox' },
    ];

    // Recursively scan directories for videos
    const scanDirectory = (dirPath: string, directoryType: string, baseName: string, depth: number = 0) => {
      if (depth > 3) return; // Limit recursion depth

      try {
        const entries = readdirSync(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          const fullPath = join(dirPath, entry.name);
          if (entry.isDirectory() && !entry.name.startsWith('.')) {
            // Skip special subdirectories
            if (!['horizontal', 'vertical', 'scripts'].includes(entry.name)) {
              scanDirectory(fullPath, directoryType, entry.name, depth + 1);
            }
          } else if (entry.isFile() && entry.name.endsWith('.mp4')) {
            // Apply search filter early
            if (searchTerm && !entry.name.toLowerCase().includes(searchTerm)) {
              continue;
            }

            // Parse metadata from filename
            let durationSeconds: number | undefined;
            let quality: string | undefined;
            let orientation: string | undefined;

            // Parse [H:MM] or [M:SS] duration format
            const durationMatch = entry.name.match(/\[(\d+):(\d+)\]/);
            if (durationMatch) {
              const first = parseInt(durationMatch[1]);
              const second = parseInt(durationMatch[2]);
              // If first number >= 60, it's likely hours:minutes, otherwise minutes:seconds
              if (first >= 10) {
                durationSeconds = first * 60 + second; // H:MM or M:SS format
              } else {
                durationSeconds = first * 3600 + second * 60; // H:MM format
              }
            }

            // Parse [Xs] seconds format
            const secondsMatch = entry.name.match(/\[(\d+)s\]/);
            if (secondsMatch) {
              durationSeconds = parseInt(secondsMatch[1]);
            }

            // Parse quality
            const qualityMatch = entry.name.match(/\[(4K|1440p|1080p|720p|480p|SD)\]/i);
            if (qualityMatch) quality = qualityMatch[1];

            // Parse orientation
            const orientationMatch = entry.name.match(/\[([HV])\]\.mp4$/i);
            if (orientationMatch) orientation = orientationMatch[1].toUpperCase();

            videos.push({
              path: fullPath,
              filename: entry.name,
              directory: baseName,
              directoryType,
              durationSeconds,
              quality,
              orientation,
            });
          }
        }
      } catch {
        // Directory not accessible, skip silently
      }
    };

    // Scan all local directories
    for (const dir of localDirs) {
      try {
        const entries = readdirSync(dir.path, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory() && !entry.name.startsWith('.')) {
            if (!['horizontal', 'vertical', 'scripts'].includes(entry.name)) {
              scanDirectory(join(dir.path, entry.name), dir.type, entry.name);
            }
          } else if (entry.isFile() && entry.name.endsWith('.mp4')) {
            // Apply search filter
            if (searchTerm && !entry.name.toLowerCase().includes(searchTerm)) {
              continue;
            }
            // Videos at root level of local directories
            videos.push({
              path: join(dir.path, entry.name),
              filename: entry.name,
              directory: dir.type,
              directoryType: dir.type,
            });
          }
        }
      } catch {
        // Directory doesn't exist or not accessible
      }
    }

    // Sort by directory then filename
    videos.sort((a, b) => {
      const dirCompare = a.directory.localeCompare(b.directory);
      if (dirCompare !== 0) return dirCompare;
      return a.filename.localeCompare(b.filename);
    });

    // Apply pagination
    const paginatedVideos = videos.slice(offset, offset + limit);

    return {
      data: paginatedVideos,
      total: videos.length,
      limit,
      offset,
    };
  });
}
