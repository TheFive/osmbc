

import config from "../config.js";
import should from "should";
import async from "async";
import { promisify } from "util";

import pgMap from "../model/pgMap.js";
import db from "../model/db.js";
import blogModule from "../model/blog.js";
import articleModule from "../model/article.js";
import logModule from "../model/logModule.js";
import userModule from "../model/user.js";
import configModule from "../model/config.js";
import session from "../model/session.js";
import linkModule from "../model/link.js";


function TestTable(proto) {
  for (const k in proto) {
    this[k] = proto[k];
  }
}
TestTable.prototype.getTable = function getTable() { return "TestTable"; };
function create(proto) {
  const result = new TestTable(proto);

  return result;
}
const testModule = { table: "TestTable", create: create };


const testTableObject = {};
testTableObject.createString = "CREATE TABLE testtable (  id bigserial NOT NULL , data jsonb,  \
                  CONSTRAINT testtable_pkey PRIMARY KEY (id) ) WITH (  OIDS=FALSE);";
testTableObject.indexDefinition = {};
testTableObject.viewDefinition = {};
testTableObject.table = "testtable";


describe("model/pgMap", function() {
  before(function(bddone) {
    config.initialise(bddone);
  });
  describe("createTable", function() {
    it("should return an error, if problems with Create String", function(bddone) {
      const pgObject = {};

      pgObject.createString = "CREATE TABLE test (  id bigserial NOT NULL  data json,  \
                  CONSTRAINT test_pkey PRIMARY KEY (id) ) WITH (  OIDS=FALSE);";
      pgObject.indexDefinition = {};
      pgObject.viewDefinition = {};
      pgObject.table = "test";

      pgMap.createTables(pgObject, { createTables: true, dropTables: true }, function(err, result) {
        should.not.exist(result);
        should.exist(err);
        should(err.code).eql("42601"); // pg Syntax Error Code
        bddone();
      });
    });
  });
  describe("analyseIndexes and updateIndex", function() {
    const indexTable = {
      createString: "CREATE TABLE indextest (id bigserial NOT NULL, data jsonb, CONSTRAINT indextest_pkey PRIMARY KEY (id))",
      indexDefinition: {
        indextest_a_idx: "CREATE INDEX indextest_a_idx ON indextest USING btree (((data ->> 'a'::text)))",
        indextest_b_idx: "CREATE INDEX indextest_b_idx ON indextest USING btree (((data ->> 'b'::text)))"
      },
      viewDefinition: {},
      table: "indextest"
    };
    const analyse = () => new Promise((resolve, reject) => pgMap.analyseIndexes(indexTable, (err, r) => err ? reject(err) : resolve(r)));
    const run = (options, analysed) => new Promise((resolve, reject) => pgMap.createTables(indexTable, options, analysed, (err) => err ? reject(err) : resolve()));
    const query = (sql) => new Promise((resolve, reject) => db.query(sql, (err, r) => err ? reject(err) : resolve(r)));
    beforeEach(async function() {
      await run({ dropTable: "indextest", createTable: "indextest", createIndex: true }, { foundNOK: {}, expected: {} });
    });
    after(async function() {
      await run({ dropTable: "indextest" }, { foundNOK: {}, expected: {} });
    });
    it("should find all indexes OK right after creation (schema prefix public. ignored)", async function() {
      const result = await analyse();
      should(Object.keys(result.foundOK).sort()).eql(["indextest_a_idx", "indextest_b_idx"]);
      should(result.foundNOK).eql({});
      should(result.expected).eql({});
      should(result.foundUnnecessary).eql({});
    });
    it("should add a missing index and keep unknown ones", async function() {
      await query("drop index indextest_b_idx");
      await query("create index indextest_own_idx on indextest ((data->>'c'))");
      await query("drop index indextest_a_idx");
      await query("create index indextest_a_idx on indextest ((data->>'x'))");
      let result = await analyse();
      should(Object.keys(result.expected)).eql(["indextest_b_idx"]);
      should(Object.keys(result.foundNOK)).eql(["indextest_a_idx"]);
      should(Object.keys(result.foundUnnecessary)).eql(["indextest_own_idx"]);

      await run({ updateIndex: true }, result);
      result = await analyse();
      should(Object.keys(result.foundOK).sort()).eql(["indextest_a_idx", "indextest_b_idx"]);
      should(Object.keys(result.foundUnnecessary)).eql(["indextest_own_idx"]);
    });
    it("should report no missing primary key right after creation", async function() {
      const result = await analyse();
      should(result.missingPrimaryKey).eql({});
    });
    it("should add a missing primary key with updateIndex (production usert had none)", async function() {
      await query("insert into indextest (data) values ('{}'), ('{}')");
      await query("alter table indextest drop constraint indextest_pkey");
      let result = await analyse();
      should(Object.keys(result.missingPrimaryKey)).eql(["indextest_pkey"]);
      // the primary key index is no regular index, so nothing else changes
      should(result.expected).eql({});
      should(result.foundUnnecessary).eql({});

      await run({ updateIndex: true }, result);
      result = await analyse();
      should(result.missingPrimaryKey).eql({});
      const keys = await query("select c.conname from pg_constraint c join pg_class t on t.oid = c.conrelid where t.relname = 'indextest' and c.contype = 'p'");
      should(keys.rows.map(r => r.conname)).eql(["indextest_pkey"]);
    });
    it("[tech] should report no json data column for a table created as jsonb", async function() {
      should((await analyse()).jsonDataColumn).eql({});
    });
    it("[tech] should convert a json data column to jsonb with updateIndex, data and indexes kept", async function() {
      await query("alter table indextest alter column data type json using data::json");
      await query("insert into indextest (data) values ('{\"a\": \"x\", \"b\": 1}')");
      let result = await analyse();
      should(Object.keys(result.jsonDataColumn)).eql(["indextest.data"]);

      await run({ verbose: true }, result);
      should(Object.keys((await analyse()).jsonDataColumn)).eql(["indextest.data"]);

      await run({ updateIndex: true }, result);
      result = await analyse();
      should(result.jsonDataColumn).eql({});
      should(Object.keys(result.foundOK).sort()).eql(["indextest_a_idx", "indextest_b_idx"]);
      const type = await query("select data_type from information_schema.columns where table_name = 'indextest' and column_name = 'data'");
      should(type.rows[0].data_type).eql("jsonb");
      const rows = await query("select data->>'a' as a from indextest");
      should(rows.rows).eql([{ a: "x" }]);
    });
    it("[tech] should create every model table with a jsonb data column (production has jsonb)", function() {
      const tables = [blogModule, articleModule, logModule, userModule, configModule, linkModule].map(m => m.pg);
      for (const pg of tables) should(pg.createString).match(/\bdata jsonb\b/, pg.table);
    });
    it("should leave a missing primary key alone without updateIndex", async function() {
      await query("alter table indextest drop constraint indextest_pkey");
      const result = await analyse();
      await run({ verbose: true }, result);
      should(Object.keys((await analyse()).missingPrimaryKey)).eql(["indextest_pkey"]);
    });
    it("should create a missing table with its key and indexes with updateIndex (dump older than the table)", async function() {
      await run({ dropTable: "indextest" }, { foundNOK: {}, expected: {} });
      let result = await analyse();
      should(result.tableMissing).be.true();
      // the key comes with the create statement, not as separate step
      should(result.missingPrimaryKey).eql({});
      should(Object.keys(result.expected).sort()).eql(["indextest_a_idx", "indextest_b_idx"]);

      await run({ updateIndex: true }, result);
      result = await analyse();
      should(result.tableMissing).be.false();
      should(result.missingPrimaryKey).eql({});
      should(result.expected).eql({});
      should(Object.keys(result.foundOK).sort()).eql(["indextest_a_idx", "indextest_b_idx"]);
    });
  });
  describe("primaryKeyOf", function() {
    it("should read the primary key of every model table from its createString", function() {
      const tables = [blogModule, articleModule, logModule, userModule, configModule, session, linkModule].map(m => m.pg);
      const keys = Object.fromEntries(tables.map(pg => [pg.table, pgMap.primaryKeyOf(pg)?.name]));
      should(keys).eql({
        blog: "blog_pkey",
        article: "article_pkey",
        changes: "changes_pkey",
        usert: "user_pkey",
        config: "config_pkey",
        session: "session_pkey",
        link: "link_pkey"
      });
    });
    it("should build the statement that adds the key", function() {
      should(pgMap.primaryKeyOf(session.pg).sql).eql("ALTER TABLE \"session\" ADD CONSTRAINT \"session_pkey\" PRIMARY KEY (\"sid\")");
      should(pgMap.primaryKeyOf(userModule.pg).sql).eql("ALTER TABLE \"usert\" ADD CONSTRAINT \"user_pkey\" PRIMARY KEY (\"id\")");
    });
    it("should return null for a table without primary key", function() {
      should(pgMap.primaryKeyOf({ table: "x", createString: "CREATE TABLE x (data json)" })).be.null();
    });
  });
  describe("find functions", function() {
    describe("find", function() {
      beforeEach(function(bddone) {
        async.series([
          function(cb) { pgMap.createTables(testTableObject, { createTables: true, dropTables: true }, cb); },
          function(cb) {
            const to = new TestTable({ id: 0, name: "" });
            to.save = pgMap.save;
            to.save(cb);
          },
          function(cb) {
            const to = new TestTable({ id: 0, nameEN: "" });
            to.save = pgMap.save;
            to.save(cb);
          },
          function(cb) {
            const to = new TestTable({ id: 0, name: "Hallo", value: "3" });
            to.save = pgMap.save;
            to.save(cb);
          },
          function(cb) {
            const to = new TestTable({ id: 0, name: "Hallo", value: "4" });
            to.save = pgMap.save;
            to.save(cb);
          }
        ],
        bddone
        );
      });
      it("should create a valid SQL for empty string queries", function(bddone) {
        pgMap.find(testModule, { name: "" }, function(err, result) {
          should.not.exist(err);
          should(result.length).equal(2);
          should(result).eql([new TestTable({ id: "1", name: "", version: 1 }), new TestTable({ id: "2", nameEN: "", version: 1 })]);
          bddone();
        });
      });
      it("should find on element with !=", function(bddone) {
        pgMap.find(testModule, { name: "Hallo", value: "!=3" }, function(err, result) {
          should.not.exist(err);
          should(result.length).equal(1);
          should(result[0].value).equal("4");
          bddone();
        });
      });
      it("should find on element with <", function(bddone) {
        pgMap.find(testModule, { name: "Hallo", value: "<4" }, function(err, result) {
          should.not.exist(err);
          should(result.length).equal(1);
          should(result[0].value).equal("3");
          bddone();
        });
      });
      it("should find on element with >", function(bddone) {
        pgMap.find(testModule, { name: "Hallo", value: ">3" }, function(err, result) {
          should.not.exist(err);
          should(result.length).equal(1);
          should(result[0].value).equal("4");
          bddone();
        });
      });
      it("should find on element with <=", function(bddone) {
        pgMap.find(testModule, { name: "Hallo", value: "<=4" }, function(err, result) {
          should.not.exist(err);
          should(result.length).equal(2);
          should(result).eql([
            new TestTable({ id: "3", name: "Hallo", value: "3", version: 1 }),
            new TestTable({ id: "4", name: "Hallo", value: "4", version: 1 })]);
          bddone();
        });
      });
      it("should find on element with >=", function(bddone) {
        pgMap.find(testModule, { name: "Hallo", value: ">=3" }, function(err, result) {
          should.not.exist(err);
          should(result.length).equal(2);
          should(result).eql([
            new TestTable({ id: "3", name: "Hallo", value: "3", version: 1 }),
            new TestTable({ id: "4", name: "Hallo", value: "4", version: 1 })]);
          bddone();
        });
      });
      it("should find on element with IN", function(bddone) {
        pgMap.find(testModule, { name: "Hallo", value: "IN(3,4)" }, function(err, result) {
          should.not.exist(err);
          should(result.length).equal(2);
          should(result[0].value).equal("3");
          should(result[1].value).equal("4");
          bddone();
        });
      });
      it("[tech] should take a value that only begins with IN as it is", function(bddone) {
        async.eachSeries(["INfoo", "IN", "IN(foo"], function(value, cb) {
          pgMap.find(testModule, { name: value }, function(err, result) {
            should.not.exist(err);
            should(result).eql([]);
            cb();
          });
        }, bddone);
      });
      it('should find on element with != ""', function(bddone) {
        pgMap.find(testModule, { name: "!=" }, function(err, result) {
          should.not.exist(err);
          should(result.length).equal(2);
          should(result[0].name).equal("Hallo");
          should(result[1].name).equal("Hallo");
          bddone();
        });
      });
      it("should find all elements", function(bddone) {
        pgMap.find(testModule, function(err, result) {
          should.not.exist(err);
          should(result.length).equal(4);
          bddone();
        });
      });
      it("should work with params", function(bddone) {
        pgMap.find(testModule, { sql: "where data->>'name'=$1 and data->>'value' = $2", params: ["Hallo", 4] }, function(err, result) {
          should.not.exist(err);
          should(result.length).equal(1);
          bddone();
        });
      });
      it("should use like", function(bddone) {
        pgMap.find(testModule, { name: "Ha%" }, function(err, result) {
          should.not.exist(err);
          should(result.length).equal(2);
          should(result[0].name).equal("Hallo");
          should(result[1].name).equal("Hallo");
          bddone();
        });
      });
    });
  });
  describe("rows of a page", function() {
    const find = promisify(pgMap.find);
    const count = promisify(pgMap.count);
    before(async function() {
      await promisify(pgMap.createTables)(testTableObject, { createTables: true, dropTables: true });
      for (const [name, group] of [["b", "x"], ["a", "x"], ["c", "x"], ["d", "y"]]) {
        await promisify(db.query)("insert into testtable (data) values ($1)", [{ name, group }]);
      }
    });
    after(async function() {
      await promisify(db.query)("delete from testtable");
    });
    it("[tech] should return the rows from offset on, limit at most", async function() {
      const rows = await find(testModule, { group: "x" }, { column: "name", limit: 2, offset: 1 });
      should(rows.map((r) => r.name)).eql(["b", "c"]);
    });
    it("[tech] should count what find returns, for conditions and for a where text", async function() {
      should(await count(testModule, {})).eql(4);
      should(await count(testModule, { group: "x" })).eql(3);
      should(await count(testModule, { sql: "where data->>'name' = any($1)", params: [["a", "d"]] })).eql(2);
    });
    it("[tech] should refuse a limit or offset that is no whole number", function() {
      for (const bad of ["1; drop table testtable", 1.5, -1, NaN]) {
        should(() => pgMap.find(testModule, {}, { column: "name", limit: bad }, () => {})).throw(/LIMIT must be a whole number/);
        should(() => pgMap.find(testModule, {}, { column: "name", offset: bad }, () => {})).throw(/OFFSET must be a whole number/);
      }
    });
  });
  describe("remove", function() {
    it("should return an error, if id is 0", function(bddone) {
      const testObject = new TestTable({ id: 0 });
      testObject.remove = pgMap.remove;
      testObject.remove(function(err, result) {
        should.not.exist(result);
        should.exist(err);
        should(err.message).eql("ID is zero, transient object not deleted.");
        bddone();
      });
    });
  });
  describe("save", function() {
    describe("at the same time", function() {
      const save = (object, options) => new Promise((resolve, reject) => {
        pgMap.save.call(object, options, (err) => err ? reject(err) : resolve());
      });
      const load = (id) => new Promise((resolve, reject) => {
        pgMap.findById(id, testModule, (err, result) => err ? reject(err) : resolve(result));
      });
      let id;
      beforeEach(async function() {
        await new Promise((resolve, reject) => {
          pgMap.createTables(testTableObject, { createTables: true, dropTables: true }, (err) => err ? reject(err) : resolve());
        });
        const object = new TestTable({ id: 0, name: "old" });
        await save(object);
        id = object.id;
      });
      it("should let only one of several saves of the same version through", async function() {
        const copies = await Promise.all([1, 2, 3, 4, 5].map(() => load(id)));
        const results = await Promise.allSettled(copies.map((copy, i) => {
          copy.name = "copy " + i;
          return save(copy);
        }));
        const saved = results.findIndex((r) => r.status === "fulfilled");
        should(results.filter((r) => r.status === "fulfilled").length).eql(1);
        should(results.find((r) => r.status === "rejected").reason.message).eql("Version Number Differs");
        should(await load(id)).have.properties({ name: "copy " + saved, version: 2 });
      });
      it("should leave the row alone with onlyIfVersionEqual and an old version", async function() {
        const old = await load(id);
        await save(Object.assign(await load(id), { name: "new" }));
        old.name = "outdated";
        await save(old, { noVersionIncrease: true, onlyIfVersionEqual: true });
        should((await load(id)).name).eql("new");
        should(old.version).eql(1);
      });
    });
    it("should return an error, if problems with the database (id!=0)", function(bddone) {
      const testObject = new TestTable({ id: 1 });
      const connectString = config.pgstring;
      config.pgstring = "This wont work";
      testObject.save = pgMap.save;
      testObject.save(function(err, result) {
        should.not.exist(result);
        should.exist(err);
        config.pgstring = connectString;
        bddone();
      });
    });
  });
});
