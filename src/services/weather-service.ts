export const plannerWeatherEnabled = process.env.NEXT_PUBLIC_ESCAPADE_WEATHER_ENABLED === "true";

export interface WeatherDay {
  date: string; // YYYY-MM-DD
  weatherCode: number;
  precipitationProbability: number; // 0–100
  temperatureMaxCelsius: number;
  temperatureMinCelsius: number;
  description: string;
  icon: string; // emoji
}

const WMO: Record<number, { desc: string; icon: string }> = {
  0:  { desc: "Clear sky",          icon: "☀️"  },
  1:  { desc: "Mainly clear",       icon: "🌤️" },
  2:  { desc: "Partly cloudy",      icon: "⛅"  },
  3:  { desc: "Overcast",           icon: "☁️"  },
  45: { desc: "Foggy",              icon: "🌫️" },
  48: { desc: "Icy fog",            icon: "🌫️" },
  51: { desc: "Light drizzle",      icon: "🌦️" },
  53: { desc: "Drizzle",            icon: "🌦️" },
  55: { desc: "Heavy drizzle",      icon: "🌧️" },
  61: { desc: "Slight rain",        icon: "🌧️" },
  63: { desc: "Rain",               icon: "🌧️" },
  65: { desc: "Heavy rain",         icon: "🌧️" },
  71: { desc: "Light snow",         icon: "🌨️" },
  73: { desc: "Snow",               icon: "❄️"  },
  75: { desc: "Heavy snow",         icon: "❄️"  },
  80: { desc: "Rain showers",       icon: "🌦️" },
  81: { desc: "Showers",            icon: "🌧️" },
  82: { desc: "Violent showers",    icon: "⛈️"  },
  95: { desc: "Thunderstorm",       icon: "⛈️"  },
  99: { desc: "Thunderstorm + hail",icon: "⛈️"  },
};

export async function getWeatherForecast(lat: number, lng: number, signal: AbortSignal): Promise<WeatherDay[]> {
  if (!plannerWeatherEnabled || signal.aborted || !Number.isFinite(lat) || !Number.isFinite(lng) ||
      Math.abs(lat) > 90 || Math.abs(lng) > 180) return [];
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${lat.toFixed(1)}&longitude=${lng.toFixed(1)}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
      `&forecast_days=7&timezone=auto`;

    const res = await fetch(url, { signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error" });
    if (!res.ok) return [];

    const data = await res.json();
    const d = data.daily as {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max: number[];
    };

    return d.time.slice(0, 7).flatMap((date, i) => {
      const code = d.weather_code?.[i];
      const maximum = d.temperature_2m_max?.[i];
      const minimum = d.temperature_2m_min?.[i];
      const rain = d.precipitation_probability_max?.[i];
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !Number.isFinite(code) || !Number.isFinite(maximum) || !Number.isFinite(minimum) ||
          !Number.isFinite(rain) || rain < 0 || rain > 100) return [];
      const calendarDay = new Date(date + "T00:00:00.000Z");
      if (!Number.isFinite(+calendarDay) || calendarDay.toISOString().slice(0, 10) !== date) return [];
      const wmo = WMO[code] ?? { desc: "Unknown", icon: "🌡️" };
      return [{
        date,
        weatherCode: code,
        precipitationProbability: rain,
        temperatureMaxCelsius: maximum,
        temperatureMinCelsius: minimum,
        description: wmo.desc,
        icon: wmo.icon,
      }];
    });
  } catch {
    return [];
  }
}

export function isRainy(day: WeatherDay): boolean {
  return day.precipitationProbability >= 60;
}

export function isOutdoorEvent(category?: string | null): boolean {
  if (!category) return false;
  const c = category.toLowerCase();
  return c.includes("outdoor") || c.includes("sport") || c.includes("fitness") ||
    c.includes("hiking") || c.includes("festival") || c.includes("park");
}
