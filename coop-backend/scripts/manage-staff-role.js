#!/usr/bin/env node
/**
 * จัดการสิทธิ์ผู้ใช้งานของระบบ coop (ตาราง coop.staff_roles)
 * โดยไม่กระทบสิทธิ์ใน lasc-erp หรือ profile-backend
 *
 * ตัวอย่างการใช้งาน:
 *   node --env-file=../.env scripts/manage-staff-role.js list
 *   node --env-file=../.env scripts/manage-staff-role.js list --all
 *   node --env-file=../.env scripts/manage-staff-role.js grant <account_id|ชื่อ> admin [--by=<account_id>] [--note="..."]
 *   node --env-file=../.env scripts/manage-staff-role.js grant <account_id|ชื่อ> advisor [--by=<account_id>] [--note="..."]
 *   node --env-file=../.env scripts/manage-staff-role.js revoke <account_id|ชื่อ> [--by=<account_id>]
 *
 * ต้องเหลือแอดมินที่ใช้งานได้อย่างน้อย 1 คนเสมอ: ให้สิทธิ์คนใหม่ก่อน แล้วจึงถอนคนเดิม
 */
const pool = require('../src/config/db');
const { COOP_USERS } = require('../src/config/sources');

const USAGE = `วิธีใช้งาน:
  list [--all]
  grant <account_id หรือ ชื่อ-สกุล> <admin|advisor> [--by=<account_id>] [--note="หมายเหตุ"]
  revoke <account_id หรือ ชื่อ-สกุล> [--by=<account_id>]`;

const parseArgs = (argv) => {
  const positionals = [];
  const flags = {};
  for (const arg of argv) {
    if (arg === '--all') {
      flags.all = true;
    } else if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq > 0) flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      else flags[arg.slice(2)] = true;
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
};

const resolveAccount = async (db, identifier) => {
  const target = String(identifier || '').trim();
  if (!target) throw new Error('กรุณาระบุ account_id หรือชื่อ-สกุล');

  const [exact] = await db.query(
    `SELECT id, name, active FROM iam.accounts WHERE id = $1 LIMIT 1`,
    [target]
  );
  if (exact[0]) return exact[0];

  const [byName] = await db.query(
    `SELECT a.id, a.name, a.active
     FROM iam.accounts a
     LEFT JOIN core.persons p ON p.id = a.person_id
     WHERE btrim(regexp_replace(coalesce(nullif(btrim(p.thai_name), ''), a.name), '\\s+', ' ', 'g')) = btrim(regexp_replace($1, '\\s+', ' ', 'g'))
        OR a.name ILIKE $2
     ORDER BY a.active DESC, a.name`,
    [target, `%${target}%`]
  );
  if (byName.length === 0) throw new Error(`ไม่พบบัญชีที่ตรงกับ "${target}"`);
  if (byName.length > 1) {
    const list = byName.map((r) => `  - ${r.id} (${r.name})`).join('\n');
    throw new Error(`พบมากกว่า 1 บัญชีที่ตรงกับ "${target}" กรุณาระบุ account_id:\n${list}`);
  }
  return byName[0];
};

const resolveActorId = async (db, rawBy) => {
  if (!rawBy) return null;
  const actor = await resolveAccount(db, rawBy);
  return actor.id;
};

// กันสองคนถอนพร้อมกันจนไม่เหลือแอดมิน
const lockRoles = (db) => db.query('LOCK TABLE coop.staff_roles IN SHARE ROW EXCLUSIVE MODE');

const assertAdminRemains = async (db) => {
  const [rows] = await db.query(`SELECT 1 FROM ${COOP_USERS} u WHERE u.role = 'admin' AND u.is_active LIMIT 1`);
  if (rows.length === 0) throw new Error('ยกเลิก: coop จะไม่เหลือแอดมินที่ใช้งานได้ ให้สิทธิ์ admin คนอื่นก่อน');
};

const main = async () => {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  const [command, identifier, roleArg] = positionals;

  if (!command || command === 'help' || command === '--help') {
    console.log(USAGE);
    return;
  }

  if (command === 'list') {
    const [rows] = await pool.query(
      `SELECT sr.id, sr.account_id, a.name, sr.role, sr.granted_by, sr.granted_at, sr.revoked_at, sr.revoked_by, sr.note
       FROM coop.staff_roles sr
       JOIN iam.accounts a ON a.id = sr.account_id
       ${flags.all ? '' : 'WHERE sr.revoked_at IS NULL'}
       ORDER BY (sr.revoked_at IS NOT NULL), sr.role, sr.granted_at DESC`
    );
    if (rows.length === 0) {
      console.log('ยังไม่มีรายการใน coop.staff_roles');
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

    await pool.transaction(async (db) => {
      await lockRoles(db);
      const account = await resolveAccount(db, identifier);
      if (!account.active) {
        throw new Error(`บัญชี ${account.name} (${account.id}) ถูกปิดใช้งานอยู่`);
      }
      const [[member]] = await db.query(`SELECT u.role FROM ${COOP_USERS} u WHERE u.id = $1`, [account.id]);
      if (!['admin', 'advisor'].includes(member?.role)) {
        throw new Error(`${account.name} (${account.id}) ไม่ใช่บุคลากรใน lasc-erp จึงให้สิทธิ์เจ้าหน้าที่ใน coop ไม่ได้`);
      }
      const actorId = await resolveActorId(db, flags.by);

      const [existing] = await db.query(
        `SELECT id, role FROM coop.staff_roles WHERE account_id = $1 AND revoked_at IS NULL FOR UPDATE`,
        [account.id]
      );
      if (existing[0] && existing[0].role === role) {
        console.log(`บัญชี ${account.name} (${account.id}) มีสิทธิ์ ${role} ใน coop อยู่แล้ว`);
        return;
      }
      if (existing[0]) {
        await db.query(
          `UPDATE coop.staff_roles SET revoked_at = now(), revoked_by = $2 WHERE id = $1`,
          [existing[0].id, actorId]
        );
      }

      const [[inserted]] = await db.query(
        `INSERT INTO coop.staff_roles (account_id, role, granted_by, note)
         VALUES ($1, $2, $3, $4)
         RETURNING id, account_id, role, granted_at`,
        [account.id, role, actorId, note]
      );
      await db.query(
        `INSERT INTO audit.events (id, actor_account_id, module, action, resource_id, provenance)
         VALUES (gen_random_uuid(), $1, 'coop', 'staff_role.granted', $2, $3::jsonb)`,
        [actorId, inserted.id, JSON.stringify({ accountId: account.id, role, previousRole: existing[0]?.role || null, note })]
      );
      if (existing[0]?.role === 'admin') await assertAdminRemains(db);
      console.log(`กำหนดสิทธิ์ ${role} ใน coop ให้ ${account.name} (${account.id}) เรียบร้อยแล้ว`);
    });
    return;
  }

  if (command === 'revoke') {
    await pool.transaction(async (db) => {
      await lockRoles(db);
      const account = await resolveAccount(db, identifier);
      const actorId = await resolveActorId(db, flags.by);
      const [revoked] = await db.query(
        `UPDATE coop.staff_roles
         SET revoked_at = now(), revoked_by = $2
         WHERE account_id = $1 AND revoked_at IS NULL
         RETURNING id, role`,
        [account.id, actorId]
      );
      if (revoked.length === 0) {
        console.log(`บัญชี ${account.name} (${account.id}) ไม่มีสิทธิ์ที่ active ใน coop.staff_roles`);
        return;
      }
      for (const row of revoked) {
        await db.query(
          `INSERT INTO audit.events (id, actor_account_id, module, action, resource_id, provenance)
           VALUES (gen_random_uuid(), $1, 'coop', 'staff_role.revoked', $2, $3::jsonb)`,
          [actorId, row.id, JSON.stringify({ accountId: account.id, revokedRole: row.role })]
        );
      }
      if (revoked.some((row) => row.role === 'admin')) await assertAdminRemains(db);
      console.log(`ถอนสิทธิ์ ${revoked.map((r) => r.role).join(', ')} ใน coop ของ ${account.name} (${account.id}) เรียบร้อยแล้ว`);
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
  .finally(() => pool.end());
