import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
const repo = fileURLToPath(new URL("../../", import.meta.url));
const schema = fs.readFileSync(new URL("../../supabase_voxassist_schema.sql", import.meta.url), "utf8");
const migration = fs.readFileSync(new URL("../../supabase_recording_audio_namespace.sql", import.meta.url), "utf8");
// Exact archived main schema from 0c7431f used as a synthetic migration fixture.
const oldSchema = fs.readFileSync(new URL("./legacy-schema.sql", import.meta.url), "utf8");
const tree = execFileSync("git", ["rev-parse", "HEAD^{tree}"], { cwd: repo, encoding: "utf8" }).trim();
const a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ra = "11111111-1111-4111-8111-111111111111";
const rb = "22222222-2222-4222-8222-222222222222";
const rc = "33333333-3333-4333-8333-333333333333";
const rd = "44444444-4444-4444-8444-444444444444";
const key = (owner, id) => "recordings/" + owner + "/" + id + "/" + id + ".wav";
const legacyKey = id => "recordings/" + id + "/" + id + ".wav";
const rows = async (db, sql, args = []) => (await db.query(sql,args)).rows;
const insert = (db, owner, id, audioKey) =>
  db.query("INSERT INTO recordings (user_id, external_id, title, date, status, audio_storage_key) VALUES ($1,$2,'Fictional notes','2025-01-01','pending',$3)", [owner,id,audioKey]);
const rejected = async (fn, code) => {
  await assert.rejects(fn, (error) => error.code === code);
};
const admin = (db) => db.exec("RESET ROLE;");
async function actor(db, id) {
  await admin(db);
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id || ""]);
  await db.exec(id ? "SET ROLE vox_test_authenticated;" : "SET ROLE vox_test_anon;");
  const identity = await rows(db, "SELECT current_user AS role, auth.uid() AS uid");
  assert.equal(identity[0].role,id ? "vox_test_authenticated" : "vox_test_anon");
  assert.equal(identity[0].uid,id || null);
}
async function bootstrap(db, ddl) {
  await db.exec(`
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE ROLE vox_test_authenticated NOLOGIN;
    CREATE ROLE vox_test_anon NOLOGIN;
    GRANT USAGE ON SCHEMA auth, public TO vox_test_authenticated, vox_test_anon;
    GRANT EXECUTE ON FUNCTION auth.uid() TO vox_test_authenticated, vox_test_anon;
  `);
  await db.query("INSERT INTO auth.users VALUES ($1), ($2)", [a,b]);
  await db.exec(ddl);
  await db.exec("GRANT SELECT,INSERT,UPDATE,DELETE ON recordings,report_templates TO vox_test_authenticated,vox_test_anon;");
}
const counts = { passed: 0 };
async function step(name, fn) {
  await fn();
  counts.passed++;
  console.log("PASS", name);
}
console.log("Exact source tree:",tree);
for (const [name, value] of [["fresh schema",schema],["migration",migration],["archived main schema",oldSchema]]) {
  console.log(name + " SHA256:",createHash("sha256").update(value).digest("hex"));
}
const fresh = new PGlite();
try {
  await bootstrap(fresh, schema);
  console.log("Engine:",(await rows(fresh,"SELECT version() AS version"))[0].version);
  await step("fresh schema executes and audio namespace constraint is validated", async () => {
    const constraint = await rows(fresh,"SELECT convalidated FROM pg_constraint WHERE conname='recordings_audio_owner_namespace' AND conrelid='recordings'::regclass");
    assert.deepEqual(constraint,[{convalidated:true}]);
  });
  await step("anonymous synthetic role cannot read or insert records", async () => {
    await actor(fresh, null);
    assert.deepEqual(await rows(fresh,"SELECT external_id FROM recordings"),[]);
    await rejected(() => insert(fresh,a,ra,key(a,ra)),"42501");
  });
  await step("authenticated actor A can insert own key but cross-owner insertion denied", async () => {
    await actor(fresh,a);
    await insert(fresh,a,ra,key(a,ra));
    await rejected(() => insert(fresh,b,rb,key(b,rb)),"42501");
  });
  await step("actor B sees only B; actor A sees only A",async () => {
    await actor(fresh,b);
    await insert(fresh,b,rb,key(b,rb));
    assert.deepEqual(await rows(fresh,"SELECT external_id FROM recordings ORDER BY external_id"),[{external_id:rb}]);
    await actor(fresh,a);
    assert.deepEqual(await rows(fresh,"SELECT external_id FROM recordings ORDER BY external_id"),[{external_id:ra}]);
  });
  await step("RLS hides foreign updates/deletes; own title update works",async () => {
    assert.deepEqual(await rows(fresh,"UPDATE recordings SET title='Attempted foreign change' WHERE external_id=$1 RETURNING external_id",[rb]),[]);
    assert.deepEqual(await rows(fresh,"DELETE FROM recordings WHERE external_id=$1 RETURNING external_id",[rb]),[]);
    assert.deepEqual(await rows(fresh,"UPDATE recordings SET title='Fictional updated note' WHERE external_id=$1 RETURNING external_id",[ra]),[{external_id:ra}]);
  });
  await step("RLS rejects owner reassignment and CHECK rejects foreign/legacy audio keys",async () => {
    await rejected(() => fresh.query("UPDATE recordings SET user_id=$1 WHERE external_id=$2",[b,ra]),"42501");
    await rejected(() => fresh.query("UPDATE recordings SET audio_storage_key=$1 WHERE external_id=$2",[key(b,ra),ra]),"23514");
    await rejected(() => insert(fresh,a,rc,key(b,rc)),"23514");
    await rejected(() => insert(fresh,a,rd,legacyKey(rd)),"23514");
    await rejected(() => fresh.query("UPDATE recordings SET external_id=$1 WHERE external_id=$2",[rc,ra]),"23514");
  });
  await step("own deletion succeeds; unrelated record remains protected",async () => {
    assert.deepEqual(await rows(fresh,"DELETE FROM recordings WHERE external_id=$1 RETURNING external_id",[ra]),[{external_id:ra}]);
    await actor(fresh,b);
    assert.deepEqual(await rows(fresh,"SELECT external_id FROM recordings"),[{external_id:rb}]);
  });
  await step("template policies show synthetic global defaults and own templates, not another owner",async () => {
    await admin(fresh);
    await fresh.exec("INSERT INTO report_templates (name, fields, is_default) VALUES ('Fictional global default',ARRAY['summary'],true)");
    await actor(fresh,a);
    await fresh.query("INSERT INTO report_templates (user_id,name,fields) VALUES ($1,'Fictional A template',ARRAY['summary'])",[a]);
    await actor(fresh,b);
    await fresh.query("INSERT INTO report_templates (user_id,name,fields) VALUES ($1,'Fictional B template',ARRAY['summary'])",[b]);
    assert.deepEqual(await rows(fresh,"SELECT name FROM report_templates ORDER BY name"),[{name:"Fictional B template"},{name:"Fictional global default"}]);
    await actor(fresh,null);
    assert.deepEqual(await rows(fresh,"SELECT name FROM report_templates"),[{name:"Fictional global default"}]);
    await rejected(() => fresh.query("INSERT INTO report_templates (user_id,name,fields) VALUES ($1,'Fictional invalid',ARRAY['summary'])",[a]),"42501");
  });
} finally { await fresh.close(); }

const legacy = new PGlite();
try {
  await bootstrap(legacy, oldSchema);
  await actor(legacy,a);
  await insert(legacy,a,ra,legacyKey(ra));
  await admin(legacy);
  await step("NOT VALID migration executes twice without silently relabeling legacy row",async () => {
    await legacy.exec(migration);
    await legacy.exec(migration);
    const constraint = await rows(legacy,"SELECT convalidated FROM pg_constraint WHERE conname='recordings_audio_owner_namespace' AND conrelid='recordings'::regclass");
    assert.deepEqual(constraint,[{convalidated:false}]);
    assert.deepEqual(await rows(legacy,"SELECT audio_storage_key FROM recordings"),[{audio_storage_key:legacyKey(ra)}]);
  });
  await step("migration rejects new invalid keys and updates to incompatible legacy rows",async () => {
    await actor(legacy,a);
    assert.deepEqual(await rows(legacy,"SELECT external_id FROM recordings"),[{external_id:ra}]);
    await rejected(() => legacy.query("UPDATE recordings SET title='Fictional title change' WHERE external_id=$1",[ra]),"23514");
    await rejected(() => insert(legacy,a,rc,legacyKey(rc)),"23514");
    await rejected(() => insert(legacy,a,rd,key(b,rd)),"23514");
    await insert(legacy,a,rb,key(a,rb));
  });
  await step("validate constraint fails until old objects/metadata are reviewed",async () => {
    await admin(legacy);
    await rejected(() => legacy.exec("ALTER TABLE recordings VALIDATE CONSTRAINT recordings_audio_owner_namespace;"),"23514");
    assert.deepEqual(await rows(legacy,"SELECT audio_storage_key FROM recordings WHERE external_id=$1",[ra]),[{audio_storage_key:legacyKey(ra)}]);
  });
} finally { await legacy.close(); }
console.log("SQL proof passed:",counts.passed,"checks; synthetic auth.uid()/roles only, no hosted Supabase, no S3.");
