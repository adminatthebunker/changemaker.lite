import { useState } from 'react';
import { useApi } from '../hooks/useApi';

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  mediaId: number;
  mediaTitle: string;
}

const REPORT_TYPES = [
  { value: 'inappropriate', label: 'Inappropriate Content', description: 'Content that violates community guidelines' },
  { value: 'spam', label: 'Spam', description: 'Misleading or repetitive content' },
  { value: 'copyright', label: 'Copyright Violation', description: 'Unauthorized use of copyrighted material' },
  { value: 'illegal', label: 'Illegal Content', description: 'Content that may be illegal' },
  { value: 'false_info', label: 'False Information', description: 'Misleading or false claims' },
  { value: 'other', label: 'Other', description: 'Other issues not listed above' },
];

export function ReportModal({ isOpen, onClose, mediaId, mediaTitle }: ReportModalProps) {
  const { post } = useApi();
  const [selectedType, setSelectedType] = useState<string>('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedType) {
      setError('Please select a report type');
      return;
    }

    setLoading(true);
    setError('');

    try {
      await post(`/api/public/media/${mediaId}/report`, {
        reportType: selectedType,
        description: description.trim() || undefined,
      });
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setSelectedType('');
    setDescription('');
    setError('');
    setSuccess(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[110] p-4">
      <div className="bg-gray-900 rounded-xl w-full max-w-md overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-800 flex-shrink-0">
          <h2 className="text-xl font-semibold text-white">Report Content</h2>
          <button
            onClick={handleClose}
            className="p-2 hover:bg-gray-800 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-6 overflow-y-auto">
          {success ? (
            /* Success state */
            <div className="text-center py-4">
              <div className="w-16 h-16 bg-green-600/20 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="text-lg font-medium text-white mb-2">Report Submitted</h3>
              <p className="text-gray-400 text-sm mb-4">
                Thank you for helping keep our community safe. We'll review your report shortly.
              </p>
              <button
                onClick={handleClose}
                className="px-6 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors"
              >
                Done
              </button>
            </div>
          ) : (
            /* Form state */
            <>
              {/* Media being reported */}
              <p className="text-sm text-gray-400 mb-4">
                Reporting: <span className="text-white">{mediaTitle}</span>
              </p>

              {error && (
                <div className="bg-red-500/20 border border-red-500/50 rounded-lg p-3 mb-4">
                  <p className="text-red-400 text-sm">{error}</p>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Report type selection */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    What's the issue? <span className="text-red-400">*</span>
                  </label>
                  <div className="space-y-2">
                    {REPORT_TYPES.map((type) => (
                      <label
                        key={type.value}
                        className={`flex items-start gap-3 p-3 rounded-lg cursor-pointer transition-colors ${
                          selectedType === type.value
                            ? 'bg-purple-600/20 border border-purple-500'
                            : 'bg-gray-800 border border-gray-700 hover:border-gray-600'
                        }`}
                      >
                        <input
                          type="radio"
                          name="reportType"
                          value={type.value}
                          checked={selectedType === type.value}
                          onChange={(e) => setSelectedType(e.target.value)}
                          className="mt-1 text-purple-600 bg-gray-700 border-gray-600 focus:ring-purple-500"
                        />
                        <div>
                          <div className="text-white text-sm font-medium">{type.label}</div>
                          <div className="text-gray-400 text-xs">{type.description}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Optional description */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1">
                    Additional details (optional)
                  </label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={500}
                    rows={3}
                    className="w-full bg-gray-800 text-white rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none"
                    placeholder="Provide any additional context..."
                  />
                  <p className="text-xs text-gray-500 mt-1">{description.length}/500 characters</p>
                </div>

                {/* Action buttons */}
                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="flex-1 px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loading || !selectedType}
                    className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading ? 'Submitting...' : 'Submit Report'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
