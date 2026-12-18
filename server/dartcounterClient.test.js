// Login request headers. Run: `node server/dartcounterClient.test.js`
import { dartcounterLogin } from "./dartcounterClient.js";

let failures = 0;
function check(name, cond) {
  if (cond) console.log(`  ok  - ${name}`);
  else {
    failures += 1;
    console.error(`  FAIL - ${name}`);
  }
}

let seen = null;
const fetchImpl = async (url, opts = {}) => {
  seen = { url: String(url), headers: opts.headers, body: opts.body };
  return {
    status: 401,
    ok: false,
    json: async () => ({ message: "The provided credentials are incorrect" }),
  };
};

let errCode = "";
try {
  await dartcounterLogin("person@example.com", "secret", { fetchImpl });
} catch (err) {
  errCode = err.code;
}

check("login posts to the DartCounter login endpoint", seen?.url === "https://api.dartcounter.net/login");
check("origin has no trailing slash", seen?.headers?.origin === "https://app.dartcounter.net");
check("referer points at the DartCounter app", seen?.headers?.referer === "https://app.dartcounter.net/");
check("bad credentials are an auth failure", errCode === "DC_UNAUTHORIZED");
check("password is not written into a loggable header", !JSON.stringify(seen?.headers || {}).includes("secret"));

if (failures) {
  console.error(`${failures} dartcounter client test(s) failed`);
  process.exit(1);
}
console.log("dartcounter client tests passed");
