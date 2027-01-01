"use strict";

// Form editor for the admin configurations (views/config/config.pug).
// Schema and data come from routes/config.js as JSON, the kinds and field
// types are described in model/configSchema.js. On submit the form sends
// the edited data as JSON, the server stores it as YAML.

(function () {
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "className") node.className = value;
      else if (key === "text") node.textContent = value;
      else node.setAttribute(key, value === true ? "" : value);
    }
    for (const child of children || []) {
      if (child) node.appendChild(child);
    }
    return node;
  }

  function has(object, key) {
    return object !== null && typeof object === "object" && Object.prototype.hasOwnProperty.call(object, key);
  }

  function isMap(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function isEmptyValue(value) {
    return value === undefined || value === null || value === "" || value === false ||
      (Array.isArray(value) && value.length === 0);
  }

  // mark empty inputs, e.g. missing translations
  function markEmpty(input) {
    function update() { input.classList.toggle("bg-warning-subtle", input.value.trim() === ""); }
    input.addEventListener("input", update);
    update();
  }

  // Whose changes are reported. "Not set" is a choice of its own: for some
  // fields a missing value means something else than false.
  function createLevelInput(value, options) {
    const choices = [["", options.emptyText || "not set"], ["true", "all"], ["editor", "only editors"], ["guest", "only guests"], ["false", "off"]];
    const select = el("select", { className: "form-select form-select-sm" }, choices.map(c => el("option", { value: c[0], text: c[1] })));
    const aliases = { all: "true", off: "false" };
    const text = value === undefined || value === null ? "" : String(value);
    select.value = aliases[text] || text;
    const values = { "": undefined, true: true, false: false };
    return { node: select, read: () => has(values, select.value) ? values[select.value] : select.value };
  }

  // list of texts, edited comma separated
  function createListInput(type, value) {
    let text = "";
    if (Array.isArray(value)) text = value.join(", ");
    else if (typeof value === "string") text = value;
    const input = el("input", { type: "text", className: "form-control form-control-sm", placeholder: type === "languages" ? "e.g. DE, EN or all" : "" });
    input.value = text;
    return {
      node: input,
      read: function () {
        const t = input.value.trim();
        if (type === "languages" && t.toLowerCase() === "all") return "all";
        if (t === "") return [];
        return t.split(",").map(s => s.trim()).filter(s => s !== "");
      }
    };
  }

  // "active", one language or several, comma separated (blogtranslation)
  function createTranslationSideInput(value) {
    const input = el("input", { type: "text", className: "form-control form-control-sm", placeholder: "e.g. active or EN" });
    input.value = [value].flat().filter(v => typeof v === "string").join(", ");
    return {
      node: input,
      read: function () {
        const entries = input.value.split(",").map(s => s.trim()).filter(s => s !== "");
        if (entries.length > 1) return entries;
        const entry = entries[0] || "";
        return entry.toLowerCase() === "active" ? "active" : entry;
      }
    };
  }

  // input for one value, returns { node, read() }
  function createInput(type, value, options) {
    options = options || {};
    if (type === "boolean") {
      const box = el("input", { type: "checkbox", className: "form-check-input" });
      box.checked = value === true || value === "true";
      return { node: box, read: () => box.checked };
    }
    if (type === "translationSide") return createTranslationSideInput(value);
    if (type === "level") return createLevelInput(value, options);
    if (type === "languages" || type === "strings") return createListInput(type, value);
    if (type === "number") {
      const input = el("input", { type: "number", className: "form-control form-control-sm" });
      if (typeof value === "number") input.value = String(value);
      return { node: input, read: () => input.value.trim() === "" ? undefined : Number(input.value) };
    }
    const input = type === "text"
      ? el("textarea", { className: "form-control form-control-sm", rows: options.rows || 2 })
      : el("input", { type: "text", className: "form-control form-control-sm" });
    input.value = (value === undefined || value === null) ? "" : String(value);
    if (options.markEmpty) markEmpty(input);
    return { node: input, read: () => input.value };
  }

  // Merge the edited value of a field into the record. Unknown keys of the
  // original record stay, an empty field is only written if it was there.
  function setField(record, original, name, type, value) {
    if (!isEmptyValue(value) || (type === "level" && value === false)) {
      record[name] = value;
      return;
    }
    if (!has(original, name)) {
      delete record[name];
      return;
    }
    if (isEmptyValue(original[name])) return;
    if (type === "boolean") record[name] = false;
    else if (type === "languages" || type === "strings") record[name] = [];
    else delete record[name];
  }

  // Table with one row per entry. columns: [{ label, help, create(row) }],
  // create returns { node, read() }
  function RowTable(root, columns, options) {
    this.columns = columns;
    this.options = options || {};
    this.rows = [];
    const head = el("tr", {}, columns.map(c => el("th", { scope: "col" }, [
      el("span", { text: c.label }),
      c.help ? el("div", { className: "fw-normal small text-body-secondary", text: c.help }) : null
    ])));
    if (this.options.canDelete || this.options.canMove) head.appendChild(el("th"));
    this.tbody = el("tbody");
    root.appendChild(el("div", { className: "table-responsive" }, [
      el("table", { className: "table table-sm align-middle configEditorTable" }, [el("thead", {}, [head]), this.tbody])
    ]));
    if (this.options.canAdd) {
      const add = el("button", { type: "button", className: "btn btn-sm btn-outline-primary configEditorAdd", text: "Add entry" });
      add.addEventListener("click", () => {
        const row = this.addRow(this.options.newRow ? this.options.newRow() : {});
        const first = row.tr.querySelector("input,select,textarea");
        if (first) first.focus();
      });
      root.appendChild(add);
    }
  }

  RowTable.prototype.addRow = function (row) {
    const tr = el("tr");
    row.tr = tr;
    row.cells = this.columns.map(c => {
      const cell = c.create(row);
      const td = el("td", { className: c.className }, [cell.node]);
      // keeps inputs usable on narrow screens, the table scrolls instead
      if (c.minWidth) td.style.minWidth = c.minWidth;
      tr.appendChild(td);
      return cell;
    });
    if (this.options.canDelete || this.options.canMove) {
      const buttons = el("td", { className: "text-nowrap" });
      const table = this;
      function button(icon, title, action) {
        const b = el("button", { type: "button", className: "btn btn-sm btn-outline-secondary ms-1", title: title, "aria-label": title }, [el("i", { className: "fa " + icon })]);
        b.addEventListener("click", action);
        buttons.appendChild(b);
      }
      if (this.options.canMove) {
        button("fa-arrow-up", "Move up", () => table.move(row, -1));
        button("fa-arrow-down", "Move down", () => table.move(row, 1));
      }
      if (this.options.canDelete) {
        button("fa-trash", "Delete entry", () => {
          table.rows.splice(table.rows.indexOf(row), 1);
          tr.remove();
        });
      }
      tr.appendChild(buttons);
    }
    this.rows.push(row);
    this.tbody.appendChild(tr);
    return row;
  };

  RowTable.prototype.move = function (row, delta) {
    const i = this.rows.indexOf(row);
    const j = i + delta;
    if (j < 0 || j >= this.rows.length) return;
    this.rows.splice(i, 1);
    this.rows.splice(j, 0, row);
    if (delta < 0) this.tbody.insertBefore(row.tr, this.rows[j + 1].tr);
    else this.tbody.insertBefore(row.tr, this.rows[j - 1].tr.nextSibling);
  };

  // value of column i of a row
  function cell(row, i) { return row.cells[i].read(); }

  function languageColumns(languages, entries) {
    const result = languages.slice();
    for (const entry of entries) {
      if (!isMap(entry)) continue;
      for (const lang of Object.keys(entry)) if (!result.includes(lang)) result.push(lang);
    }
    return result;
  }

  function fieldColumns(fields) {
    return fields.map(f => ({
      label: f.label || f.name,
      help: f.help,
      className: f.type === "boolean" ? "text-center" : "configEditorCell",
      minWidth: f.type === "boolean" ? undefined : "9rem",
      create: row => createInput(f.type, row.original[f.name], { emptyText: f.emptyText })
    }));
  }

  function keyColumn(label, readonly) {
    return {
      label: label,
      className: "configEditorKey",
      minWidth: "7rem",
      create: function (row) {
        const input = createInput("string", row.key);
        if (readonly && row.key) input.node.readOnly = true;
        return input;
      }
    };
  }

  // checks in the browser what the JSON can not express: empty and
  // duplicate keys
  function checkKeys(rows, label) {
    const problems = [];
    const seen = {};
    rows.forEach((row, i) => {
      const key = cell(row, 0).trim();
      if (key === "") problems.push(`Entry ${i + 1}: ${label} is empty`);
      else if (seen[key]) problems.push(`${label} "${key}" is used twice`);
      seen[key] = true;
    });
    return problems;
  }

  const DIVIDER = "---";
  const HEADING = "header";

  // an entry of the help menu as the row shows it
  function menuRow(entry) {
    if (entry === DIVIDER) return { kind: "divider" };
    if (entry[1] === HEADING) return { kind: "heading", text: entry[0] };
    return { kind: "link", text: entry[0], address: entry[1] };
  }

  function createMenuKind(row) {
    const kinds = { link: "Link", heading: "Heading", divider: "Divider" };
    const select = el("select", { className: "form-select form-select-sm" }, Object.keys(kinds).map(k => el("option", { value: k, text: kinds[k] })));
    select.value = row.kind;
    row.kindSelect = select;
    return { node: select, read: () => select.value };
  }

  // input only shown for the kinds that use it; what was typed stays, so
  // another choice of the kind loses nothing
  function createMenuText(row, value, kinds, placeholder) {
    const input = createInput("string", value);
    input.node.placeholder = placeholder;
    function update() { input.node.classList.toggle("invisible", !kinds.includes(row.kindSelect.value)); }
    row.kindSelect.addEventListener("change", update);
    update();
    return input;
  }

  const editors = {
    menu: function (root, schema, data) {
      const columns = [
        { label: "Kind", minWidth: "7rem", create: createMenuKind },
        { label: "Text", minWidth: "12rem", className: "w-50", create: row => createMenuText(row, row.text, ["link", "heading"], "shown in the menu") },
        {
          label: "Address",
          help: "https://… or ~/… for a page of this OSMBC, e.g. ~/wiki",
          minWidth: "12rem",
          className: "w-50",
          create: row => createMenuText(row, row.address, ["link"], "https://… or ~/…")
        }
      ];
      const table = new RowTable(root, columns, { canAdd: true, canDelete: true, canMove: true, newRow: () => ({ kind: "link" }) });
      (Array.isArray(data) ? data : []).forEach(entry => { if (Array.isArray(entry) || entry === DIVIDER) table.addRow(menuRow(entry)); });
      function entryOf(row) {
        const kind = cell(row, 0);
        if (kind === "divider") return DIVIDER;
        return [cell(row, 1).trim(), kind === "heading" ? HEADING : cell(row, 2).trim()];
      }
      return { problems: () => [], value: () => table.rows.map(entryOf) };
    },
    list: function (root, schema, data) {
      const table = new RowTable(root, fieldColumns(schema.fields), { canAdd: true, canDelete: true, canMove: true, newRow: () => ({ original: {} }) });
      (Array.isArray(data) ? data : []).forEach(entry => { if (isMap(entry)) table.addRow({ original: entry }); });
      return {
        problems: () => [],
        value: () => table.rows.map(row => {
          const record = Object.assign({}, row.original);
          schema.fields.forEach((f, i) => setField(record, row.original, f.name, f.type, cell(row, i)));
          return record;
        })
      };
    },
    map: function (root, schema, data) {
      const columns = [keyColumn(schema.keyLabel || "Key")].concat(fieldColumns(schema.fields));
      const table = new RowTable(root, columns, { canAdd: true, canDelete: true, newRow: () => ({ key: "", original: {} }) });
      for (const [key, entry] of Object.entries(isMap(data) ? data : {})) table.addRow({ key: key, original: isMap(entry) ? entry : {} });
      return {
        problems: () => checkKeys(table.rows, schema.keyLabel || "Key"),
        value: function () {
          const result = {};
          for (const row of table.rows) {
            const record = Object.assign({}, row.original);
            schema.fields.forEach((f, i) => setField(record, row.original, f.name, f.type, cell(row, i + 1)));
            for (const name of schema.obsoleteFields || []) delete record[name];
            result[cell(row, 0).trim()] = record;
          }
          return result;
        }
      };
    },
    langMap: function (root, schema, data, languages) {
      data = isMap(data) ? data : {};
      const listKeys = (schema.listKeys || []).map(k => k.name);
      // values the form does not edit stay as they are
      const keep = {};
      const textKeys = [];
      for (const key of schema.keys || []) textKeys.push(key);
      for (const [key, value] of Object.entries(data)) {
        if (listKeys.includes(key)) continue;
        if (value !== null && !isMap(value)) { keep[key] = value; continue; }
        if (!textKeys.includes(key)) textKeys.push(key);
      }
      const langs = languageColumns(languages, textKeys.map(k => data[k]));
      const columns = [keyColumn("Key", !!schema.keys)].concat(langs.map(lang => ({
        label: lang,
        className: "configEditorCell",
        minWidth: "9rem",
        create: row => createInput("string", isMap(row.original) ? row.original[lang] : undefined, { markEmpty: true })
      })));
      const table = new RowTable(root, columns, { canAdd: !schema.keys, canDelete: !schema.keys, newRow: () => ({ key: "", original: {} }) });
      for (const key of textKeys) table.addRow({ key: key, original: isMap(data[key]) ? data[key] : {} });
      const lists = (schema.listKeys || []).map(k => {
        const input = createInput("strings", data[k.name]);
        root.appendChild(el("div", { className: "mb-2" }, [
          el("label", { className: "form-label mb-0", text: k.label }),
          input.node,
          k.help ? el("div", { className: "form-text", text: k.help }) : null
        ]));
        return { name: k.name, input: input };
      });
      return {
        problems: () => checkKeys(table.rows, "Key"),
        value: function () {
          const result = {};
          for (const row of table.rows) {
            const texts = Object.assign({}, row.original);
            langs.forEach((lang, i) => setField(texts, row.original, lang, "string", cell(row, i + 1)));
            result[cell(row, 0).trim()] = texts;
          }
          for (const l of lists) setField(result, data, l.name, "strings", l.input.read());
          return Object.assign(result, keep);
        }
      };
    },
    langList: function (root, schema, data, languages) {
      const entries = (Array.isArray(data) ? data : []).filter(isMap);
      const langs = languageColumns(languages, entries);
      const columns = langs.map(lang => ({
        label: lang,
        className: "configEditorCell",
        minWidth: "9rem",
        create: row => createInput("string", row.original[lang], { markEmpty: true })
      }));
      const table = new RowTable(root, columns, { canAdd: true, canDelete: true, canMove: true, newRow: () => ({ original: {} }) });
      entries.forEach(entry => table.addRow({ original: entry }));
      return {
        problems: () => [],
        value: () => table.rows.map(row => {
          const texts = Object.assign({}, row.original);
          langs.forEach((lang, i) => setField(texts, row.original, lang, "string", cell(row, i)));
          return texts;
        })
      };
    },
    langText: function (root, schema, data, languages) {
      data = isMap(data) ? data : {};
      const langs = languageColumns(languages, [data]);
      const columns = [
        { label: "Language", create: row => ({ node: el("strong", { text: row.lang }), read: () => row.lang }) },
        { label: "Text", className: "w-100", minWidth: "12rem", create: row => createInput(schema.multiline ? "text" : "string", data[row.lang], { markEmpty: true, rows: 4 }) }
      ];
      const table = new RowTable(root, columns, {});
      langs.forEach(lang => table.addRow({ lang: lang }));
      return {
        problems: () => [],
        value: function () {
          const result = Object.assign({}, data);
          for (const row of table.rows) setField(result, data, row.lang, "string", cell(row, 1));
          return result;
        }
      };
    },
    keyValue: function (root, schema, data) {
      const columns = [
        keyColumn(schema.keyLabel || "Key"),
        { label: schema.valueLabel || "Value", className: "w-100", minWidth: "12rem", create: row => createInput("string", row.value) }
      ];
      const table = new RowTable(root, columns, { canAdd: true, canDelete: true, newRow: () => ({ key: "", value: "" }) });
      // a list or map is no text: kept as it is, the server reports it
      const keep = {};
      for (const [key, value] of Object.entries(isMap(data) ? data : {})) {
        if (value !== null && typeof value === "object") keep[key] = value;
        else table.addRow({ key: key, value: value });
      }
      return {
        problems: () => checkKeys(table.rows, schema.keyLabel || "Key"),
        value: function () {
          const result = {};
          for (const row of table.rows) {
            const value = cell(row, 1);
            // keep an empty value as it was (null in YAML)
            result[cell(row, 0).trim()] = (value === "" && row.value === null) ? null : value;
          }
          return Object.assign(result, keep);
        }
      };
    },
    stringList: function (root, schema, data) {
      let values = [];
      if (Array.isArray(data)) values = data;
      // lines without "- " are read as one text
      else if (typeof data === "string") values = data.split(/\s+/).filter(s => s !== "");
      const columns = [{ label: schema.valueLabel || "Value", className: "w-100", create: row => createInput("string", row.value) }];
      const table = new RowTable(root, columns, { canAdd: true, canDelete: true, canMove: true, newRow: () => ({ value: "" }) });
      values.forEach(value => table.addRow({ value: value }));
      return {
        problems: () => [],
        value: () => table.rows.map(row => cell(row, 0).trim()).filter(v => v !== "")
      };
    }
  };

  function initForm() {
    const holder = document.getElementById("configFormData");
    if (!holder) return;
    const { schema, data, languages } = JSON.parse(holder.textContent);
    const root = document.getElementById("configFormRoot");
    const form = document.getElementById("configForm");
    const editor = editors[schema.kind](root, schema, data, languages);
    const problemList = el("ul", { id: "configFormProblems", className: "alert alert-danger list-unstyled d-none" });
    form.insertBefore(problemList, root);
    form.addEventListener("submit", function (event) {
      const problems = editor.problems();
      problemList.replaceChildren(...problems.map(p => el("li", { text: p })));
      problemList.classList.toggle("d-none", problems.length === 0);
      if (problems.length > 0) {
        event.preventDefault();
        return;
      }
      document.getElementById("configFormJson").value = JSON.stringify(editor.value());
    });
  }

  function initLoadDefault() {
    const button = document.getElementById("loadDefault");
    if (!button) return;
    button.addEventListener("click", function () {
      const target = document.getElementById(button.dataset.target);
      if (!window.confirm("Replace the content of the editor with the default of OSMBC? Nothing is saved until you press OK.")) return;
      target.value = document.getElementById("defaultContent").value;
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initForm();
    initLoadDefault();
  });
})();
