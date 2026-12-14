import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  divisions,
  orgSettings,
  users,
} from '../db/schema.ts';
import { hashPassword } from './security.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureInitialOrgData(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const existing = await db.select({ count: sql<number>`count(*)::int` }).from(orgSettings);
      if ((existing[0]?.count ?? 0) > 0) {
        return;
      }

      await db.transaction(async (tx) => {
        const recheck = await tx.select({ count: sql<number>`count(*)::int` }).from(orgSettings);
        if ((recheck[0]?.count ?? 0) > 0) return;

        await tx.insert(orgSettings).values({
          orgName: 'Kumpulan Remaja',
          subUnit: 'RT 11 / RW 12 Perumahan Taman Edelweiss',
          district: 'Desa Satria Jaya',
          city: 'Kabupaten Bekasi',
          activePeriod: '2024–2027',
          address: 'Perumahan Taman Edelweiss RT 11 / RW 12, Desa Satria Jaya, Kabupaten Bekasi',
          contactEmail: 'pengurus@kumpulanremaja1112.or.id',
          contactPhone: '0812-8490-2210',
          allowRegistration: false,
          emblemUrl: '/src/assets/images/kr_emblem_logo_1797265879001.jpg',
        });

        const insertedDivisions = await tx
          .insert(divisions)
          .values([
            {
              code: 'SOS',
              name: 'Sosial & Kemanusiaan',
              description: 'Pengelolaan bakti sosial, bantuan warga prasejahtera, donor darah, dan tanggap darurat lingkungan RT 11 / RW 12.',
              displayOrder: 1,
            },
            {
              code: 'EKP',
              name: 'Ekonomi Kreatif & UMKM',
              description: 'Pemberdayaan wirausaha muda, pelatihan digital marketing, koperasi remaja, dan bazar warga Taman Edelweiss.',
              displayOrder: 2,
            },
            {
              code: 'LHK',
              name: 'Lingkungan Hidup & Kebersihan',
              description: 'Bank sampah remaja, kerja bakti rutin, penghijauan taman blok, dan pengelolaan kompos.',
              displayOrder: 3,
            },
            {
              code: 'OLR',
              name: 'Olahraga, Seni & Pemuda',
              description: 'Turnamen olahraga warga, sanggar seni budaya, peringatan hari besar nasional, dan pembinaan bakat remaja.',
              displayOrder: 4,
            },
            {
              code: 'KOM',
              name: 'Komunikasi, Media & Humas',
              description: 'Dokumentasi kegiatan, publikasi informasi warga, kemitraan RT/RW, dan pengelolaan media.',
              displayOrder: 5,
            },
          ])
          .returning();

        const divMap = new Map(insertedDivisions.map((d) => [d.code, d.id]));

        // Pre-registered officer accounts (login only via Pengaturan)
        await tx.insert(users).values([
          {
            uid: 'officer_admin',
            email: 'admin@kumpulanremaja1112.or.id',
            displayName: 'Administrator Utama',
            role: 'super_admin',
            passwordHash: hashPassword('Admin1112!'),
            isActive: true,
            memberId: null,
            divisionId: divMap.get('KOM') ?? null,
          },
          {
            uid: 'officer_ketua',
            email: 'ketua@kumpulanremaja1112.or.id',
            displayName: 'Ketua Kumpulan Remaja',
            role: 'ketua',
            passwordHash: hashPassword('Ketua1112!'),
            isActive: true,
            memberId: null,
            divisionId: divMap.get('KOM') ?? null,
          },
          {
            uid: 'officer_wakil',
            email: 'wakil@kumpulanremaja1112.or.id',
            displayName: 'Wakil Ketua Kumpulan Remaja',
            role: 'wakil_ketua',
            passwordHash: hashPassword('Wakil1112!'),
            isActive: true,
            memberId: null,
            divisionId: divMap.get('SOS') ?? null,
          },
          {
            uid: 'officer_sekretaris',
            email: 'sekretaris@kumpulanremaja1112.or.id',
            displayName: 'Sekretaris Kumpulan Remaja',
            role: 'sekretaris',
            passwordHash: hashPassword('Sekretaris1112!'),
            isActive: true,
            memberId: null,
            divisionId: divMap.get('KOM') ?? null,
          },
          {
            uid: 'officer_bendahara',
            email: 'bendahara@kumpulanremaja1112.or.id',
            displayName: 'Bendahara Kumpulan Remaja',
            role: 'bendahara',
            passwordHash: hashPassword('Bendahara1112!'),
            isActive: true,
            memberId: null,
            divisionId: divMap.get('EKP') ?? null,
          },
          {
            uid: 'officer_koordinator',
            email: 'koordinator@kumpulanremaja1112.or.id',
            displayName: 'Koordinator Bidang',
            role: 'koordinator_divisi',
            passwordHash: hashPassword('Koordinator1112!'),
            isActive: true,
            memberId: null,
            divisionId: divMap.get('SOS') ?? null,
          },
        ]);
      });
    } catch (error) {
      seedPromise = null;
      console.error('Failed to ensure initial organization data:', error);
    }
  })();

  return seedPromise;
}
