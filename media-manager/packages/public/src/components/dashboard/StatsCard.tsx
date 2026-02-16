interface StatsCardProps {
  label: string;
  value: string | number;
  subtitle?: string;
  icon: string;
}

export function StatsCard({ label, value, subtitle, icon }: StatsCardProps) {
  return (
    <div className="bg-gray-800 rounded-xl p-6 border border-gray-700 hover:border-purple-500 transition-colors">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-gray-400 text-sm uppercase tracking-wider mb-2">{label}</div>
          <div className="text-3xl font-bold text-white">{value}</div>
          {subtitle && (
            <div className="text-purple-400 text-sm mt-1">{subtitle}</div>
          )}
        </div>
        <span className="text-3xl">{icon}</span>
      </div>
    </div>
  );
}
