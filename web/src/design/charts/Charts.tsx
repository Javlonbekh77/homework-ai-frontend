import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";

/**
 * Recharts asosidagi grafiklar. Bu modul faqat LazyCharts orqali yuklanadi,
 * shunda Recharts sahifaning birinchi chizilishini sekinlashtirmaydi.
 */

const tooltipStyle = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 13 };

export function TopicBars({ data }: { data: { id: string; label: string; value: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 36, top: 4, bottom: 4 }} barCategoryGap={10}>
        <XAxis type="number" domain={[0, 100]} hide />
        <YAxis type="category" dataKey="label" width={104} axisLine={false} tickLine={false} tick={{ fill: "var(--text)", fontSize: 13, fontWeight: 500 }} />
        <RTooltip cursor={{ fill: "var(--surface-2)" }} contentStyle={tooltipStyle} formatter={(v) => [`${String(v)}%`, ""]} separator="" />
        <Bar dataKey="value" radius={[8, 8, 8, 8]} label={{ position: "right", fill: "var(--text-muted)", fontSize: 12, formatter: (v: unknown) => `${String(v)}%` }} animationDuration={900}>
          {data.map((h) => (
            <Cell key={h.id} fill={h.value < 55 ? "var(--ember)" : h.value < 65 ? "var(--gold)" : "var(--info)"} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function StatusDonut({ data }: { data: { id: string; label: string; value: number; color: string }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <RTooltip contentStyle={tooltipStyle} wrapperStyle={{ zIndex: 1 }} />
        <Pie data={data.filter((d) => d.value > 0)} dataKey="value" nameKey="label" innerRadius="66%" outerRadius="100%" startAngle={90} endAngle={-270} stroke="var(--surface)" strokeWidth={2} animationDuration={900}>
          {data.filter((d) => d.value > 0).map((d) => (
            <Cell key={d.id} fill={d.color} />
          ))}
        </Pie>
      </PieChart>
    </ResponsiveContainer>
  );
}

export function DayBars({ data, goal }: { data: { day: string; minutes: number }[]; goal: number }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
        <XAxis dataKey="day" tick={{ fill: "var(--text-muted)", fontSize: 12 }} axisLine={false} tickLine={false} />
        <Bar dataKey="minutes" radius={[8, 8, 8, 8]} animationDuration={800}>
          {data.map((d) => (
            <Cell key={d.day} fill={d.minutes >= goal ? "var(--primary)" : "var(--surface-3)"} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ScoreArea({ data, id, label, format }: { data: { week: string; score: number }[]; id: string; label: string; format: (n: number) => string }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ left: -24, right: 8, top: 8 }}>
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.3} />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="week" tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis domain={[2, 5]} ticks={[2, 3, 4, 5]} tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
        <RTooltip contentStyle={tooltipStyle} formatter={(v) => [format(Number(v)), label]} />
        <Area type="monotone" dataKey="score" stroke="var(--primary)" strokeWidth={2.5} fill={`url(#${id})`} animationDuration={1000} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
