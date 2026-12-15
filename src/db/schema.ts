import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const orgSettings = pgTable('org_settings', {
  id: serial('id').primaryKey(),
  orgName: text('org_name').notNull(),
  subUnit: text('sub_unit').notNull(),
  district: text('district').notNull(),
  city: text('city').notNull(),
  activePeriod: text('active_period').notNull(),
  address: text('address').notNull(),
  contactEmail: text('contact_email').notNull(),
  contactPhone: text('contact_phone').notNull(),
  allowRegistration: boolean('allow_registration').notNull().default(false),
  emblemUrl: text('emblem_url').notNull(),
  sheetsSpreadsheetId: text('sheets_spreadsheet_id'),
  sheetsSpreadsheetUrl: text('sheets_spreadsheet_url'),
  sheetsLastSyncedAt: timestamp('sheets_last_synced_at'),
  sheetsLastSyncError: text('sheets_last_sync_error'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const divisions = pgTable('divisions', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  displayOrder: integer('display_order').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const members = pgTable('members', {
  id: serial('id').primaryKey(),
  memberCode: text('member_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  gender: text('gender').notNull(), // 'L' | 'P'
  birthPlace: text('birth_place').notNull(),
  birthDate: text('birth_date').notNull(), // YYYY-MM-DD
  address: text('address').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  joinDate: text('join_date').notNull(), // YYYY-MM-DD
  status: text('status').notNull().default('aktif'), // 'aktif' | 'cuti' | 'alumni' | 'nonaktif'
  positionTitle: text('position_title').notNull().default('Anggota'),
  divisionId: integer('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  photoUrl: text('photo_url'),
  activityScore: integer('activity_score').notNull().default(0),
  bio: text('bio'),
  isDeleted: boolean('is_deleted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  role: text('role').notNull().default('anggota'),
  avatarUrl: text('avatar_url'),
  passwordHash: text('password_hash'),
  isActive: boolean('is_active').notNull().default(true),
  memberId: integer('member_id').references(() => members.id, { onDelete: 'set null' }),
  divisionId: integer('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const loginHistory = pgTable('login_history', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  loginMethod: text('login_method').notNull(), // 'google' | 'password' | 'register'
  ipAddress: text('ip_address').notNull(),
  userAgent: text('user_agent').notNull(),
  status: text('status').notNull(), // 'success' | 'failed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const passwordResets = pgTable('password_resets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const governanceTerms = pgTable('governance_terms', {
  id: serial('id').primaryKey(),
  termLabel: text('term_label').notNull(),
  memberId: integer('member_id').references(() => members.id, { onDelete: 'set null' }),
  officerName: text('officer_name'),
  positionLevel: integer('position_level').notNull(), // 1: Penanggung Jawab, 2: Ketua, 3: Wakil, 4: Sekretaris/Bendahara, 5: Koordinator/Bidang
  roleTitle: text('role_title').notNull(),
  divisionId: integer('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  parentPositionId: integer('parent_position_id'),
  responsibilities: text('responsibilities').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  isCurrent: boolean('is_current').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const activities = pgTable('activities', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(), // 'Sosial' | 'Ekonomi Kreatif' | 'Lingkungan' | 'Olahraga & Seni' | 'Rapat & Organisasi'
  location: text('location').notNull(),
  startAt: text('start_at').notNull(), // ISO datetime
  endAt: text('end_at').notNull(),
  picMemberId: integer('pic_member_id').references(() => members.id, { onDelete: 'set null' }),
  divisionId: integer('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  budgetPlanned: bigint('budget_planned', { mode: 'number' }).notNull().default(0),
  contributionPerPerson: bigint('contribution_per_person', { mode: 'number' }).notNull().default(0),
  paymentDeadline: text('payment_deadline'),
  targetParticipants: integer('target_participants').notNull().default(30),
  status: text('status').notNull().default('direncanakan'), // 'draft' | 'direncanakan' | 'menunggu_persetujuan' | 'berlangsung' | 'menunggu_penyelesaian_laporan' | 'selesai' | 'dibatalkan'
  coverImageUrl: text('cover_image_url'),
  reportSummary: text('report_summary'),
  finalReportJson: text('final_report_json'),
  completedAt: timestamp('completed_at'),
  completedBy: integer('completed_by').references(() => users.id, { onDelete: 'set null' }),
  sheetsSyncStatus: text('sheets_sync_status').notNull().default('belum_disinkronkan'), // 'belum_disinkronkan' | 'tersinkron' | 'gagal'
  sheetsLastSyncedAt: timestamp('sheets_last_synced_at'),
  sheetsSyncError: text('sheets_sync_error'),
  isDeleted: boolean('is_deleted').notNull().default(false),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  approvedBy: integer('approved_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const activityParticipants = pgTable('activity_participants', {
  id: serial('id').primaryKey(),
  activityId: integer('activity_id')
    .references(() => activities.id, { onDelete: 'cascade' })
    .notNull(),
  memberId: integer('member_id').references(() => members.id, { onDelete: 'cascade' }),
  guestName: text('guest_name'),
  roleInActivity: text('role_in_activity').notNull().default('peserta'), // 'panitia' | 'peserta'
  committeeRole: text('committee_role'),
  targetContribution: bigint('target_contribution', { mode: 'number' }).notNull().default(0),
  notes: text('notes'),
  registrationStatus: text('registration_status').notNull().default('terdaftar'), // 'terdaftar' | 'hadir' | 'izin' | 'tidak_hadir' | 'dibatalkan'
  checkedInAt: timestamp('checked_in_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const transactions = pgTable('transactions', {
  id: serial('id').primaryKey(),
  txCode: text('tx_code').notNull().unique(),
  type: text('type').notNull(), // 'pemasukan' | 'pengeluaran'
  category: text('category').notNull(),
  sourceOrTarget: text('source_or_target').notNull(),
  txDate: text('tx_date').notNull(), // YYYY-MM-DD (Asia/Jakarta)
  amount: bigint('amount', { mode: 'number' }).notNull(),
  description: text('description').notNull(),
  activityId: integer('activity_id').references(() => activities.id, { onDelete: 'set null' }),
  participantId: integer('participant_id').references(() => activityParticipants.id, { onDelete: 'set null' }),
  paymentMethod: text('payment_method').notNull().default('Tunai'),
  picName: text('pic_name'),
  receiptUrl: text('receipt_url'),
  status: text('status').notNull().default('menunggu'), // 'menunggu' | 'disetujui' | 'ditolak'
  rejectionReason: text('rejection_reason'),
  idempotencyKey: text('idempotency_key'),
  isLocked: boolean('is_locked').notNull().default(false),
  sheetsSyncStatus: text('sheets_sync_status').notNull().default('belum_disinkronkan'),
  sheetsSyncedAt: timestamp('sheets_synced_at'),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  approvedBy: integer('approved_by').references(() => users.id, { onDelete: 'set null' }),
  approvedAt: timestamp('approved_at'),
  isDeleted: boolean('is_deleted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const transactionRevisions = pgTable('transaction_revisions', {
  id: serial('id').primaryKey(),
  transactionId: integer('transaction_id')
    .references(() => transactions.id, { onDelete: 'cascade' })
    .notNull(),
  activityId: integer('activity_id').references(() => activities.id, { onDelete: 'set null' }),
  actionType: text('action_type').notNull(), // 'create' | 'edit' | 'correction' | 'approve' | 'reject' | 'cancel'
  previousAmount: bigint('previous_amount', { mode: 'number' }),
  newAmount: bigint('new_amount', { mode: 'number' }),
  previousDate: text('previous_date'),
  newDate: text('new_date'),
  previousStatus: text('previous_status'),
  newStatus: text('new_status'),
  reason: text('reason').notNull(),
  changedBy: integer('changed_by').references(() => users.id, { onDelete: 'set null' }),
  changedByName: text('changed_by_name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sheetsSyncLogs = pgTable('sheets_sync_logs', {
  id: serial('id').primaryKey(),
  activityId: integer('activity_id').references(() => activities.id, { onDelete: 'set null' }),
  spreadsheetId: text('spreadsheet_id'),
  worksheetName: text('worksheet_name').notNull(),
  syncScope: text('sync_scope').notNull(), // 'full' | 'agenda' | 'transaction'
  status: text('status').notNull(), // 'success' | 'failed'
  rowsSynced: integer('rows_synced').notNull().default(0),
  errorMessage: text('error_message'),
  triggeredBy: integer('triggered_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const inventoryItems = pgTable('inventory_items', {
  id: serial('id').primaryKey(),
  itemCode: text('item_code').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  quantity: integer('quantity').notNull().default(1),
  availableQuantity: integer('available_quantity').notNull().default(1),
  condition: text('condition').notNull().default('baik'), // 'baik' | 'perlu_perawatan' | 'rusak' | 'tidak_tersedia'
  storageLocation: text('storage_location').notNull(),
  purchaseDate: text('purchase_date').notNull(),
  purchasePrice: bigint('purchase_price', { mode: 'number' }).notNull().default(0),
  picMemberId: integer('pic_member_id').references(() => members.id, { onDelete: 'set null' }),
  photoUrl: text('photo_url'),
  notes: text('notes'),
  isDeleted: boolean('is_deleted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const inventoryLoans = pgTable('inventory_loans', {
  id: serial('id').primaryKey(),
  itemId: integer('item_id')
    .references(() => inventoryItems.id, { onDelete: 'cascade' })
    .notNull(),
  borrowerMemberId: integer('borrower_member_id').references(() => members.id, { onDelete: 'set null' }),
  borrowerName: text('borrower_name').notNull(),
  quantity: integer('quantity').notNull().default(1),
  loanDate: text('loan_date').notNull(),
  dueDate: text('due_date').notNull(),
  returnDate: text('return_date'),
  purpose: text('purpose').notNull(),
  status: text('status').notNull().default('menunggu'), // 'menunggu' | 'dipinjam' | 'dikembalikan' | 'ditolak'
  approvedBy: integer('approved_by').references(() => users.id, { onDelete: 'set null' }),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const letters = pgTable('letters', {
  id: serial('id').primaryKey(),
  direction: text('direction').notNull(), // 'masuk' | 'keluar'
  letterNumber: text('letter_number').notNull(),
  letterDate: text('letter_date').notNull(),
  subject: text('subject').notNull(),
  sender: text('sender').notNull(),
  recipient: text('recipient').notNull(),
  category: text('category').notNull(), // 'Undangan' | 'Permohonan' | 'Pemberitahuan' | 'Keputusan' | 'Keterangan'
  attachmentUrl: text('attachment_url'),
  bodyContent: text('body_content'),
  status: text('status').notNull().default('arsip'), // 'draf' | 'terkirim' | 'diterima' | 'arsip'
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  isDeleted: boolean('is_deleted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  category: text('category').notNull(), // 'Umum' | 'Kegiatan' | 'Keuangan' | 'Rapat' | 'Mendesak'
  imageUrl: text('image_url'),
  attachmentUrl: text('attachment_url'),
  targetAudience: text('target_audience').notNull().default('semua'), // 'semua' | 'pengurus' | 'divisi'
  targetDivisionId: integer('target_division_id').references(() => divisions.id, { onDelete: 'set null' }),
  isPriority: boolean('is_priority').notNull().default(false),
  status: text('status').notNull().default('dipublikasikan'), // 'draf' | 'dipublikasikan' | 'arsip'
  publishedAt: timestamp('published_at').defaultNow().notNull(),
  authorId: integer('author_id').references(() => users.id, { onDelete: 'set null' }),
  isDeleted: boolean('is_deleted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const documentationAlbums = pgTable('documentation_albums', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  activityId: integer('activity_id').references(() => activities.id, { onDelete: 'set null' }),
  eventDate: text('event_date').notNull(),
  visibility: text('visibility').notNull().default('publik_anggota'), // 'publik_anggota' | 'pengurus'
  coverUrl: text('cover_url'),
  driveFolderId: text('drive_folder_id'),
  driveFolderUrl: text('drive_folder_url'),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  isDeleted: boolean('is_deleted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const documentationPhotos = pgTable('documentation_photos', {
  id: serial('id').primaryKey(),
  albumId: integer('album_id')
    .references(() => documentationAlbums.id, { onDelete: 'cascade' })
    .notNull(),
  imageUrl: text('image_url').notNull(),
  caption: text('caption').notNull(),
  mediaType: text('media_type').notNull().default('image'), // 'image' | 'video'
  driveFileId: text('drive_file_id'),
  mimeType: text('mime_type'),
  thumbnailUrl: text('thumbnail_url'),
  uploadedBy: integer('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const calendarEvents = pgTable('calendar_events', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  eventType: text('event_type').notNull(), // 'rapat' | 'agenda' | 'tenggat_administrasi'
  startAt: text('start_at').notNull(),
  endAt: text('end_at').notNull(),
  location: text('location').notNull(),
  description: text('description').notNull(),
  relatedDivisionId: integer('related_division_id').references(() => divisions.id, { onDelete: 'set null' }),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  targetUserId: integer('target_user_id').references(() => users.id, { onDelete: 'cascade' }),
  targetRole: text('target_role'),
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').notNull(), // 'pengumuman' | 'kegiatan' | 'keuangan' | 'inventaris' | 'rapat' | 'administrasi'
  referenceType: text('reference_type'),
  referenceId: integer('reference_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notificationReads = pgTable('notification_reads', {
  id: serial('id').primaryKey(),
  notificationId: integer('notification_id')
    .references(() => notifications.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  readAt: timestamp('read_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  details: text('details').notNull(),
  ipAddress: text('ip_address').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const uploadedFiles = pgTable('uploaded_files', {
  id: serial('id').primaryKey(),
  filename: text('filename').notNull().unique(),
  mimetype: text('mimetype').notNull(),
  size: integer('size').notNull(),
  dataBase64: text('data_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const membersRelations = relations(members, ({ one }) => ({
  division: one(divisions, {
    fields: [members.divisionId],
    references: [divisions.id],
  }),
}));

export const activitiesRelations = relations(activities, ({ one, many }) => ({
  picMember: one(members, {
    fields: [activities.picMemberId],
    references: [members.id],
  }),
  division: one(divisions, {
    fields: [activities.divisionId],
    references: [divisions.id],
  }),
  participants: many(activityParticipants),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  activity: one(activities, {
    fields: [transactions.activityId],
    references: [activities.id],
  }),
}));

export const inventoryLoansRelations = relations(inventoryLoans, ({ one }) => ({
  item: one(inventoryItems, {
    fields: [inventoryLoans.itemId],
    references: [inventoryItems.id],
  }),
  borrowerMember: one(members, {
    fields: [inventoryLoans.borrowerMemberId],
    references: [members.id],
  }),
}));

export const documentationAlbumsRelations = relations(documentationAlbums, ({ many }) => ({
  photos: many(documentationPhotos),
}));

export const documentationPhotosRelations = relations(documentationPhotos, ({ one }) => ({
  album: one(documentationAlbums, {
    fields: [documentationPhotos.albumId],
    references: [documentationAlbums.id],
  }),
}));
