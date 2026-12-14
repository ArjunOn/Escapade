import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db-utils";

/**
 * POST /api/events/seed
 * Seeds the database with realistic sample events centred on the given lat/lng.
 * Used when no external API keys are configured, so the UI always has something to show.
 */

function addDays(base: Date, days: number, hour = 10, min = 0): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  d.setHours(hour, min, 0, 0);
  return d;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const lat  = body.lat ?? 42.3314;
    const lng  = body.lng ?? -83.0458;
    const city = body.city ?? "Detroit";
    const now  = new Date();

    const sample = [
      {
        sourceId: `seed_jazz_${city}`,         sourceName: "local_guide",
        title: "Jazz in the Park",             description: "Live jazz performances every weekend at the city park amphitheatre.",
        startDateTime: addDays(now, 2, 18, 0), endDateTime: addDays(now, 2, 21, 0),
        cost: 0, costMax: null, isFree: true,  locationName: `${city} City Park`, lat, lng,
        category: "Music", tags: ["jazz","outdoor","free","live music"], imageUrl: null,
        url: "https://escapade.app", status: "active",
      },
      {
        sourceId: `seed_fm_${city}`,           sourceName: "local_guide",
        title: "Weekend Farmers Market",       description: "Fresh local produce, artisan goods, and street food — every Saturday morning.",
        startDateTime: addDays(now, 3, 8, 0),  endDateTime: addDays(now, 3, 13, 0),
        cost: 0, costMax: null, isFree: true,  locationName: `${city} Central Market`, lat: lat + 0.005, lng,
        category: "Food & Drink", tags: ["market","local","food","weekend"], imageUrl: null,
        url: "https://escapade.app", status: "active",
      },
      {
        sourceId: `seed_5k_${city}`,           sourceName: "local_guide",
        title: "Community 5K Fun Run",         description: "Family-friendly 5K through downtown. All paces welcome. Registration includes a finisher medal.",
        startDateTime: addDays(now, 4, 7, 30), endDateTime: addDays(now, 4, 10, 0),
        cost: 15, costMax: 25, isFree: false,  locationName: `${city} Riverfront`, lat: lat - 0.003, lng: lng + 0.006,
        category: "Sports & Fitness", tags: ["running","5k","community","fitness"], imageUrl: null,
        url: "https://escapade.app", status: "active",
      },
      {
        sourceId: `seed_artshow_${city}`,      sourceName: "local_guide",
        title: "Local Artists Exhibition",     description: "Rotating gallery featuring emerging artists from across the metro area.",
        startDateTime: addDays(now, 5, 11, 0), endDateTime: addDays(now, 5, 18, 0),
        cost: 8, costMax: null, isFree: false, locationName: `${city} Arts Center`, lat: lat + 0.008, lng: lng - 0.004,
        category: "Arts", tags: ["art","gallery","exhibition","culture"], imageUrl: null,
        url: "https://escapade.app", status: "active",
      },
      {
        sourceId: `seed_yoga_${city}`,         sourceName: "local_guide",
        title: "Sunrise Yoga in the Park",     description: "Free outdoor yoga class led by certified instructors. Bring your own mat.",
        startDateTime: addDays(now, 6, 7, 0),  endDateTime: addDays(now, 6, 8, 30),
        cost: 0, costMax: null, isFree: true,  locationName: `${city} Riverfront Park`, lat: lat - 0.002, lng: lng + 0.003,
        category: "Wellness", tags: ["yoga","outdoor","free","morning"], imageUrl: null,
        url: "https://escapade.app", status: "active",
      },
      {
        sourceId: `seed_comedy_${city}`,       sourceName: "local_guide",
        title: "Comedy Night — Open Mic",      description: "Local comedians, two-drink minimum. Great for a Saturday night out with friends.",
        startDateTime: addDays(now, 7, 20, 0), endDateTime: addDays(now, 7, 23, 0),
        cost: 12, costMax: 20, isFree: false,  locationName: `The Laughing Tap, ${city}`, lat: lat + 0.001, lng: lng - 0.007,
        category: "Community", tags: ["comedy","nightlife","social","standup"], imageUrl: null,
        url: "https://escapade.app", status: "active",
      },
      {
        sourceId: `seed_hike_${city}`,         sourceName: "local_guide",
        title: "Guided Nature Hike",           description: "4-mile guided hike through local trails with a naturalist. Wear comfortable shoes.",
        startDateTime: addDays(now, 8, 9, 0),  endDateTime: addDays(now, 8, 12, 30),
        cost: 0, costMax: null, isFree: true,  locationName: `${city} Nature Reserve`, lat: lat - 0.01, lng: lng + 0.012,
        category: "Outdoor", tags: ["hiking","nature","free","guided"], imageUrl: null,
        url: "https://escapade.app", status: "active",
      },
      {
        sourceId: `seed_trivia_${city}`,       sourceName: "local_guide",
        title: "Pub Trivia Night",             description: "Weekly pub quiz with prizes for the top 3 teams. Teams of up to 6.",
        startDateTime: addDays(now, 9, 19, 0), endDateTime: addDays(now, 9, 22, 0),
        cost: 5, costMax: null, isFree: false, locationName: `The Scholar Pub, ${city}`, lat: lat + 0.004, lng: lng + 0.003,
        category: "Community", tags: ["trivia","pub","social","games"], imageUrl: null,
        url: "https://escapade.app", status: "active",
      },
      {
        sourceId: `seed_foodfest_${city}`,     sourceName: "local_guide",
        title: "Street Food Festival",         description: "30+ food vendors, live music, craft beer, and kids activities over the weekend.",
        startDateTime: addDays(now, 10, 11, 0),endDateTime: addDays(now, 10, 22, 0),
        cost: 0, costMax: null, isFree: true,  locationName: `${city} Downtown Plaza`, lat: lat + 0.006, lng: lng - 0.002,
        category: "Food & Drink", tags: ["food","festival","free","family"], imageUrl: null,
        url: "https://escapade.app", status: "active",
      },
      {
        sourceId: `seed_movie_${city}`,        sourceName: "local_guide",
        title: "Outdoor Movie Night: Classics",description: "Free outdoor cinema screening beloved classics. BYO blankets and snacks.",
        startDateTime: addDays(now, 11, 20, 30),endDateTime: addDays(now, 11, 23, 0),
        cost: 0, costMax: null, isFree: true,  locationName: `${city} Amphitheatre`, lat, lng: lng - 0.005,
        category: "Arts", tags: ["movie","outdoor","free","cinema"], imageUrl: null,
        url: "https://escapade.app", status: "active",
      },
      {
        sourceId: `seed_dance_${city}`,        sourceName: "local_guide",
        title: "Salsa & Latin Dance Night",    description: "Beginner lessons at 8 PM, social dancing until midnight. No partner needed.",
        startDateTime: addDays(now, 12, 20, 0),endDateTime: addDays(now, 13, 0, 0),
        cost: 10, costMax: 15, isFree: false,  locationName: `${city} Ballroom`, lat: lat - 0.005, lng: lng - 0.003,
        category: "Community", tags: ["dancing","salsa","social","nightlife"], imageUrl: null,
        url: "https://escapade.app", status: "active",
      },
      {
        sourceId: `seed_tech_${city}`,         sourceName: "local_guide",
        title: "Tech Meetup: AI & the Future", description: "Monthly gathering of local developers and tech enthusiasts. Lightning talks + networking.",
        startDateTime: addDays(now, 13, 18, 30),endDateTime: addDays(now, 13, 21, 0),
        cost: 0, costMax: null, isFree: true,  locationName: `${city} Innovation Hub`, lat: lat + 0.003, lng: lng + 0.007,
        category: "Tech", tags: ["tech","ai","networking","free"], imageUrl: null,
        url: "https://escapade.app", status: "active",
      },
    ];

    let upserted = 0;
    for (const event of sample) {
      try {
        await prisma.externalEvent.upsert({
          where: { sourceId_sourceName: { sourceId: event.sourceId, sourceName: event.sourceName } },
          create: {
            ...event,
            currency: "USD",
            isVirtual: false,
            address: null,
            city: city,
            state: null,
          },
          update: {
            title: event.title,
            startDateTime: event.startDateTime,
            endDateTime: event.endDateTime,
            status: event.status,
          },
        });
        upserted++;
      } catch (err) {
        console.error("[seed] upsert error:", err);
      }
    }

    return NextResponse.json({ success: true, upserted, total: sample.length });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
