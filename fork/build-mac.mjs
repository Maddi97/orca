// Same as `pnpm build:mac`'s packaging step, but with fork/electron-builder.fork.cjs.
import { execFileSync } from 'node:child_process'
import { getLocalBuildIdentity } from '../config/scripts/desktop-distribution/macos/build-mac-local.mjs'

const identity = getLocalBuildIdentity()
console.log(`[fork build:mac] local update version ${identity.version}`)
execFileSync(
  'pnpm',
  ['exec', 'electron-builder', '--config', 'fork/electron-builder.fork.cjs', '--mac'],
  {
    env: {
      ...process.env,
      ORCA_BUILD_COMMIT: identity.commit,
      ORCA_LOCAL_BUILD_VERSION: identity.version
    },
    stdio: 'inherit'
  }
)
