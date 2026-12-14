# Security Specification — Kumpulan Remaja RT 11 / RW 12 Firestore Rules

## 1. Data Invariants
1. Setiap dokumen pada koleksi operasional wajib memiliki `ownerId` yang cocok dengan `request.auth.uid` saat pembuatan dan tidak dapat diubah setelah dibuat.
2. `createdAt` bersifat immutable dan harus sama dengan `request.time` saat pembuatan; `updatedAt` harus sama dengan `request.time` saat pembuatan maupun pembaruan.
3. Data pribadi (PII) seperti `email` disimpan terpisah pada subkoleksi `/officers/{userId}/private/{docId}` dan hanya dapat diakses oleh pemilik akun (`isOwner(userId)`) atau admin terverifikasi (`isAdmin()`).
4. Pengguna publik tidak dapat menulis data apa pun. Seluruh operasi tulis mewajibkan `request.auth != null && request.auth.token.email_verified == true`.
5. `org_snapshots` yang berstatus `'arsip'` terkunci dari pembaruan non-admin.

## 2. Dirty Dozen Attack Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Write**: `create /org_settings/primary` dengan `request.auth == null`.
2. **Unverified Email Write**: `create /org_snapshots/snap1` dengan `email_verified: false`.
3. **Spoofed Admin Email**: `create /org_settings/primary` dengan `email: "francescoramadhan48@gmail.com"` tetapi `email_verified: false`.
4. **Identity Spoofing**: `create /org_snapshots/snap1` dengan `ownerId: "victim-uid"` yang berbeda dari `request.auth.uid`.
5. **Shadow Field Injection**: `create /org_snapshots/snap1` menyertakan field liar `isSuperAdmin: true`.
6. **ID Poisoning**: `create /org_snapshots/bad$id/../../../etc` (karakter non-alfanumerik atau panjang > 128).
7. **Timestamp Forgery (Create)**: `create /org_snapshots/snap1` dengan `createdAt` lampau (`request.time - 1 hari`).
8. **Immortal Field Tampering (Update)**: `update /org_snapshots/snap1` mengubah `ownerId` atau `createdAt`.
9. **Privilege Escalation**: Pengguna biasa `update /officers/{uid}` mengubah `role` menjadi `'super_admin'`.
10. **PII Read Leak**: Pengguna biasa membaca `/officers/otherUid/private/info`.
11. **Terminal State Bypass**: Non-admin mencoba `update /org_snapshots/snap1` saat `resource.data.status == 'arsip'`.
12. **Blanket List Scraping**: Pengguna biasa menjalankan `list /org_snapshots` tanpa filter `where('ownerId', '==', uid)`.
