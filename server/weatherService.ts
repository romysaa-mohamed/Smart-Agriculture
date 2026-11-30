export interface RegionCoords {
  nameAr: string;
  lat: number;
  lon: number;
}

export const EGYPT_REGIONS: RegionCoords[] = [
  { nameAr: 'الدلتا — الدقهلية', lat: 31.0409, lon: 31.3785 },
  { nameAr: 'الدلتا — الشرقية', lat: 30.5877, lon: 31.502 },
  { nameAr: 'الدلتا — البحيرة', lat: 31.0341, lon: 30.4682 },
  { nameAr: 'الدلتا — المنوفية', lat: 30.5503, lon: 31.0106 },
  { nameAr: 'الدلتا — الغربية', lat: 30.7865, lon: 31.0004 },
  { nameAr: 'الدلتا — كفر الشيخ', lat: 31.1107, lon: 30.9388 },
  { nameAr: 'القاهرة والجيزة', lat: 30.0131, lon: 31.2089 },
  { nameAr: 'الإسماعيلية وسيناء', lat: 30.5965, lon: 32.2715 },
  { nameAr: 'الفيوم', lat: 29.3084, lon: 30.8428 },
  { nameAr: 'بني سويف', lat: 29.0661, lon: 31.0994 },
  { nameAr: 'المنيا', lat: 28.1099, lon: 30.7503 },
  { nameAr: 'أسيوط', lat: 27.1809, lon: 31.1837 },
  { nameAr: 'سوهاج', lat: 26.5569, lon: 31.6948 },
  { nameAr: 'قنا والأقصر', lat: 26.1551, lon: 32.716 },
  { nameAr: 'أسوان', lat: 24.0889, lon: 32.8998 },
  { nameAr: 'الوادي الجديد', lat: 25.439, lon: 30.5586 },
];

export interface WeatherForecastResponse {
  region: string;
  fetchedAt: string;
  current: {
    tempC: number;
    humidity: number;
    windKmh: number;
    precipitationMm: number;
  };
  daily: Array<{
    date: string;
    tempMaxC: number;
    tempMinC: number;
    precipitationSumMm: number;
    precipitationProbPct: number;
    et0Mm: number;
  }>;
}

export async function fetchWeatherForRegion(regionName: string): Promise<WeatherForecastResponse> {
  const matched =
    EGYPT_REGIONS.find((r) => r.nameAr === regionName || regionName.includes(r.nameAr.split('—').pop()?.trim() || r.nameAr)) ||
    EGYPT_REGIONS[0];

  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(matched.lat));
  url.searchParams.set('longitude', String(matched.lon));
  url.searchParams.set('current', 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m');
  url.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,et0_fao_evapotranspiration');
  url.searchParams.set('timezone', 'Africa/Cairo');
  url.searchParams.set('forecast_days', '5');

  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`Weather API error: ${res.status}`);
  }
  const data = (await res.json()) as {
    current: {
      temperature_2m: number;
      relative_humidity_2m: number;
      precipitation: number;
      wind_speed_10m: number;
    };
    daily: {
      time: string[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_sum: number[];
      precipitation_probability_max: number[];
      et0_fao_evapotranspiration: number[];
    };
  };

  return {
    region: regionName || matched.nameAr,
    fetchedAt: new Date().toISOString(),
    current: {
      tempC: Math.round(data.current.temperature_2m),
      humidity: Math.round(data.current.relative_humidity_2m),
      windKmh: Math.round(data.current.wind_speed_10m),
      precipitationMm: Number(data.current.precipitation.toFixed(1)),
    },
    daily: data.daily.time.map((date, idx) => ({
      date,
      tempMaxC: Math.round(data.daily.temperature_2m_max[idx] ?? 25),
      tempMinC: Math.round(data.daily.temperature_2m_min[idx] ?? 15),
      precipitationSumMm: Number((data.daily.precipitation_sum[idx] ?? 0).toFixed(1)),
      precipitationProbPct: Math.round(data.daily.precipitation_probability_max[idx] ?? 0),
      et0Mm: Number((data.daily.et0_fao_evapotranspiration[idx] ?? 3).toFixed(1)),
    })),
  };
}
