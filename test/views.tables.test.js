import fs from "node:fs";
import path from "node:path";
import should from "should";

describe("tables", function() {
  it("[tech] should scroll inside a div.table-responsive, the class does nothing on the table itself", function() {
    const wrong = [];
    for (const name of fs.readdirSync("views", { recursive: true }).filter((f) => f.endsWith(".pug"))) {
      fs.readFileSync(path.join("views", name), "utf8").split("\n").forEach((line, index) => {
        if (/^\s*table[.#(].*table-responsive/.test(line)) wrong.push(`${name}:${index + 1}`);
      });
    }
    should(wrong).eql([]);
  });
});
