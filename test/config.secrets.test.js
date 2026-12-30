import { spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import should from "should";
import { dump as yamlDump } from "js-yaml";

import config from "../config.js";
import {
  configSchema, parseConfig, plainSecretsWarning, readSecret, resolveSecrets, resolveSecretsDirectory, SecretReference
} from "../util/configSecrets.js";
import { splitConfig } from "../util/configSplit.js";

const appDir = config.getDirName();

function runNode(args, env) {
  const childEnv = Object.assign({}, process.env, { NODE_ENV: "test", TEST_LOG: "TRUE" }, env);
  return spawnSync(process.execPath, args, { cwd: appDir, env: childEnv, encoding: "utf8" });
}

describe("config secrets", function() {
  this.timeout(20000);
  let tmpDir;
  let secretsDir;

  beforeEach(function() {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "osmbc-configsecrets-"));
    secretsDir = path.join(tmpDir, "secrets");
    fs.mkdirSync(secretsDir, { mode: 0o700 });
  });
  afterEach(function() {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function writeSecret(name, content) {
    fs.writeFileSync(path.join(secretsDir, name), content);
  }

  function testConfig() {
    return parseConfig("config.test.yaml", fs.readFileSync(path.join(appDir, "config.test.yaml"), "utf8"));
  }

  function writeConfig(settings, fileName = "config.test.yaml") {
    fs.writeFileSync(path.join(tmpDir, fileName), yamlDump(settings, { schema: configSchema }));
  }

  // loads config.js in a child process (it reads its files once per process)
  function runConfig(expression, env) {
    const script = `import("./config.js").then(m => { const config = m.default; console.log("RESULT" + JSON.stringify(${expression})); });`;
    const result = runNode(["--input-type=module", "-e", script], { OSMBC_CONFIG_DIR: tmpDir, ...env });
    const line = result.stdout.split("\n").find((l) => l.startsWith("RESULT"));
    return { status: result.status, value: line ? JSON.parse(line.substring(6)) : undefined, output: result.stdout + result.stderr };
  }

  describe("parseConfig", function() {
    for (const [title, fileName, text] of [
      ["a YAML error", "c.yaml", "a: verySecret\nb: [\n"],
      ["a key that is there twice", "c.yaml", "password: x\npassword: verySecret\n"],
      ["a JSON error", "c.json", "{ \"password\": verySecret }"]
    ]) {
      it("[Q-SEC-07.5] should not show the content of the file after " + title, function() {
        let message;
        try { parseConfig(fileName, text); } catch (err) { message = err.message; }
        should(message).be.a.String();
        should(message).not.containEql("verySecret");
      });
    }
  });

  describe("readSecret", function() {
    it("[Q-SEC-07.1] should drop only the line ends at the end", function() {
      writeSecret("one", " a b \r\n\n");
      should(readSecret(secretsDir, "one")).eql(" a b ");
    });
    it("[Q-SEC-07.2] should refuse a name that leads out of the directory", function() {
      fs.writeFileSync(path.join(tmpDir, "outside"), "x");
      for (const name of ["../outside", "..", ".hidden", "a/b", ""]) {
        should(() => readSecret(secretsDir, name)).throw(/the name of a secret has only/);
      }
    });
    it("should find the directory from the home directory or the config directory", function() {
      should(resolveSecretsDirectory("~/x", "/etc/osmbc")).eql(path.join(os.homedir(), "x"));
      should(resolveSecretsDirectory("x", "/etc/osmbc")).eql("/etc/osmbc/x");
      should(resolveSecretsDirectory("/run/secrets", "/etc/osmbc")).eql("/run/secrets");
    });
  });

  describe("start", function() {
    function configWithReferences() {
      const settings = testConfig();
      settings.secrets_directory = secretsDir;
      settings.postgres.password = new SecretReference("postgres_password");
      settings.apiKeys = { hugo: { key: new SecretReference("api_key_hugo"), allow: ["export"] } };
      return settings;
    }

    it("[Q-SEC-07.1] should take the value of !secret from the file", function() {
      writeConfig(configWithReferences());
      writeSecret("postgres_password", "verySecret\n");
      writeSecret("api_key_hugo", "alsoSecret\n");
      const r = runConfig("[config.getValue('postgres').password, config.getValue('apiKeys')]");
      should(r.status).equal(0, r.output);
      should(r.value).eql(["verySecret", { hugo: { key: "alsoSecret", allow: ["export"] } }]);
    });

    it("[Q-SEC-07.2] should not start without a file or with an empty one and name all of them", function() {
      writeConfig(configWithReferences());
      writeSecret("api_key_hugo", "\n");
      const r = runConfig("1");
      should(r.status).equal(1);
      should(r.output).containEql("postgres.password: secret postgres_password: no such file in " + secretsDir);
      should(r.output).containEql("apiKeys entry 1.key: secret api_key_hugo: the file in " + secretsDir + " is empty");
    });

    it("[Q-SEC-07.2] should not start without secrets_directory", function() {
      const settings = configWithReferences();
      delete settings.secrets_directory;
      writeConfig(settings);
      const r = runConfig("1");
      should(r.status).equal(1);
      should(r.output).containEql("secrets_directory is not set");
    });

    it("[Q-SEC-07.3] should not start with !secret in quotes", function() {
      const settings = testConfig();
      settings.SessionSecret = "!secret session_secret";
      writeConfig(settings);
      const r = runConfig("1");
      should(r.status).equal(1);
      should(r.output).containEql("SessionSecret: !secret stands in quotes");
    });

    it("[Q-SEC-07.3] should not start with a secret in the editorial config", function() {
      const { technical, editorial } = splitConfig(testConfig());
      technical.editorial_config = "editorial.yaml";
      editorial.CalendarDateFormat = new SecretReference("any");
      writeConfig(technical);
      writeConfig(editorial, "editorial.yaml");
      const r = runConfig("1");
      should(r.status).equal(1);
      should(r.output).containEql("found in the editorial one: CalendarDateFormat");
    });

    it("[Q-SEC-07.5] should not name an API key that is in both files", function() {
      const { technical, editorial } = splitConfig(testConfig());
      technical.editorial_config = "editorial.yaml";
      technical.apiKeys = { verySecret: "one" };
      editorial.apiKeys = { verySecret: "two" };
      writeConfig(technical);
      writeConfig(editorial, "editorial.yaml");
      const r = runConfig("1");
      should(r.status).equal(1);
      should(r.output).containEql("remove them from one: apiKeys\n");
      should(r.output).not.containEql("verySecret");
    });

    it("[Q-SEC-07.4] should prefer a plain value to a file and warn about it without the value", function() {
      const settings = testConfig();
      settings.secrets_directory = secretsDir;
      settings.postgres.password = "verySecret";
      writeConfig(settings);
      writeSecret("postgres_password", "fromFile");
      const r = runConfig("config.getValue('postgres').password === 'verySecret'");
      should(r.value).be.True(r.output);
      should(r.output).match(/warn: Secrets in clear text in the config file: postgres\.password, .*apiKeys \(\d\)/);
      should(r.output).not.containEql("verySecret");
    });

    it("[Q-SEC-07.5] should not write values to the debug output", function() {
      writeConfig(configWithReferences());
      writeSecret("postgres_password", "verySecret\n");
      writeSecret("api_key_hugo", "alsoSecret\n");
      const r = runConfig("[typeof config.getValue('postgres'), typeof config.getValue('apiKeys')]", { DEBUG: "*" });
      should(r.output).containEql("getValue postgres: object");
      should(r.output).not.match(/verySecret|alsoSecret/);
    });
  });

  describe("plainSecretsWarning", function() {
    it("[Q-SEC-07.4] should be silent for references, empty values and a mail server without login", function() {
      const reference = new SecretReference("x");
      should(plainSecretsWarning({
        postgres: { password: reference }, SessionSecret: "", SMTP: "smtp://localhost:25", slacktool: { a: reference },
        apiKeys: { a: { key: reference, allow: ["export"] } }
      })).be.null();
    });
    it("[Q-SEC-07.4] should name every known secret", function() {
      const warning = plainSecretsWarning({
        postgres: { password: "x" }, SessionSecret: "x", SMTP: "smtps://user:x@mail.example.com", slacktool: { team: "x" },
        auth: { openstreetmap_oauth20: { clientSecret: "x" } }, DeeplProConfig: { authKey: "x" },
        FirstDraftConfig: { apiKey: "x" }, HelpBotConfig: { apiKey: "x" }, apiKeys: { key1: "a", b: { key: "key2", allow: [] } }
      });
      should(warning).startWith("Secrets in clear text in the config file: postgres.password, SessionSecret, " +
        "auth.openstreetmap_oauth20.clientSecret, SMTP, DeeplProConfig.authKey, FirstDraftConfig.apiKey, HelpBotConfig.apiKey, " +
        "slacktool.team, apiKeys (2). ");
      should(plainSecretsWarning({ SMTP: { auth: { user: "a", pass: "x" } } })).containEql("SMTP.auth.pass");
    });
  });

  it("should keep the references when tools/split-config.mjs splits a config", function() {
    const settings = testConfig();
    settings.FirstDraftConfig = { apiKey: new SecretReference("draft"), visibleFor: ["full"] };
    writeConfig(settings, "full.yaml");
    const r = runNode(["tools/split-config.mjs", path.join(tmpDir, "full.yaml"), path.join(tmpDir, "t.yaml"), path.join(tmpDir, "e.yaml")]);
    should(r.status).equal(0, r.stderr);
    should(fs.readFileSync(path.join(tmpDir, "t.yaml"), "utf8")).containEql("apiKey: !secret draft");
  });

  it("should use the password of the secret file in tools/whoisonline.sh", function() {
    const bin = path.join(tmpDir, "bin");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "psql"), "#!/bin/sh\necho \"password=$PGPASSWORD\"\n", { mode: 0o755 });
    writeSecret("db_password", "from file\n");
    const file = path.join(tmpDir, "c.yaml");
    for (const directory of [secretsDir, "secrets", "~/secrets"]) {
      fs.writeFileSync(file, `secrets_directory: "${directory}"\npostgres:\n  server: x\n  password: !secret db_password # moved\n  database: d\n`);
      const r = spawnSync("bash", ["tools/whoisonline.sh", file], {
        cwd: appDir, encoding: "utf8", env: { ...process.env, HOME: tmpDir, PATH: bin + ":" + process.env.PATH }
      });
      should(r.status).equal(0, r.stderr);
      should(r.stdout).containEql("password=from file\n");
    }
  });

  describe("tools/move-secrets.mjs", function() {
    const source = `# My config
AppName: TESTBC   # stays
postgres:
  username: osmbc
  password: "it's secret1"  # a comment
SMTP: 'smtps://me:secret2@mail.example.com'
slacktool:
  the team: https://chat.example.com/hooks/secret3
  # old: https://chat.example.com/hooks/secret9
apiKeys:
  secret4: monitor all, really # old form
  "secret5": { name: hugo, allow: [export] }
  secret6:
    # for Alice
    name: dataAdmin-Alice
    allow:
      - sync
  other: { key: secret7, allow: [monitor] }
languages:
  - lid: DE
`;
    let file;
    beforeEach(function() {
      file = path.join(tmpDir, "config.yaml");
      fs.writeFileSync(file, source, { mode: 0o640 });
    });

    function move(...args) {
      const r = runNode(["tools/move-secrets.mjs", ...args]);
      return { status: r.status, output: r.stdout + r.stderr };
    }

    it("[Q-SEC-07.7] should move all secrets, keep the rest of the file and show no secret", function() {
      const target = path.join(tmpDir, "new", "secrets");
      const r = move(file, target);
      should(r.status).equal(0, r.output);
      should(r.output).not.match(/secret\d/);
      should(r.output).containEql("a secret may still stand there (e.g. in a comment): 10");
      should(fs.readFileSync(file, "utf8")).eql(`# My config
secrets_directory: "${target}"
AppName: TESTBC   # stays
postgres:
  username: osmbc
  password: !secret postgres_password  # a comment
SMTP: !secret smtp
slacktool:
  the team: !secret slacktool_the_team
  # old: https://chat.example.com/hooks/secret9
apiKeys:
  monitor_all_really: { key: !secret api_key_monitor_all_really, name: "monitor all, really", allow: [monitor, export, sync] } # old form
  hugo: { key: !secret api_key_hugo, name: hugo, allow: [export] }
  dataadmin_alice:
    # for Alice
    key: !secret api_key_dataadmin_alice
    name: dataAdmin-Alice
    allow:
      - sync
  other: { key: !secret api_key_key, allow: [monitor] }
languages:
  - lid: DE
`);
      should(fs.statSync(file).mode & 0o777).equal(0o640);
      should(fs.statSync(target).mode & 0o777).equal(0o700);
      should(fs.statSync(path.join(target, "smtp")).mode & 0o777).equal(0o600);

      const { settings, problems } = resolveSecrets(parseConfig(file, fs.readFileSync(file, "utf8")), (name) => readSecret(target, name));
      should(problems).eql([]);
      should(settings.postgres.password).eql("it's secret1");
      should(settings.SMTP).eql("smtps://me:secret2@mail.example.com");
      should(settings.slacktool).eql({ "the team": "https://chat.example.com/hooks/secret3" });
      should(Object.values(settings.apiKeys).map((entry) => entry.key)).eql(["secret4", "secret5", "secret6", "secret7"]);

      const again = move(file);
      should(again.output).containEql("nothing to do");
    });

    it("should write nothing with --dry-run", function() {
      const target = path.join(tmpDir, "new");
      const r = move("--dry-run", file, target);
      should(r.status).equal(0, r.output);
      should(r.output).containEql("Would move");
      should(fs.readFileSync(file, "utf8")).eql(source);
      should(fs.existsSync(target)).be.False();
    });

    it("should write the home directory as ~", function() {
      const r = runNode(["tools/move-secrets.mjs", file, path.join(tmpDir, "home", "s")], { HOME: path.join(tmpDir, "home") });
      should(r.status).equal(0, r.stderr);
      should(fs.readFileSync(file, "utf8")).containEql("secrets_directory: \"~/s\"\n");
    });

    it("should move a secret added later next to the earlier ones", function() {
      should(move(file, secretsDir).status).equal(0);
      fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("apiKeys:\n", "apiKeys:\n  secret8: { name: hugo, allow: [export] }\n"));
      const r = move(file);
      should(r.status).equal(0, r.output);
      should(fs.readFileSync(file, "utf8")).containEql("  hugo_2: { key: !secret api_key_hugo_2, name: hugo, allow: [export] }\n");
      should(readSecret(secretsDir, "api_key_hugo_2")).eql("secret8");
      should(readSecret(secretsDir, "api_key_hugo")).eql("secret5");
    });

    for (const [title, prepare, message] of [
      ["a file has another content", () => writeSecret("smtp", "other"), "Files with another content exist"],
      ["others can open the directory", () => fs.chmodSync(secretsDir, 0o755), "is open to other users"],
      ["a secret is a number", () => fs.writeFileSync(file, "SessionSecret: 123456\n"), "SessionSecret is no plain text"],
      ["a secret is an alias", () => fs.writeFileSync(file, "x: &a secret1\nSessionSecret: *a\n"), "SessionSecret is no plain text"],
      ["the new config would not be the same", () => fs.writeFileSync(file, "SessionSecret: |\n  secret1\n  secret2\n"), "nothing written"],
      ["the file is not valid", () => fs.writeFileSync(file, "SessionSecret: secret1\nx: ["), "config.yaml: "]
    ]) {
      it("[Q-SEC-07.7] should change nothing if " + title, function() {
        prepare();
        const before = fs.readFileSync(file, "utf8");
        const files = fs.readdirSync(secretsDir);
        const r = move(file, secretsDir);
        should(r.status).equal(1);
        should(r.output).containEql(message);
        should(r.output).not.match(/secret\d|123456/);
        should(fs.readFileSync(file, "utf8")).eql(before);
        should(fs.readdirSync(secretsDir)).eql(files);
      });
    }
  });
});
