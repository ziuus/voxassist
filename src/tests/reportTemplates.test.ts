import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import {
  getAllTemplates,
  getTemplateById,
  getDefaultTemplate,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  validateTemplateName,
  validateTemplateFields,
} from "../lib/templateStorage";

const previousDirectory = process.cwd();
const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "voxassist-test-"));
process.chdir(fixtureDirectory);
process.env.PROD = "false";
process.env.NEXT_PUBLIC_DEMO_MODE = "true";
for (const name of ["GOOGLE_API_KEY", "GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "OPENAI_API_KEY"]) {
  delete process.env[name];
}
test.after(() => {
  process.chdir(previousDirectory);
  fs.rmSync(fixtureDirectory, { recursive: true, force: true });
});

test("Report Template Management", async (t) => {
  await t.test("validation rules reject invalid inputs", () => {
    assert.throws(() => validateTemplateName(""), /Template name is required/);
    assert.throws(() => validateTemplateName("   "), /Template name is required/);
    assert.throws(() => validateTemplateName("a".repeat(101)), /must not exceed 100/);

    assert.throws(() => validateTemplateFields([]), /at least one valid field/);
    assert.throws(() => validateTemplateFields(["  ", ""]), /at least one non-empty field/);

    // Cleans and deduplicates
    const cleaned = validateTemplateFields(["symptoms", "diagnosis", "symptoms", "  plan  "]);
    assert.deepEqual(cleaned, ["symptoms", "diagnosis", "plan"]);
  });

  await t.test("retrieves seeded default templates on startup", async () => {
    const templates = await getAllTemplates();
    assert.ok(templates.length >= 1, "Should have default templates");

    const defaultTpl = await getDefaultTemplate();
    assert.ok(defaultTpl, "Should have a default template");
    assert.equal(defaultTpl.isDefault, true);
  });

  await t.test("creates, updates, and deletes a custom template", async () => {
    // 1. Create
    const created = await createTemplate({
      name: "Pediatric Wellness Exam",
      fields: ["growthPercentiles", "immunizations", "developmentalMilestones"],
      isDefault: false,
    });

    assert.ok(created.id, "Generated template id");
    assert.equal(created.name, "Pediatric Wellness Exam");
    assert.deepEqual(created.fields, [
      "growthPercentiles",
      "immunizations",
      "developmentalMilestones",
    ]);
    assert.equal(created.isDefault, false);

    // 2. Fetch by ID
    const fetched = await getTemplateById(created.id);
    assert.ok(fetched);
    assert.equal(fetched.id, created.id);

    // 3. Update & set as default
    const updated = await updateTemplate(created.id, {
      name: "Pediatric Wellness Checkup (Updated)",
      isDefault: true,
    });
    assert.ok(updated);
    assert.equal(updated.name, "Pediatric Wellness Checkup (Updated)");
    assert.equal(updated.isDefault, true);

    // Verify it is now the default template
    const currentDefault = await getDefaultTemplate();
    assert.equal(currentDefault.id, created.id);

    // 4. Delete
    const deleted = await deleteTemplate(created.id);
    assert.equal(deleted, true);

    const checkGone = await getTemplateById(created.id);
    assert.equal(checkGone, null);

    // After deleting default, another template should automatically become default
    const newDefault = await getDefaultTemplate();
    assert.ok(newDefault);
    assert.equal(newDefault.isDefault, true);
  });
});
