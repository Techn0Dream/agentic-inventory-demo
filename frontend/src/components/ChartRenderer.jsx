import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const COLORS = [
  '#0f172a',
  '#2563eb',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#db2777',
  '#0891b2',
  '#475569',
];

function formatValue(val, metric) {
  if (typeof val !== 'number') return String(val ?? '');
  if (metric === 'revenue' || metric === 'price') {
    return val.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }
  return val.toLocaleString('en-IN');
}

export function ChartRenderer({ spec, data, height = 320 }) {
  if (!spec) return null;

  const items = Array.isArray(data) ? data : [];

  return (
    <div>
      {spec.title && (
        <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 15 }}>{spec.title}</strong>
          <span className="badge">
            {spec.chart_type} | {spec.metric} by {spec.group_by}
          </span>
        </div>
      )}

      {items.length === 0 ? (
        <div className="state-box">No data matches this chart specification.</div>
      ) : spec.chart_type === 'table' ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{spec.group_by || 'Label'}</th>
                <th>{spec.metric || 'Value'}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row, idx) => (
                <tr key={`${row.label}-${idx}`}>
                  <td>{row.label}</td>
                  <td className="mono">{formatValue(row.value, spec.metric)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ width: '100%', height }}>
          <ResponsiveContainer width="100%" height="100%">
            {spec.chart_type === 'line' ? (
              <LineChart data={items} margin={{ top: 10, right: 20, left: 10, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip formatter={(val) => formatValue(val, spec.metric)} />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="value"
                  name={spec.metric}
                  stroke="#2563eb"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            ) : spec.chart_type === 'pie' ? (
              <PieChart>
                <Pie
                  data={items}
                  dataKey="value"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  outerRadius={Math.min(height * 0.36, 115)}
                  label={(entry) => `${entry.label}: ${formatValue(entry.value, spec.metric)}`}
                >
                  {items.map((entry, index) => (
                    <Cell key={`${entry.label}-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val) => formatValue(val, spec.metric)} />
                <Legend />
              </PieChart>
            ) : (
              <BarChart data={items} margin={{ top: 10, right: 20, left: 10, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip formatter={(val) => formatValue(val, spec.metric)} />
                <Legend />
                <Bar dataKey="value" name={spec.metric} fill="#0f172a" radius={[4, 4, 0, 0]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
