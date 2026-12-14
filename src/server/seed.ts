import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  activityParticipants,
  announcements,
  calendarEvents,
  divisions,
  documentationAlbums,
  documentationPhotos,
  governanceTerms,
  inventoryItems,
  inventoryLoans,
  letters,
  members,
  notifications,
  orgSettings,
  transactions,
} from '../db/schema.ts';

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
          orgName: 'Karang Taruna Bhakti Mandiri',
          subUnit: 'Unit RW 05 Kelurahan Cempaka Baru',
          district: 'Kecamatan Kemayoran',
          city: 'Jakarta Pusat',
          activePeriod: '2024–2027',
          address: 'Balai Warga RW 05, Jl. Cempaka Baru Tengah No. 14, Jakarta Pusat',
          contactEmail: 'sekretariat@bhaktimandiri-rw05.or.id',
          contactPhone: '0812-8490-2210',
          allowRegistration: true,
          emblemUrl: '/src/assets/images/kt_emblem_logo_1797263663313.jpg',
        });

        const insertedDivisions = await tx
          .insert(divisions)
          .values([
            {
              code: 'SOS',
              name: 'Sosial & Kemanusiaan',
              description: 'Pengelolaan bakti sosial, bantuan warga prasejahtera, donor darah, dan tanggap darurat lingkungan.',
              displayOrder: 1,
            },
            {
              code: 'EKP',
              name: 'Ekonomi Kreatif & UMKM',
              description: 'Pemberdayaan wirausaha muda, pelatihan digital marketing, koperasi pemuda, dan bazar warga.',
              displayOrder: 2,
            },
            {
              code: 'LHK',
              name: 'Lingkungan Hidup & Kebersihan',
              description: 'Bank sampah pemuda, kerja bakti rutin, penghijauan taman kampung, dan pengelolaan kompos.',
              displayOrder: 3,
            },
            {
              code: 'OLR',
              name: 'Olahraga, Seni & Pemuda',
              description: 'Turnamen olahraga warga, sanggar seni budaya, peringatan hari besar nasional, dan pembinaan bakat.',
              displayOrder: 4,
            },
            {
              code: 'KOM',
              name: 'Komunikasi, Media & Humas',
              description: 'Dokumentasi kegiatan, publikasi informasi warga, kemitraan eksternal, dan pengelolaan media.',
              displayOrder: 5,
            },
          ])
          .returning();

        const divMap = new Map(insertedDivisions.map((d) => [d.code, d.id]));

        const insertedMembers = await tx
          .insert(members)
          .values([
            {
              memberCode: 'KT-2024-001',
              fullName: 'Raka Pratama Wijaya',
              gender: 'L',
              birthPlace: 'Jakarta',
              birthDate: '1999-05-14',
              address: 'Jl. Cempaka Baru Tengah No. 21, RT 02/RW 05',
              phone: '0812-8100-3411',
              email: 'raka.pratama@bhaktimandiri-rw05.or.id',
              joinDate: '2020-02-10',
              status: 'aktif',
              positionTitle: 'Ketua Karang Taruna',
              divisionId: divMap.get('KOM') ?? null,
              photoUrl: '/src/assets/images/kt_avatar_ketua_1797263664665.jpg',
              activityScore: 96,
              bio: 'Memimpin koordinasi program kerja lintas bidang dan kemitraan kelurahan.',
            },
            {
              memberCode: 'KT-2024-002',
              fullName: 'Nadia Kusuma Wardhani',
              gender: 'P',
              birthPlace: 'Bandung',
              birthDate: '2000-08-22',
              address: 'Jl. Cempaka Baru Timur IV No. 8, RT 04/RW 05',
              phone: '0813-9210-4482',
              email: 'nadia.kusuma@bhaktimandiri-rw05.or.id',
              joinDate: '2021-01-15',
              status: 'aktif',
              positionTitle: 'Wakil Ketua',
              divisionId: divMap.get('SOS') ?? null,
              activityScore: 91,
              bio: 'Mengawal supervisi pelaksanaan program sosial dan evaluasi bidang.',
            },
            {
              memberCode: 'KT-2024-003',
              fullName: 'Dimas Aditya Saputra',
              gender: 'L',
              birthPlace: 'Jakarta',
              birthDate: '2001-03-11',
              address: 'Jl. Harapan Mulya II No. 12, RT 01/RW 05',
              phone: '0856-7712-9013',
              email: 'dimas.aditya@bhaktimandiri-rw05.or.id',
              joinDate: '2021-06-03',
              status: 'aktif',
              positionTitle: 'Sekretaris',
              divisionId: divMap.get('KOM') ?? null,
              activityScore: 93,
              bio: 'Bertanggung jawab atas kesekretariatan, surat-menyurat, notulensi, dan basis data anggota.',
            },
            {
              memberCode: 'KT-2024-004',
              fullName: 'Siti Rahmawati Putri',
              gender: 'P',
              birthPlace: 'Bekasi',
              birthDate: '2000-11-30',
              address: 'Jl. Cempaka Baru Barat No. 5, RT 03/RW 05',
              phone: '0812-4402-7721',
              email: 'siti.rahmawati@bhaktimandiri-rw05.or.id',
              joinDate: '2021-08-20',
              status: 'aktif',
              positionTitle: 'Bendahara',
              divisionId: divMap.get('EKP') ?? null,
              activityScore: 95,
              bio: 'Mengelola kas organisasi, pembukuan transparan, dan laporan pertanggungjawaban anggaran.',
            },
            {
              memberCode: 'KT-2024-005',
              fullName: 'Bagus Setiawan',
              gender: 'L',
              birthPlace: 'Surabaya',
              birthDate: '2002-01-19',
              address: 'Jl. Mardani Raya Gang III No. 9, RT 05/RW 05',
              phone: '0821-3349-1180',
              email: 'bagus.setiawan@bhaktimandiri-rw05.or.id',
              joinDate: '2022-03-12',
              status: 'aktif',
              positionTitle: 'Koordinator Bidang Sosial',
              divisionId: divMap.get('SOS') ?? null,
              activityScore: 88,
              bio: 'Menggerakkan relawan bakti sosial dan aksi tanggap warga.',
            },
            {
              memberCode: 'KT-2024-006',
              fullName: 'Larasati Permata',
              gender: 'P',
              birthPlace: 'Yogyakarta',
              birthDate: '2001-09-07',
              address: 'Jl. Cempaka Sari III No. 17, RT 06/RW 05',
              phone: '0819-0822-5510',
              email: 'larasati.permata@bhaktimandiri-rw05.or.id',
              joinDate: '2022-07-01',
              status: 'aktif',
              positionTitle: 'Koordinator Ekonomi Kreatif',
              divisionId: divMap.get('EKP') ?? null,
              activityScore: 89,
              bio: 'Membina UMKM pemuda dan program pelatihan kewirausahaan.',
            },
            {
              memberCode: 'KT-2025-007',
              fullName: 'Fajar Nugroho',
              gender: 'L',
              birthPlace: 'Jakarta',
              birthDate: '2003-04-25',
              address: 'Jl. Cempaka Baru Tengah No. 40, RT 02/RW 05',
              phone: '0857-1129-6634',
              email: 'fajar.nugroho@bhaktimandiri-rw05.or.id',
              joinDate: '2023-02-14',
              status: 'aktif',
              positionTitle: 'Koordinator Lingkungan Hidup',
              divisionId: divMap.get('LHK') ?? null,
              activityScore: 84,
              bio: 'Mengelola program bank sampah dan taman hidroponik warga.',
            },
            {
              memberCode: 'KT-2025-008',
              fullName: 'Aulia Azzahra',
              gender: 'P',
              birthPlace: 'Tangerang',
              birthDate: '2004-06-18',
              address: 'Jl. Cempaka Putih Barat IV No. 3, RT 07/RW 05',
              phone: '0813-5521-9044',
              email: 'aulia.azzahra@bhaktimandiri-rw05.or.id',
              joinDate: '2024-01-09',
              status: 'aktif',
              positionTitle: 'Anggota Aktif',
              divisionId: divMap.get('OLR') ?? null,
              activityScore: 78,
              bio: 'Aktif sebagai panitia acara kepemudaan dan tim dokumentasi.',
            },
          ])
          .returning();

        const memMap = new Map(insertedMembers.map((m) => [m.memberCode, m.id]));

        // Governance hierarchy (Current 2024–2027 + historical 2021–2024)
        const [ketuaGov] = await tx
          .insert(governanceTerms)
          .values({
            termLabel: '2024–2027',
            memberId: memMap.get('KT-2024-001')!,
            positionLevel: 1,
            roleTitle: 'Ketua Karang Taruna',
            divisionId: null,
            parentPositionId: null,
            responsibilities: 'Memimpin organisasi, menetapkan kebijakan operasional, dan menyetujui anggaran serta program strategis.',
            startDate: '2024-01-15',
            endDate: '2027-01-15',
            isCurrent: true,
          })
          .returning();

        const [wakilGov] = await tx
          .insert(governanceTerms)
          .values({
            termLabel: '2024–2027',
            memberId: memMap.get('KT-2024-002')!,
            positionLevel: 2,
            roleTitle: 'Wakil Ketua',
            divisionId: null,
            parentPositionId: ketuaGov.id,
            responsibilities: 'Mengawasi pelaksanaan program tiap bidang dan menggantikan Ketua saat berhalangan.',
            startDate: '2024-01-15',
            endDate: '2027-01-15',
            isCurrent: true,
          })
          .returning();

        await tx.insert(governanceTerms).values([
          {
            termLabel: '2024–2027',
            memberId: memMap.get('KT-2024-003')!,
            positionLevel: 3,
            roleTitle: 'Sekretaris',
            divisionId: null,
            parentPositionId: ketuaGov.id,
            responsibilities: 'Mengelola surat masuk/keluar, database anggota, risalah rapat, dan arsip digital.',
            startDate: '2024-01-15',
            endDate: '2027-01-15',
            isCurrent: true,
          },
          {
            termLabel: '2024–2027',
            memberId: memMap.get('KT-2024-004')!,
            positionLevel: 3,
            roleTitle: 'Bendahara',
            divisionId: null,
            parentPositionId: ketuaGov.id,
            responsibilities: 'Mencatat pemasukan/pengeluaran kas, memverifikasi bukti transaksi, dan menyusun laporan keuangan.',
            startDate: '2024-01-15',
            endDate: '2027-01-15',
            isCurrent: true,
          },
          {
            termLabel: '2024–2027',
            memberId: memMap.get('KT-2024-005')!,
            positionLevel: 4,
            roleTitle: 'Koordinator Bidang Sosial',
            divisionId: divMap.get('SOS') ?? null,
            parentPositionId: wakilGov.id,
            responsibilities: 'Merancang dan melaksanakan kegiatan bakti sosial dan pelayanan kemasyarakatan.',
            startDate: '2024-01-15',
            endDate: '2027-01-15',
            isCurrent: true,
          },
          {
            termLabel: '2024–2027',
            memberId: memMap.get('KT-2024-006')!,
            positionLevel: 4,
            roleTitle: 'Koordinator Ekonomi Kreatif',
            divisionId: divMap.get('EKP') ?? null,
            parentPositionId: wakilGov.id,
            responsibilities: 'Mengelola inkubasi UMKM pemuda dan pelatihan keterampilan digital.',
            startDate: '2024-01-15',
            endDate: '2027-01-15',
            isCurrent: true,
          },
          {
            termLabel: '2024–2027',
            memberId: memMap.get('KT-2025-007')!,
            positionLevel: 4,
            roleTitle: 'Koordinator Lingkungan Hidup',
            divisionId: divMap.get('LHK') ?? null,
            parentPositionId: wakilGov.id,
            responsibilities: 'Mengkoordinasikan kerja bakti, pengelolaan bank sampah, dan penghijauan RW.',
            startDate: '2024-01-15',
            endDate: '2027-01-15',
            isCurrent: true,
          },
          {
            termLabel: '2021–2024',
            memberId: memMap.get('KT-2024-002')!,
            positionLevel: 3,
            roleTitle: 'Sekretaris Periode Lalu',
            divisionId: null,
            parentPositionId: null,
            responsibilities: 'Menjabat Sekretaris Karang Taruna masa bakti 2021–2024 sebelum terpilih sebagai Wakil Ketua.',
            startDate: '2021-01-15',
            endDate: '2024-01-14',
            isCurrent: false,
          },
        ]);

        // Activities
        const insertedActivities = await tx
          .insert(activities)
          .values([
            {
              title: 'Bakti Sosial Paket Pangan Warga RW 05',
              description: 'Distribusi 120 paket sembako hasil donasi warga dan iuran anggota untuk keluarga prasejahtera serta lansia di wilayah RW 05.',
              category: 'Sosial',
              location: 'Balai Warga RW 05 Cempaka Baru',
              startAt: '2026-12-20T08:00',
              endAt: '2026-12-20T13:00',
              picMemberId: memMap.get('KT-2024-005')!,
              divisionId: divMap.get('SOS') ?? null,
              budgetPlanned: 4500000,
              targetParticipants: 35,
              status: 'direncanakan',
              coverImageUrl: '/src/assets/images/kt_activity_bakti_sosial_1797263664934.jpg',
            },
            {
              title: 'Pelatihan Digital Packaging & Pemasaran UMKM Muda',
              description: 'Lokakarya praktik desain kemasan produk pangan, foto produk menggunakan ponsel, serta strategi pemasaran digital untuk pelaku usaha muda RW 05.',
              category: 'Ekonomi Kreatif',
              location: 'Ruang Serbaguna Lantai 2 Balai Warga',
              startAt: '2026-12-27T09:00',
              endAt: '2026-12-27T15:30',
              picMemberId: memMap.get('KT-2024-006')!,
              divisionId: divMap.get('EKP') ?? null,
              budgetPlanned: 2800000,
              targetParticipants: 40,
              status: 'menunggu_persetujuan',
              coverImageUrl: '/src/assets/images/kt_activity_pelatihan_umkm_1797263664363.jpg',
            },
            {
              title: 'Kerja Bakti & Penanaman 50 Bibit Pohon Taman Kampung',
              description: 'Gerakan bersih saluran air dan penanaman bibit pohon produktif bersama warga RT 01 hingga RT 07.',
              category: 'Lingkungan',
              location: 'Taman Terpadu RW 05',
              startAt: '2026-11-29T06:30',
              endAt: '2026-11-29T10:30',
              picMemberId: memMap.get('KT-2025-007')!,
              divisionId: divMap.get('LHK') ?? null,
              budgetPlanned: 1750000,
              targetParticipants: 50,
              status: 'selesai',
              coverImageUrl: '/src/assets/images/kt_activity_kerja_bakti_1797263664258.jpg',
              reportSummary: 'Sebanyak 48 peserta hadir, 52 bibit pohon tertanam dan area komposter RW 05 telah diaktifkan kembali.',
            },
            {
              title: 'Rapat Evaluasi Program Triwulan IV & Penyusunan Anggaran 2027',
              description: 'Rapat koordinasi seluruh pengurus inti dan koordinator bidang untuk evaluasi capaian program tahun berjalan.',
              category: 'Rapat & Organisasi',
              location: 'Sekretariat Karang Taruna RW 05',
              startAt: '2026-12-18T19:30',
              endAt: '2026-12-18T21:30',
              picMemberId: memMap.get('KT-2024-003')!,
              divisionId: divMap.get('KOM') ?? null,
              budgetPlanned: 450000,
              targetParticipants: 20,
              status: 'berlangsung',
            },
          ])
          .returning();

        const actBaksos = insertedActivities[0];
        const actKerjaBakti = insertedActivities[2];

        await tx.insert(activityParticipants).values([
          {
            activityId: actBaksos.id,
            memberId: memMap.get('KT-2024-005')!,
            roleInActivity: 'panitia',
            committeeRole: 'Ketua Pelaksana',
            registrationStatus: 'terdaftar',
          },
          {
            activityId: actBaksos.id,
            memberId: memMap.get('KT-2024-004')!,
            roleInActivity: 'panitia',
            committeeRole: 'Koordinator Logistik & Dana',
            registrationStatus: 'terdaftar',
          },
          {
            activityId: actBaksos.id,
            memberId: memMap.get('KT-2025-008')!,
            roleInActivity: 'peserta',
            registrationStatus: 'terdaftar',
          },
          {
            activityId: actKerjaBakti.id,
            memberId: memMap.get('KT-2025-007')!,
            roleInActivity: 'panitia',
            committeeRole: 'Penanggung Jawab Lapangan',
            registrationStatus: 'hadir',
          },
          {
            activityId: actKerjaBakti.id,
            memberId: memMap.get('KT-2024-001')!,
            roleInActivity: 'peserta',
            registrationStatus: 'hadir',
          },
        ]);

        // Real financial ledger transactions (Balance computed from approved rows!)
        await tx.insert(transactions).values([
          {
            txCode: 'KAS-2026-001',
            type: 'pemasukan',
            category: 'Iuran anggota',
            sourceOrTarget: 'Iuran Rutin Anggota Bulan November 2026',
            txDate: '2026-11-05',
            amount: 2400000,
            description: 'Setoran iuran bulanan dari 48 anggota aktif Karang Taruna RW 05.',
            status: 'disetujui',
            approvedAt: new Date('2026-11-05T16:00:00Z'),
          },
          {
            txCode: 'KAS-2026-002',
            type: 'pemasukan',
            category: 'Donasi',
            sourceOrTarget: 'Donasi Warga & Tokoh Masyarakat RW 05',
            txDate: '2026-11-18',
            amount: 5500000,
            description: 'Dana solidaritas warga untuk kegiatan penghijauan dan bakti sosial akhir tahun.',
            activityId: actBaksos.id,
            status: 'disetujui',
            approvedAt: new Date('2026-11-18T14:30:00Z'),
          },
          {
            txCode: 'KAS-2026-003',
            type: 'pengeluaran',
            category: 'Kegiatan',
            sourceOrTarget: 'Pembelian Bibit Pohon & Kompos Taman',
            txDate: '2026-11-27',
            amount: 1650000,
            description: 'Pengadaan 50 bibit tanaman produktif, pupuk organik, dan sarung tangan kerja bakti.',
            activityId: actKerjaBakti.id,
            status: 'disetujui',
            approvedAt: new Date('2026-11-27T11:20:00Z'),
          },
          {
            txCode: 'KAS-2026-004',
            type: 'pemasukan',
            category: 'Sponsor',
            sourceOrTarget: 'Koperasi Niaga Kemayoran',
            txDate: '2026-12-03',
            amount: 3500000,
            description: 'Dukungan sponsorship program pelatihan UMKM pemuda RW 05.',
            status: 'disetujui',
            approvedAt: new Date('2026-12-03T10:15:00Z'),
          },
          {
            txCode: 'KAS-2026-005',
            type: 'pengeluaran',
            category: 'Operasional',
            sourceOrTarget: 'ATK Sekretariat & Cetak Undangan Resmi',
            txDate: '2026-12-06',
            amount: 425000,
            description: 'Pengadaan kertas surat kop resmi, tinta printer, dan map arsip kesekretariatan.',
            status: 'disetujui',
            approvedAt: new Date('2026-12-06T09:40:00Z'),
          },
          {
            txCode: 'KAS-2026-006',
            type: 'pengeluaran',
            category: 'Sosial',
            sourceOrTarget: 'Uang Muka Paket Sembako Bakti Sosial',
            txDate: '2026-12-12',
            amount: 2200000,
            description: 'Pembayaran uang muka beras, minyak goreng, dan kardus kemasan bakti sosial RW 05.',
            activityId: actBaksos.id,
            status: 'menunggu',
          },
        ]);

        // Inventory items & loans
        const insertedInventory = await tx
          .insert(inventoryItems)
          .values([
            {
              itemCode: 'INV-KT-001',
              name: 'Tenda Lipat Kegiatan 3x3 Meter',
              category: 'Perlengkapan Acara',
              quantity: 3,
              availableQuantity: 2,
              condition: 'baik',
              storageLocation: 'Gudang Balai Warga RW 05 Rak A',
              purchaseDate: '2024-04-12',
              purchasePrice: 3600000,
              picMemberId: memMap.get('KT-2024-005')!,
              notes: 'Termasuk tas pelindung rangka baja.',
            },
            {
              itemCode: 'INV-KT-002',
              name: 'Sound System Portable & 2 Mic Wireless',
              category: 'Elektronik & Audio',
              quantity: 2,
              availableQuantity: 2,
              condition: 'baik',
              storageLocation: 'Lemari Sekretariat Karang Taruna',
              purchaseDate: '2025-01-20',
              purchasePrice: 4200000,
              picMemberId: memMap.get('KT-2024-003')!,
              notes: 'Baterai dalam kondisi prima, charger tersimpan di kotak aksesoris.',
            },
            {
              itemCode: 'INV-KT-003',
              name: 'Proyektor Presentasi & Layar Tripod',
              category: 'Elektronik & Audio',
              quantity: 1,
              availableQuantity: 1,
              condition: 'baik',
              storageLocation: 'Lemari Sekretariat Karang Taruna',
              purchaseDate: '2024-09-08',
              purchasePrice: 5400000,
              picMemberId: memMap.get('KT-2024-006')!,
            },
            {
              itemCode: 'INV-KT-004',
              name: 'Meja Lipat Serbaguna',
              category: 'Furnitur',
              quantity: 6,
              availableQuantity: 6,
              condition: 'baik',
              storageLocation: 'Gudang Balai Warga RW 05 Rak B',
              purchaseDate: '2024-06-15',
              purchasePrice: 2700000,
              picMemberId: memMap.get('KT-2024-005')!,
            },
            {
              itemCode: 'INV-KT-005',
              name: 'Set Peralatan Kerja Bakti & Kebun',
              category: 'Alat Lingkungan',
              quantity: 10,
              availableQuantity: 8,
              condition: 'perlu_perawatan',
              storageLocation: 'Pos Lingkungan RT 02/RW 05',
              purchaseDate: '2023-11-02',
              purchasePrice: 1250000,
              picMemberId: memMap.get('KT-2025-007')!,
              notes: '2 sekop memerlukan penggantian gagang kayu.',
            },
          ])
          .returning();

        await tx.insert(inventoryLoans).values([
          {
            itemId: insertedInventory[0].id,
            borrowerMemberId: memMap.get('KT-2024-006')!,
            borrowerName: 'Larasati Permata (RT 06)',
            quantity: 1,
            loanDate: '2026-12-13',
            dueDate: '2026-12-16',
            purpose: 'Bazar UMKM Akhir Pekan RT 06',
            status: 'dipinjam',
          },
          {
            itemId: insertedInventory[1].id,
            borrowerMemberId: memMap.get('KT-2024-005')!,
            borrowerName: 'Bagus Setiawan',
            quantity: 1,
            loanDate: '2026-11-28',
            dueDate: '2026-11-30',
            returnDate: '2026-11-29',
            purpose: 'Koordinasi Kerja Bakti Taman Kampung',
            status: 'dikembalikan',
          },
        ]);

        // Letters
        await tx.insert(letters).values([
          {
            direction: 'masuk',
            letterNumber: '042/KEL-CB/XI/2026',
            letterDate: '2026-11-24',
            subject: 'Undangan Musyawarah Perencanaan Pemuda Tingkat Kelurahan',
            sender: 'Kelurahan Cempaka Baru',
            recipient: 'Ketua Karang Taruna RW 05',
            category: 'Undangan',
            bodyContent: 'Mengundang 2 perwakilan pengurus Karang Taruna Bhakti Mandiri RW 05 untuk menghadiri rapat sinkronisasi program kerja tahun 2027 di Aula Kelurahan.',
            status: 'diterima',
          },
          {
            direction: 'keluar',
            letterNumber: '018/KT-BM/XII/2026',
            letterDate: '2026-12-02',
            subject: 'Permohonan Izin Penggunaan Balai Warga untuk Bakti Sosial',
            sender: 'Sekretariat Karang Taruna RW 05',
            recipient: 'Ketua RW 05 Kelurahan Cempaka Baru',
            category: 'Permohonan',
            bodyContent: 'Dengan hormat, kami mengajukan permohonan penggunaan Balai Warga RW 05 pada tanggal 20 Desember 2026 untuk pelaksanaan distribusi paket pangan warga.',
            status: 'terkirim',
          },
          {
            direction: 'keluar',
            letterNumber: '019/KT-BM/XII/2026',
            letterDate: '2026-12-08',
            subject: 'Pemberitahuan Jadwal Rapat Evaluasi Triwulan IV',
            sender: 'Sekretariat Karang Taruna RW 05',
            recipient: 'Seluruh Pengurus & Koordinator Bidang',
            category: 'Pemberitahuan',
            bodyContent: 'Diberitahukan kepada seluruh pengurus agar hadir tepat waktu pada Rapat Evaluasi Triwulan IV dan membawa rekap laporan bidang masing-masing.',
            status: 'arsip',
          },
        ]);

        // Announcements
        await tx.insert(announcements).values([
          {
            title: 'Panggilan Relawan & Pengumpulan Paket Bakti Sosial RW 05',
            content: 'Seluruh anggota diharapkan dapat berpartisipasi pada kegiatan pengemasan dan penyaluran 120 paket sembako pada Minggu, 20 Desember 2026 mulai pukul 08.00 WIB di Balai Warga RW 05.',
            category: 'Kegiatan',
            imageUrl: '/src/assets/images/kt_activity_bakti_sosial_1797263664934.jpg',
            targetAudience: 'semua',
            isPriority: true,
            status: 'dipublikasikan',
          },
          {
            title: 'Batas Akhir Pengajuan LPJ Bidang Tahun 2026',
            content: 'Kepada seluruh Koordinator Bidang, mohon menyerahkan rekapitulasi laporan kegiatan dan nota bukti pengeluaran paling lambat tanggal 22 Desember 2026 kepada Sekretaris dan Bendahara.',
            category: 'Mendesak',
            targetAudience: 'pengurus',
            isPriority: true,
            status: 'dipublikasikan',
          },
          {
            title: 'Pembukaan Pendaftaran Lokakarya Digital Packaging UMKM Muda',
            content: 'Bidang Ekonomi Kreatif membuka pendaftaran bagi 40 peserta pemuda RW 05 yang memiliki usaha kuliner atau kriya untuk mengikuti pelatihan gratis bersama praktisi kemasan.',
            category: 'Umum',
            imageUrl: '/src/assets/images/kt_activity_pelatihan_umkm_1797263664363.jpg',
            targetAudience: 'semua',
            isPriority: false,
            status: 'dipublikasikan',
          },
        ]);

        // Documentation Albums & Photos
        const insertedAlbums = await tx
          .insert(documentationAlbums)
          .values([
            {
              title: 'Kerja Bakti & Penghijauan Taman Kampung RW 05',
              description: 'Dokumentasi gotong royong pemuda dan warga dalam menanam 50 bibit pohon produktif serta revitalisasi taman.',
              category: 'Lingkungan',
              activityId: actKerjaBakti.id,
              eventDate: '2026-11-29',
              visibility: 'publik_anggota',
              coverUrl: '/src/assets/images/kt_activity_kerja_bakti_1797263664258.jpg',
            },
            {
              title: 'Persiapan Logistik Pangan Warga RW 05',
              description: 'Kegiatan pengemasan paket sembako bersama tim relawan bidang sosial di Balai Warga.',
              category: 'Sosial',
              activityId: actBaksos.id,
              eventDate: '2026-12-10',
              visibility: 'publik_anggota',
              coverUrl: '/src/assets/images/kt_activity_bakti_sosial_1797263664934.jpg',
            },
            {
              title: 'Sesi Konsultasi Kemasan Produk UMKM Pemuda',
              description: 'Dokumentasi sesi diskusi kelompok usaha mikro pemuda bersama mentor Ekonomi Kreatif.',
              category: 'Ekonomi Kreatif',
              eventDate: '2026-11-14',
              visibility: 'publik_anggota',
              coverUrl: '/src/assets/images/kt_activity_pelatihan_umkm_1797263664363.jpg',
            },
          ])
          .returning();

        await tx.insert(documentationPhotos).values([
          {
            albumId: insertedAlbums[0].id,
            imageUrl: '/src/assets/images/kt_activity_kerja_bakti_1797263664258.jpg',
            caption: 'Penanaman bibit pohon oleh tim Bidang Lingkungan Hidup dan relawan pemuda.',
          },
          {
            albumId: insertedAlbums[1].id,
            imageUrl: '/src/assets/images/kt_activity_bakti_sosial_1797263664934.jpg',
            caption: 'Penyortiran bahan pangan dan pengepakan paket bantuan warga.',
          },
          {
            albumId: insertedAlbums[2].id,
            imageUrl: '/src/assets/images/kt_activity_pelatihan_umkm_1797263664363.jpg',
            caption: 'Diskusi strategi branding dan kemasan produk kerajinan pemuda.',
          },
        ]);

        // Calendar events
        await tx.insert(calendarEvents).values([
          {
            title: 'Rapat Pleno Pengurus Inti & Koordinator Bidang',
            eventType: 'rapat',
            startAt: '2026-12-18T19:30',
            endAt: '2026-12-18T21:30',
            location: 'Balai Warga RW 05',
            description: 'Pembahasan teknis Bakti Sosial RW 05 dan finalisasi laporan kas tahunan.',
          },
          {
            title: 'Tenggat Pengumpulan LPJ & Rekap Surat Akhir Tahun',
            eventType: 'tenggat_administrasi',
            startAt: '2026-12-22T17:00',
            endAt: '2026-12-22T18:00',
            location: 'Sekretariat Karang Taruna',
            description: 'Batas akhir penyetoran dokumen pertanggungjawaban kegiatan tiap bidang.',
          },
          {
            title: 'Koordinasi Kemitraan Kelurahan Cempaka Baru',
            eventType: 'agenda',
            startAt: '2026-12-29T10:00',
            endAt: '2026-12-29T12:00',
            location: 'Kantor Kelurahan Cempaka Baru',
            description: 'Penyerahan proposal program kerja kepemudaan tahun anggaran 2027.',
          },
        ]);

        // Notifications
        await tx.insert(notifications).values([
          {
            targetRole: 'ketua',
            title: 'Transaksi Kas Menunggu Persetujuan',
            message: 'Pengeluaran KAS-2026-006 sebesar Rp2.200.000 untuk uang muka paket sembako memerlukan verifikasi.',
            type: 'keuangan',
            referenceType: 'transactions',
          },
          {
            targetRole: null,
            title: 'Pengumuman Prioritas: Bakti Sosial RW 05',
            message: 'Distribusi 120 paket sembako dilaksanakan 20 Desember 2026 pukul 08.00 WIB di Balai Warga.',
            type: 'pengumuman',
            referenceType: 'announcements',
          },
          {
            targetRole: 'sekretaris',
            title: 'Tenggat Pengembalian Tenda Lipat',
            message: 'Peminjaman 1 unit Tenda Lipat oleh Larasati Permata jatuh tempo pada 16 Desember 2026.',
            type: 'inventaris',
            referenceType: 'inventory_loans',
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
