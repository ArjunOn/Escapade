export type LocalEventFeed = {
  host: string; name: string; address: string; city: string; lat: number; lng: number; category: string;
  /** Without a calendar feed: the page that lists the events, and how the addresses of its event pages start. */
  page?: string; eventPath?: string;
  /** The wait between event pages that the site's robots.txt asks for. */
  crawlDelaySeconds?: number;
};

// Organisations that publish an open event feed. Each site's robots.txt allowed it when it was added.
export const localEventFeeds: LocalEventFeed[] = [
  { host: "www.bluellamaclub.com", name: "Blue LLama Jazz Club", address: "314 S Main St", city: "Ann Arbor", lat: 42.2793, lng: -83.7487, category: "Music" },
  { host: "www.cliffbells.com", name: "Cliff Bell’s", address: "2030 Park Ave", city: "Detroit", lat: 42.3366, lng: -83.0525, category: "Music" },
  { host: "www.dirtydogjazz.com", name: "Dirty Dog Jazz Cafe", address: "97 Kercheval Ave", city: "Grosse Pointe Farms", lat: 42.3954, lng: -82.9029, category: "Music" },
  { host: "www.kerrytownconcerthouse.com", name: "Kerrytown Concert House", address: "415 N 4th Ave", city: "Ann Arbor", lat: 42.2841, lng: -83.7472, category: "Music" },
  { host: "cranbrookart.edu", name: "Cranbrook Academy of Art", address: "39221 Woodward Ave", city: "Bloomfield Hills", lat: 42.579, lng: -83.2411, category: "Arts" },
  { host: "www.riversidearts.org", name: "Riverside Arts Center", address: "76 N Huron St", city: "Ypsilanti", lat: 42.2419, lng: -83.613, category: "Arts" },
  { host: "www.holocaustcenter.org", name: "The Zekelman Holocaust Center", address: "28123 Orchard Lake Rd", city: "Farmington Hills", lat: 42.4998, lng: -83.3587, category: "Arts" },
  { host: "www.michiganflightmuseum.org", name: "Michigan Flight Museum", address: "47884 D St", city: "Belleville", lat: 42.2384, lng: -83.512, category: "Arts" },
  { host: "www.belleislenaturecenter.org", name: "Belle Isle Nature Center", address: "176 Lakeside Dr", city: "Detroit", lat: 42.3474, lng: -82.9637, category: "Outdoor" },
  { host: "easternmarket.org", name: "Eastern Market", address: "2934 Russell St", city: "Detroit", lat: 42.3483, lng: -83.0417, category: "Food & Drink" },
  { host: "www.downtownroyaloak.org", name: "Downtown Royal Oak", address: "316 E 11 Mile Rd", city: "Royal Oak", lat: 42.4898, lng: -83.1417, category: "Community" },
  { host: "blakefarms.com", name: "Blake’s Orchard & Cider Mill", address: "17985 Armada Center Rd", city: "Armada", lat: 42.8494, lng: -82.9512, category: "Family" },
  { host: "downtowndetroit.org", name: "Downtown Detroit", address: "800 Woodward Ave", city: "Detroit", lat: 42.3316, lng: -83.0466, category: "Community" },
  { host: "www.dso.org", name: "Detroit Symphony Orchestra", address: "3711 Woodward Ave", city: "Detroit", lat: 42.3485, lng: -83.0597, category: "Music", page: "/events-and-tickets/list", eventPath: "/events-and-tickets/events/" },
  { host: "events.wayne.edu", name: "Wayne State University", address: "42 W Warren Ave", city: "Detroit", lat: 42.3569, lng: -83.0647, category: "Community", page: "/", eventPath: "/20" },
  { host: "www.flagstarstrand.com", name: "Flagstar Strand Theatre", address: "12 N Saginaw St", city: "Pontiac", lat: 42.6371, lng: -83.2920, category: "Arts", page: "/", eventPath: "/event-details/", crawlDelaySeconds: 10 },
  { host: "www.trinityhousetheatre.org", name: "Trinity House Theatre", address: "38840 W 6 Mile Rd", city: "Livonia", lat: 42.4106, lng: -83.4273, category: "Music" },
  { host: "www.warmemorial.org", name: "The War Memorial", address: "32 Lake Shore Rd", city: "Grosse Pointe Farms", lat: 42.3871, lng: -82.8999, category: "Community", page: "/events", eventPath: "/events/" },
  { host: "www.mbtheatre.com", name: "Meadow Brook Theatre", address: "378 Meadow Brook Rd", city: "Rochester Hills", lat: 42.6759, lng: -83.2185, category: "Arts", page: "/season-calendar", eventPath: "/season-calendar/" },
  { host: "www.detroitshippingcompany.com", name: "Detroit Shipping Co.", address: "474 Peterboro St", city: "Detroit", lat: 42.3441, lng: -83.0609, category: "Food & Drink", page: "/events-calendar", eventPath: "/events-calendar/" },
  { host: "www.senatetheater.com", name: "Senate Theater", address: "6424 Michigan Ave", city: "Detroit", lat: 42.3312, lng: -83.1225, category: "Arts", page: "/all-events", eventPath: "/events-input/" },
  { host: "www.matrixtheatre.org", name: "Matrix Theatre Company", address: "2730 Bagley St", city: "Detroit", lat: 42.3249, lng: -83.0799, category: "Arts", page: "/", eventPath: "/event-details/", crawlDelaySeconds: 10 },
  { host: "www.dearborntheater.com", name: "Dearborn Theater", address: "15801 Michigan Ave", city: "Dearborn", lat: 42.3150, lng: -83.1992, category: "Arts", page: "/events/" },
];
