import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  divisions,
  governanceTerms,
  members,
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
          activePeriod: '2026-2027',
          address: 'Perumahan Taman Edelweiss RT 11 / RW 12, Desa Satria Jaya, Kabupaten Bekasi',
          contactEmail: '',
          contactPhone: '',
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

        const insertedMembers = await tx
          .insert(members)
          .values([
            {
              memberCode: 'KR-001',
              fullName: 'Arrofi. R',
              gender: 'L',
              birthPlace: 'Bekasi',
              birthDate: '2003-04-12',
              address: 'Perumahan Taman Edelweiss RT 11 / RW 12, Desa Satria Jaya, Kabupaten Bekasi',
              phone: '0812-0000-0001',
              email: 'ketua@kumpulanremaja1112.or.id',
              joinDate: '2026-01-01',
              status: 'aktif',
              positionTitle: 'Ketua Karang Taruna',
              divisionId: divMap.get('KOM') ?? null,
              activityScore: 95,
              bio: 'Ketua Karang Taruna Kumpulan Remaja RT 11 / RW 12 Taman Edelweiss.',
            },
            {
              memberCode: 'KR-002',
              fullName: 'Fauzan',
              gender: 'L',
              birthPlace: 'Bekasi',
              birthDate: '2003-08-20',
              address: 'Perumahan Taman Edelweiss RT 11 / RW 12, Desa Satria Jaya, Kabupaten Bekasi',
              phone: '0812-0000-0002',
              email: 'wakil@kumpulanremaja1112.or.id',
              joinDate: '2026-01-01',
              status: 'aktif',
              positionTitle: 'Wakil Ketua',
              divisionId: divMap.get('SOS') ?? null,
              activityScore: 92,
              bio: 'Wakil Ketua Kumpulan Remaja RT 11 / RW 12 Taman Edelweiss.',
            },
            {
              memberCode: 'KR-003',
              fullName: 'Rizal.K',
              gender: 'L',
              birthPlace: 'Bekasi',
              birthDate: '2004-02-10',
              address: 'Perumahan Taman Edelweiss RT 11 / RW 12, Desa Satria Jaya, Kabupaten Bekasi',
              phone: '0812-0000-0003',
              email: 'sekretaris@kumpulanremaja1112.or.id',
              joinDate: '2026-01-01',
              status: 'aktif',
              positionTitle: 'Sekretaris',
              divisionId: divMap.get('KOM') ?? null,
              activityScore: 94,
              bio: 'Sekretaris Kumpulan Remaja RT 11 / RW 12 Taman Edelweiss.',
            },
            {
              memberCode: 'KR-004',
              fullName: 'Bagas',
              gender: 'L',
              birthPlace: 'Bekasi',
              birthDate: '2004-06-18',
              address: 'Perumahan Taman Edelweiss RT 11 / RW 12, Desa Satria Jaya, Kabupaten Bekasi',
              phone: '0812-0000-0004',
              email: 'bendahara@kumpulanremaja1112.or.id',
              joinDate: '2026-01-01',
              status: 'aktif',
              positionTitle: 'Bendahara',
              divisionId: divMap.get('EKP') ?? null,
              activityScore: 93,
              bio: 'Bendahara Kumpulan Remaja RT 11 / RW 12 Taman Edelweiss.',
            },
          ])
          .returning();

        const memMap = new Map(insertedMembers.map((m) => [m.memberCode, m.id]));

        // Primary governance structure: Penanggung Jawab (Ketua RT 11) + Core Karang Taruna officers
        await tx.insert(governanceTerms).values([
          {
            termLabel: '2026-2027',
            memberId: null,
            officerName: 'Haryadi',
            positionLevel: 1,
            roleTitle: 'Penanggung Jawab (Ketua RT 11)',
            divisionId: null,
            parentPositionId: null,
            responsibilities: 'Penanggung jawab dan pembina utama Kumpulan Remaja selaku Ketua RT 11 / RW 12 Perumahan Taman Edelweiss.',
            startDate: '2026-01-01',
            endDate: '2027-12-31',
            isCurrent: true,
          },
          {
            termLabel: '2026-2027',
            memberId: memMap.get('KR-001') ?? null,
            officerName: 'Arrofi. R',
            positionLevel: 2,
            roleTitle: 'Ketua Karang Taruna',
            divisionId: null,
            parentPositionId: null,
            responsibilities: 'Memimpin organisasi, mengoordinasikan seluruh program kerja, serta menjadi pengambil keputusan utama Kumpulan Remaja.',
            startDate: '2026-01-01',
            endDate: '2027-12-31',
            isCurrent: true,
          },
          {
            termLabel: '2026-2027',
            memberId: memMap.get('KR-002') ?? null,
            officerName: 'Fauzan',
            positionLevel: 3,
            roleTitle: 'Wakil Ketua',
            divisionId: null,
            parentPositionId: null,
            responsibilities: 'Membantu Ketua dalam pelaksanaan program kerja harian, koordinasi internal anggota, dan mewakili Ketua bila berhalangan.',
            startDate: '2026-01-01',
            endDate: '2027-12-31',
            isCurrent: true,
          },
          {
            termLabel: '2026-2027',
            memberId: memMap.get('KR-003') ?? null,
            officerName: 'Rizal.K',
            positionLevel: 4,
            roleTitle: 'Sekretaris',
            divisionId: null,
            parentPositionId: null,
            responsibilities: 'Mengelola administrasi kesekretariatan, surat-menyurat resmi, notulensi rapat, pengarsipan, dan pendataan keanggotaan.',
            startDate: '2026-01-01',
            endDate: '2027-12-31',
            isCurrent: true,
          },
          {
            termLabel: '2026-2027',
            memberId: memMap.get('KR-004') ?? null,
            officerName: 'Bagas',
            positionLevel: 4,
            roleTitle: 'Bendahara',
            divisionId: null,
            parentPositionId: null,
            responsibilities: 'Mengelola pembukuan kas organisasi, pencatatan pemasukan dan pengeluaran, iuran warga/anggota, serta pelaporan keuangan.',
            startDate: '2026-01-01',
            endDate: '2027-12-31',
            isCurrent: true,
          },
        ]);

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
            displayName: 'Arrofi. R',
            role: 'ketua',
            passwordHash: hashPassword('Ketua1112!'),
            isActive: true,
            memberId: memMap.get('KR-001') ?? null,
            divisionId: divMap.get('KOM') ?? null,
          },
          {
            uid: 'officer_wakil',
            email: 'wakil@kumpulanremaja1112.or.id',
            displayName: 'Fauzan',
            role: 'wakil_ketua',
            passwordHash: hashPassword('Wakil1112!'),
            isActive: true,
            memberId: memMap.get('KR-002') ?? null,
            divisionId: divMap.get('SOS') ?? null,
          },
          {
            uid: 'officer_sekretaris',
            email: 'sekretaris@kumpulanremaja1112.or.id',
            displayName: 'Rizal.K',
            role: 'sekretaris',
            passwordHash: hashPassword('Sekretaris1112!'),
            isActive: true,
            memberId: memMap.get('KR-003') ?? null,
            divisionId: divMap.get('KOM') ?? null,
          },
          {
            uid: 'officer_bendahara',
            email: 'bendahara@kumpulanremaja1112.or.id',
            displayName: 'Bagas',
            role: 'bendahara',
            passwordHash: hashPassword('Bendahara1112!'),
            isActive: true,
            memberId: memMap.get('KR-004') ?? null,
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
