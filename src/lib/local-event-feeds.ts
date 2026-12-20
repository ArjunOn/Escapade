export type LocalEventFeed = {
  host: string; name: string; address: string; city: string; lat: number; lng: number; category: string;
};

// Organisations that publish an open event feed. Each site's robots.txt allowed it when it was added.
export const localEventFeeds: LocalEventFeed[] = [
  { host: "www.bluellamaclub.com", name: "Blue LLama Jazz Club", address: "314 S Main St", city: "Ann Arbor", lat: 42.2793, lng: -83.7487, category: "Music" },
  { host: "www.cliffbells.com", name: "Cliff Bell’s", address: "2030 Park Ave", city: "Detroit", lat: 42.3366, lng: -83.0525, category: "Music" },
  { host: "www.dirtydogjazz.com", name: "Dirty Dog Jazz Cafe", address: "97 Kercheval Ave", city: "Grosse Pointe Farms", lat: 42.3954, lng: -82.9029, category: "Music" },
  { host: "www.kerrytownconcerthouse.com", name: "Kerrytown Concert House", address: "415 N 4th Ave", city: "Ann Arbor", lat: 42.2841, lng: -83.7472, category: "Music" },
  { host: "www.theark.org", name: "The Ark", address: "316 S Main St", city: "Ann Arbor", lat: 42.2793, lng: -83.7487, category: "Music" },
  { host: "cranbrookart.edu", name: "Cranbrook Academy of Art", address: "39221 Woodward Ave", city: "Bloomfield Hills", lat: 42.579, lng: -83.2411, category: "Arts" },
  { host: "www.riversidearts.org", name: "Riverside Arts Center", address: "76 N Huron St", city: "Ypsilanti", lat: 42.2419, lng: -83.613, category: "Arts" },
  { host: "www.holocaustcenter.org", name: "The Zekelman Holocaust Center", address: "28123 Orchard Lake Rd", city: "Farmington Hills", lat: 42.4998, lng: -83.3587, category: "Arts" },
  { host: "www.michiganflightmuseum.org", name: "Michigan Flight Museum", address: "47884 D St", city: "Belleville", lat: 42.2384, lng: -83.512, category: "Arts" },
  { host: "www.belleislenaturecenter.org", name: "Belle Isle Nature Center", address: "176 Lakeside Dr", city: "Detroit", lat: 42.3474, lng: -82.9637, category: "Outdoor" },
  { host: "easternmarket.org", name: "Eastern Market", address: "2934 Russell St", city: "Detroit", lat: 42.3483, lng: -83.0417, category: "Food & Drink" },
  { host: "www.downtownroyaloak.org", name: "Downtown Royal Oak", address: "316 E 11 Mile Rd", city: "Royal Oak", lat: 42.4898, lng: -83.1417, category: "Community" },
  { host: "blakefarms.com", name: "Blake’s Orchard & Cider Mill", address: "17985 Armada Center Rd", city: "Armada", lat: 42.8494, lng: -82.9512, category: "Family" },
];
