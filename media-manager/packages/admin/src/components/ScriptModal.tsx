import { useState, useEffect } from 'react';

export interface FieldOption {
  label: string;
  value: string | number | boolean;
}

export interface FieldConfig {
  name: string;
  label: string;
  type: 'select' | 'toggle' | 'text' | 'multiselect';
  options?: FieldOption[];
  defaultValue?: string | number | boolean | string[];
  required?: boolean;
  description?: string;
  /** Only show this field when another field has one of these values */
  showWhen?: { field: string; values: (string | number | boolean)[] };
}

export interface ScriptConfig {
  id: string;
  title: string;
  description: string;
  jobType: string;
  fields: FieldConfig[];
  color?: 'green' | 'orange' | 'purple' | 'gray';
}

interface ScriptModalProps {
  config: ScriptConfig;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (jobType: string, params: Record<string, unknown>) => void;
  loading?: boolean;
}

export function ScriptModal({ config, isOpen, onClose, onSubmit, loading }: ScriptModalProps) {
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  // Initialize form with default values when config changes
  useEffect(() => {
    const defaults: Record<string, unknown> = {};
    config.fields.forEach(field => {
      if (field.defaultValue !== undefined) {
        defaults[field.name] = field.defaultValue;
      }
    });
    setFormData(defaults);
  }, [config]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(config.jobType, formData);
  };

  const renderField = (field: FieldConfig) => {
    switch (field.type) {
      case 'select':
        return (
          <div key={field.name} className="mb-4">
            <label className="block text-sm font-medium text-gray-300 mb-2">
              {field.label}
              {field.required && <span className="text-red-400 ml-1">*</span>}
            </label>
            <select
              value={String(formData[field.name] ?? '')}
              onChange={(e) => {
                const value = e.target.value;
                // Try to parse as number if it looks like one
                const parsedValue = /^\d+$/.test(value) ? parseInt(value, 10) : value;
                setFormData(prev => ({ ...prev, [field.name]: parsedValue }));
              }}
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
              required={field.required}
            >
              {!field.required && <option value="">Select...</option>}
              {field.options?.map(opt => (
                <option key={String(opt.value)} value={String(opt.value)}>
                  {opt.label}
                </option>
              ))}
            </select>
            {field.description && (
              <p className="text-xs text-gray-500 mt-1">{field.description}</p>
            )}
          </div>
        );

      case 'toggle':
        return (
          <div key={field.name} className="mb-4 flex items-center justify-between">
            <div>
              <label className="text-sm font-medium text-gray-300">
                {field.label}
              </label>
              {field.description && (
                <p className="text-xs text-gray-500">{field.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setFormData(prev => ({ ...prev, [field.name]: !prev[field.name] }))}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                formData[field.name] ? 'bg-purple-600' : 'bg-gray-600'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  formData[field.name] ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        );

      case 'text':
        return (
          <div key={field.name} className="mb-4">
            <label className="block text-sm font-medium text-gray-300 mb-2">
              {field.label}
              {field.required && <span className="text-red-400 ml-1">*</span>}
            </label>
            <input
              type="text"
              value={String(formData[field.name] ?? '')}
              onChange={(e) => setFormData(prev => ({ ...prev, [field.name]: e.target.value }))}
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
              required={field.required}
              placeholder={field.description}
            />
          </div>
        );

      case 'multiselect': {
        const selectedValues = (formData[field.name] as string[]) || [];
        return (
          <div key={field.name} className="mb-4">
            <label className="block text-sm font-medium text-gray-300 mb-2">
              {field.label}
              {field.required && <span className="text-red-400 ml-1">*</span>}
            </label>
            <div className="max-h-48 overflow-y-auto bg-gray-700 border border-gray-600 rounded-lg p-2">
              {field.options?.map(opt => {
                const optValue = String(opt.value);
                const isSelected = selectedValues.includes(optValue);
                return (
                  <label
                    key={optValue}
                    className={`flex items-center p-2 rounded cursor-pointer hover:bg-gray-600 ${
                      isSelected ? 'bg-purple-600/30' : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={(e) => {
                        const newSelected = e.target.checked
                          ? [...selectedValues, optValue]
                          : selectedValues.filter(v => v !== optValue);
                        setFormData(prev => ({ ...prev, [field.name]: newSelected }));
                      }}
                      className="mr-3 h-4 w-4 rounded border-gray-500 bg-gray-600 text-purple-500 focus:ring-purple-500"
                    />
                    <span className="text-sm">{opt.label}</span>
                  </label>
                );
              })}
              {(!field.options || field.options.length === 0) && (
                <p className="text-gray-400 text-sm p-2">No options available</p>
              )}
            </div>
            {selectedValues.length > 0 && (
              <p className="text-xs text-purple-400 mt-1">
                {selectedValues.length} selected
              </p>
            )}
            {field.description && (
              <p className="text-xs text-gray-500 mt-1">{field.description}</p>
            )}
          </div>
        );
      }

      default:
        return null;
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-gray-800 p-4 md:p-6 w-full h-full md:h-auto md:rounded-lg md:max-w-md md:mx-4 md:max-h-[90vh] overflow-y-auto">
        <h3 className="text-xl font-bold mb-2">{config.title}</h3>
        <p className="text-gray-400 text-sm mb-6">{config.description}</p>

        <form onSubmit={handleSubmit}>
          <div className="space-y-2">
            {config.fields
              .filter(field => {
                // Check showWhen condition
                if (field.showWhen) {
                  const otherValue = formData[field.showWhen.field];
                  return field.showWhen.values.includes(otherValue as string | number | boolean);
                }
                return true;
              })
              .map(renderField)}
          </div>

          {config.fields.length === 0 && (
            <p className="text-gray-400 text-sm mb-4">
              No configuration required. Click "Start Job" to begin.
            </p>
          )}

          <div className="flex justify-end gap-4 mt-6">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-gray-600 hover:bg-gray-500 rounded-lg transition-colors"
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              {loading ? 'Starting...' : 'Start Job'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
