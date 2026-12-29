// Maintainers only: rebuilds data/airports.json and data/countries.json.
// Usage: node tools/build_airports.mjs <airports.csv> <countries.csv>
// CSVs: https://github.com/davidmegginson/ourairports-data (public domain).
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const tz = require('tz-lookup');
const iso = require('i18n-iso-countries');

const parse = (file) => {
  const s = fs.readFileSync(file, 'utf8');
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
};

// Official municipality names that nobody would put on a ticket.
const CITY = {
  IST: 'Istanbul', SAW: 'Istanbul', NRT: 'Tokyo', HND: 'Tokyo', KIX: 'Osaka', ITM: 'Osaka', ICN: 'Seoul', GMP: 'Seoul',
  DPS: 'Bali', JFK: 'New York', LGA: 'New York', EWR: 'Newark', ORY: 'Paris', CDG: 'Paris', BVA: 'Paris', LHR: 'London', LGW: 'London',
  STN: 'London', LTN: 'London', LCY: 'London', SEN: 'London', MXP: 'Milan', LIN: 'Milan', BGY: 'Bergamo', FCO: 'Rome', CIA: 'Rome', IAD: 'Washington',
  DCA: 'Washington', BWI: 'Baltimore', ORD: 'Chicago', MDW: 'Chicago', DFW: 'Dallas', DAL: 'Dallas', IAH: 'Houston', HOU: 'Houston',
  MIA: 'Miami', SFO: 'San Francisco', OAK: 'Oakland', SJC: 'San Jose', ARN: 'Stockholm', BMA: 'Stockholm', NYO: 'Stockholm', OSL: 'Oslo',
  CPH: 'Copenhagen', BRU: 'Brussels', CRL: 'Charleroi', GRU: 'São Paulo', CGH: 'São Paulo', VCP: 'Campinas', EZE: 'Buenos Aires',
  AEP: 'Buenos Aires', GIG: 'Rio de Janeiro', SDU: 'Rio de Janeiro', PVG: 'Shanghai', SHA: 'Shanghai', PEK: 'Beijing', PKX: 'Beijing',
  KUL: 'Kuala Lumpur', SZB: 'Kuala Lumpur', CGK: 'Jakarta', HLP: 'Jakarta', BKK: 'Bangkok', DMK: 'Bangkok', BOM: 'Mumbai', NMI: 'Navi Mumbai',
  DEL: 'New Delhi', BLR: 'Bengaluru', GOI: 'Goa', GOX: 'Goa', IXC: 'Chandigarh', IXB: 'Siliguri', COK: 'Kochi', VNS: 'Varanasi', IXD: 'Prayagraj', PNY: 'Puducherry', DXB: 'Dubai', DWC: 'Dubai',
  AUH: 'Abu Dhabi', SVO: 'Moscow', DME: 'Moscow', VKO: 'Moscow', BUD: 'Budapest', OTP: 'Bucharest', KEF: 'Reykjavik', AMS: 'Amsterdam', TLV: 'Tel Aviv',
  MEL: 'Melbourne', SYD: 'Sydney', BNE: 'Brisbane', PER: 'Perth', OOL: 'Gold Coast', AKL: 'Auckland', CHC: 'Christchurch', ZQN: 'Queenstown', JNB: 'Johannesburg', CPT: 'Cape Town', DUR: 'Durban',
  YYZ: 'Toronto', YTZ: 'Toronto', YUL: 'Montreal', YVR: 'Vancouver', YYC: 'Calgary', YOW: 'Ottawa', MEX: 'Mexico City', NLU: 'Mexico City', HNL: 'Honolulu', OGG: 'Maui',
  HKT: 'Phuket', CNX: 'Chiang Mai', SGN: 'Ho Chi Minh City', HAN: 'Hanoi', DAD: 'Da Nang', MNL: 'Manila', CEB: 'Cebu', TPE: 'Taipei', TSA: 'Taipei',
  FRA: 'Frankfurt', HHN: 'Frankfurt-Hahn', MUC: 'Munich', BER: 'Berlin', HAM: 'Hamburg', DUS: 'Düsseldorf', CGN: 'Cologne', STR: 'Stuttgart',
  ZRH: 'Zurich', GVA: 'Geneva', BSL: 'Basel', VIE: 'Vienna', PRG: 'Prague', WAW: 'Warsaw', WMI: 'Warsaw', KRK: 'Kraków', ATH: 'Athens', LIS: 'Lisbon', OPO: 'Porto', MAD: 'Madrid', BCN: 'Barcelona',
  VCE: 'Venice', TSF: 'Treviso', PSA: 'Pisa', FLR: 'Florence', NAP: 'Naples', SVQ: 'Seville', AGP: 'Málaga', PMI: 'Palma', IBZ: 'Ibiza', NCE: 'Nice', LYS: 'Lyon', TLS: 'Toulouse', CAI: 'Cairo', SPX: 'Cairo', RAK: 'Marrakesh', CMN: 'Casablanca', NBO: 'Nairobi',
  LAX: 'Los Angeles', SEA: 'Seattle', LAS: 'Las Vegas', ATL: 'Atlanta', BOS: 'Boston', DEN: 'Denver', MSP: 'Minneapolis', DTW: 'Detroit', CVG: 'Cincinnati', RDU: 'Raleigh',
  EDI: 'Edinburgh', TRN: 'Turin', LEJ: 'Leipzig', PTY: 'Panama City', MRS: 'Marseille', NUE: 'Nuremberg', GOT: 'Gothenburg', HEL: 'Helsinki', LED: 'St Petersburg',
  MLE: 'Malé', KTM: 'Kathmandu', CMB: 'Colombo', DAC: 'Dhaka', DOH: 'Doha', RUH: 'Riyadh', JED: 'Jeddah', KWI: 'Kuwait City', BAH: 'Bahrain', MCT: 'Muscat', SIN: 'Singapore', HKG: 'Hong Kong', MFM: 'Macau',
};
const clean = (s) => s.replace(/\s*\(.*?\)/g, '').split(/[\/,;]/)[0].trim();
const rank = { large_airport: 3, medium_airport: 2, small_airport: 1 };

const airports = {};
const score = {};
for (const a of parse(process.argv[2])) {
  const code = a.iata_code;
  if (!/^[A-Z]{3}$/.test(code) || !(a.type in rank)) continue;
  const s = rank[a.type] + (a.scheduled_service === 'yes' ? 4 : 0);
  if ((score[code] ?? 0) >= s) continue;
  score[code] = s;
  const lat = +(+a.latitude_deg).toFixed(4);
  const lon = +(+a.longitude_deg).toFixed(4);
  airports[code] = [CITY[code] ?? (clean(a.municipality) || clean(a.name)), a.iso_country, lat, lon, tz(lat, lon)];
}
const countries = {};
for (const c of parse(process.argv[3])) countries[c.code] = [c.name, iso.alpha2ToNumeric(c.code) ?? null];
if (!countries.XK) countries.XK = ['Kosovo', null];

const dump = (o) => '{\n' + Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(o[k])}`).join(',\n') + '\n}\n';
fs.writeFileSync('data/airports.json', dump(airports));
fs.writeFileSync('data/countries.json', dump(countries));
console.log(Object.keys(airports).length, 'airports,', Object.keys(countries).length, 'countries');
