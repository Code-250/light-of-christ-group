// Validate admin/config.yml against Sveltia CMS's published JSON schema (needs network).
import Ajv from "ajv";
import addFormats from "ajv-formats";
import YAML from "yaml";
import { readFileSync } from "node:fs";

const SCHEMA = "https://unpkg.com/@sveltia/cms/schema/sveltia-cms.json";
const res = await fetch(SCHEMA);
if (!res.ok) { console.error(`Could not download ${SCHEMA}: HTTP ${res.status}`); process.exit(1); }
const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
const validate = ajv.compile(await res.json());
const config = YAML.parse(readFileSync(new URL("../admin/config.yml", import.meta.url), "utf8"));
if (validate(config)) { console.log("admin/config.yml is valid for Sveltia CMS."); process.exit(0); }
console.error("admin/config.yml has errors:");
for (const e of validate.errors.filter(e => !["anyOf", "oneOf", "if"].includes(e.keyword)).slice(0, 20)) console.error(`  ${e.instancePath} ${e.message} ${JSON.stringify(e.params)}`);
process.exit(1);
