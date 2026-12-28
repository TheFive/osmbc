import fs from "node:fs";
import path from "node:path";
import should from "should";

// not icons, they change how an icon looks
const modifiers = ["lg", "2x", "3x", "4x", "5x", "fw", "ul", "li", "border", "spin", "pulse", "inverse"].map((m) => "fa-" + m);

function filesBelow(dir, extension) {
  return fs.readdirSync(dir, { recursive: true })
    .filter((name) => name.endsWith(extension) && !name.endsWith(".min" + extension))
    .map((name) => path.join(dir, name));
}

describe("icons", function() {
  it("[tech] should only use icons the delivered Font Awesome has", function() {
    const css = fs.readFileSync("node_modules/font-awesome/css/font-awesome.css", "utf8");
    const known = new Set([...css.matchAll(/\.(fa-[a-z0-9-]+):before/g)].map((m) => m[1]).concat(modifiers));
    const files = [...filesBelow("views", ".pug"), ...filesBelow("public/javascripts", ".js"), ...filesBelow("data", ".yaml")];
    const missing = [];
    for (const file of files) {
      for (const [name] of fs.readFileSync(file, "utf8").matchAll(/\bfa-[a-z0-9-]+|\bglyphicon-[a-z0-9-]+/g)) {
        if (!known.has(name)) missing.push(`${file}: ${name}`);
      }
    }
    should(missing).eql([]);
  });
});
