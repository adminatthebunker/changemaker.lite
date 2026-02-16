import { useState, useEffect } from 'react';

interface DeleteConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  warningText: string;
  confirmButtonText: string;
  itemCount: number;
  loading?: boolean;
}

export function DeleteConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  warningText,
  confirmButtonText,
  itemCount,
  loading,
}: DeleteConfirmModalProps) {
  const [confirmText, setConfirmText] = useState('');
  const requiredText = 'DELETE';

  useEffect(() => {
    if (!isOpen) {
      setConfirmText('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-lg p-6 max-w-md w-full mx-4">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-red-500/20 rounded-full">
            <svg className="w-6 h-6 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h3 className="text-xl font-bold text-red-400">{title}</h3>
        </div>

        <p className="text-gray-300 mb-4">{message}</p>

        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 mb-4">
          <p className="text-red-400 text-sm font-medium">{warningText}</p>
        </div>

        <p className="text-gray-400 text-sm mb-2">
          Type <span className="font-mono text-red-400 font-bold">{requiredText}</span> to confirm deletion of {itemCount} video{itemCount !== 1 ? 's' : ''}:
        </p>

        <input
          type="text"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value.toUpperCase())}
          placeholder="Type DELETE to confirm"
          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white
            focus:outline-none focus:ring-2 focus:ring-red-500 mb-4"
          disabled={loading}
        />

        <div className="flex justify-end gap-4">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-gray-600 hover:bg-gray-500 rounded-lg transition-colors"
            disabled={loading}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirmText !== requiredText || loading}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-gray-600
              disabled:cursor-not-allowed rounded-lg transition-colors font-medium"
          >
            {loading ? 'Deleting...' : confirmButtonText}
          </button>
        </div>
      </div>
    </div>
  );
}
