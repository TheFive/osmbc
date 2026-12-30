import fs from "node:fs";
import path from "node:path";
import should from "should";

describe("select fields", function() {
  it("[tech] should all show the arrow (form-select, or selectpicker for several values)", function() {
    const wrong = [];
    let found = 0;
    for (const name of fs.readdirSync("views", { recursive: true }).filter((f) => f.endsWith(".pug"))) {
      const lines = fs.readFileSync(path.join("views", name), "utf8").split("\n");
      lines.forEach((line, index) => {
        if (!/^\s*select[.#(]/.test(line)) return;
        found++;
        if (!/\.(form-select|selectpicker)\b/.test(line)) wrong.push(`${name}:${index + 1}`);
      });
    }
    should(found).be.above(0);
    should(wrong).eql([]);
  });
});
