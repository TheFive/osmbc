// tools/test-group.mjs: splits the suite into the parallel CI jobs.
import fs from "fs";
import path from "path";
import should from "should";
import { load as yamlLoad } from "js-yaml";
import config from "../config.js";
import { filesOfGroup, listTestFiles, splitBySize } from "../tools/test-group.mjs";

const rootDir = config.getDirName();

describe("[tech] tools/test-group", function() {
  it("should run every test file in exactly one CI job", function() {
    const workflow = yamlLoad(fs.readFileSync(path.join(rootDir, ".github/workflows/test.yml"), "utf8"));
    const groups = workflow.jobs.test.strategy.matrix.group;
    const files = groups.flatMap((group) => filesOfGroup(...group.split(" ")));
    should(files.sort()).eql(listTestFiles());
  });
  it("should know every file under test/ that defines tests", function() {
    const known = listTestFiles();
    const missed = fs.readdirSync(path.join(rootDir, "test"), { recursive: true })
      .filter((file) => /\.[cm]?js$/.test(file))
      .map((file) => "test/" + file.split(path.sep).join("/"))
      .filter((file) => !known.includes(file))
      .filter((file) => /^\s*(describe|it)\(/m.test(fs.readFileSync(path.join(rootDir, file), "utf8")));
    should(missed).eql([]);
  });
  it("should balance the parts by size", function() {
    const files = [{ file: "a", size: 5 }, { file: "b", size: 4 }, { file: "c", size: 3 }, { file: "d", size: 2 }];
    should(splitBySize(files, 2)).eql([["a", "d"], ["b", "c"]]);
  });
  it("should refuse unknown groups and parts instead of returning no files", function() {
    should(() => filesOfGroup("model")).throw(/Unknown test group/);
    for (const part of ["0/3", "4/3", "1", "x/3"]) should(() => filesOfGroup("ui", part)).throw(/Unknown part/);
    should(() => filesOfGroup("ui", "900/900")).throw(/No test files/);
  });
});
