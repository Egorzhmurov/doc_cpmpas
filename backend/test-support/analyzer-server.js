import http from "node:http";
import { app } from "../src/index.js";
import { parseUrl } from "../src/parser.js";

app.locals.parseDocument = (url) => parseUrl(url, {
  lookup: async () => [{ address: "93.184.216.34", family: 4 }],
  requestHttp: (target, options, callback) => http.request(
    `http://127.0.0.1:${process.env.DOC_FIXTURE_PORT}${target.pathname}`,
    { ...options, lookup: undefined },
    callback,
  ),
});
