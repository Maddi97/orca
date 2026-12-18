// Fork build config: Orca's own, except macOS signatures skip Apple's timestamp server.
// The local self-signed certificate gains nothing from a timestamp, and an unreachable
// timestamp server would otherwise fail the unattended daily build.
const base = require('../config/electron-builder.config.cjs')

module.exports = { ...base, mac: { ...base.mac, timestamp: 'none' } }
