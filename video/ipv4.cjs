// Remotion listens on IPv4, but on this PC "localhost" only resolves to ::1. Loaded with NODE_OPTIONS (see render.sh).
const dns = require('node:dns'), lookup = dns.lookup
dns.lookup = (host, ...a) => lookup(host === 'localhost' ? '127.0.0.1' : host, ...a)
