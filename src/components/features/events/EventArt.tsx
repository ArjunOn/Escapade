import { toneStyle } from "@/lib/category-color";
import { cn } from "@/lib/utils";

/** The event's photo, or a sunset in its category colour when the source has none. */
export function EventArt({ event, className }: {
  event: { title: string; imageUrl?: string | null; category?: string | null }; className?: string;
}) {
  return event.imageUrl
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={event.imageUrl} alt={event.title} loading="lazy" referrerPolicy="no-referrer" className={cn("object-cover", className)} />
    : <div aria-hidden="true" className={cn("sunset-tone", className)} style={toneStyle(event.category)} />;
}
