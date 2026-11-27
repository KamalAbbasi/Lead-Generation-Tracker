// Country resolver for Warm leads.
// Primary signal: the "City, State" cell (its last segment is often the country,
// a US state → USA, or a UK county → UK). Fallback: the phone's dial code.
// Deterministic (no LLM) — reliable and fast.

// canonical country by lowercased name / alias
const COUNTRY_ALIASES: Record<string, string> = {
  'united states': 'USA', 'usa': 'USA', 'us': 'USA', 'u.s.': 'USA', 'u.s.a.': 'USA', 'america': 'USA',
  'united kingdom': 'UK', 'uk': 'UK', 'england': 'UK', 'scotland': 'UK', 'wales': 'UK', 'great britain': 'UK', 'britain': 'UK', 'northern ireland': 'UK',
  'canada': 'Canada', 'australia': 'Australia', 'pakistan': 'Pakistan', 'india': 'India',
  'bangladesh': 'Bangladesh', 'sweden': 'Sweden', 'croatia': 'Croatia', 'germany': 'Germany',
  'france': 'France', 'spain': 'Spain', 'italy': 'Italy', 'netherlands': 'Netherlands', 'ireland': 'Ireland',
  'united arab emirates': 'UAE', 'uae': 'UAE', 'saudi arabia': 'Saudi Arabia', 'ksa': 'Saudi Arabia',
  'new zealand': 'New Zealand', 'south africa': 'South Africa', 'nigeria': 'Nigeria', 'kenya': 'Kenya',
  'philippines': 'Philippines', 'singapore': 'Singapore', 'malaysia': 'Malaysia', 'indonesia': 'Indonesia',
  'brazil': 'Brazil', 'mexico': 'Mexico', 'poland': 'Poland', 'portugal': 'Portugal', 'switzerland': 'Switzerland',
  'belgium': 'Belgium', 'austria': 'Austria', 'denmark': 'Denmark', 'norway': 'Norway', 'finland': 'Finland',
  'turkey': 'Turkey', 'egypt': 'Egypt', 'qatar': 'Qatar', 'kuwait': 'Kuwait', 'bahrain': 'Bahrain', 'oman': 'Oman',
};

// US states — full names + 2-letter abbreviations → resolves to USA
const US_STATES = new Set([
  'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut', 'delaware',
  'florida', 'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky',
  'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan', 'minnesota', 'mississippi', 'missouri',
  'montana', 'nebraska', 'nevada', 'new hampshire', 'new jersey', 'new mexico', 'new york', 'north carolina',
  'north dakota', 'ohio', 'oklahoma', 'oregon', 'pennsylvania', 'rhode island', 'south carolina',
  'south dakota', 'tennessee', 'texas', 'utah', 'vermont', 'virginia', 'washington', 'west virginia',
  'wisconsin', 'wyoming',
  'al', 'ak', 'az', 'ar', 'ca', 'co', 'ct', 'de', 'fl', 'ga', 'hi', 'id', 'il', 'in', 'ia', 'ks', 'ky',
  'la', 'me', 'md', 'ma', 'mi', 'mn', 'ms', 'mo', 'mt', 'ne', 'nv', 'nh', 'nj', 'nm', 'ny', 'nc', 'nd',
  'oh', 'ok', 'or', 'pa', 'ri', 'sc', 'sd', 'tn', 'tx', 'ut', 'vt', 'va', 'wa', 'wv', 'wi', 'wy',
]);

// UK counties / regions we've seen → UK (extend as needed)
const UK_REGIONS = new Set([
  'northamptonshire', 'yorkshire', 'lancashire', 'surrey', 'kent', 'essex', 'greater london', 'london',
  'west midlands', 'merseyside', 'cheshire', 'hampshire', 'devon', 'cornwall', 'somerset', 'norfolk',
  'suffolk', 'staffordshire', 'derbyshire', 'nottinghamshire', 'leicestershire', 'gloucestershire',
]);

// phone dial code → country (longest match first). US/Canada share +1.
const DIAL_CODES: [string, string][] = [
  ['44', 'UK'], ['92', 'Pakistan'], ['91', 'India'], ['880', 'Bangladesh'], ['46', 'Sweden'],
  ['385', 'Croatia'], ['971', 'UAE'], ['966', 'Saudi Arabia'], ['61', 'Australia'], ['64', 'New Zealand'],
  ['49', 'Germany'], ['33', 'France'], ['34', 'Spain'], ['39', 'Italy'], ['31', 'Netherlands'],
  ['353', 'Ireland'], ['27', 'South Africa'], ['234', 'Nigeria'], ['254', 'Kenya'], ['63', 'Philippines'],
  ['65', 'Singapore'], ['60', 'Malaysia'], ['62', 'Indonesia'], ['55', 'Brazil'], ['52', 'Mexico'],
  ['48', 'Poland'], ['351', 'Portugal'], ['41', 'Switzerland'], ['32', 'Belgium'], ['43', 'Austria'],
  ['45', 'Denmark'], ['47', 'Norway'], ['358', 'Finland'], ['90', 'Turkey'], ['20', 'Egypt'],
  ['974', 'Qatar'], ['965', 'Kuwait'], ['973', 'Bahrain'], ['968', 'Oman'],
];

function fromCityState(cityState: string): string | null {
  if (!cityState) return null;
  const segs = cityState.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  // check from the last segment backwards — the country is usually last
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i];
    if (COUNTRY_ALIASES[s]) return COUNTRY_ALIASES[s];
    if (US_STATES.has(s)) return 'USA';
    if (UK_REGIONS.has(s)) return 'UK';
  }
  return null;
}

function fromPhone(phone: string): string | null {
  if (!phone) return null;
  // take the first number if several
  const first = phone.split(/[,;\n]/)[0];
  const hasPlus = /^\s*(\+|00)/.test(first);
  const digits = first.replace(/[^0-9]/g, '').replace(/^00/, '');
  if (!digits) return null;
  // explicit international prefix
  for (const [code, country] of [...DIAL_CODES].sort((a, b) => b[0].length - a[0].length)) {
    if (digits.startsWith(code) && (hasPlus || digits.length > 10 || code === '44')) return country;
  }
  // bare 10-digit (US area code) or 11-digit starting with 1 → USA
  if (digits.length === 10) return 'USA';
  if (digits.length === 11 && digits.startsWith('1')) return 'USA';
  return null;
}

export function resolveCountry(cityState: string, phone: string): string {
  return fromCityState(cityState) || fromPhone(phone) || 'Unknown';
}
