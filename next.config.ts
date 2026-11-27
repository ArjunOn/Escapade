import type { NextConfig } from "next";

function productionBrowserPolicy() {
  if (process.env.NODE_ENV !== "production") return "";
  const origins = ["'self'"];
  const configuredAuth = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (configuredAuth) {
    const url = new URL(configuredAuth);
    if (!["http:", "https:"].includes(url.protocol) || !/^[\w.:[\]-]+$/.test(url.hostname)) {
      throw new Error("Invalid browser authentication origin");
    }
    origins.push(url.origin);
  }
  if (process.env.NEXT_PUBLIC_ESCAPADE_WEATHER_ENABLED === "true") origins.push("https://api.open-meteo.com");
  return "; connect-src " + origins.join(" ") + "; script-src 'self' 'unsafe-inline'; script-src-attr 'none'";
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,

  // Allow images from event data sources
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.evbstatic.com"      },  // Eventbrite
      { protocol: "https", hostname: "**.evbuc.com"           },  // Eventbrite
      { protocol: "https", hostname: "s1.ticketm.net"         },  // Ticketmaster
      { protocol: "https", hostname: "**.ticketmaster.com"    },  // Ticketmaster
      { protocol: "https", hostname: "**.meetupstatic.com"    },  // Meetup
      { protocol: "https", hostname: "images.unsplash.com"    },  // Fallback
      { protocol: "https", hostname: "lh3.googleusercontent.com" }, // Google avatars
    ],
  },

  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },

  env: {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  },

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" + productionBrowserPolicy() },
        ],
      },
    ];
  },

};

export default nextConfig;

