import { basename, dirname, resolve } from 'node:path'

/** Main code can live in either out/main/index.js or out/main/chunks/*.js.
 * Resources stay rooted at out/main in both development and production builds.
 */
export function mainOutputDirectory(moduleDirectory: string): string {
  return basename(moduleDirectory) === 'chunks' ? dirname(moduleDirectory) : moduleDirectory
}

/** Development builds share the workspace's local model store, including managed worktrees. */
export function developmentCompanionVoiceRoot(moduleDirectory: string): string {
  const parent = resolve(mainOutputDirectory(moduleDirectory), '../../../..')
  const workspace = basename(parent) === '.worktrees' ? dirname(parent) : parent
  return resolve(workspace, '.local/companion-voice')
}
