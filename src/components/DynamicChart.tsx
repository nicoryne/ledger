import { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Cell
} from "recharts";

export interface ChartConfig {
  type: "bar" | "line" | "pie";
  title?: string;
  xAxisKey?: string;
  series: {
    dataKey: string;
    name?: string;
  }[];
  data: any[];
}

interface DynamicChartProps {
  jsonStr: string;
}

export function DynamicChart({ jsonStr }: DynamicChartProps) {
  const [config, setConfig] = useState<ChartConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    // Parse the JSON
    try {
      const parsed = JSON.parse(jsonStr);
      if (!parsed.type || !parsed.data || !Array.isArray(parsed.data)) {
        throw new Error("Invalid chart JSON schema. Must have 'type' and 'data' array.");
      }
      setConfig(parsed);
      setError(null);
    } catch (e: any) {
      setError(e.message);
      setConfig(null);
    }

    // Check dark mode
    const checkDark = () => {
      setIsDark(document.documentElement.classList.contains("dark"));
    };
    checkDark();
    
    // Watch for theme changes
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((m) => {
        if (m.attributeName === "class") checkDark();
      });
    });
    observer.observe(document.documentElement, { attributes: true });
    return () => observer.disconnect();
  }, [jsonStr]);

  if (error) {
    // Instead of flashing a red error while the LLM is streaming incomplete JSON,
    // we show a sleek loading state.
    return (
      <div className="w-full my-6 font-mono p-4 border border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-mid flex items-center justify-center h-[300px]">
        <div className="flex flex-col items-center gap-4 opacity-50">
           <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
           <span className="text-xs uppercase tracking-widest text-charcoal dark:text-cream animate-pulse">
             Aggregating Chart Data...
           </span>
        </div>
      </div>
    );
  }

  if (!config) return null;

  // Colors based on theme
  const textColor = isDark ? "#F4F2EB" : "#1A1A1A";
  const gridColor = isDark ? "rgba(244, 242, 235, 0.1)" : "rgba(26, 26, 26, 0.1)";
  
  // A sleek editorial palette for charts
  const palette = [
    isDark ? "#F4F2EB" : "#1A1A1A", // Primary
    "#E8D52F", // Accent
    isDark ? "#888888" : "#666666", // Secondary
    isDark ? "#C9B828" : "#A6971D", // Accent Dim
  ];

  const renderChart = () => {
    switch (config.type) {
      case "bar":
        return (
          <BarChart data={config.data} margin={{ top: 20, right: 20, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
            <XAxis dataKey={config.xAxisKey || "name"} stroke={textColor} fontSize={10} tickLine={false} axisLine={false} />
            <YAxis stroke={textColor} fontSize={10} tickLine={false} axisLine={false} />
            <Tooltip 
              contentStyle={{ backgroundColor: isDark ? '#141413' : '#F4F2EB', borderColor: isDark ? 'rgba(244,242,235,0.1)' : 'rgba(26,26,26,0.1)', color: textColor, borderRadius: 0 }} 
              itemStyle={{ color: textColor }}
            />
            <Legend wrapperStyle={{ fontSize: '10px' }} />
            {config.series.map((s, idx) => (
              <Bar key={s.dataKey} dataKey={s.dataKey} name={s.name || s.dataKey} fill={palette[idx % palette.length]} />
            ))}
          </BarChart>
        );

      case "line":
        return (
          <LineChart data={config.data} margin={{ top: 20, right: 20, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
            <XAxis dataKey={config.xAxisKey || "name"} stroke={textColor} fontSize={10} tickLine={false} axisLine={false} />
            <YAxis stroke={textColor} fontSize={10} tickLine={false} axisLine={false} />
            <Tooltip 
              contentStyle={{ backgroundColor: isDark ? '#141413' : '#F4F2EB', borderColor: isDark ? 'rgba(244,242,235,0.1)' : 'rgba(26,26,26,0.1)', color: textColor, borderRadius: 0 }} 
            />
            <Legend wrapperStyle={{ fontSize: '10px' }} />
            {config.series.map((s, idx) => (
              <Line 
                key={s.dataKey} 
                type="monotone" 
                dataKey={s.dataKey} 
                name={s.name || s.dataKey} 
                stroke={palette[idx % palette.length]} 
                strokeWidth={2}
                dot={{ fill: palette[idx % palette.length], r: 3, strokeWidth: 0 }}
                activeDot={{ r: 5 }}
              />
            ))}
          </LineChart>
        );

      case "pie":
        return (
          <PieChart margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
            <Tooltip 
              contentStyle={{ backgroundColor: isDark ? '#141413' : '#F4F2EB', borderColor: isDark ? 'rgba(244,242,235,0.1)' : 'rgba(26,26,26,0.1)', color: textColor, borderRadius: 0 }} 
            />
            <Legend wrapperStyle={{ fontSize: '10px' }} />
            {config.series.map((s, idx) => (
              <Pie
                key={s.dataKey}
                data={config.data}
                dataKey={s.dataKey}
                nameKey={config.xAxisKey || "name"}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={80}
                paddingAngle={2}
                stroke="none"
              >
                {config.data.map((_, i) => (
                  <Cell key={`cell-${i}`} fill={palette[i % palette.length]} />
                ))}
              </Pie>
            ))}
          </PieChart>
        );

      default:
        return <div className="text-red-500">Unsupported chart type: {config.type}</div>;
    }
  };

  return (
    <div className="w-full my-6 font-mono p-4 border border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-mid relative group">
      {config.title && (
        <h4 className="text-xs font-semibold uppercase tracking-wider mb-4 text-center text-charcoal dark:text-cream">
          {config.title}
        </h4>
      )}
      <div className="w-full h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          {renderChart()}
        </ResponsiveContainer>
      </div>
      
      {/* Small badge to indicate it's an AI-generated artifact */}
      <div className="absolute top-2 left-2 text-[8px] tracking-[0.2em] text-charcoal/30 dark:text-cream/30 uppercase border border-charcoal/10 dark:border-cream/10 px-1 py-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        AI ARTIFACT
      </div>
    </div>
  );
}
