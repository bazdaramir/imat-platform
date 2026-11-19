/**
 * Fake demo data for development and testing (SEED_DEMO=true). All people, phone numbers and notes
 * are invented. Generated deterministically so every run produces the same accounts.
 */
import type { Region, Role } from '@prisma/client';

export interface DemoUser {
  username: string;
  firstName: string;
  lastName: string;
  phone: string;
  role: Role;
  homeRegion?: Region;
  tags?: string[];
  notes?: string;
  status?: 'ACTIVE' | 'DISABLED';
}

export const DEMO_TAGS = [
  {
    name: 'Intake 1405',
    color: '#2563eb',
    description: 'Candidates preparing for the 1405 intake',
  },
  { name: 'Intake 1404', color: '#0891b2', description: 'Previous intake (re-takers)' },
  { name: 'Installments', color: '#ca8a04', description: 'Paying in installments' },
  { name: 'Debtor', color: '#dc2626', description: 'Missed a payment' },
  { name: 'Scholarship', color: '#16a34a', description: 'Fee waiver' },
  { name: 'Abroad', color: '#9333ea', description: 'Lives outside Iran' },
];

/** Staff accounts (also used by the e2e suite — see e2e/env.ts). */
export const DEMO_STAFF: DemoUser[] = [
  {
    username: 'leila.moradi',
    firstName: 'Leila',
    lastName: 'Moradi',
    phone: '+989121000101',
    role: 'SUPER_ADMIN',
    notes: 'Head of the exam team.',
  },
  {
    username: 'kaveh.rostami',
    firstName: 'Kaveh',
    lastName: 'Rostami',
    phone: '+989121000102',
    role: 'SUPER_ADMIN',
  },
  {
    username: 'nima.jafari',
    firstName: 'Nima',
    lastName: 'Jafari',
    phone: '+989121000103',
    role: 'QUESTION_DESIGNER',
    notes: 'Physics & maths.',
  },
  {
    username: 'shirin.hosseini',
    firstName: 'Shirin',
    lastName: 'Hosseini',
    phone: '+989121000104',
    role: 'QUESTION_DESIGNER',
    notes: 'Biology.',
  },
  {
    username: 'parsa.alavi',
    firstName: 'Parsa',
    lastName: 'Alavi',
    phone: '+989121000105',
    role: 'QUESTION_DESIGNER',
    notes: 'Chemistry.',
  },
];

const FIRST = [
  'Sara',
  'Ali',
  'Maryam',
  'Reza',
  'Zahra',
  'Amir',
  'Fatemeh',
  'Hossein',
  'Niloofar',
  'Mohammad',
  'Yasaman',
  'Arman',
  'Parisa',
  'Behnam',
  'Mahsa',
  'Sina',
  'Elham',
  'Pouya',
  'Negin',
  'Dariush',
  'Setareh',
  'Kian',
  'Tara',
  'Omid',
  'Ghazal',
  'Farhad',
  'Roya',
  'Babak',
  'Mina',
  'Arash',
];
const LAST = [
  'Ahmadi',
  'Karimi',
  'Rezaei',
  'Hashemi',
  'Mousavi',
  'Sadeghi',
  'Ebrahimi',
  'Ghasemi',
  'Azizi',
  'Najafi',
  'Kazemi',
  'Shahbazi',
  'Bagheri',
  'Tehrani',
  'Zamani',
  'Farahani',
  'Nouri',
  'Akbari',
  'Rahimi',
  'Mohammadi',
  'Soltani',
  'Yazdani',
  'Kamali',
  'Golzar',
  'Parsa',
  'Mirzaei',
  'Heidari',
  'Taheri',
  'Asadi',
  'Vahidi',
];

function candidates(): DemoUser[] {
  const out: DemoUser[] = [];
  for (let i = 0; i < 21; i++) {
    const first = FIRST[i]!;
    const last = LAST[(i * 7) % LAST.length]!;
    const tags = [i % 5 === 4 ? 'Intake 1404' : 'Intake 1405'];
    if (i % 3 === 1) tags.push('Installments');
    if (i % 9 === 7) tags.push('Debtor');
    if (i % 11 === 5) tags.push('Scholarship');
    out.push({
      username: `${first}.${last}`.toLowerCase(),
      firstName: first,
      lastName: last,
      phone: `+98912${String(3000000 + i * 1337).padStart(7, '0')}`,
      role: 'CANDIDATE',
      tags,
      status: i === 19 ? 'DISABLED' : 'ACTIVE',
      notes: i === 19 ? 'Account paused at the family’s request.' : undefined,
    });
  }
  // Candidates abroad (INTL home region, foreign phone numbers).
  out.push(
    {
      username: 'giulia.bianchi',
      firstName: 'Giulia',
      lastName: 'Bianchi',
      phone: '+393471234567',
      role: 'CANDIDATE',
      homeRegion: 'INTL',
      tags: ['Intake 1405', 'Abroad'],
    },
    {
      username: 'deniz.yilmaz',
      firstName: 'Deniz',
      lastName: 'Yılmaz',
      phone: '+905321234567',
      role: 'CANDIDATE',
      homeRegion: 'INTL',
      tags: ['Intake 1405', 'Abroad'],
    },
    {
      username: 'arya.navabi',
      firstName: 'Arya',
      lastName: 'Navabi',
      phone: '+393481112233',
      role: 'CANDIDATE',
      homeRegion: 'INTL',
      tags: ['Intake 1405', 'Abroad', 'Installments'],
    },
  );
  // Name entered in Persian script (bidi/isolation fixture for the UI tests).
  out.push({
    username: 'mani.ahmadi',
    firstName: 'مانی',
    lastName: 'احمدی',
    phone: '+989124444444',
    role: 'CANDIDATE',
    tags: ['Intake 1405'],
  });
  return out;
}

export const DEMO_CANDIDATES = candidates();

/** Accounts created by earlier seeds — removed (soft-deleted) when the demo seed runs. */
export const LEGACY_DEMO_USERNAMES = [
  'demo.admin',
  'designer',
  'cand1',
  'cand2',
  'cand3',
  'cand4',
  'cand5',
];
