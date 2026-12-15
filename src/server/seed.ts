import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { db, getPostgresPool } from '../db/index.ts';
import {
  divisions,
  governanceTerms,
  members,
  orgSettings,
  users,
} from '../db/schema.ts';
import { hashPassword } from './security.ts';

async function ensurePostgresSchema(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS uploaded_files (
      id SERIAL PRIMARY KEY,
      filename TEXT NOT NULL UNIQUE,
      mimetype TEXT NOT NULL,
      size INTEGER NOT NULL,
      data_base64 TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  const check = await pool.query<{ tbl: string | null }>(
    "SELECT to_regclass('public.org_settings') AS tbl",
  );
  if (check.rows[0]?.tbl) return;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS org_settings (
      id SERIAL PRIMARY KEY,
      org_name TEXT NOT NULL,
      sub_unit TEXT NOT NULL,
      district TEXT NOT NULL,
      city TEXT NOT NULL,
      active_period TEXT NOT NULL,
      address TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      allow_registration BOOLEAN NOT NULL DEFAULT false,
      emblem_url TEXT NOT NULL,
      sheets_spreadsheet_id TEXT,
      sheets_spreadsheet_url TEXT,
      sheets_last_synced_at TIMESTAMP,
      sheets_last_sync_error TEXT,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS divisions (
      id SERIAL PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS members (
      id SERIAL PRIMARY KEY,
      member_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      gender TEXT NOT NULL,
      birth_place TEXT NOT NULL,
      birth_date TEXT NOT NULL,
      address TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      join_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'aktif',
      position_title TEXT NOT NULL DEFAULT 'Anggota',
      division_id INTEGER REFERENCES divisions(id) ON DELETE SET NULL,
      photo_url TEXT,
      activity_score INTEGER NOT NULL DEFAULT 0,
      bio TEXT,
      is_deleted BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      uid TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'anggota',
      avatar_url TEXT,
      password_hash TEXT,
      is_active BOOLEAN NOT NULL DEFAULT true,
      member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
      division_id INTEGER REFERENCES divisions(id) ON DELETE SET NULL,
      last_login_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS login_history (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      login_method TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      user_agent TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS password_resets (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      used_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS governance_terms (
      id SERIAL PRIMARY KEY,
      term_label TEXT NOT NULL,
      member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
      officer_name TEXT,
      position_level INTEGER NOT NULL,
      role_title TEXT NOT NULL,
      division_id INTEGER REFERENCES divisions(id) ON DELETE SET NULL,
      parent_position_id INTEGER,
      responsibilities TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_current BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS activities (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      location TEXT NOT NULL,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      pic_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
      division_id INTEGER REFERENCES divisions(id) ON DELETE SET NULL,
      budget_planned BIGINT NOT NULL DEFAULT 0,
      contribution_per_person BIGINT NOT NULL DEFAULT 0,
      payment_deadline TEXT,
      target_participants INTEGER NOT NULL DEFAULT 30,
      status TEXT NOT NULL DEFAULT 'direncanakan',
      cover_image_url TEXT,
      report_summary TEXT,
      final_report_json TEXT,
      completed_at TIMESTAMP,
      completed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      sheets_sync_status TEXT NOT NULL DEFAULT 'belum_disinkronkan',
      sheets_last_synced_at TIMESTAMP,
      sheets_sync_error TEXT,
      is_deleted BOOLEAN NOT NULL DEFAULT false,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS activity_participants (
      id SERIAL PRIMARY KEY,
      activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
      member_id INTEGER REFERENCES members(id) ON DELETE CASCADE,
      guest_name TEXT,
      role_in_activity TEXT NOT NULL DEFAULT 'peserta',
      committee_role TEXT,
      target_contribution BIGINT NOT NULL DEFAULT 0,
      notes TEXT,
      registration_status TEXT NOT NULL DEFAULT 'terdaftar',
      checked_in_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS transactions (
      id SERIAL PRIMARY KEY,
      tx_code TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL,
      category TEXT NOT NULL,
      source_or_target TEXT NOT NULL,
      tx_date TEXT NOT NULL,
      amount BIGINT NOT NULL,
      description TEXT NOT NULL,
      activity_id INTEGER REFERENCES activities(id) ON DELETE SET NULL,
      participant_id INTEGER REFERENCES activity_participants(id) ON DELETE SET NULL,
      payment_method TEXT NOT NULL DEFAULT 'Tunai',
      pic_name TEXT,
      receipt_url TEXT,
      status TEXT NOT NULL DEFAULT 'menunggu',
      rejection_reason TEXT,
      idempotency_key TEXT,
      is_locked BOOLEAN NOT NULL DEFAULT false,
      sheets_sync_status TEXT NOT NULL DEFAULT 'belum_disinkronkan',
      sheets_synced_at TIMESTAMP,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_at TIMESTAMP,
      is_deleted BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS transaction_revisions (
      id SERIAL PRIMARY KEY,
      transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
      activity_id INTEGER REFERENCES activities(id) ON DELETE SET NULL,
      action_type TEXT NOT NULL,
      previous_amount BIGINT,
      new_amount BIGINT,
      previous_date TEXT,
      new_date TEXT,
      previous_status TEXT,
      new_status TEXT,
      reason TEXT NOT NULL,
      changed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      changed_by_name TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS sheets_sync_logs (
      id SERIAL PRIMARY KEY,
      activity_id INTEGER REFERENCES activities(id) ON DELETE SET NULL,
      spreadsheet_id TEXT,
      worksheet_name TEXT NOT NULL,
      sync_scope TEXT NOT NULL,
      status TEXT NOT NULL,
      rows_synced INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      triggered_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS inventory_items (
      id SERIAL PRIMARY KEY,
      item_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      available_quantity INTEGER NOT NULL DEFAULT 1,
      condition TEXT NOT NULL DEFAULT 'baik',
      storage_location TEXT NOT NULL,
      purchase_date TEXT NOT NULL,
      purchase_price BIGINT NOT NULL DEFAULT 0,
      pic_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
      photo_url TEXT,
      notes TEXT,
      is_deleted BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS inventory_loans (
      id SERIAL PRIMARY KEY,
      item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      borrower_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
      borrower_name TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      loan_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      return_date TEXT,
      purpose TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'menunggu',
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      notes TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS letters (
      id SERIAL PRIMARY KEY,
      direction TEXT NOT NULL,
      letter_number TEXT NOT NULL,
      letter_date TEXT NOT NULL,
      subject TEXT NOT NULL,
      sender TEXT NOT NULL,
      recipient TEXT NOT NULL,
      category TEXT NOT NULL,
      attachment_url TEXT,
      body_content TEXT,
      status TEXT NOT NULL DEFAULT 'arsip',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      is_deleted BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS announcements (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      category TEXT NOT NULL,
      image_url TEXT,
      attachment_url TEXT,
      target_audience TEXT NOT NULL DEFAULT 'semua',
      target_division_id INTEGER REFERENCES divisions(id) ON DELETE SET NULL,
      is_priority BOOLEAN NOT NULL DEFAULT false,
      status TEXT NOT NULL DEFAULT 'dipublikasikan',
      published_at TIMESTAMP NOT NULL DEFAULT NOW(),
      author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      is_deleted BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS documentation_albums (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      activity_id INTEGER REFERENCES activities(id) ON DELETE SET NULL,
      event_date TEXT NOT NULL,
      visibility TEXT NOT NULL DEFAULT 'publik_anggota',
      cover_url TEXT,
      drive_folder_id TEXT,
      drive_folder_url TEXT,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      is_deleted BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS documentation_photos (
      id SERIAL PRIMARY KEY,
      album_id INTEGER NOT NULL REFERENCES documentation_albums(id) ON DELETE CASCADE,
      image_url TEXT NOT NULL,
      caption TEXT NOT NULL,
      media_type TEXT NOT NULL DEFAULT 'image',
      drive_file_id TEXT,
      mime_type TEXT,
      thumbnail_url TEXT,
      uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS calendar_events (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      event_type TEXT NOT NULL,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      location TEXT NOT NULL,
      description TEXT NOT NULL,
      related_division_id INTEGER REFERENCES divisions(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      target_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      target_role TEXT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL,
      reference_type TEXT,
      reference_id INTEGER,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS notification_reads (
      id SERIAL PRIMARY KEY,
      notification_id INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      read_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);
}

let seedPromise: Promise<void> | null = null;

export async function ensureInitialOrgData(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const pool = getPostgresPool();
      if (pool) {
        await ensurePostgresSchema(pool);
      }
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
