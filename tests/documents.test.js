"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../core.js");

globalThis.WorkPilotCore = core;
require("../documents.js");
const documents = globalThis.WorkPilotDocuments;

test("legacy Other documents move to Personal without changing storage references or folders", () => {
  const folder = { id: "legacy-folder", name: "Miscellaneous", category: "OTHER", parentId: null };
  const document = {
    id: "legacy-document",
    name: "legacy.pdf",
    category: "OTHER",
    folderId: folder.id,
    folder: folder.name,
    storageRef: "idb:workpilot-documents-v1/files/legacy-document"
  };
  const result = documents.seedDefaultFolders([folder], [document]);

  assert.equal(result.changed, true);
  assert.equal(document.category, "PERSONAL");
  assert.equal(document.legacyCategory, "OTHER");
  assert.equal(document.id, "legacy-document");
  assert.equal(document.storageRef, "idb:workpilot-documents-v1/files/legacy-document");
  assert.equal(document.folderId, folder.id);
  assert.equal(document.folder, folder.name);
  assert.deepEqual(result.folders, [folder]);
});

test("Files page exposes only the simple categories, name search, upload, and document actions", () => {
  const ctx = {
    escapeHTML: value => String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]),
    getDocumentsData: () => ({
      documents: [{
        id: "work-file",
        name: "Plan.pdf",
        type: "pdf",
        size: 128,
        category: "WORK",
        uploadedAt: "2026-01-01T00:00:00.000Z"
      }],
      folders: [],
      settings: { maxUploadBytes: 10 * 1024 * 1024 }
    }),
    getDocumentsUI: () => ({ view: "all", search: "" }),
    pageHeading: (_eyebrow, _title, _description, actions) => actions
  };
  const html = documents.renderPage(ctx);

  assert.match(html, /All Documents/);
  assert.match(html, /Work Documents/);
  assert.match(html, /Personal Documents/);
  assert.match(html, /accept="\.pdf,\.doc,\.docx"/);
  assert.match(html, /Search by document name/);
  for (const action of ["Open / Preview", "Rename", "Change category", "Download", "Replace file", "Delete"]) {
    assert.ok(html.includes(action), `expected ${action} action`);
  }
  assert.doesNotMatch(html, /New folder|Favourites|Trash|More filters|Quick Access/);
});
