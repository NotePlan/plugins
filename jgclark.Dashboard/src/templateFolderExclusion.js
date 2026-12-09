// @flow
//-----------------------------------------------------------------------------
// @Templates is never a source of Dashboard items (issue #802).
// Tag sections otherwise keep special @ folders unless the user excludes them.
// Today, Overdue, Priority, and Project sections already drop every folder
// whose path starts with @, which includes @Templates.
//-----------------------------------------------------------------------------

/**
 * Ensure `@Templates` is on a folder-exclude list, including its subfolders.
 * `getFoldersMatching` treats exclusions as partial matches, so this also
 * drops `@Templates/...`. A perspective that omits `@Templates` from Folders
 * to Exclude still does not show template notes.
 * @param {Array<string>} excludedFolders
 * @returns {Array<string>}
 */
export function withTemplatesFolderAlwaysExcluded(excludedFolders: Array<string>): Array<string> {
  const alreadyListed = excludedFolders.some((folder) => folder.trim().toLowerCase() === '@templates')
  if (alreadyListed) return excludedFolders
  return excludedFolders.concat('@Templates')
}
