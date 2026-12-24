#!/usr/bin/env node
/**
 * จัดการสิทธิ์ผู้ใช้งานของระบบฐานข้อมูลนักศึกษา (profile — ตาราง profile.staff_roles)
 * โดยไม่กระทบสิทธิ์ใน lasc-erp หรือ coop-backend
 *
 * กติกาความปลอดภัย:
 *   - ให้สิทธิ์ได้เฉพาะบุคลากรเท่านั้น (บัญชีที่อยู่ใน student_app.users และไม่ใช่ student/alumni)
 *   - ห้ามถอนหรือลดสิทธิ์แอดมินคนสุดท้ายของ profile
 *
 * ตัวอย่างการใช้งาน:
 *   node --env-file=../.env scripts/manage-staff-role.js list
 *   node --env-file=../.env scripts/manage-staff-role.js list --all
 *   node --env-file=../.env scripts/manage-staff-role.js grant <account_id|ชื่อ> admin [--by=<account_id>] [--note="..."]
 *   node --env-file=../.env scripts/manage-staff-role.js grant <account_id|ชื่อ> advisor [--by=<account_id>] [--note="..."]
 *   node --env-file=../.env scripts/manage-staff-role.js revoke <account_id|ชื่อ> [--by=<account_id>]
 */
const prisma = require('../prismaClient');

const USAGE = `วิธีใช้งาน:
  list [--all]
  grant <account_id หรือ ชื่อ-สกุล> <admin|advisor> [--by=<account_id>] [--note="หมายเหตุ"]
  revoke <account_id หรือ ชื่อ-สกุล> [--by=<account_id>]`;

const parseArgs = (argv) => {
  const positionals = [];
  const flags = {};
  for (const arg of argv) {
    if (arg === '--all') flags.all = true;
    else if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq > 0) flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      else flags[arg.slice(2)] = true;
    } else positionals.push(arg);
  }
  return { positionals, flags };
};

const resolveAccount = async (tx, identifier) => {
  const target = String(identifier || '').trim();
  if (!target) throw new Error('กรุณาระบุ account_id หรือชื่อ-สกุล');

  const exact = await tx.$queryRaw`
    SELECT a.id, a.name, a.active, su.role AS erp_role
    FROM iam.accounts a
    LEFT JOIN student_app.users su ON su.id = a.id
    WHERE a.id = ${target}
    LIMIT 1`;
  if (exact[0]) return exact[0];

  const byName = await tx.$queryRaw`
    SELECT a.id, a.name, a.active, su.role AS erp_role
    FROM iam.accounts a
    LEFT JOIN core.persons p ON p.id = a.person_id
    LEFT JOIN student_app.users su ON su.id = a.id
    WHERE btrim(regexp_replace(coalesce(nullif(btrim(p.thai_name), ''), a.name), '\\s+', ' ', 'g')) = btrim(regexp_replace(${target}, '\\s+', ' ', 'g'))
       OR a.name ILIKE ${`%${target}%`}
    ORDER BY a.active DESC, a.name`;
  if (byName.length === 0) throw new Error(`ไม่พบบัญชีที่ตรงกับ "${target}"`);
  if (byName.length > 1) {
    const list = byName.map((r) => `  - ${r.id} (${r.name})`).join('\n');
    throw new Error(`พบมากกว่า 1 บัญชีที่ตรงกับ "${target}" กรุณาระบุ account_id:\n${list}`);
  }
  return byName[0];
};

const resolveActorId = async (tx, rawBy) => {
  if (!rawBy) return null;
  const actor = await resolveAccount(tx, rawBy);
  return actor.id;
};

const assertNotLastAdmin = async (tx, targetAccountId) => {
  const rows = await tx.$queryRaw`
    SELECT count(*)::int AS remaining
    FROM profile.staff_roles
    WHERE role = 'admin' AND revoked_at IS NULL AND account_id <> ${targetAccountId}`;
  if ((rows[0]?.remaining || 0) === 0) {
    throw new Error('ไม่สามารถถอนหรือลดสิทธิ์แอดมินคนสุดท้ายของระบบ profile ได้');
  }
};

const main = async () => {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  const [command, identifier, roleArg] = positionals;

  if (!command || command === 'help' || command === '--help') {
    console.log(USAGE);
    return;
  }

  if (command === 'list') {
    const rows = flags.all
      ? await prisma.$queryRaw`
          SELECT sr.id, sr.account_id, a.name, sr.role, sr.granted_by, sr.granted_at, sr.revoked_at, sr.revoked_by, sr.note
          FROM profile.staff_roles sr
          JOIN iam.accounts a ON a.id = sr.account_id
          ORDER BY (sr.revoked_at IS NOT NULL), sr.role, sr.granted_at DESC`
      : await prisma.$queryRaw`
          SELECT sr.id, sr.account_id, a.name, sr.role, sr.granted_by, sr.granted_at, sr.revoked_at, sr.revoked_by, sr.note
          FROM profile.staff_roles sr
          JOIN iam.accounts a ON a.id = sr.account_id
          WHERE sr.revoked_at IS NULL
          ORDER BY sr.role, sr.granted_at DESC`;
    if (rows.length === 0) {
      console.log('ยังไม่มีรายการใน profile.staff_roles');
      return;
    }
    console.table(rows.map((r) => ({
      account_id: r.account_id,
      name: r.name,
      role: r.role,
      status: r.revoked_at ? 'revoked' : 'active',
      granted_at: r.granted_at ? new Date(r.granted_at).toISOString() : '',
      granted_by: r.granted_by || '-',
      revoked_at: r.revoked_at ? new Date(r.revoked_at).toISOString() : '-',
      note: r.note || '',
    })));
    return;
  }

  if (command === 'grant') {
    const role = String(roleArg || '').trim().toLowerCase();
    if (!['admin', 'advisor'].includes(role)) {
      throw new Error('role ต้องเป็น admin หรือ advisor เท่านั้น');
    }
    const note = typeof flags.note === 'string' && flags.note.trim() ? flags.note.trim() : null;

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`LOCK TABLE profile.staff_roles IN SHARE ROW EXCLUSIVE MODE`;
      const account = await resolveAccount(tx, identifier);
      if (!account.active) {
        throw new Error(`บัญชี ${account.name} (${account.id}) ถูกปิดใช้งานอยู่`);
      }
      if (!['admin', 'advisor'].includes(account.erp_role)) {
        throw new Error(`ให้สิทธิ์ได้เฉพาะบุคลากรเท่านั้น (${account.name} มีสถานะ: ${account.erp_role || 'ไม่ใช่บุคลากร'})`);
      }
      const actorId = await resolveActorId(tx, flags.by);

      const existing = await tx.$queryRaw`
        SELECT id, role FROM profile.staff_roles
        WHERE account_id = ${account.id} AND revoked_at IS NULL
        FOR UPDATE`;
      if (existing[0]?.role === role) {
        console.log(`บัญชี ${account.name} (${account.id}) มีสิทธิ์ ${role} ใน profile อยู่แล้ว`);
        return;
      }
      if (existing[0]?.role === 'admin' && role !== 'admin') {
        await assertNotLastAdmin(tx, account.id);
      }
      if (existing[0]) {
        await tx.$executeRaw`
          UPDATE profile.staff_roles SET revoked_at = now(), revoked_by = ${actorId}
          WHERE id = ${existing[0].id}::uuid`;
      }

      const [inserted] = await tx.$queryRaw`
        INSERT INTO profile.staff_roles (account_id, role, granted_by, note)
        VALUES (${account.id}, ${role}, ${actorId}, ${note})
        RETURNING id, account_id, role, granted_at`;
      await tx.$executeRaw`
        INSERT INTO audit.events (id, actor_account_id, module, action, resource_id, provenance)
        VALUES (gen_random_uuid(), ${actorId}, 'core', 'profile_staff_role.granted', ${inserted.id}, ${JSON.stringify({ accountId: account.id, role, previousRole: existing[0]?.role || null, note })}::jsonb)`;
      console.log(`กำหนดสิทธิ์ ${role} ใน profile ให้ ${account.name} (${account.id}) เรียบร้อยแล้ว`);
    });
    return;
  }

  if (command === 'revoke') {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`LOCK TABLE profile.staff_roles IN SHARE ROW EXCLUSIVE MODE`;
      const account = await resolveAccount(tx, identifier);
      const actorId = await resolveActorId(tx, flags.by);

      const active = await tx.$queryRaw`
        SELECT id, role FROM profile.staff_roles
        WHERE account_id = ${account.id} AND revoked_at IS NULL
        FOR UPDATE`;
      if (active.length === 0) {
        console.log(`บัญชี ${account.name} (${account.id}) ไม่มีสิทธิ์ที่ active ใน profile.staff_roles`);
        return;
      }
      if (active.some((r) => r.role === 'admin')) {
        await assertNotLastAdmin(tx, account.id);
      }
      const revoked = await tx.$queryRaw`
        UPDATE profile.staff_roles
        SET revoked_at = now(), revoked_by = ${actorId}
        WHERE account_id = ${account.id} AND revoked_at IS NULL
        RETURNING id, role`;
      for (const row of revoked) {
        await tx.$executeRaw`
          INSERT INTO audit.events (id, actor_account_id, module, action, resource_id, provenance)
          VALUES (gen_random_uuid(), ${actorId}, 'core', 'profile_staff_role.revoked', ${row.id}, ${JSON.stringify({ accountId: account.id, revokedRole: row.role })}::jsonb)`;
      }
      console.log(`ถอนสิทธิ์ ${revoked.map((r) => r.role).join(', ')} ใน profile ของ ${account.name} (${account.id}) เรียบร้อยแล้ว`);
    });
    return;
  }

  throw new Error(`ไม่รู้จักคำสั่ง "${command}"\n\n${USAGE}`);
};

main()
  .catch((error) => {
    console.error(`[manage-staff-role] ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
