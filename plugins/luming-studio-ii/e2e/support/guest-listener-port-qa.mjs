import { Server } from "node:net";
import { fileURLToPath } from "node:url";

const fixtureBackend = fileURLToPath(new URL("../../runtime/backend.mjs", import.meta.url));
const blockedGuestPort = 2049;

if (process.argv[1] === fixtureBackend && process.env.LUMING_STUDIO_II_ACTOR === "e2e-owner") {
  const listen = Server.prototype.listen;
  let loopbackRequests = 0;
  Server.prototype.listen = function listenWithGuestPort(port, host, ...args) {
    if (port === 0 && host === "127.0.0.1") {
      loopbackRequests += 1;
      if (loopbackRequests === 2) {
        return listen.call(this, blockedGuestPort, host, ...args);
      }
    }

    return listen.call(this, port, host, ...args);
  };
}
