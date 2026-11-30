/**
 * Endless, obviously fake personal data for the setup page's background.
 * Every generator stays inside ranges that are reserved or never issued, so nothing here belongs to a real person.
 */

export type Random = () => number;

const FIRST_NAMES = ['Maria', 'Kenji', 'Amara', 'Lukas', 'Sofia', 'Omar', 'Priya', 'Mateo', 'Elif', 'Noah', 'Hana', 'Diego', 'Ines', 'Yusuf', 'Chloe', 'Arjun'];
const LAST_NAMES = ['Lopez', 'Tanaka', 'Okafor', 'Novak', 'Rossi', 'Haddad', 'Sharma', 'Silva', 'Yilmaz', 'Becker', 'Kim', 'Moreau', 'Costa', 'Nowak', 'Larsen', 'Ahmed'];
const STREETS = ['Maple Ave', 'Harbor Rd', 'Linden St', 'Cedar Ln', 'Rue des Fleurs', 'Elm Ct', 'Birch Way', 'Mill St'];
const CITIES = ['Springfield', 'Riverton', 'Lakeside', 'Fairview', 'Brookhaven', 'Westfield'];
const DOCTORS = ['Dr. Chen', 'Dr. Patel', 'Dr. Weber', 'Dr. Mensah', 'Dr. Ortiz'];

const pick = <T>(random: Random, items: readonly T[]): T => items[Math.floor(random() * items.length)];
const digits = (random: Random, count: number): string => Array.from({ length: count }, () => Math.floor(random() * 10)).join('');
const groupsOf4 = (value: string): string => value.replace(/(.{4})/g, '$1 ').trim();

/** Luhn check digit: double every second digit from the right (starting next to the check digit), sum, round up to a multiple of 10. */
export function luhnCheckDigit(payload: string): number {
  let sum = 0;
  for (let i = 0; i < payload.length; i++) {
    let d = Number(payload[payload.length - 1 - i]);
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return (10 - (sum % 10)) % 10;
}

/** 4000 00 is the test-card range payment providers reserve, so a valid checksum never points at a real card. */
function testCard(random: Random): string {
  const payload = '400000' + digits(random, 9);
  return groupsOf4(payload + luhnCheckDigit(payload));
}

/** ISO 13616 check digits for a German-format IBAN with a made-up bank code. */
function fakeIban(random: Random): string {
  const bban = digits(random, 18);
  const numeric = bban + '131400'; // "DE00" moved to the end, letters as numbers (D=13, E=14)
  let remainder = 0;
  for (const ch of numeric) remainder = (remainder * 10 + Number(ch)) % 97;
  const check = String(98 - remainder).padStart(2, '0');
  return groupsOf4(`DE${check}${bban}`);
}

const generators: readonly ((random: Random) => string)[] = [
  (r) => `${pick(r, FIRST_NAMES)} ${pick(r, LAST_NAMES)}`,
  (r) => `+1 (${200 + Math.floor(r() * 700)}) 555-01${digits(r, 2)}`, // 555-0100..0199 is reserved for fiction
  (r) => `${pick(r, FIRST_NAMES).toLowerCase()}.${pick(r, LAST_NAMES).toLowerCase()}@example.com`,
  (r) => `SSN 9${digits(r, 2)}-${digits(r, 2)}-${digits(r, 4)}`, // 9xx area numbers are never issued
  testCard,
  fakeIban,
  (r) => `${1 + Math.floor(r() * 400)} ${pick(r, STREETS)}, ${pick(r, CITIES)}`,
  (r) => `DOB ${String(1 + Math.floor(r() * 12)).padStart(2, '0')}/${String(1 + Math.floor(r() * 28)).padStart(2, '0')}/${1960 + Math.floor(r() * 45)}`,
  (r) => `$${40 + Math.floor(r() * 160)},${digits(r, 1)}00/yr`,
  (r) => `sk-test-${Math.floor(r() * 36 ** 8).toString(36).padStart(8, '0')}`,
  (r) => `Passport X${digits(r, 7)}`,
  (r) => pick(r, DOCTORS),
];

/** Each call yields a different kind of fake value, cycling through all kinds so no two neighbours repeat. */
export function fakeSecrets(random: Random): () => string {
  let kind = 0;
  return () => generators[kind++ % generators.length](random);
}
