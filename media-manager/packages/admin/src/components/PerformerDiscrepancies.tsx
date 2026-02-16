import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import './PerformerDiscrepancies.css';

interface Discrepancy {
  id: number;
  videoId: number | null;
  digestId: number | null;
  parsedPerformerName: string;
  parsedMethod: string | null;
  parsedConfidence: number | null;
  detectedPerformerId: number | null;
  detectedPerformerName: string | null;
  faceMatchConfidence: number | null;
  faceSimilarity: number | null;
  discrepancyType: string;
  status: string;
  resolution: string | null;
  adminNotes: string | null;
  createdAt: string;
  video?: { filename: string; path: string };
  detectedPerformer?: { name: string; faceCropPath: string | null };
}

interface UnassignedFace {
  id: number;
  faceCropPath: string | null;
  gender: number | null;
  age: number | null;
  detectionScore: number | null;
  frameTimestamp: number | null;
}

interface DiscrepancyStats {
  pending: number;
  resolved: number;
  byType: Record<string, number>;
}

const DISCREPANCY_TYPES: Record<string, { label: string; color: string; icon: string }> = {
  no_face_match: { label: 'No Face Match', color: '#f59e0b', icon: '?' },
  low_confidence: { label: 'Low Confidence', color: '#eab308', icon: '!' },
  name_mismatch: { label: 'Name Mismatch', color: '#ef4444', icon: '~' },
  gender_mismatch: { label: 'Gender Mismatch', color: '#a855f7', icon: '*' },
  unknown_performer: { label: 'Unknown Performer', color: '#3b82f6', icon: '?' },
  extra_face: { label: 'Extra Face', color: '#6b7280', icon: '+' },
};

const RESOLUTIONS = [
  { value: 'use_filename', label: 'Use Filename', description: 'Trust the parsed performer name' },
  { value: 'use_face', label: 'Use Face', description: 'Trust face detection result' },
  { value: 'create_alias', label: 'Create Alias', description: 'Link both names to same performer' },
  { value: 'ignore', label: 'Ignore', description: 'No action needed' },
];

function getFaceCropUrl(faceCropPath: string): string {
  return `/api/faces/crops${faceCropPath.replace(/^.*\/face_crops/, '')}`;
}

interface PerformerDiscrepanciesProps {
  authHeaders: Record<string, string>;
}

export function PerformerDiscrepancies({ authHeaders }: PerformerDiscrepanciesProps) {
  const [discrepancies, setDiscrepancies] = useState<Discrepancy[]>([]);
  const [stats, setStats] = useState<DiscrepancyStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [resolving, setResolving] = useState(false);

  const fetchDiscrepancies = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.append('status', statusFilter);
      if (typeFilter) params.append('type', typeFilter);
      params.append('limit', '100');

      const response = await fetch(`/api/admin/discrepancies?${params}`, {
        headers: authHeaders,
      });
      if (response.ok) {
        const data = await response.json();
        setDiscrepancies(data.discrepancies);
      }
    } catch (error) {
      console.error('Failed to fetch discrepancies:', error);
    }
  }, [statusFilter, typeFilter, authHeaders]);

  const fetchStats = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/discrepancies/stats', {
        headers: authHeaders,
      });
      if (response.ok) {
        const data = await response.json();
        setStats(data);
      }
    } catch (error) {
      console.error('Failed to fetch stats:', error);
    }
  }, [authHeaders]);

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchDiscrepancies(), fetchStats()]).finally(() => setLoading(false));
  }, [fetchDiscrepancies, fetchStats]);

  const handleResolve = async (id: number, resolution: string, notes?: string) => {
    setResolving(true);
    try {
      const response = await fetch(`/api/admin/discrepancies/${id}/resolve`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ resolution, adminNotes: notes }),
      });

      if (response.ok) {
        await Promise.all([fetchDiscrepancies(), fetchStats()]);
        setExpandedId(null);
      }
    } catch (error) {
      console.error('Failed to resolve discrepancy:', error);
    } finally {
      setResolving(false);
    }
  };

  const handleAssignFace = async (discrepancyId: number, faceId: number, performerName: string) => {
    if (!confirm(`Assign this face to "${performerName}"?`)) return;

    setResolving(true);
    try {
      const response = await fetch(`/api/admin/discrepancies/${discrepancyId}/assign-face`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ faceId }),
      });

      if (response.ok) {
        await Promise.all([fetchDiscrepancies(), fetchStats()]);
        setExpandedId(null);
      }
    } catch (error) {
      console.error('Failed to assign face:', error);
    } finally {
      setResolving(false);
    }
  };

  const handleBulkResolve = async (resolution: string) => {
    if (selectedIds.size === 0) return;

    setResolving(true);
    try {
      const response = await fetch('/api/admin/discrepancies/bulk-resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ ids: Array.from(selectedIds), resolution }),
      });

      if (response.ok) {
        await Promise.all([fetchDiscrepancies(), fetchStats()]);
        setSelectedIds(new Set());
      }
    } catch (error) {
      console.error('Failed to bulk resolve:', error);
    } finally {
      setResolving(false);
    }
  };

  const toggleSelect = (id: number) => {
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedIds(newSet);
  };

  const selectAll = () => {
    if (selectedIds.size === discrepancies.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(discrepancies.map(d => d.id)));
    }
  };

  const getTypeInfo = (type: string) => DISCREPANCY_TYPES[type] || {
    label: type.replace(/_/g, ' '),
    color: '#6b7280',
    icon: '?',
  };

  if (loading) {
    return <div className="discrepancies-loading">Loading discrepancies...</div>;
  }

  return (
    <div className="performer-discrepancies">
      <div className="discrepancies-header">
        <h2>Performer Discrepancies</h2>
        {stats && (
          <div className="discrepancies-stats">
            <span className="stat pending">{stats.pending} pending</span>
            <span className="stat resolved">{stats.resolved} resolved</span>
          </div>
        )}
      </div>

      <div className="discrepancies-filters">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All Status</option>
          <option value="pending">Pending</option>
          <option value="confirmed">Resolved</option>
        </select>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
        >
          <option value="">All Types</option>
          {Object.entries(DISCREPANCY_TYPES).map(([key, { label }]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>

        {selectedIds.size > 0 && (
          <div className="bulk-actions">
            <span className="selected-count">{selectedIds.size} selected</span>
            {RESOLUTIONS.map(r => (
              <button
                key={r.value}
                onClick={() => handleBulkResolve(r.value)}
                disabled={resolving}
                className="bulk-btn"
                title={r.description}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {discrepancies.length === 0 ? (
        <div className="no-discrepancies">
          {statusFilter === 'pending'
            ? 'No pending discrepancies - all performer matches look good!'
            : 'No discrepancies found with the current filters.'}
        </div>
      ) : (
        <div className="discrepancies-list">
          <div className="list-header">
            <input
              type="checkbox"
              checked={selectedIds.size === discrepancies.length && discrepancies.length > 0}
              onChange={selectAll}
            />
            <span>Type</span>
            <span>Parsed Name</span>
            <span>Detected</span>
            <span>Confidence</span>
            <span>Video</span>
            <span>Actions</span>
          </div>

          {discrepancies.map((d) => {
            const typeInfo = getTypeInfo(d.discrepancyType);
            const isExpanded = expandedId === d.id;

            return (
              <div
                key={d.id}
                className={`discrepancy-row ${selectedIds.has(d.id) ? 'selected' : ''} ${isExpanded ? 'expanded' : ''}`}
              >
                <div className="row-main">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(d.id)}
                    onChange={() => toggleSelect(d.id)}
                  />

                  <span
                    className="type-badge"
                    style={{ backgroundColor: typeInfo.color }}
                    title={typeInfo.label}
                  >
                    {typeInfo.icon} {typeInfo.label}
                  </span>

                  <span className="parsed-name">{d.parsedPerformerName}</span>

                  <span className="detected-name">
                    {d.detectedPerformerName ? (
                      <>
                        {d.detectedPerformer?.faceCropPath && (
                          <img
                            className="inline-face-crop"
                            src={getFaceCropUrl(d.detectedPerformer.faceCropPath)}
                            alt=""
                          />
                        )}
                        <span className="arrow">&rarr;</span>
                        {d.detectedPerformerName}
                      </>
                    ) : (
                      <span className="no-match">No match</span>
                    )}
                  </span>

                  <span className="confidence">
                    {d.faceMatchConfidence !== null
                      ? `${(d.faceMatchConfidence * 100).toFixed(0)}%`
                      : '-'}
                  </span>

                  <span className="video-filename" title={d.video?.filename}>
                    {d.video?.filename?.substring(0, 30) || `Video #${d.videoId}`}
                    {d.video?.filename && d.video.filename.length > 30 ? '...' : ''}
                  </span>

                  <div className="row-actions">
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : d.id)}
                      className="expand-btn"
                    >
                      {isExpanded ? '[-]' : '[+]'}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <DiscrepancyDetails
                    discrepancy={d}
                    onResolve={handleResolve}
                    onAssignFace={handleAssignFace}
                    resolving={resolving}
                    authHeaders={authHeaders}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function DiscrepancyDetails({
  discrepancy,
  onResolve,
  onAssignFace,
  resolving,
  authHeaders,
}: {
  discrepancy: Discrepancy;
  onResolve: (id: number, resolution: string, notes?: string) => void;
  onAssignFace: (discrepancyId: number, faceId: number, performerName: string) => void;
  resolving: boolean;
  authHeaders: Record<string, string>;
}) {
  const [notes, setNotes] = useState('');
  const [unassignedFaces, setUnassignedFaces] = useState<UnassignedFace[]>([]);
  const [loadingFaces, setLoadingFaces] = useState(false);
  const [assigningFaceId, setAssigningFaceId] = useState<number | null>(null);

  useEffect(() => {
    if (!discrepancy.digestId) return;

    setLoadingFaces(true);
    fetch(`/api/admin/discrepancies/${discrepancy.id}/faces`, {
      headers: authHeaders,
    })
      .then(res => res.ok ? res.json() : { faces: [] })
      .then(data => setUnassignedFaces(data.faces))
      .catch(() => setUnassignedFaces([]))
      .finally(() => setLoadingFaces(false));
  }, [discrepancy.id, discrepancy.digestId, authHeaders]);

  const handleFaceClick = (faceId: number) => {
    setAssigningFaceId(faceId);
    onAssignFace(discrepancy.id, faceId, discrepancy.parsedPerformerName);
  };

  return (
    <div className="discrepancy-details">
      <div className="details-grid">
        <div className="detail-item">
          <label>Video:</label>
          <span>{discrepancy.video?.filename || `ID: ${discrepancy.videoId}`}</span>
        </div>

        <div className="detail-item">
          <label>Parse Method:</label>
          <span>{discrepancy.parsedMethod || 'unknown'}</span>
        </div>

        {discrepancy.faceSimilarity !== null && (
          <div className="detail-item">
            <label>Face Similarity:</label>
            <span>{(discrepancy.faceSimilarity * 100).toFixed(1)}%</span>
          </div>
        )}

        <div className="detail-item">
          <label>Created:</label>
          <span>{new Date(discrepancy.createdAt).toLocaleString()}</span>
        </div>

        {discrepancy.digestId && (
          <div className="detail-item">
            <label>Digest:</label>
            <Link to={`/digests/${discrepancy.digestId}`}>View Digest #{discrepancy.digestId}</Link>
          </div>
        )}
      </div>

      {discrepancy.detectedPerformer?.faceCropPath && (
        <div className="face-preview">
          <img
            src={getFaceCropUrl(discrepancy.detectedPerformer.faceCropPath)}
            alt="Detected face"
          />
          <span>Detected as: {discrepancy.detectedPerformer.name}</span>
        </div>
      )}

      {discrepancy.digestId && discrepancy.status === 'pending' && (
        <div className="unassigned-faces-section">
          <h4>Unassigned Faces from this Video</h4>
          {loadingFaces ? (
            <div className="faces-loading">Loading faces...</div>
          ) : unassignedFaces.length === 0 ? (
            <div className="no-faces">No unassigned faces found in this digest</div>
          ) : (
            <div className="unassigned-faces">
              {unassignedFaces.map(face => (
                <button
                  key={face.id}
                  className={`unassigned-face-btn ${assigningFaceId === face.id ? 'assigning' : ''}`}
                  onClick={() => handleFaceClick(face.id)}
                  disabled={resolving || assigningFaceId !== null}
                  title={`Assign to "${discrepancy.parsedPerformerName}"${face.frameTimestamp !== null ? ` (${face.frameTimestamp.toFixed(1)}s)` : ''}`}
                >
                  {face.faceCropPath ? (
                    <img
                      src={getFaceCropUrl(face.faceCropPath)}
                      alt={`Face #${face.id}`}
                    />
                  ) : (
                    <div className="face-placeholder">?</div>
                  )}
                  <span className="unassigned-face-label">
                    {face.gender === 0 ? 'F' : face.gender === 1 ? 'M' : '?'}
                    {face.age !== null ? ` ${face.age}` : ''}
                  </span>
                  {assigningFaceId === face.id && (
                    <div className="assigning-overlay">...</div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {discrepancy.status === 'pending' && (
        <div className="resolution-actions">
          <textarea
            placeholder="Admin notes (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
          />
          <div className="resolution-buttons">
            {RESOLUTIONS.map((r) => (
              <button
                key={r.value}
                onClick={() => onResolve(discrepancy.id, r.value, notes)}
                disabled={resolving}
                className={`resolve-btn ${r.value}`}
                title={r.description}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {discrepancy.status !== 'pending' && (
        <div className="resolved-info">
          <span className="resolved-badge">Resolved: {discrepancy.resolution}</span>
          {discrepancy.adminNotes && <p className="admin-notes">{discrepancy.adminNotes}</p>}
        </div>
      )}
    </div>
  );
}

export default PerformerDiscrepancies;
