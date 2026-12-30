
import db from "../model/db.js";
import { strict as assert } from "assert";
import config from "../config.js";
import util from "../util/util.js";

import { series, each, eachOf } from "async";
import _debug from "debug";
import { reportTableWrite } from "./tableWrites.js";
const debug = _debug("OSMBC:model:pgMap");
const sqldebug  = _debug("OSMBC:model:sql");


// operator prefixes of a find value, checked in this order: "!=x", "IN(a,b)",
// "<=x", ">=x", "GE:x", ">x", "<x"; a "%" in the value means LIKE
function parseOperator(value) {
  if (typeof (value) !== "string") return { op: "=", value: value };
  if (value.substring(0, 2) === "!=") return { op: "!=", value: value.substring(2, 9999) };
  // without the brackets it is a plain value, e.g. a name like "INfoo"
  if (value.startsWith("IN(") && value.endsWith(")")) return { op: "in", value: value.slice(3, -1).split(",") };
  if (value.substring(0, 2) === "<=") return { op: "<=", value: value.substring(2) };
  if (value.substring(0, 2) === ">=") return { op: ">=", value: value.substring(2) };
  if (value.substring(0, 3) === "GE:") return { op: ">=", value: value.substring(3, 999999) };
  if (value.substring(0, 1) === ">") return { op: ">", value: value.substring(1, 999999) };
  if (value.substring(0, 1) === "<") return { op: "<", value: value.substring(1, 999999) };
  if (value.indexOf("%") >= 0) return { op: "like", value: value };
  return { op: "=", value: value };
}

function isConditionList(value) {
  return Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === "string");
}

// SQL condition for one field and one find value; adds the parameter
function conditionFor(k, rawValue, parameters) {
  const { op, value } = parseOperator(rawValue);
  if (value === "") {
    if (op === "=") {
      const param = "$" + (parameters.length + 1);
      parameters.push(k);
      return "((data->" + param + ") is null or (data->>" + param + " = ''))";
    }
    if (op === "!=") {
      const param = "$" + (parameters.length + 1);
      parameters.push(k);
      return "((data->" + param + ") is not null) and ((data->>" + param + ") != '')";
    }
  }
  const param = "$" + (parameters.length + 1);
  parameters.push(value);
  if (op === "in") return "((data->'" + k + "') is not null) and ((data->>'" + k + "') = any (" + param + " ))";
  return "data->>'" + k + "'" + op + " " + param;
}

// a search given as { sql, params } by the code; only own properties count
function isSqlQuery(obj) {
  return Boolean(obj) && typeof obj === "object" && Object.hasOwn(obj, "sql") && Boolean(obj.sql);
}

/**
 * The where clause of a search as find takes it, for own queries on the same
 * rows (count, selected columns).
 * @param {object|null} obj field conditions, or { sql, params } with a text
 *   that starts with "where"
 * @returns {{where: string, params: Array}} clause ("" without condition)
 *   and its parameters, $1 … $n
 */
function whereFor(obj) {
  let whereClause = "";

  let parameters = [];
  let paramWhere = obj;
  if (isSqlQuery(obj)) {
    paramWhere = obj.sql;
    parameters = obj.params;
  }
  if (typeof (paramWhere) === "string") {
    whereClause = " " + paramWhere;
  } else {
    if (obj) {
      for (const k in obj) {
        // a list of operator strings puts several conditions on one field,
        // e.g. a time range: { timestamp: ["GE:2026-11-21", "<2026-11-22"] }
        const values = isConditionList(obj[k]) ? obj[k] : [obj[k]];
        for (const value of values) {
          const operation = conditionFor(k, value, parameters);
          if (whereClause === "") whereClause = " where " + operation;
          else whereClause += " and " + operation;
        }
      }
    }
  }
  return { where: whereClause, params: parameters ?? [] };
}

// " LIMIT 50 OFFSET 100"; the numbers stand in the SQL text, so only
// whole numbers get there
function limitClause({ limit, offset }) {
  let clause = "";
  for (const [word, value] of [["LIMIT", limit], ["OFFSET", offset]]) {
    if (value === undefined || value === null) continue;
    assert(Number.isSafeInteger(value) && value >= 0, word + " must be a whole number");
    clause += " " + word + " " + value;
  }
  return clause;
}

/**
 * The order of the rows for `order`, as find takes it.
 * @param {object|null} order { column, desc, limit, offset }; null: by id
 * @param {Array} parameters parameters of the query, the column is added
 * @returns {string} " order by …", with LIMIT and OFFSET if asked for
 */
function orderFor(order, parameters) {
  let orderby = " order by id";
  if (order) {
    assert(order.column);
    const param = "$" + (parameters.length + 1);
    if (order.column !== "id") {
      parameters.push(order.column);
      orderby = " order by data->>" + param;
    }
    if (order.desc) {
      orderby += " desc";
    }
    orderby += " , id ";
    orderby += limitClause(order);
  }
  return orderby;
}

function generateQuery(table, obj, order) {
  debug("generateQuery %s", table);
  const text = isSqlQuery(obj) ? obj.sql : obj;
  // if there is a select statement, expect and id and data, and take it.
  if (typeof text === "string" && text.substring(0, 6) === "select") {
    debug(text);
    return [text, isSqlQuery(obj) ? obj.params : []];
  }
  const { where: whereClause, params } = whereFor(obj);
  // a copy, as the order adds a parameter; the mark for secrets (valuesForLog
  // in db.js) stays on it
  const parameters = Object.assign([...params], (params.hideInLog) ? { hideInLog: true } : {});
  const orderby = orderFor(order, parameters);

  const query = "select id,data from " + table + whereClause + orderby;
  return [query, parameters];
}


function save(options, callback) {
  debug("save");
  if (typeof options === "function") {
    callback = options;
    options = null;
  }
  const self = this;
  function _save(options, callback) {
    debug("_save");

    const table = self.getTable();

    // store blog Reference not to loose it.
    const blog = self._blog;

    // clean property's with "_"
    for (const k in self) {
      if (k.substring(0, 1) === "_") delete self[k];
    }
    for (const k in self) {
      if (k.substring(0, 1) === "#") delete self[k];
    }
    // id must be >= 0;
    if (self.id === -1) {
      return callback(new Error("Virtual Object can not be saved"));
    }

    // first check, wether ID is known or not
    if (self.id === 0) {
      // we have to create the object
      debug("Object has to be created");

      // store first version in database
      self.version = 1;
      const sqlquery = "insert into " + table + "(data) values ($1) returning id";
      sqldebug("Query %s", sqlquery);
      db.query(sqlquery, [self], function(err, result) {
        if (err) return callback(err);
        assert(result.rows);
        self.id = result.rows[0].id;
        return callback(null, self);
      });
    } else {
      debug("Object will be updated, current version is %s", self.version);
      // Check and write in one statement: two saves at the same time must
      // not both see the old version, one of them would be lost silently.
      const loadedVersion = self.version;
      if (!options || !options.noVersionIncrease) self.version += 1;
      const sqlquery = "update " + table + " set data = $2 where id = $1 and " +
        "(data->>'version' is null or (data->>'version')::int = $3::int)";
      db.query(sqlquery, [self.id, self, loadedVersion], function(err, result) {
        if (blog !== undefined) self._blog = blog;
        if (err) return callback(err, self);
        if (result.rowCount > 0) return callback(null, self);
        self.version = loadedVersion;
        if (options && options.onlyIfVersionEqual) return callback();
        return callback(new Error("Version Number Differs"));
      });
    }
  }
  // report every write attempt, also a failed one (see model/tableWrites.js)
  const reported = (cb) => (err, result) => {
    reportTableWrite(self.getTable());
    cb(err, result);
  };
  if (callback) {
    return _save(options, reported(callback));
  }
  return new Promise((resolve, reject) => {
    _save(options, reported((err, result) => err ? reject(err) : resolve(result)));
  });
}

function remove(callback) {
  debug("remove");
  const self = this;
  const table = self.getTable();
  // first check, wether ID is known or not
  if (self.id === 0) {
    // we have to create the beer
    callback(new Error("ID is zero, transient object not deleted."));
    return;
  }
  // we have to change the beer
  debug("call delete");

  db.query("delete from " + table + " where id = $1", [self.id], function(err, result) {
    reportTableWrite(table);
    callback(err, result);
  });
}

function convertResultFunction(module, callback) {
  debug("convertResultFunction");
  assert(callback);
  return function crs(err, pgResult) {
    debug("crs");
    const result = [];
    if (err) return callback(err);
    pgResult.rows.forEach(function(row) {
      const r = module.create();
      for (const k in row.data) {
        r[k] = row.data[k];
      }
      r.id = row.id;
      if (module.migrateData) module.migrateData(r);
      result.push(r);
    });
    return callback(null, result);
  };
}

function convertOneResultFunction(module, callback) {
  assert(callback);
  return function crs(err, pgResult) {
    if (err) return callback(err);
    if (pgResult.rows.length === 0) return callback(null, null);
    const row = pgResult.rows[0];
    const r = module.create();
    for (const k in row.data) {
      r[k] = row.data[k];
    }
    r.id = row.id;
    return callback(null, r);
  };
}

function find(module, obj, order, callback) {
  debug("find %s", module.table);
  if (typeof (obj) === "function") {
    callback = obj;
    obj = null;
    order = null;
  } else if (typeof (order) === "function") {
    callback = order;
    order = null;
  } else if (typeof (obj) === "function") {
    order = null;
    callback = obj;
    obj = null;
  }

  assert(typeof (callback) === "function");
  debug("Connecting to DB");
  const table = module.table;
  const preparedQuery = generateQuery(table, obj, order);
  const sqlQuery = preparedQuery[0];
  const sqlParams = preparedQuery[1];

  sqldebug(sqlQuery);

  debug("Query: %s", sqlQuery);
  db.query(sqlQuery, sqlParams, convertResultFunction(module, callback));
}



/**
 * Number of rows find would return for `obj`, without loading them.
 * @param {object} module { table }
 * @param {object|null} obj search as for find, but no complete "select"
 * @param {Function} callback (err, number)
 */
function count(module, obj, callback) {
  debug("count %s", module.table);
  const { where, params } = whereFor(obj);
  db.query("select count(*)::int as count from " + module.table + where, params, function(err, result) {
    if (err) return callback(err);
    return callback(null, result.rows[0].count);
  });
}

// The condition of the full text search over the articles, with $1 as the
// only parameter; a url is found with http and https, with and without "/".
function fullTextCondition(search) {
  if (typeof search !== "string") search = "Undefined Search";
  let germanVector = "@@ plainto_tsquery('german', $1)";
  let englishVector = "@@ plainto_tsquery('english', $1)";

  if (util.isURL(search)) {
    const http1Url = search;
    if (search.substring(search.length - 1, search.length) === "/") {
      search = search.substring(0, search.length - 1);
    }
    let http2Url;
    if (search.substring(0, 5) === "http:") {
      http2Url = "https:" + search.substring(5, 9999);
    }
    if (search.substring(0, 6) === "https:") {
      http2Url = "http:" + search.substring(6, 9999);
    }
    const h1 = util.toPGString(http1Url);
    const h2 = util.toPGString(http2Url);

    search = `'${h1}' | '(${h1})' | '${h1}/' | '(${h1}/)'`;
    if (http2Url) search = search + `| '${h2}' | '(${h2})' | '${h2}/' | '(${h2}/)'`;

    germanVector = "@@ to_tsquery('german', $1)";
    englishVector = "@@ to_tsquery('english', $1)";
  }

  const where = " where to_tsvector('german', coalesce(data->>'title','')::text || ' '|| \
                                                    coalesce(data->>'collection','')  || ' '|| \
                                                    coalesce(data->>'markdownDE','')   ) " + germanVector + " \
                          or to_tsvector('english',  coalesce(data->>'collection','')  || ' '|| \
                                                    coalesce(data->>'markdownEN','')   ) " + englishVector;
  return { where, params: [search] };
}

function fullTextSearch(module, search, order, callback) {
  debug("fullTextSearch");
  assert(module.table);
  assert(module.create);
  if (typeof (order) === "function") {
    callback = order;
    order = null;
  }

  let orderBy = "";

  if (order) {
    assert(order.column);
    orderBy = " order by data->>'" + order.column + "'";
    if (order.desc) {
      orderBy += " desc";
    }
    // same column value: a fixed order, else an article could stand on two pages
    orderBy += ", id" + limitClause(order);
  }
  const { where, params } = fullTextCondition(search);
  db.query("select id, data from article" + where + orderBy, params, convertResultFunction(module, callback));
}

/**
 * Number of articles fullTextSearch finds, without loading them.
 * @param {string} search words or one url
 * @param {Function} callback (err, number)
 */
function fullTextCount(search, callback) {
  debug("fullTextCount");
  const { where, params } = fullTextCondition(search);
  db.query("select count(*)::int as count from article" + where, params, function(err, result) {
    if (err) return callback(err);
    return callback(null, result.rows[0].count);
  });
}


function findById(id, module, callback) {
  function _findById(id, module, callback) {
    debug("findById %s", id);
    const table = module.table;

    let idToSearch = 0;

    if (id % 1 === 0) idToSearch = id;
    db.query("select id,data from " + table + " where id = $1", [idToSearch], convertOneResultFunction(module, callback));
  }
  if (callback) {
    return _findById(id, module, callback);
  }
  return new Promise((resolve, reject) => {
    _findById(id, module, (err, result) => err ? reject(err) : resolve(result));
  });
}

function findOne(module, obj, order, callback) {
  debug("findOne");
  if (typeof (obj) === "function") {
    callback = obj;
    obj = null;
  }
  if (typeof (order) === "function") {
    callback = order;
    order = null;
  }


  const preparedQuery = generateQuery(module.table, obj, order);
  const sqlQuery = preparedQuery[0];
  const sqlParams = preparedQuery[1];

  sqldebug(sqlQuery);


  db.query(sqlQuery + " limit 1", sqlParams, convertOneResultFunction(module, callback));
}


// --createTables / --createTable <name> create the table; --updateIndex
// creates it only if analyseIndexes found it missing (e.g. a dump from a
// version before the table existed).
function shouldCreateTable(pgObject, options, analyse) {
  if (options.createTables) return true;
  if (options.createTable && options.createTable === pgObject.table) return true;
  return !!(options.updateIndex && analyse.tableMissing);
}

// Adds the primary keys analyseIndexes found missing. Fails (and reports
// it) if the column holds duplicates or NULLs.
// json -> jsonb for the data column of old tables (see checkTable)
function convertDataColumns(jsonDataColumn, options, callback) {
  eachOf(jsonDataColumn, function(sql, name, eachofcb) {
    if (options.verbose) config.logger.info("Convert to jsonb " + name);
    db.query(sql, eachofcb);
  }, callback);
}

function addPrimaryKeys(missingPrimaryKey, options, callback) {
  eachOf(missingPrimaryKey, function(sql, name, eachofcb) {
    if (options.verbose) config.logger.info("Add Primary Key " + name);
    db.query(sql, eachofcb);
  }, callback);
}

function createTables(pgObject, options, analyse, callback) {
  debug("pgMap.createTables %s %s", pgObject.table, JSON.stringify(options));
  assert(typeof (options) === "object");
  if (typeof (analyse) === "function") {
    callback = analyse;
    analyse = { foundNOK: {}, expected: {} };
  }
  assert(typeof (analyse) === "object");

  series([
    function tabledrop(cb) {
      if (options.dropTables || (options.dropTable && options.dropTable === pgObject.table)) {
        debug("tabledrop");
        if (options.verbose)config.logger.info("Drop Table " + pgObject.table);
        const dropString = "DROP TABLE IF EXISTS " + pgObject.table + " CASCADE";
        db.query(dropString, function(err) {
          reportTableWrite(pgObject.table);
          cb(err);
        });
      } else return cb();
    },
    function tablecreation(cb) {
      if (shouldCreateTable(pgObject, options, analyse)) {
        debug("tablecreation");
        if (options.verbose)config.logger.info("Create Table " + pgObject.table);
        if (options.verbose)config.logger.info("Query: " + pgObject.createString);
        db.query(pgObject.createString, cb);
      } else return cb();
    },
    function primarykeycreation(cb) {
      if (!options.updateIndex) return cb();
      addPrimaryKeys(analyse.missingPrimaryKey || {}, options, cb);
    },
    function datacolumnconversion(cb) {
      if (!options.updateIndex) return cb();
      convertDataColumns(analyse.jsonDataColumn || {}, options, cb);
    },
    function indexdrop(cb) {
      const toBeDropped = [];
      let k;
      if (options.dropIndex) {
        debug("indexdrop");
        for (k in pgObject.indexDefinition) {
          toBeDropped.push(k);
        }
      }
      if (options.updateIndex) {
        debug("updateindex");
        for (k in analyse.foundNOK) {
          if (toBeDropped.indexOf(k) < 0) toBeDropped.push(k);
        }
        // indexes unknown to OSMBC are kept ("keep existing")
      }
      each(toBeDropped, function ftoBeDropped(index, eachofcb) {
        debug("ftoBeDropped");
        if (options.verbose)config.logger.info("Drop Index " + index);
        const dropIndex = "DROP INDEX if exists " + index + ";";
        db.query(dropIndex, eachofcb);
      }, function finalFunction(err) {
        debug("finalFunction");
        return cb(err);
      });
    },
    function indexcreation(cb) {
      if (options.createIndex || options.updateIndex) {
        debug("indexcreation");
        if (options.verbose)config.logger.info("Creating Indexes for " + pgObject.table);
        eachOf(pgObject.indexDefinition, function(sql, index, eachofcb) {
          let createIt = false;
          if (options.createIndex) createIt = true;
          if (analyse.foundNOK[index]) createIt = true;
          if (analyse.expected[index]) createIt = true;

          if (!createIt) return eachofcb();
          if (options.verbose)config.logger.info("Create Index " + index);
          db.query(sql, eachofcb);
        }, function finalFunction(err) { return cb(err); });
      } else return cb();
    },
    function viewsdrop(cb) {
      debug("viewsdrop");
      if (options.dropView) {
        eachOf(pgObject.viewDefinition, function(sql, view, eachofcb) {
          const dropIndex = "DROP VIEW if exists " + view + ";";
          if (options.verbose)config.logger.info("Drop View " + view);
          db.query(dropIndex, eachofcb);
        }, function finalFunction(err) { return cb(err); });
      } else return cb();
    },
    function viewscreation(cb) {
      debug("viewscreation");
      if (options.createView) {
        eachOf(pgObject.viewDefinition, function(sql, view, eachofcb) {
          if (options.verbose)config.logger.info("Create View " + view);
          db.query(sql, eachofcb);
        }, function finalFunction(err) { return cb(err); });
      } else return cb();
    }
  ], function finalFunction(err) {
    if (options.verbose) {
      if (err)config.logger.error(err);
    }
    return callback(err);
  });
}


/**
 * Reads the primary key a model's table is created with from its
 * `createString` (`CONSTRAINT <name> PRIMARY KEY (<column>)`), so the
 * create statement stays the only place that defines it.
 * @param {object} pgObject table definition of a model (`module.pg`)
 * @returns {{name: string, sql: string}|null} constraint name and the
 *   ALTER TABLE statement that adds it; null if the table has none
 */
function primaryKeyOf(pgObject) {
  const match = /CONSTRAINT\s+"?(\w+)"?\s+PRIMARY KEY\s*\(\s*"?(\w+)"?\s*\)/i.exec(pgObject.createString);
  if (!match) return null;
  const [, name, column] = match;
  return { name, sql: `ALTER TABLE "${pgObject.table}" ADD CONSTRAINT "${name}" PRIMARY KEY ("${column}")` };
}

/**
 * Compares the table, the indexes of `pgObject.indexDefinition` and the
 * primary key of its `createString` with the database. Indexes are read from pg_indexes
 * without constraint indexes; definitions count as equal when they differ
 * only in the schema prefix "public." or in white space. Used by
 * import/createdb.js (--verbose, --updateIndex) and at start to warn about
 * missing indexes.
 * @param {object} pgObject table definition of a model (`module.pg`)
 * @param {Function} callback (err, {foundOK, foundNOK, foundUnnecessary,
 *   expected, tableMissing, missingPrimaryKey, jsonDataColumn}) — `expected` holds the
 *   missing indexes (all of them if `tableMissing`);
 *   every entry maps index name to its definition (database definition for
 *   foundUnnecessary). `missingPrimaryKey` maps the name of a primary key
 *   the table lacks to the statement that adds it (old databases had
 *   tables without one), else it is empty. `jsonDataColumn` maps
 *   "<table>.data" to the statement that turns a `json` data column into
 *   `jsonb` (tables created before 2026-12 by OSMBC itself; production
 *   has jsonb), else it is empty.
 */
function analyseIndexes(pgObject, callback) {
  debug("analyseIndexes %s", pgObject.table);
  const normalise = (sql) => sql.replace(/\bpublic\./g, "").replace(/\s+/g, " ").trim();
  const result = { foundOK: {}, foundNOK: {}, foundUnnecessary: {}, expected: {}, tableMissing: false, missingPrimaryKey: {}, jsonDataColumn: {} };
  for (const k in pgObject.indexDefinition) result.expected[k] = pgObject.indexDefinition[k];
  const sql = "select indexname, indexdef from pg_indexes where tablename = $1 and indexname not in (select conname from pg_constraint)";
  db.query(sql, [pgObject.table], function(err, res) {
    if (err) return callback(err);
    for (const row of res.rows) {
      const expected = result.expected[row.indexname];
      if (!expected) {
        result.foundUnnecessary[row.indexname] = row.indexdef;
        continue;
      }
      if (normalise(expected) === normalise(row.indexdef)) result.foundOK[row.indexname] = expected;
      else result.foundNOK[row.indexname] = expected;
      delete result.expected[row.indexname];
    }
    checkTable(pgObject, function(err, check) {
      if (err) return callback(err);
      result.tableMissing = check.tableMissing;
      result.missingPrimaryKey = check.missingPrimaryKey;
      result.jsonDataColumn = check.jsonDataColumn;
      return callback(null, result);
    });
  });
}

// {tableMissing, missingPrimaryKey, jsonDataColumn}: whether the table
// doesn't exist, {name: sql} if the existing table has no primary key, and
// {"<table>.data": sql} if its data column is json instead of jsonb (else
// {} each). A missing table gets its key and column type from createString.
function checkTable(pgObject, callback) {
  const sql = "select exists (select 1 from pg_class where relname = $1 and relkind = 'r') as table_exists, " +
    "exists (select 1 from pg_constraint c join pg_class t on t.oid = c.conrelid where t.relname = $1 and c.contype = 'p') as has_key, " +
    "(select data_type from information_schema.columns where table_schema = current_schema() and table_name = $1 and column_name = 'data') as data_type";
  db.query(sql, [pgObject.table], function(err, res) {
    if (err) return callback(err);
    const { table_exists: tableExists, has_key: hasKey, data_type: dataType } = res.rows[0];
    const primaryKey = primaryKeyOf(pgObject);
    const missingPrimaryKey = (tableExists && !hasKey && primaryKey) ? { [primaryKey.name]: primaryKey.sql } : {};
    const jsonDataColumn = (dataType === "json")
      ? { [pgObject.table + ".data"]: `ALTER TABLE "${pgObject.table}" ALTER COLUMN data TYPE jsonb USING data::jsonb` }
      : {};
    return callback(null, { tableMissing: !tableExists, missingPrimaryKey, jsonDataColumn });
  });
}

function select(sql, data, callback) {
  debug("select");
  if (typeof data === "function") {
    callback = data;
    data = undefined;
  }
  const result = [];
  db.query(sql, data, function (err, pgResult) {
    if (err) return callback(err);
    for (let i = 0; i < pgResult.rows.length; i++) {
      const item = {};
      for (const k in pgResult.rows[i]) {
        item[k] = pgResult.rows[i][k];
      }
      result.push(item);
    }
    callback(null, result);
  });
}


const pgMap = {
  save: save,
  remove: remove,
  find: find,
  count: count,
  whereFor: whereFor,
  orderFor: orderFor,
  fullTextSearch: fullTextSearch,
  fullTextCount: fullTextCount,
  findById: findById,
  findOne: findOne,
  createTables: createTables,
  analyseIndexes: analyseIndexes,
  primaryKeyOf: primaryKeyOf,
  select: select
};

export default pgMap;
