import { useState, useCallback, useEffect } from 'react';
import { useApi } from './useApi';
import { VIDEO_BASE_URL } from '../utils/videoUrl';
import { GalleryImage, GalleryResponse } from '../types';

export function useGallery() {
  const { get, put, del, deviceId } = useApi();
  const [images, setImages] = useState<GalleryImage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchMyGallery = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await get<GalleryResponse>('/api/friends/gallery/my');
      setImages(response.data.map(img => ({
        ...img,
        url: `${VIDEO_BASE_URL}${img.url || `/gallery/${img.userId}/${img.filename}`}`,
      })));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch gallery');
    } finally {
      setIsLoading(false);
    }
  }, [get]);

  const uploadImage = useCallback(async (file: File): Promise<boolean> => {
    setIsUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('image', file);

      const token = localStorage.getItem('accessToken');
      const headers: HeadersInit = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      if (deviceId) {
        headers['X-Device-ID'] = deviceId;
      }

      const response = await fetch('/api/friends/gallery/upload', {
        method: 'POST',
        headers,
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Upload failed' }));
        throw new Error(errorData.error || 'Upload failed');
      }

      const data = await response.json();
      if (data.success && data.image) {
        const newImage = {
          ...data.image,
          url: `${VIDEO_BASE_URL}${data.image.url || `/gallery/${data.image.userId}/${data.image.filename}`}`,
        };
        setImages(prev => [...prev, newImage]);
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image');
      return false;
    } finally {
      setIsUploading(false);
    }
  }, [deviceId]);

  const deleteImage = useCallback(async (imageId: number): Promise<boolean> => {
    try {
      await del<{ success: boolean }>(`/api/friends/gallery/${imageId}`);
      setImages(prev => prev.filter(img => img.id !== imageId));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete image');
      return false;
    }
  }, [del]);

  const reorderImages = useCallback(async (imageIds: number[]): Promise<boolean> => {
    try {
      await put<{ success: boolean }>('/api/friends/gallery/reorder', { imageIds });
      // Update local state with new order
      setImages(prev => {
        const imageMap = new Map(prev.map(img => [img.id, img]));
        return imageIds.map((id, index) => {
          const img = imageMap.get(id);
          return img ? { ...img, position: index } : img!;
        }).filter(Boolean);
      });
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reorder images');
      return false;
    }
  }, [put]);

  const canUploadMore = images.length < 10;
  const remainingSlots = 10 - images.length;

  useEffect(() => {
    fetchMyGallery();
  }, [fetchMyGallery]);

  return {
    images,
    isLoading,
    isUploading,
    error,
    setError,
    fetchMyGallery,
    uploadImage,
    deleteImage,
    reorderImages,
    canUploadMore,
    remainingSlots,
  };
}
