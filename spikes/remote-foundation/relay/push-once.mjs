import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

function parseArgs(argv) {
  const values = {};
  for (let index = 0; index < argv.length; index += 2) {
    values[argv[index].replace(/^--/, "")] = argv[index + 1];
  }
  return values;
}

const expand = (file) => (file.startsWith("~/") ? path.join(homedir(), file.slice(2)) : file);

const args = parseArgs(process.argv.slice(2));
const required = ["url", "key-file", "key-id", "team-id", "topic", "device-token-file"];
const missing = required.filter((name) => !args[name]);
if (missing.length > 0 || !process.env.PUSH_BEARER) {
  process.stderr.write(
    `usage: PUSH_BEARER=<secret> node push-once.mjs ${required.map((name) => `--${name} <value>`).join(" ")}\n`,
  );
  process.exit(2);
}

let destination;
try {
  destination = new URL(args.url);
} catch {
  destination = undefined;
}
if (destination?.protocol !== "https:") {
  process.stderr.write("push-once: --url must be an https:// URL\n");
  process.exit(2);
}
const pushUrl = new URL(
  "push",
  destination.href.endsWith("/") ? destination.href : `${destination.href}/`,
);

const response = await fetch(pushUrl, {
  method: "POST",
  redirect: "error",
  headers: {
    authorization: `Bearer ${process.env.PUSH_BEARER}`,
    "content-type": "application/json",
  },
  body: JSON.stringify({
    deviceToken: readFileSync(expand(args["device-token-file"]), "utf8").trim(),
    topic: args.topic,
    keyId: args["key-id"],
    teamId: args["team-id"],
    keyPem: readFileSync(expand(args["key-file"]), "utf8"),
  }),
});
const result = await response.json();
if (response.status !== 200) {
  console.log(`route status: ${response.status}`);
  console.log(JSON.stringify(result));
  process.exit(1);
}
console.log(`status: ${result.status}`);
console.log(`apns-id: ${result.apnsId}`);
console.log(`body: ${result.body}`);
process.exit(result.status === 200 ? 0 : 1);
