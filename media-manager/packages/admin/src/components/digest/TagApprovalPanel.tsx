import { useState, useEffect, useCallback } from 'react';
import { TagApprovalCard, SuggestedTag, TagCategory, Tag } from '../shared/TagApprovalCard';

interface PendingTagsResponse {
  digestId: number;
  pendingTags: SuggestedTag[];
  categories: TagCategory[];
  existingTags: Tag[];
}

interface TagApprovalPanelProps {
  digestId: number;
  onTagsChange?: () => void;
}

export function TagApprovalPanel({ digestId, onTagsChange }: TagApprovalPanelProps) {
  const [loading, setLoading] = useState(true);
  const [pendingTags, setPendingTags] = useState<SuggestedTag[]>([]);
  const [categories, setCategories] = useState<TagCategory[]>([]);
  const [existingTags, setExistingTags] = useState<Tag[]>([]);
  const [processing, setProcessing] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const getAuthHeaders = useCallback(() => {
    const token = localStorage.getItem('accessToken');
    return {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  }, []);

  const authToken = localStorage.getItem('accessToken') || undefined;

  const loadPendingTags = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/digests/${digestId}/pending-tags`, {
        headers: getAuthHeaders(),
      });

      if (!res.ok) {
        throw new Error('Failed to load pending tags');
      }

      const data: PendingTagsResponse = await res.json();
      setPendingTags(data.pendingTags);
      setCategories(data.categories);
      setExistingTags(data.existingTags);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, [digestId, getAuthHeaders]);

  useEffect(() => {
    loadPendingTags();
  }, [loadPendingTags]);

  const handleApprove = async (tagId: number) => {
    setProcessing(prev => new Set(prev).add(tagId));
    try {
      const res = await fetch(`/api/digests/${digestId}/bulk-tag-review`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          reviews: [{ tagId, action: 'approve' }],
        }),
      });

      if (res.ok) {
        setPendingTags(prev => prev.filter(t => t.id !== tagId));
        onTagsChange?.();
      }
    } catch (err) {
      console.error('Failed to approve tag:', err);
    } finally {
      setProcessing(prev => {
        const next = new Set(prev);
        next.delete(tagId);
        return next;
      });
    }
  };

  const handleReject = async (tagId: number) => {
    setProcessing(prev => new Set(prev).add(tagId));
    try {
      const res = await fetch(`/api/digests/${digestId}/bulk-tag-review`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          reviews: [{ tagId, action: 'reject' }],
        }),
      });

      if (res.ok) {
        setPendingTags(prev => prev.filter(t => t.id !== tagId));
        onTagsChange?.();
      }
    } catch (err) {
      console.error('Failed to reject tag:', err);
    } finally {
      setProcessing(prev => {
        const next = new Set(prev);
        next.delete(tagId);
        return next;
      });
    }
  };

  const handleMap = async (tagId: number, mapToTagId: number) => {
    setProcessing(prev => new Set(prev).add(tagId));
    try {
      const res = await fetch(`/api/digests/${digestId}/bulk-tag-review`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          reviews: [{ tagId, action: 'map', mapToTagId }],
        }),
      });

      if (res.ok) {
        setPendingTags(prev => prev.filter(t => t.id !== tagId));
        onTagsChange?.();
      }
    } catch (err) {
      console.error('Failed to map tag:', err);
    } finally {
      setProcessing(prev => {
        const next = new Set(prev);
        next.delete(tagId);
        return next;
      });
    }
  };

  const handleBulkApprove = async () => {
    const highConfidenceTags = pendingTags.filter(t => t.confidence >= 70);
    if (highConfidenceTags.length === 0) return;

    const tagIds = highConfidenceTags.map(t => t.id);
    setProcessing(new Set(tagIds));

    try {
      const res = await fetch(`/api/digests/${digestId}/bulk-tag-review`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          reviews: highConfidenceTags.map(t => ({ tagId: t.id, action: 'approve' })),
        }),
      });

      if (res.ok) {
        setPendingTags(prev => prev.filter(t => !tagIds.includes(t.id)));
        onTagsChange?.();
      }
    } catch (err) {
      console.error('Failed to bulk approve:', err);
    } finally {
      setProcessing(new Set());
    }
  };

  const handleBulkReject = async () => {
    const lowConfidenceTags = pendingTags.filter(t => t.confidence < 50);
    if (lowConfidenceTags.length === 0) return;

    const tagIds = lowConfidenceTags.map(t => t.id);
    setProcessing(new Set(tagIds));

    try {
      const res = await fetch(`/api/digests/${digestId}/bulk-tag-review`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          reviews: lowConfidenceTags.map(t => ({ tagId: t.id, action: 'reject' })),
        }),
      });

      if (res.ok) {
        setPendingTags(prev => prev.filter(t => !tagIds.includes(t.id)));
        onTagsChange?.();
      }
    } catch (err) {
      console.error('Failed to bulk reject:', err);
    } finally {
      setProcessing(new Set());
    }
  };

  // Group tags by category
  const tagsByCategory = pendingTags.reduce((acc, tag) => {
    const cat = tag.suggestedCategory;
    if (!acc[cat]) {
      acc[cat] = [];
    }
    acc[cat].push(tag);
    return acc;
  }, {} as Record<string, SuggestedTag[]>);

  const highConfidenceCount = pendingTags.filter(t => t.confidence >= 70).length;
  const lowConfidenceCount = pendingTags.filter(t => t.confidence < 50).length;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-32">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 text-center">
        <p className="text-red-400">{error}</p>
        <button
          onClick={loadPendingTags}
          className="mt-2 text-sm text-purple-400 hover:text-purple-300"
        >
          Try Again
        </button>
      </div>
    );
  }

  if (pendingTags.length === 0) {
    return (
      <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
        <svg className="w-12 h-12 text-green-500 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <p className="text-gray-400">All tags reviewed!</p>
        <p className="text-sm text-gray-500 mt-1">No pending tags require approval</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header with bulk actions */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h3 className="text-lg font-medium text-white">
            Pending Tags ({pendingTags.length})
          </h3>
          <p className="text-sm text-gray-400">
            Review AI-suggested tags for this video
          </p>
        </div>
        <div className="flex items-center gap-2">
          {highConfidenceCount > 0 && (
            <button
              onClick={handleBulkApprove}
              disabled={processing.size > 0}
              className="px-3 py-1.5 text-sm bg-green-500/20 text-green-400 rounded-lg hover:bg-green-500/30 transition-colors disabled:opacity-50 flex items-center gap-1"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Approve High Confidence ({highConfidenceCount})
            </button>
          )}
          {lowConfidenceCount > 0 && (
            <button
              onClick={handleBulkReject}
              disabled={processing.size > 0}
              className="px-3 py-1.5 text-sm bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 transition-colors disabled:opacity-50 flex items-center gap-1"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
              Reject Low Confidence ({lowConfidenceCount})
            </button>
          )}
          <button
            onClick={loadPendingTags}
            disabled={processing.size > 0}
            className="p-1.5 text-gray-400 hover:text-white transition-colors disabled:opacity-50"
            title="Refresh"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
        </div>
      </div>

      {/* Tags grouped by category */}
      <div className="space-y-4">
        {Object.entries(tagsByCategory).map(([category, tags]) => (
          <div key={category}>
            <h4 className="text-sm font-medium text-gray-400 uppercase mb-2">
              {category} ({tags.length})
            </h4>
            <div className="space-y-2">
              {tags.map(tag => (
                <div
                  key={tag.id}
                  className={processing.has(tag.id) ? 'opacity-50 pointer-events-none' : ''}
                >
                  <TagApprovalCard
                    tag={tag}
                    categories={categories}
                    existingTags={existingTags}
                    onApprove={handleApprove}
                    onReject={handleReject}
                    onMap={handleMap}
                    showFrameContext={true}
                    authToken={authToken}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default TagApprovalPanel;
