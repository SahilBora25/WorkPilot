(() => {
  "use strict";

  const Core = globalThis.WorkPilotCore;

  const DEFAULT_FOLDER_TREE = {
    WORK: ["Projects", "Reports", "SOPs", "Technical Documentation", "Work Certificates", "Other Work Files"],
    PERSONAL: ["Education", "Identity Documents", "Certificates", "Bills and Receipts", "Personal Records"],
    OTHER: ["References", "Downloaded Files", "Miscellaneous"]
  };

  const CATEGORIES = ["WORK", "PERSONAL", "OTHER"];
  const CATEGORY_LABELS = { WORK: "Work", PERSONAL: "Personal", OTHER: "Other" };
  const PREVIEW_IMAGE_EXTS = ["jpg", "jpeg", "png"];
  const PREVIEW_TEXT_EXTS = ["txt", "csv"];
  const ACCEPTED_ATTR = ".pdf,.doc,.docx,.txt,.xls,.xlsx,.csv,.jpg,.jpeg,.png";
  const DB_NAME = "workpilot-documents-v1";
  const DB_STORE = "files";

  let activePreviewUrl = null;
  let uploadProgressState = null;

  function escape(ctx, value) { return ctx.escapeHTML(value); }

  function formatBytes(bytes) {
    const num = Math.max(0, Number(bytes) || 0);
    if (!num) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    const index = Math.min(units.length - 1, Math.floor(Math.log(num) / Math.log(1024)));
    return `${(num / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
  }

  function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
  }

  function formatDateTime(value) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
  }

  function revokeActivePreviewUrl() {
    if (activePreviewUrl) {
      try { URL.revokeObjectURL(activePreviewUrl); } catch (_) { /* ignore */ }
      activePreviewUrl = null;
    }
  }

  function openDB() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error("IndexedDB is not available in this browser.")); return; }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(DB_STORE)) {
          request.result.createObjectStore(DB_STORE, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Unable to open local document storage."));
    });
  }

  async function putFile(id, blob) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put({ id, blob });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error || new Error("Failed to store file content.")); };
      tx.onabort = () => { db.close(); reject(tx.error || new Error("Storage write aborted.")); };
    });
  }

  async function getFile(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const req = db.transaction(DB_STORE, "readonly").objectStore(DB_STORE).get(id);
      req.onsuccess = () => { db.close(); resolve(req.result?.blob || null); };
      req.onerror = () => { db.close(); reject(req.error || new Error("Failed to read file content.")); };
    });
  }

  async function removeFile(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).delete(id);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error || new Error("Failed to delete file content.")); };
    });
  }

  function makeDefaultId(category, name) {
    return `default-${category.toLowerCase()}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  }

  function seedDefaultFolders(existingFolders = [], existingDocs = []) {
    let changed = false;
    const folders = existingFolders.map(folder => ({
      id: String(folder?.id || ""),
      name: String(folder?.name || "Untitled folder").trim(),
      category: CATEGORIES.includes(folder?.category) ? folder.category : "OTHER",
      parentId: folder?.parentId ? String(folder.parentId) : null,
      isDefault: Boolean(folder?.isDefault),
      createdAt: String(folder?.createdAt || new Date().toISOString())
    })).filter(f => f.id);

    CATEGORIES.forEach(category => {
      DEFAULT_FOLDER_TREE[category].forEach(name => {
        const exists = folders.some(f => f.category === category && !f.parentId && f.name.toLowerCase() === name.toLowerCase());
        if (!exists) {
          folders.push({
            id: makeDefaultId(category, name),
            name,
            category,
            parentId: null,
            isDefault: true,
            createdAt: new Date().toISOString()
          });
          changed = true;
        }
      });
    });

    // Migrate legacy documents missing folderId by matching name + category, or placing in Miscellaneous.
    const miscFolder = folders.find(f => f.category === "OTHER" && f.name === "Miscellaneous") || folders[0];
    existingDocs.forEach(doc => {
      const cat = CATEGORIES.includes(doc.category) ? doc.category : "OTHER";
      if (!doc.folderId || !folders.some(f => f.id === doc.folderId)) {
        const matched = folders.find(f => f.category === cat && f.name.toLowerCase() === String(doc.folder || "").toLowerCase())
          || folders.find(f => f.name.toLowerCase() === String(doc.folder || "").toLowerCase())
          || folders.find(f => f.category === cat && !f.parentId)
          || miscFolder;
        if (matched) {
          doc.folderId = matched.id;
          doc.folder = matched.name;
          doc.category = matched.category;
          changed = true;
        }
      }
      if (!doc.storageRef) {
        doc.storageRef = `idb:${DB_NAME}/${DB_STORE}/${doc.id}`;
        changed = true;
      }
      if (!doc.originalName) {
        doc.originalName = doc.name;
        changed = true;
      }
      if (!Array.isArray(doc.tags)) {
        doc.tags = [];
        changed = true;
      }
    });

    return { folders, changed };
  }

  function folderPath(folderId, folders) {
    if (!folderId) return "";
    const byId = new Map(folders.map(f => [f.id, f]));
    const parts = [];
    let cursor = byId.get(folderId);
    const seen = new Set();
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      parts.unshift(cursor.name);
      cursor = cursor.parentId ? byId.get(cursor.parentId) : null;
    }
    return parts.join(" / ");
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  }
  function folderOptions(folders, categoryFilter = null, selectedId = "", excludeId = null) {
    const list = folders
      .filter(f => !categoryFilter || f.category === categoryFilter)
      .filter(f => !excludeId || (f.id !== excludeId && !Core.wouldCreateFolderCycle(excludeId, f.id, folders)))
      .sort((a, b) => a.category.localeCompare(b.category) || folderPath(a.id, folders).localeCompare(folderPath(b.id, folders)));
    return list.map(f => `<option value="${esc(f.id)}" ${f.id === selectedId ? "selected" : ""}>${CATEGORY_LABELS[f.category]} / ${esc(folderPath(f.id, folders))}</option>`).join("");
  }

  function docCountInFolder(folderId, docs, folders, includeSub = true) {
    const ids = new Set([folderId]);
    if (includeSub) {
      let added = true;
      while (added) {
        added = false;
        folders.forEach(f => {
          if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
            ids.add(f.id);
            added = true;
          }
        });
      }
    }
    return docs.filter(d => !d.trashed && ids.has(d.folderId)).length;
  }

  function renderFolderTree(ctx, category, folders, docs, selectedFolderId, parentId = null, depth = 0) {
    const children = folders
      .filter(f => f.category === category && (f.parentId || null) === parentId)
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name));
    if (!children.length) return "";
    return children.map(folder => {
      const count = docCountInFolder(folder.id, docs, folders, true);
      const isSelected = selectedFolderId === folder.id;
      const isEmpty = !Core.folderHasContents(folder.id, docs, folders);
      return `<div class="folder-node" style="--depth:${depth}">
        <div class="folder-item ${isSelected ? "active" : ""}">
          <button type="button" class="folder-select-btn" data-doc-folder="${escape(ctx, folder.id)}">
            <span class="folder-icon" aria-hidden="true">${depth ? "↳" : "▸"}</span>
            <span class="folder-name">${escape(ctx, folder.name)}</span>
            <span class="folder-count">${count}</span>
          </button>
          <span class="folder-mini-actions">
            <button type="button" class="folder-icon-btn" data-action="edit-document-folder" data-id="${escape(ctx, folder.id)}" title="Rename or move folder" aria-label="Manage folder ${escape(ctx, folder.name)}">✎</button>
            ${!folder.isDefault && isEmpty ? `<button type="button" class="folder-icon-btn danger" data-action="delete-document-folder" data-id="${escape(ctx, folder.id)}" title="Delete empty folder" aria-label="Delete folder ${escape(ctx, folder.name)}">×</button>` : ""}
          </span>
        </div>
        ${renderFolderTree(ctx, category, folders, docs, selectedFolderId, folder.id, depth + 1)}
      </div>`;
    }).join("");
  }

  function filterDocuments(docs, folders, ui) {
    const query = String(ui.search || "").trim();
    const view = ui.view || "all";
    let list = docs.filter(item => view === "TRASH" ? item.trashed : !item.trashed);

    if (view === "FAVOURITES") list = list.filter(item => item.favourite);
    else if (CATEGORIES.includes(view)) list = list.filter(item => item.category === view);

    if (ui.folderId && view !== "TRASH") {
      const validIds = new Set([ui.folderId]);
      let added = true;
      while (added) {
        added = false;
        folders.forEach(f => {
          if (f.parentId && validIds.has(f.parentId) && !validIds.has(f.id)) {
            validIds.add(f.id);
            added = true;
          }
        });
      }
      list = list.filter(item => validIds.has(item.folderId));
    }

    if (ui.fileType && ui.fileType !== "all") list = list.filter(item => item.type.toLowerCase() === ui.fileType);
    if (ui.favouritesOnly && view !== "TRASH" && view !== "FAVOURITES") list = list.filter(item => item.favourite);
    if (ui.uploadedFrom) list = list.filter(item => String(item.uploadedAt || "").slice(0, 10) >= ui.uploadedFrom);
    if (ui.uploadedTo) list = list.filter(item => String(item.uploadedAt || "").slice(0, 10) <= ui.uploadedTo);
    if (ui.modifiedFrom) list = list.filter(item => String(item.modifiedAt || "").slice(0, 10) >= ui.modifiedFrom);
    if (ui.modifiedTo) list = list.filter(item => String(item.modifiedAt || "").slice(0, 10) <= ui.modifiedTo);
    if (query) {
      list = list.filter(item => Core.matchesSearch(
        query,
        item.name,
        item.originalName,
        item.type,
        item.category,
        folderPath(item.folderId, folders) || item.folder,
        item.description,
        Array.isArray(item.tags) ? item.tags.join(" ") : ""
      ));
    }

    const sort = ui.sort || "modified-desc";
    return list.slice().sort((a, b) => {
      if (sort === "name-asc") return a.name.localeCompare(b.name);
      if (sort === "size-desc") return (b.size || 0) - (a.size || 0);
      if (sort === "uploaded-desc") return new Date(b.uploadedAt) - new Date(a.uploadedAt);
      return new Date(b.modifiedAt || b.uploadedAt) - new Date(a.modifiedAt || a.uploadedAt);
    });
  }

  function renderPage(ctx) {
    const data = ctx.getDocumentsData();
    const ui = ctx.getDocumentsUI();
    const settings = data.settings;
    const docs = data.documents;
    const folders = data.folders;
    const active = docs.filter(item => !item.trashed);
    const trashed = docs.filter(item => item.trashed);
    const totalStorage = docs.reduce((sum, item) => sum + (Number(item.size) || 0), 0);
    const workCount = active.filter(item => item.category === "WORK").length;
    const personalCount = active.filter(item => item.category === "PERSONAL").length;
    const otherCount = active.filter(item => item.category === "OTHER").length;
    const favDocs = active.filter(item => item.favourite).slice(0, 4);
    const recentlyUploaded = active.slice().sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt)).slice(0, 4);
    const recentlyAccessed = active.filter(item => item.lastAccessedAt).sort((a, b) => new Date(b.lastAccessedAt) - new Date(a.lastAccessedAt)).slice(0, 4);

    const visible = filterDocuments(docs, folders, ui);
    const defaultUploadFolder = ui.uploadFolderId && folders.some(f => f.id === ui.uploadFolderId)
      ? ui.uploadFolderId
      : (ui.folderId && folders.some(f => f.id === ui.folderId) ? ui.folderId : (folders.find(f => f.category === "OTHER" && f.name === "Miscellaneous")?.id || folders[0]?.id || ""));

    const selectedFolderObj = ui.folderId ? folders.find(f => f.id === ui.folderId) : null;
    const breadcrumb = selectedFolderObj ? `${CATEGORY_LABELS[selectedFolderObj.category]} / ${folderPath(selectedFolderObj.id, folders)}` : (ui.view === "TRASH" ? "Trash" : ui.view === "FAVOURITES" ? "Favourites" : CATEGORIES.includes(ui.view) ? CATEGORY_LABELS[ui.view] : "All documents");

    const progressHTML = uploadProgressState ? `<div class="upload-progress-box" role="status" aria-live="polite">
      <div class="upload-progress-head"><strong>${escape(ctx, uploadProgressState.label)}</strong><span>${uploadProgressState.percent}%</span></div>
      <div class="mini-bar"><span style="width:${uploadProgressState.percent}%"></span></div>
      ${uploadProgressState.notes.length ? `<ul class="upload-notes">${uploadProgressState.notes.map(n => `<li>${escape(ctx, n)}</li>`).join("")}</ul>` : ""}
    </div>` : "";

    const activeExtraFilters = [
      Boolean(ui.uploadedFrom),
      Boolean(ui.uploadedTo),
      Boolean(ui.modifiedFrom),
      Boolean(ui.modifiedTo),
      Boolean(ui.sort && ui.sort !== "modified-desc")
    ].filter(Boolean).length;
    const uploadFolderObj = folders.find(f => f.id === defaultUploadFolder);
    const uploadTargetLabel = uploadFolderObj ? `${CATEGORY_LABELS[uploadFolderObj.category]} / ${uploadFolderObj.name}` : "Other / Miscellaneous";
    const quickTab = ui.quickTab || "recent";
    const quickItems = quickTab === "favourites" ? favDocs : quickTab === "opened" ? recentlyAccessed : recentlyUploaded;
    const quickEmpty = quickTab === "favourites"
      ? "No favourite files yet. Click Favourite on important files to keep them here."
      : quickTab === "opened"
        ? "Files you preview or download will appear here for quick access."
        : "No files uploaded yet. Click Upload files above to save your first document.";

    const rowsHTML = ui.view === "TRASH"
      ? (visible.length ? visible.map(item => `<article class="document-row">
          <span class="file-badge">${escape(ctx, item.type.toUpperCase())}</span>
          <div class="document-main">
            <strong>${escape(ctx, item.name)}</strong>
            <span>From ${escape(ctx, CATEGORY_LABELS[item.category] || item.category)} / ${escape(ctx, folderPath(item.folderId, folders) || item.folder)} · ${formatBytes(item.size)} · Deleted ${formatDate(item.deletedAt || item.modifiedAt)}</span>
          </div>
          <div class="document-actions">
            <button type="button" class="small-button" data-action="restore-document" data-id="${escape(ctx, item.id)}">Restore</button>
            <button type="button" class="small-button danger" data-action="delete-document-permanently" data-id="${escape(ctx, item.id)}">Delete permanently</button>
          </div>
        </article>`).join("") : '<div class="empty-state">Trash is empty. Deleted files stay here first so you can restore them if you change your mind.</div>')
      : (visible.length ? visible.map(item => {
          const tagsHTML = Array.isArray(item.tags) && item.tags.length ? `<span class="doc-tags">${item.tags.map(t => `<span class="doc-tag">${escape(ctx, t)}</span>`).join("")}</span>` : "";
          return `<article class="document-row">
            <span class="file-badge">${escape(ctx, item.type.toUpperCase())}</span>
            <div class="document-main">
              <strong>${escape(ctx, item.name)} ${item.favourite ? '<span class="fav-star" title="Favourite">★</span>' : ""}</strong>
              <span>${escape(ctx, CATEGORY_LABELS[item.category] || item.category)} / ${escape(ctx, folderPath(item.folderId, folders) || item.folder)} · ${formatBytes(item.size)} · Updated ${formatDate(item.modifiedAt)}</span>
              ${item.description ? `<span class="doc-desc">${escape(ctx, item.description)}</span>` : ""}
              ${tagsHTML}
            </div>
            <div class="document-actions">
              <button type="button" class="small-button" data-action="preview-document" data-id="${escape(ctx, item.id)}">Preview</button>
              <button type="button" class="small-button" data-action="download-document" data-id="${escape(ctx, item.id)}">Download</button>
              <button type="button" class="small-button" data-action="toggle-favourite-document" data-id="${escape(ctx, item.id)}" aria-label="${item.favourite ? "Remove from favourites" : "Add to favourites"}">${item.favourite ? "★ Saved" : "☆ Favourite"}</button>
              <details class="row-menu">
                <summary class="small-button row-menu-trigger">More ▾</summary>
                <div class="row-menu-popover">
                  <button type="button" class="row-menu-item" data-action="edit-document" data-id="${escape(ctx, item.id)}">Edit details / Rename / Move</button>
                  <button type="button" class="row-menu-item danger" data-action="trash-document" data-id="${escape(ctx, item.id)}">Move to Trash</button>
                </div>
              </details>
            </div>
          </article>`;
        }).join("") : `<div class="empty-state">${ui.search || activeExtraFilters || (ui.fileType && ui.fileType !== "all") ? "No files match your search or filters. Try clearing filters above." : "No files in this folder yet. Drag & drop a file or click Upload files to save one privately."}</div>`);

    const miniList = (items, emptyMsg, dateField) => items.length ? items.map(item => `<button type="button" class="document-mini doc-mini-btn" data-action="preview-document" data-id="${escape(ctx, item.id)}"><span class="file-badge">${escape(ctx, item.type.toUpperCase())}</span><div><strong>${escape(ctx, item.name)}</strong><span>${formatDate(item[dateField] || item.modifiedAt)} · ${formatBytes(item.size)}</span></div></button>`).join("") : `<p class="muted-copy">${emptyMsg}</p>`;

    const maxMB = Math.round((settings.maxUploadBytes || 10 * 1024 * 1024) / (1024 * 1024));

    return ctx.pageHeading(
      "FILES",
      "Files",
      "My Documents — your private folder locker for PDFs, photos, bills, and office files, saved safely on this device.",
      `<div class="page-actions">
        <button type="button" class="button secondary" data-action="new-document-folder">＋ New folder</button>
        <label class="button" for="document-upload">↑ Upload files</label>
        <input id="document-upload" type="file" accept="${ACCEPTED_ATTR}" multiple hidden>
      </div>`
    ) + `
      <div class="finance-stats-grid document-stats" aria-label="Files summary">
        ${ctx.statCard("A", "Total files", active.length)}
        ${ctx.statCard("W", "Work", workCount, "blue")}
        ${ctx.statCard("P", "Personal", personalCount, "gold")}
        ${ctx.statCard("O", "Other", otherCount)}
        ${ctx.statCard("S", "Space used", formatBytes(totalStorage), "blue")}
      </div>
      <section class="panel upload-panel-expanded" id="document-dropzone">
        <div class="upload-drop-copy">
          <div class="upload-icon" aria-hidden="true">↑</div>
          <div>
            <h2>Drop files here, or click "Upload files"</h2>
            <p>Supports PDF, Word, Excel, CSV, TXT, JPG, and PNG (up to ${maxMB} MB each). Saved privately on this device.</p>
          </div>
        </div>
        <details class="disclosure-panel" data-doc-disclosure="uploadOptionsOpen" ${ui.uploadOptionsOpen ? "open" : ""}>
          <summary>Upload options · Saving to <strong>${escape(ctx, uploadTargetLabel)}</strong></summary>
          <div class="disclosure-body">
            <div class="upload-target-row">
              <label class="form-field">Save to folder<select data-doc-ui="uploadFolderId">${folderOptions(folders, null, defaultUploadFolder)}</select></label>
              <label class="form-field">If a file with the same name exists<select data-doc-ui="duplicateMode"><option value="rename" ${(ui.duplicateMode || "rename") === "rename" ? "selected" : ""}>Keep both (add number)</option><option value="skip" ${ui.duplicateMode === "skip" ? "selected" : ""}>Skip duplicate</option></select></label>
            </div>
            <button type="button" class="small-button" style="margin-top:8px" data-action="document-settings">Change max file size (${maxMB} MB)</button>
          </div>
        </details>
        ${progressHTML}
      </section>
      <div class="documents-shell">
        <aside class="panel doc-sidebar ${ui.foldersOpen === false ? "collapsed" : ""}">
          <div class="panel-heading"><div><h2>Folders</h2><p>Organize by category</p></div><button type="button" class="small-button" data-action="new-document-folder">＋ New</button></div>
          <div class="doc-quick-links">
            <button type="button" class="folder-select-btn ${ui.view === "all" && !ui.folderId ? "active" : ""}" data-doc-view="all"><span class="folder-name">All files</span><span class="folder-count">${active.length}</span></button>
            <button type="button" class="folder-select-btn ${ui.view === "FAVOURITES" ? "active" : ""}" data-doc-view="FAVOURITES"><span class="folder-name">★ Favourites</span><span class="folder-count">${active.filter(i => i.favourite).length}</span></button>
            <button type="button" class="folder-select-btn ${ui.view === "TRASH" ? "active" : ""}" data-doc-view="TRASH"><span class="folder-name">Trash</span><span class="folder-count">${trashed.length}</span></button>
          </div>
          ${CATEGORIES.map(cat => `
            <div class="folder-group">
              <button type="button" class="folder-group-title ${ui.view === cat && !ui.folderId ? "active" : ""}" data-doc-view="${cat}">${CATEGORY_LABELS[cat].toUpperCase()}</button>
              ${renderFolderTree(ctx, cat, folders, docs, ui.folderId)}
            </div>
          `).join("")}
        </aside>
        <div class="doc-main-col">
          <section class="panel">
            <div class="panel-heading">
              <div>
                <h2>${escape(ctx, breadcrumb)} <span class="muted-copy">${visible.length}</span></h2>
                <p>${ui.view === "TRASH" ? "Deleted files wait here safely until you restore them or delete them forever." : "Click Preview to view PDFs, photos, and text files inside WorkPilot."}</p>
              </div>
              <div class="finance-row-actions">
                ${ui.folderId ? '<button type="button" class="small-button" data-action="clear-doc-folder">Show all folders</button>' : ""}
                ${ui.view === "TRASH" && trashed.length ? '<button type="button" class="small-button danger" data-action="empty-trash">Empty Trash</button>' : ""}
              </div>
            </div>
            <div class="doc-primary-search">
              <label class="form-field inline-search-grow">Search files<input type="search" data-doc-ui="search" value="${escape(ctx, ui.search || "")}" placeholder="Search by name, folder, tag, or description…"></label>
              <label class="form-field doc-type-select">File type<select data-doc-ui="fileType"><option value="all">All types</option>${Core.ALLOWED_DOCUMENT_EXTENSIONS.map(ext => `<option value="${ext}" ${ui.fileType === ext ? "selected" : ""}>${ext.toUpperCase()}</option>`).join("")}</select></label>
            </div>
            <details class="disclosure-panel" data-doc-disclosure="filtersOpen" ${ui.filtersOpen ? "open" : ""}>
              <summary>More filters & sort ${activeExtraFilters ? `<span class="active-filter-badge">${activeExtraFilters} active</span>` : ""}</summary>
              <div class="disclosure-body">
                <div class="finance-report-filters doc-filters">
                  <label class="form-field">Sort by<select data-doc-ui="sort"><option value="modified-desc" ${(ui.sort || "modified-desc") === "modified-desc" ? "selected" : ""}>Recently updated</option><option value="uploaded-desc" ${ui.sort === "uploaded-desc" ? "selected" : ""}>Recently uploaded</option><option value="name-asc" ${ui.sort === "name-asc" ? "selected" : ""}>Name (A–Z)</option><option value="size-desc" ${ui.sort === "size-desc" ? "selected" : ""}>Largest first</option></select></label>
                  <label class="form-field">Uploaded from<input type="date" data-doc-ui="uploadedFrom" value="${escape(ctx, ui.uploadedFrom || "")}"></label>
                  <label class="form-field">Uploaded to<input type="date" data-doc-ui="uploadedTo" value="${escape(ctx, ui.uploadedTo || "")}"></label>
                  <label class="form-field">Updated from<input type="date" data-doc-ui="modifiedFrom" value="${escape(ctx, ui.modifiedFrom || "")}"></label>
                  <label class="form-field">Updated to<input type="date" data-doc-ui="modifiedTo" value="${escape(ctx, ui.modifiedTo || "")}"></label>
                  <div class="form-field filter-reset-wrap"><span>&nbsp;</span><button type="button" class="small-button" data-action="reset-doc-filters">Clear all filters</button></div>
                </div>
              </div>
            </details>
            ${rowsHTML}
          </section>
          <section class="panel doc-quick-card">
            <div class="panel-heading">
              <div><h2>Quick Access</h2><p>Jump straight to your latest, starred, or recently opened files.</p></div>
              <div class="filter-row" role="tablist" aria-label="Quick access">
                <button type="button" class="filter-button ${quickTab === "recent" ? "active" : ""}" data-doc-quick-tab="recent">Recent</button>
                <button type="button" class="filter-button ${quickTab === "favourites" ? "active" : ""}" data-doc-quick-tab="favourites">Favourites</button>
                <button type="button" class="filter-button ${quickTab === "opened" ? "active" : ""}" data-doc-quick-tab="opened">Opened</button>
              </div>
            </div>
            ${miniList(quickItems, quickEmpty, quickTab === "opened" ? "lastAccessedAt" : quickTab === "recent" ? "uploadedAt" : "modifiedAt")}
          </section>
          <div class="document-note"><strong>Your privacy:</strong> All files are stored privately on this device only. They are checked for safe file types, never shared with cloud storage, and never sent to AI services.</div>
        </div>
      </div>`;
  }

  async function handleFiles(ctx, fileList) {
    const files = [...(fileList || [])];
    if (!files.length) return;
    const data = ctx.getDocumentsData();
    const ui = ctx.getDocumentsUI();
    const maxBytes = data.settings.maxUploadBytes || 10 * 1024 * 1024;
    const targetFolderId = ui.uploadFolderId || ui.folderId || data.folders.find(f => f.category === "OTHER" && f.name === "Miscellaneous")?.id || data.folders[0]?.id;
    const targetFolder = data.folders.find(f => f.id === targetFolderId) || data.folders[0];
    if (!targetFolder) { ctx.showToast("Create a folder before uploading documents."); return; }

    uploadProgressState = { label: `Validating & storing ${files.length} file${files.length === 1 ? "" : "s"}…`, percent: 0, notes: [] };
    ctx.renderPage();

    let uploaded = 0;
    let rejected = 0;
    const existingNamesInFolder = () => data.documents.filter(d => !d.trashed && d.folderId === targetFolder.id).map(d => d.name);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const safeOriginal = Core.sanitizeFilename(file.name, "document");
      const ext = safeOriginal.includes(".") ? safeOriginal.split(".").pop().toLowerCase() : "";

      if (!Core.ALLOWED_DOCUMENT_EXTENSIONS.includes(ext) || Core.isDangerousExtension(ext)) {
        rejected++;
        uploadProgressState.notes.push(`Skipped ${safeOriginal}: unsupported or blocked file type.`);
      } else if (file.size <= 0) {
        rejected++;
        uploadProgressState.notes.push(`Skipped ${safeOriginal}: file is empty.`);
      } else if (file.size > maxBytes) {
        rejected++;
        uploadProgressState.notes.push(`Skipped ${safeOriginal}: exceeds ${formatBytes(maxBytes)} limit.`);
      } else {
        try {
          const headerBuf = await file.slice(0, 128).arrayBuffer();
          const sig = Core.validateDocumentSignature(ext, new Uint8Array(headerBuf));
          if (!sig.valid) {
            rejected++;
            uploadProgressState.notes.push(`Skipped ${safeOriginal}: ${sig.reason}`);
          } else {
            const existing = existingNamesInFolder();
            const isDup = existing.some(n => n.toLowerCase() === safeOriginal.toLowerCase());
            if (isDup && ui.duplicateMode === "skip") {
              rejected++;
              uploadProgressState.notes.push(`Skipped ${safeOriginal}: duplicate filename in ${targetFolder.name}.`);
            } else {
              const finalName = isDup ? Core.uniqueFilename(safeOriginal, existing) : safeOriginal;
              const id = ctx.createId();
              const now = new Date().toISOString();
              await putFile(id, file);
              const meta = {
                id,
                name: finalName,
                originalName: safeOriginal,
                type: ext,
                mimeType: file.type || "application/octet-stream",
                size: file.size,
                category: targetFolder.category,
                folderId: targetFolder.id,
                folder: targetFolder.name,
                uploadedAt: now,
                modifiedAt: now,
                lastAccessedAt: null,
                favourite: false,
                description: "",
                tags: [],
                storageRef: `idb:${DB_NAME}/${DB_STORE}/${id}`,
                trashed: false,
                deletedAt: null
              };
              data.documents.push(meta);
              if (!ctx.saveDocuments()) {
                data.documents.pop();
                await removeFile(id).catch(() => {});
                rejected++;
                uploadProgressState.notes.push(`Failed ${safeOriginal}: could not save metadata.`);
              } else {
                uploaded++;
                if (isDup) uploadProgressState.notes.push(`Saved duplicate as "${finalName}".`);
              }
            }
          }
        } catch (error) {
          console.error(error);
          rejected++;
          uploadProgressState.notes.push(`Failed ${safeOriginal}: local storage error.`);
        }
      }
      uploadProgressState.percent = Math.round(((i + 1) / files.length) * 100);
      if (ctx.getRoute() === "documents") ctx.renderPage();
    }

    uploadProgressState.label = `Upload finished: ${uploaded} saved${rejected ? `, ${rejected} skipped` : ""}.`;
    if (uploaded > 0) ctx.showToast(`${uploaded} document${uploaded === 1 ? "" : "s"} saved locally${rejected ? ` (${rejected} skipped)` : ""}.`);
    else ctx.showToast(`No files were uploaded (${rejected} skipped).`);
    setTimeout(() => {
      uploadProgressState = null;
      if (ctx.getRoute() === "documents") ctx.renderPage();
    }, 4500);
  }

  async function previewDocument(ctx, id) {
    const data = ctx.getDocumentsData();
    const item = data.documents.find(d => d.id === id);
    if (!item) return;
    revokeActivePreviewUrl();
    try {
      const blob = await getFile(id);
      if (!blob) throw new Error("The file content is missing from local IndexedDB storage.");
      item.lastAccessedAt = new Date().toISOString();
      ctx.saveDocuments();

      const ext = item.type.toLowerCase();
      let viewerHTML = "";
      if (ext === "pdf") {
        activePreviewUrl = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        viewerHTML = `<iframe class="preview-iframe" src="${activePreviewUrl}" title="Preview of ${escape(ctx, item.name)}"></iframe><p class="muted-copy" style="margin-top:8px">If your browser blocks inline PDF viewing, use the Download button above.</p>`;
      } else if (PREVIEW_IMAGE_EXTS.includes(ext)) {
        activePreviewUrl = URL.createObjectURL(blob);
        viewerHTML = `<div class="preview-image-wrap"><img src="${activePreviewUrl}" alt="${escape(ctx, item.name)}"></div>`;
      } else if (PREVIEW_TEXT_EXTS.includes(ext)) {
        const text = await blob.text();
        const truncated = text.length > 250000;
        const safeText = escape(ctx, truncated ? text.slice(0, 250000) : text);
        viewerHTML = `<pre class="preview-text">${safeText}${truncated ? "\n\n… (preview truncated; download for full file)" : ""}</pre>`;
      } else {
        viewerHTML = `<div class="preview-fallback">
          <span class="file-badge preview-badge-lg">${escape(ctx, ext.toUpperCase())}</span>
          <h3>Preview not available for ${escape(ctx, ext.toUpperCase())} files</h3>
          <p class="muted-copy">To keep your document safe and accurate, download the original file to open it in your preferred app.</p>
          <button type="button" class="button" data-action="download-document" data-id="${escape(ctx, item.id)}">Download original file</button>
        </div>`;
      }

      const body = `
        <div class="preview-toolbar">
          <div class="preview-meta-pills">
            <span>${escape(ctx, item.type.toUpperCase())}</span>
            <span>${formatBytes(item.size)}</span>
            <span>${escape(ctx, CATEGORY_LABELS[item.category] || item.category)} / ${escape(ctx, folderPath(item.folderId, data.folders) || item.folder)}</span>
          </div>
          <div class="finance-row-actions">
            <button type="button" class="small-button" data-action="toggle-favourite-document" data-id="${escape(ctx, item.id)}" data-from-preview="1">${item.favourite ? "★ Favourited" : "☆ Favourite"}</button>
            <button type="button" class="button" data-action="download-document" data-id="${escape(ctx, item.id)}">Download</button>
          </div>
        </div>
        <div class="preview-stage">${viewerHTML}</div>
        <div class="preview-info-grid">
          <div><span>Uploaded</span><strong>${formatDateTime(item.uploadedAt)}</strong></div>
          <div><span>Last updated</span><strong>${formatDateTime(item.modifiedAt)}</strong></div>
          ${item.description ? `<div class="full"><span>Description</span><strong>${escape(ctx, item.description)}</strong></div>` : ""}
          ${Array.isArray(item.tags) && item.tags.length ? `<div class="full"><span>Tags</span><strong>${escape(ctx, item.tags.join(", "))}</strong></div>` : ""}
        </div>
        <details class="disclosure-panel" style="margin-top:10px">
          <summary>Technical file details</summary>
          <div class="disclosure-body">
            <div class="preview-info-grid" style="margin-top:0;padding-top:0;border-top:0">
              <div><span>Original filename</span><strong>${escape(ctx, item.originalName || item.name)}</strong></div>
              <div><span>File format (MIME)</span><strong>${escape(ctx, item.mimeType || "Unknown")}</strong></div>
            </div>
          </div>
        </details>`;

      ctx.showModal(escape(ctx, item.name), body, null, { wide: true, onClose: revokeActivePreviewUrl });
    } catch (error) {
      console.error(error);
      ctx.showToast(error.message || "Unable to preview this document.");
    }
  }

  async function downloadDocument(ctx, id) {
    const data = ctx.getDocumentsData();
    const item = data.documents.find(d => d.id === id);
    if (!item) return;
    try {
      const blob = await getFile(id);
      if (!blob) throw new Error("The file content is missing from local storage.");
      item.lastAccessedAt = new Date().toISOString();
      ctx.saveDocuments();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = Core.sanitizeFilename(item.name, "document");
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (error) {
      console.error(error);
      ctx.showToast(error.message || "Unable to download this document.");
    }
  }

  function openDocumentModal(ctx, type, item = null) {
    const data = ctx.getDocumentsData();
    const ui = ctx.getDocumentsUI();
    let title = "";
    let body = "";

    if (type === "edit-document" && item) {
      title = "Edit document details";
      body = `<form data-type="doc-edit"><input type="hidden" name="id" value="${escape(ctx, item.id)}">
        <div class="form-grid">
          <label class="form-field full">File name<input name="name" maxlength="180" required value="${escape(ctx, item.name)}"></label>
          <label class="form-field full">Folder & category<select name="folderId">${folderOptions(data.folders, null, item.folderId)}</select></label>
          <label class="form-field full">Tags (comma-separated)<input name="tags" maxlength="200" value="${escape(ctx, (item.tags || []).join(", "))}" placeholder="invoice, 2026, tax…"></label>
          <label class="form-field full">Description<textarea name="description" maxlength="500" placeholder="Optional notes about this document…">${escape(ctx, item.description || "")}</textarea></label>
        </div>
        <div class="modal-actions">
          <button type="button" class="button secondary" data-action="close-modal">Cancel</button>
          <button type="submit" class="button">Save changes</button>
        </div>
      </form>`;
    } else if (type === "new-folder") {
      title = "Create folder";
      const currentFolder = ui.folderId ? data.folders.find(f => f.id === ui.folderId) : null;
      const defaultCat = currentFolder ? currentFolder.category : (CATEGORIES.includes(ui.view) ? ui.view : "WORK");
      body = `<form data-type="doc-new-folder">
        <div class="form-grid">
          <label class="form-field full">Folder name<input name="name" maxlength="80" required placeholder="e.g. Invoices 2026"></label>
          <label class="form-field">Category<select name="category">${CATEGORIES.map(cat => `<option value="${cat}" ${defaultCat === cat ? "selected" : ""}>${CATEGORY_LABELS[cat]}</option>`).join("")}</select></label>
          <label class="form-field">Parent folder (optional)<select name="parentId"><option value="">Top-level in category</option>${folderOptions(data.folders, null, currentFolder?.id || "")}</select></label>
        </div>
        <div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">Create folder</button></div>
      </form>`;
    } else if (type === "edit-folder" && item) {
      title = `Manage folder "${escape(ctx, item.name)}"`;
      body = `<form data-type="doc-edit-folder"><input type="hidden" name="id" value="${escape(ctx, item.id)}">
        <div class="form-grid">
          <label class="form-field full">Folder name<input name="name" maxlength="80" required value="${escape(ctx, item.name)}"></label>
          <label class="form-field">Category<select name="category" ${item.isDefault ? "disabled" : ""}>${CATEGORIES.map(cat => `<option value="${cat}" ${item.category === cat ? "selected" : ""}>${CATEGORY_LABELS[cat]}</option>`).join("")}</select></label>
          <label class="form-field">Move inside folder<select name="parentId" ${item.isDefault ? "disabled" : ""}><option value="">Top-level in category</option>${folderOptions(data.folders, null, item.parentId || "", item.id)}</select></label>
        </div>
        ${item.isDefault ? '<p class="muted-copy" style="margin-top:8px">Default top-level folders can be renamed, while their category stays anchored.</p>' : ""}
        <div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">Save folder</button></div>
      </form>`;
    } else if (type === "settings") {
      const currentMB = Math.round((data.settings.maxUploadBytes || 10 * 1024 * 1024) / (1024 * 1024));
      title = "Document upload settings";
      body = `<form data-type="doc-settings">
        <label class="form-field">Maximum upload file size (MB)<input name="maxUploadMB" type="number" min="1" max="50" step="1" required value="${currentMB}"></label>
        <p class="muted-copy" style="margin-top:8px">Allowed types: PDF, DOC, DOCX, TXT, XLS, XLSX, CSV, JPG, JPEG, PNG. Larger backups may take longer to export/import from browser storage.</p>
        <div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">Save settings</button></div>
      </form>`;
    }

    ctx.showModal(title, body, form => handleFormSubmit(ctx, form));
  }

  function propagateCategoryToDescendants(folders, docs, rootId, newCategory) {
    const changedIds = new Set([rootId]);
    let added = true;
    while (added) {
      added = false;
      folders.forEach(f => {
        if (f.parentId && changedIds.has(f.parentId) && !changedIds.has(f.id)) {
          f.category = newCategory;
          changedIds.add(f.id);
          added = true;
        }
      });
    }
    docs.forEach(d => {
      if (changedIds.has(d.folderId)) d.category = newCategory;
    });
  }

  function handleFormSubmit(ctx, form) {
    const fd = new FormData(form);
    const data = ctx.getDocumentsData();
    const type = form.dataset.type;

    if (type === "doc-edit") {
      const id = String(fd.get("id") || "");
      const doc = data.documents.find(d => d.id === id);
      if (!doc) return;
      const safeName = Core.sanitizeFilename(fd.get("name"), doc.name);
      const folder = data.folders.find(f => f.id === String(fd.get("folderId") || ""));
      if (!folder) { ctx.showToast("Choose a valid folder."); return; }
      doc.name = safeName;
      doc.category = folder.category;
      doc.folderId = folder.id;
      doc.folder = folder.name;
      doc.description = String(fd.get("description") || "").trim();
      doc.tags = String(fd.get("tags") || "").split(",").map(t => t.trim()).filter(Boolean).slice(0, 12);
      doc.modifiedAt = new Date().toISOString();
      if (!ctx.saveDocuments()) { ctx.showToast("Unable to update document."); return; }
      ctx.closeModal(); ctx.showToast("Document details updated."); ctx.renderPage();
    } else if (type === "doc-new-folder") {
      const name = String(fd.get("name") || "").trim().replace(/\s+/g, " ");
      if (!name) { ctx.showToast("Enter a folder name."); return; }
      const parentId = String(fd.get("parentId") || "") || null;
      const parent = parentId ? data.folders.find(f => f.id === parentId) : null;
      const category = parent ? parent.category : (CATEGORIES.includes(fd.get("category")) ? fd.get("category") : "OTHER");
      if (data.folders.some(f => f.category === category && (f.parentId || null) === parentId && f.name.toLowerCase() === name.toLowerCase())) {
        ctx.showToast("A folder with that name already exists here.");
        return;
      }
      data.folders.push({ id: ctx.createId(), name, category, parentId, isDefault: false, createdAt: new Date().toISOString() });
      if (!ctx.saveDocuments()) { ctx.showToast("Unable to create folder."); return; }
      ctx.closeModal(); ctx.showToast(`Folder "${name}" created.`); ctx.renderPage();
    } else if (type === "doc-edit-folder") {
      const id = String(fd.get("id") || "");
      const folder = data.folders.find(f => f.id === id);
      if (!folder) return;
      const name = String(fd.get("name") || "").trim().replace(/\s+/g, " ");
      if (!name) { ctx.showToast("Enter a folder name."); return; }
      let nextParentId = folder.parentId;
      let nextCategory = folder.category;
      if (!folder.isDefault) {
        nextParentId = String(fd.get("parentId") || "") || null;
        if (nextParentId && Core.wouldCreateFolderCycle(folder.id, nextParentId, data.folders)) {
          ctx.showToast("Cannot move a folder inside itself or one of its subfolders.");
          return;
        }
        const parent = nextParentId ? data.folders.find(f => f.id === nextParentId) : null;
        nextCategory = parent ? parent.category : (CATEGORIES.includes(fd.get("category")) ? fd.get("category") : folder.category);
      }
      folder.name = name;
      folder.parentId = nextParentId;
      folder.category = nextCategory;
      data.documents.forEach(d => { if (d.folderId === folder.id) { d.folder = name; d.category = nextCategory; } });
      propagateCategoryToDescendants(data.folders, data.documents, folder.id, nextCategory);
      if (!ctx.saveDocuments()) { ctx.showToast("Unable to update folder."); return; }
      ctx.closeModal(); ctx.showToast("Folder updated."); ctx.renderPage();
    } else if (type === "doc-settings") {
      const mb = Number(fd.get("maxUploadMB"));
      if (!Number.isInteger(mb) || mb < 1 || mb > 50) { ctx.showToast("Choose a limit between 1 and 50 MB."); return; }
      data.settings.maxUploadBytes = mb * 1024 * 1024;
      if (!ctx.saveDocuments()) { ctx.showToast("Unable to save upload settings."); return; }
      ctx.closeModal(); ctx.showToast(`Maximum upload size set to ${mb} MB.`); ctx.renderPage();
    }
  }

  function handleClick(ctx, target) {
    const disc = target.closest("[data-doc-disclosure] > summary");
    if (disc) {
      const details = disc.parentElement;
      const key = details.dataset.docDisclosure;
      setTimeout(() => { ctx.getDocumentsUI()[key] = details.open; }, 0);
      return false;
    }
    const quickTabBtn = target.closest("[data-doc-quick-tab]");
    if (quickTabBtn) {
      ctx.getDocumentsUI().quickTab = quickTabBtn.dataset.docQuickTab;
      ctx.renderPage();
      return true;
    }
    const viewBtn = target.closest("[data-doc-view]");
    if (viewBtn) {
      const ui = ctx.getDocumentsUI();
      ui.view = viewBtn.dataset.docView;
      ui.folderId = null;
      ctx.renderPage();
      return true;
    }
    const folderBtn = target.closest("[data-doc-folder]");
    if (folderBtn) {
      const ui = ctx.getDocumentsUI();
      const folder = ctx.getDocumentsData().folders.find(f => f.id === folderBtn.dataset.docFolder);
      if (folder) {
        ui.view = folder.category;
        ui.folderId = folder.id;
        ui.uploadFolderId = folder.id;
      }
      ctx.renderPage();
      return true;
    }
    const actionBtn = target.closest("[data-action]");
    if (!actionBtn) return false;
    const action = actionBtn.dataset.action;
    const id = actionBtn.dataset.id;
    const data = ctx.getDocumentsData();
    const ui = ctx.getDocumentsUI();

    switch (action) {
      case "preview-document": previewDocument(ctx, id); return true;
      case "download-document": downloadDocument(ctx, id); return true;
      case "edit-document": { const item = data.documents.find(d => d.id === id); if (item) openDocumentModal(ctx, "edit-document", item); return true; }
      case "toggle-favourite-document": {
        const item = data.documents.find(d => d.id === id);
        if (!item) return true;
        item.favourite = !item.favourite;
        item.modifiedAt = new Date().toISOString();
        if (ctx.saveDocuments()) {
          if (actionBtn.dataset.fromPreview) {
            actionBtn.textContent = item.favourite ? "★ Favourited" : "☆ Favourite";
          }
          ctx.renderPage();
        }
        return true;
      }
      case "trash-document": {
        const item = data.documents.find(d => d.id === id);
        if (!item || !confirm(`Move "${item.name}" to Trash? You can restore it later.`)) return true;
        item.trashed = true;
        item.deletedAt = new Date().toISOString();
        item.modifiedAt = item.deletedAt;
        if (ctx.saveDocuments()) { ctx.showToast("Moved to Trash."); ctx.renderPage(); }
        return true;
      }
      case "restore-document": {
        const item = data.documents.find(d => d.id === id);
        if (!item) return true;
        item.trashed = false;
        item.deletedAt = null;
        item.modifiedAt = new Date().toISOString();
        if (ctx.saveDocuments()) { ctx.showToast("Document restored."); ctx.renderPage(); }
        return true;
      }
      case "delete-document-permanently": {
        const item = data.documents.find(d => d.id === id);
        if (!item || !confirm(`Permanently delete "${item.name}"? This cannot be undone.`)) return true;
        removeFile(id).then(() => {
          data.documents = data.documents.filter(d => d.id !== id);
          if (ctx.saveDocuments()) { ctx.showToast("Document permanently deleted."); ctx.renderPage(); }
        }).catch(() => ctx.showToast("Unable to remove file from local storage."));
        return true;
      }
      case "empty-trash": {
        const trashed = data.documents.filter(d => d.trashed);
        if (!trashed.length || !confirm(`Permanently delete all ${trashed.length} file(s) in Trash?`)) return true;
        Promise.all(trashed.map(d => removeFile(d.id).catch(() => {}))).then(() => {
          data.documents = data.documents.filter(d => !d.trashed);
          if (ctx.saveDocuments()) { ctx.showToast("Trash emptied."); ctx.renderPage(); }
        });
        return true;
      }
      case "new-document-folder": openDocumentModal(ctx, "new-folder"); return true;
      case "edit-document-folder": { const f = data.folders.find(x => x.id === id); if (f) openDocumentModal(ctx, "edit-folder", f); return true; }
      case "delete-document-folder": {
        const f = data.folders.find(x => x.id === id);
        if (!f) return true;
        if (f.isDefault) { ctx.showToast("Default folders cannot be deleted."); return true; }
        if (Core.folderHasContents(f.id, data.documents, data.folders)) {
          ctx.showToast("Move or delete all documents and subfolders before deleting this folder.");
          return true;
        }
        if (!confirm(`Delete empty folder "${f.name}"?`)) return true;
        data.folders = data.folders.filter(x => x.id !== f.id);
        if (ui.folderId === f.id) ui.folderId = null;
        if (ui.uploadFolderId === f.id) ui.uploadFolderId = null;
        if (ctx.saveDocuments()) { ctx.showToast("Folder deleted."); ctx.renderPage(); }
        return true;
      }
      case "document-settings": openDocumentModal(ctx, "settings"); return true;
      case "clear-doc-folder": ui.folderId = null; ctx.renderPage(); return true;
      case "reset-doc-filters":
        ui.search = ""; ui.fileType = "all"; ui.uploadedFrom = ""; ui.uploadedTo = ""; ui.modifiedFrom = ""; ui.modifiedTo = ""; ui.sort = "modified-desc"; ui.favouritesOnly = false;
        ctx.renderPage();
        return true;
      default: return false;
    }
  }

  function handleChange(ctx, target) {
    if (target.dataset.docUi) {
      ctx.getDocumentsUI()[target.dataset.docUi] = target.value;
      ctx.renderPage();
      return true;
    }
    return false;
  }

  function handleInput(ctx, target) {
    if (target.dataset.docUi && target.type === "search") {
      ctx.getDocumentsUI()[target.dataset.docUi] = target.value;
      ctx.renderPageDebounced();
      return true;
    }
    return false;
  }

  globalThis.WorkPilotDocuments = {
    DEFAULT_FOLDER_TREE,
    CATEGORIES,
    CATEGORY_LABELS,
    DB_NAME,
    DB_STORE,
    formatBytes,
    putFile,
    getFile,
    removeFile,
    seedDefaultFolders,
    folderPath,
    renderPage,
    handleFiles,
    previewDocument,
    downloadDocument,
    handleClick,
    handleChange,
    handleInput,
    revokeActivePreviewUrl
  };
})();
