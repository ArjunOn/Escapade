import { Calendar, MapPin, Sparkles } from "lucide-react";
import { Brand } from "@/components/layout/Brand";

const points = [
  { icon: MapPin,   text: "Browse the public event catalog as a guest" },
  { icon: Calendar, text: "Budget-aware planning with weekly goals" },
  { icon: Sparkles, text: "AI weekend planner tailored to your vibe" },
];

export function AuthBrandPanel({ title, text }: { title: string; text: string }) {
  return (
    <div className="auth-brand-panel sunset">
      <Brand />
      <div className="max-w-md space-y-5">
        <h2 className="text-5xl font-extrabold">{title}</h2>
        <p className="text-lg text-white/85">{text}</p>
        <ul className="space-y-3 pt-2">
          {points.map(point => (
            <li key={point.text} className="flex items-center gap-3">
              <point.icon className="h-5 w-5 flex-shrink-0" aria-hidden="true" /> {point.text}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
