// @flow
//--------------------------------------------------------------------------
// Buttons on the UI, including adding tasks and checklists to today's note
// Last updated 2026-12-16 for v2.7.0.b10 by @Claude
//--------------------------------------------------------------------------

import React from 'react'
import type { TActionButton } from '../../types.js'
import { useAppContext } from './AppContext.jsx'
import { logDebug, JSP, clo } from '@helpers/dev'
import { extractModifierKeys } from '@helpers/react/reactMouseKeyboard.js'
import { showDialog } from '@helpers/react/userInput'
import { requestOpenAddDialog, type TOpenAddDialogOptions } from './Header/openAddDialog'

type ButtonProps = {
  button: TActionButton,
  onClick: (button: TActionButton) => void, // send this button info back up
  className: string,
  // param: string,
}

function CommandButton(inputObj: ButtonProps): React.Node {
  const { sendActionToPlugin, pluginData, updatePluginData } = useAppContext()
  const { button, onClick, className } = inputObj

  /**
   * Remove a section from the window straight away, so it does not depend on the plugin's reply.
   * @param {string} sectionCode
   */
  const removeSectionLocally = (sectionCode: string) => {
    const sections = Array.isArray(pluginData?.sections) ? pluginData.sections : []
    if (!sections.some((section) => section?.sectionCode === sectionCode)) return
    updatePluginData(
      { ...pluginData, sections: sections.filter((section) => section?.sectionCode !== sectionCode) },
      `Removed ${sectionCode} section on click`,
    )
  }

  // Note: For adding icons to button display, tried this approach but decided it's not flexible enough:
  // const possIconBefore = (button.iconBefore !== '') ? <i className={`${button.iconBefore} padRight`}></i> : ''
  // const possIconAfter = (button.iconAfter !== '') ? <i className={`padLeft ${button.iconAfter}`}></i> : ''
  // Instead will use dangerouslySetInnerHTML, so we can set anything.

  const sendButtonAction = (button: TActionButton, userInputObj: Object, modifierName?: string | null) => {
    sendActionToPlugin(button.actionPluginID, {
      actionType: button.actionName,
      toFilename: button.actionParam,
      sectionCodes: button.postActionRefresh,
      userInputObj: userInputObj,
      modifierKey: modifierName,
    })
    // Dismiss What's New: hide it now. The plugin still saves the dismissal and closes it on its side.
    if (button.actionName === 'dismissWhatsNew') {
      removeSectionLocally('WHATSNEW')
    }
    onClick(button)
  }

  const handleButtonClick = async (event: MouseEvent) => {
    const { modifierName } = extractModifierKeys(event)
    // logDebug('CommandButton', `🔸 handleButtonClick: ${button.tooltip}, modifierName=${modifierName ? modifierName : '-'}`)
    if (button.openAddDialog) {
      const openOpts: TOpenAddDialogOptions = { itemKind: button.openAddDialog.itemKind }
      if (button.openAddDialog.noteFilename) openOpts.noteFilename = button.openAddDialog.noteFilename
      if (button.openAddDialog.defaultHeading) openOpts.defaultHeading = button.openAddDialog.defaultHeading
      if (button.postActionRefresh) openOpts.sectionCodes = button.postActionRefresh
      requestOpenAddDialog(openOpts)
      onClick(button)
      return
    }
    let userInputObj: TAnyObject | null
    if (button.formFields) {
      // show dialog to get user input if formFields are defined
      userInputObj = await showDialog({
        items: button.formFields,
        title: button.tooltip,
        submitOnEnter: button.submitOnEnter,
        submitButtonText: button.submitButtonText,
      })
      userInputObj ? sendButtonAction(button, userInputObj, modifierName) : null
    } else {
      sendButtonAction(button, null, modifierName)
    }
  }

  return (
    <>
      {/* {' '} */}
      <button className={`${className} tooltip`} data-tooltip={button.tooltip} onClick={handleButtonClick} dangerouslySetInnerHTML={{ __html: button.display }}></button>
    </>
  )
}

export default CommandButton
