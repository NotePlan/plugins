// @flow
//--------------------------------------------------------------------------
// Dashboard React component to show a Project's item
// Called by ItemRow component
// Last updated 2026-12-30 for v2.8.1 by @jgclark with Claude
//--------------------------------------------------------------------------

import React, { type Node } from 'react'
import type { TSection, TSectionItem, MessageDataObject } from '../../types.js'
import { applyDashboardSettingsToDisplayedItemHtml, makeStringContentToLookLikeNPDisplayInReact } from '../dashboardLineToNPDisplayHTML.js'
import { useAppContext } from './AppContext.jsx'
import { getItemKey } from './keyboardShortcuts.js'
import SmallCircularProgressIndicator from './SmallCircularProgressIndicator.jsx'
import ItemNoteLink from './ItemNoteLink.jsx'
// import NoteTitleLink from './NoteTitleLink.jsx'
// import { getFolderFromFilename } from '@helpers/folders'
import { logDebug } from '@helpers/dev'
import { extractModifierKeys } from '@helpers/react/reactMouseKeyboard.js'
import { parseTeamspaceFilename, TEAMSPACE_FA_ICON } from '@helpers/teamspace'
type Props = {
  item: TSectionItem,
  thisSection: TSection,
}

function ProjectItem({ item, thisSection }: Props): Node {
  const { setReactSettings, dashboardSettings, pluginData } = useAppContext()

  const progressText = item.project?.lastProgressComment ?? ''

  // Sort out folder name, title and Teamspace indicator, as required
  const itemFilename = item.project?.filename ?? '<no filename>'
  const parsedTeamspace = parseTeamspaceFilename(itemFilename)
  const isFromTeamspace = parsedTeamspace.isTeamspace
  // const filenameWithoutTeamspacePrefix = parsedTeamspace.filename
  const trimmedFilePath = parsedTeamspace.filepath.trim()

  let folderNamePart = dashboardSettings?.showFolderName && trimmedFilePath !== '/' && trimmedFilePath !== '' ? `${trimmedFilePath} /` : ''

  // If dashboardSettings reveals that we only have 1 teamspace active, and it is not the private space, then suppress the Teamspace name in the note link
  const suppressTeamspaceName = dashboardSettings.includedTeamspaces.length === 1 /* && dashboardSettings.includedTeamspaces[0] !== 'private' */

  // Show Teamspace indicator and name, if this is a Teamspace note
  let _teamspaceName = null
  if (isFromTeamspace) {
    const teamspaceTitle = item.teamspaceTitle && item.teamspaceTitle !== 'Unknown Teamspace' ? item.teamspaceTitle : ''
    // TODO: Review why the use of this is now commented out
    _teamspaceName = (
      <span className="pad-left teamspaceName pad-right">
        <i className={`fa-fw ${TEAMSPACE_FA_ICON} pad-right`}></i>
        {teamspaceTitle}
      </span>
    )
    if (folderNamePart !== '' && !folderNamePart.endsWith('/')) {
      folderNamePart = `/ ${folderNamePart} `
    }
  }

  // Format and display project progress if present (same NP-style HTML as task rows: hashtags, links, etc.)
  const progressHtml =
    progressText !== ''
      ? applyDashboardSettingsToDisplayedItemHtml(
        makeStringContentToLookLikeNPDisplayInReact(progressText, {
          truncateLength: 0,
          taskPriority: 0,
          reminderDisplayById: pluginData?.reminderDisplayById,
        }),
        dashboardSettings,
      )
      : ''
  const progressContent = progressHtml ? (
    <div className="projectProgress">
      <i className="fa-regular fa-fw fa-circle-info"></i>
      <span className="projectProgressHtml" dangerouslySetInnerHTML={{ __html: progressHtml }} />
    </div>
  ) : null

  const handleClickToOpenDialog = (event: MouseEvent): void => {
    const { metaKey } = extractModifierKeys(event)
    logDebug('ProjectItem/handleClickToOpenDialog', `- metaKey=${String(metaKey)}`)
    const dataObjectToPassToControlDialog: MessageDataObject = {
      item: item,
      actionType: 'unknown', // placeholder - actual action handled in dialog
      ...(metaKey ? { modifierKey: metaKey } : {}),
    }
    const clickPosition = { clientY: event.clientY, clientX: event.clientX }
    setReactSettings((prev) => ({
      ...prev,
      lastChange: `_Dashboard-ProjectDialogOpen`,
      dialogData: { isOpen: true, isTask: false, details: dataObjectToPassToControlDialog, clickPosition }
    }))
  }

  //----- RENDER ------------------------------------------

  return (
    <div className="sectionItemRow projectItemRow" id={item.ID} data-item-key={getItemKey(item)}>
      {/* Progress circle stays at the left. The note icon, comment info icon, and next-action icon share one indented line. */}
      <div className="sectionItemContent sectionItem projectItemBody">
        <div className="projectItemTitleLine">
          <div className="projectIcon">
            <SmallCircularProgressIndicator item={item} />
          </div>

          {/* If it's a teamspace note prepend that icon + title */}
          {/* {isFromTeamspace && teamspaceName}
          {folderNamePart && <span className="folderName">{folderNamePart}</span>}
          {item.project && (
            <NoteTitleLink
              item={item}
              noteData={item.project}
              actionType="showNoteInEditorFromFilename"
              defaultIcon="fa-regular fa-file-lines"
              onClickLabel="Project Title clicked in Dialog"
            />
          )} */}

          <ItemNoteLink
            item={item}
            thisSection={thisSection}
            alwaysShowNoteTitle={true}
            suppressTeamspaceName={suppressTeamspaceName}
            normalSize={true}
          />

          <a className="dialogTriggerIcon">
            {/* <i className="pad-left fa-light fa-edit" onClick={handleClickToOpenDialog}></i> */}
            <i className="pad pad-right fa-light fa-edit" onClick={handleClickToOpenDialog}></i>
          </a>
        </div>

        {progressContent}
      </div>
    </div>
  )
}

export default ProjectItem
