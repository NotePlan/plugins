// @flow
//-----------------------------------------------------------------------------
// Demo data for Dashboard plugin
// Last updated 2026-08-20 for v2.4.0 by @jgclark
//-----------------------------------------------------------------------------

import moment from 'moment/min/moment-with-locales'
import { Project } from '../../jgclark.Reviews/src/projectClass.js'
import type { TSectionItem } from './types'
import {
  getNPMonthStr,
  getNPWeekStr,
  getTodaysDateHyphenated,
  getTodaysDateUnhyphenated,
  // toLocaleDateString,
} from '@helpers/dateTime'

const today = new moment().toDate() // use moment instead of  `new Date` to ensure we get a date in the local timezone

//-----------------------------------------------------------
// Demo Teamspace definitions

export const demoTeamspaces: Array<TTeamspace> = [
  {
    id: '123e4567-e89b-12d3-a456-426614174000',
    title: 'Repair Café',
  },
]

//-----------------------------------------------------------
// Demo data for Today

let thisDateStr: string = getTodaysDateUnhyphenated()
let thisFilename: string = `${thisDateStr}.md`
export const openTodayItems: Array<TSectionItem> = [
  {
    ID: '0-0',
    sectionCode: 'DT',
    itemType: 'open',
    para: {
      noteType: 'Calendar',
      type: 'open',
      filename: thisFilename,
      lineIndex: 0,
      title: thisDateStr,
      priority: 0,
      content: 'Longer timeblocked task at 10:00-16:30',
      rawContent: 'Longer timeblocked task at 10:00-16:30',
      prefix: '* ',
      indents: 0,
    },
  },
  {
    ID: '0-1',
    sectionCode: 'DT',
    itemType: 'open',
    para: {
      noteType: 'Calendar',
      type: 'open',
      filename: thisFilename,
      lineIndex: 2,
      priority: 1,
      content: 'Reconcile bank statement @repeat(1m) at 20:00-21:00',
      rawContent: 'Reconcile bank statement @repeat(1m) at 20:00-21:00',
      prefix: '* ',
      indents: 0,
    },
  },
  {
    ID: '0-2',
    sectionCode: 'DT',
    itemType: 'checklist',
    para: {
      noteType: 'Calendar',
      type: 'checklist',
      filename: thisFilename,
      lineIndex: 3,
      priority: 0,
      content: 'Check ==highlights==, `formatted` and ~~strike~~ text work OK',
      rawContent: 'Check ==highlights==, `formatted` and ~~strike~~ text work OK',
      prefix: '* ',
      indents: 0,
    },
  },
  {
    ID: '0-3',
    sectionCode: 'DT',
    itemType: 'checklist',
    para: {
      noteType: 'Calendar',
      type: 'checklist',
      filename: thisFilename,
      lineIndex: 4,
      priority: 0,
      content: 'Morning checklist 7:30AM',
      rawContent: 'Morning checklist 7:30AM',
      prefix: '+ ',
      indents: 0,
    },
  },
  {
    ID: '0-4',
    sectionCode: 'DT',
    itemType: 'timeblock', // Note: is this right?
    para: {
      noteType: 'Calendar',
      type: 'list', // Note: this is a paragraph type 'list', not an open item
      filename: thisFilename,
      lineIndex: 5,
      priority: 0,
      content: 'Bullet with a time block at 11:30-12:30',
      rawContent: 'Bullet with a time block at 11:30-12:30',
      prefix: '- ',
      indents: 0,
    },
  },
  {
    ID: '0-5',
    sectionCode: 'DT',
    itemType: 'open',
    teamspaceTitle: 'Repair Café',
    para: {
      noteType: 'Calendar',
      type: 'open',
      filename: `%%NotePlanCloud%%/${demoTeamspaces[0].id}/${thisFilename}`,
      lineIndex: 5,
      priority: 0,
      content: 'Order printing of new leaflets',
      rawContent: 'Order printing of new leaflets',
      prefix: '* ',
      indents: 0,
    },
  },
  {
    ID: '0-6',
    sectionCode: 'DY',
    itemType: 'checklist',
    para: {
      noteType: 'Calendar',
      type: 'checklist',
      filename: thisFilename,
      lineIndex: 8,
      priority: 4,
      content: '>> Arrange EV charger repair',
      rawContent: '>> Arrange EV charger repair',
      prefix: '+ ',
      changedDate: new Date('2023-02-27T00:00:00.000Z'),
      indents: 0,
    },
  },
]
export const refTodayItems: Array<TSectionItem> = [
  {
    ID: '1-1',
    sectionCode: 'DT',
    itemType: 'open',
    teamspaceTitle: 'Repair Café',
    para: {
      noteType: 'Notes',
      title: 'Repair Café operation',
      filename: `%%NotePlanCloud%%/${demoTeamspaces[0].id}/bd119556-9244-4012-ba5d-16c22ac5746c`,
      lineIndex: 10,
      type: 'open',
      priority: 0,
      prefix: '* ',
      content: 'Pay in cash from cafe',
      rawContent: 'Pay in cash from cafe',
      indents: 1,
      isAChild: true,
    },
    parentMissingFromSection: true,
  },
  {
    ID: '1-2',
    sectionCode: 'DT',
    teamspaceTitle: 'Repair Café',
    itemType: 'open',
    para: {
      noteType: 'Notes',
      title: 'Repair Café operation',
      filename: `%%NotePlanCloud%%/${demoTeamspaces[0].id}/abcdef321-9244-4012-ba5d-16c22ac57654`,
      lineIndex: 5,
      type: 'open',
      priority: 2,
      prefix: '* ',
      content: '!! Respond from last 2 meetings >today #win',
      rawContent: '!! Respond from last 2 meetings >today #win',
      blockId: '^wazhht',
      indents: 0,
    },
  },
]

//-----------------------------------------------------------
// Demo data for Reminders (undated)

// Demo reminders. TODO(future): flagged values are unused in UI until the API covers flagged status.
export const reminderItems: Array<TSectionItem> = [
  {
    ID: 'REM-0',
    sectionCode: 'REM',
    itemType: 'reminder',
    reminder: {
      title: 'Milk',
      listname: 'Grocery',
      notes: '4 litres semi-skimmed',
      flagged: true,
      priority: 2,
      date: getTodaysDateHyphenated(),
    },
  },
  {
    ID: 'REM-1',
    sectionCode: 'REM',
    itemType: 'reminder',
    reminder: {
      title: 'Eggs',
      listname: 'Grocery',
      color: '#34C759',
      notes: '12 large',
      flagged: false,
    },
  },
  {
    ID: 'REM-2',
    sectionCode: 'REM',
    itemType: 'reminder',
    reminder: {
      title: 'Pick up meds for Millie',
      listname: 'Errands',
      notes: 'for liver',
      flagged: true,
      priority: 2,
      location: 'Vets',
      date: new moment().subtract(1, 'days').format('YYYY-MM-DD')
    },
  },
  {
    ID: 'REM-3',
    sectionCode: 'REM',
    itemType: 'reminder',
    reminder: {
      title: 'Pick up study books',
      listname: 'Home Group',
      color: '#AF52DE',
      location: 'Church',
      flagged: false,
      priority: 1,
    },
  },
  {
    ID: 'REM-4',
    sectionCode: 'REM',
    itemType: 'reminder',
    reminder: {
      title: 'Put out recycling',
      listname: 'Home',
      flagged: true,
      priority: 1,
      date: getTodaysDateHyphenated(),
      time: '18:00',
    },
  },
  {
    ID: 'REM-5',
    sectionCode: 'REM',
    itemType: 'reminder',
    reminder: {
      title: 'Post parcel',
      notes: 'to Mary',
      listname: 'Family and Friends',
      color: '#FF9500',
      location: 'Post Office',
      flagged: false,
    },
  },
  {
    ID: 'REM-6',
    sectionCode: 'REM',
    itemType: 'reminder',
    reminder: {
      title: 'Renew library books',
      listname: 'Errands',
      flagged: false,
      priority: 2,
      date: new moment().subtract(5, 'days').format('YYYY-MM-DD'),
    },
  },
  {
    ID: 'REM-7',
    sectionCode: 'REM',
    itemType: 'reminder',
    reminder: {
      title: 'Dentist appointment prep',
      listname: 'Home',
      flagged: true,
      date: new moment().add(1, 'days').format('YYYY-MM-DD'),
    },
  },
]

// -------------------------------------------------------------------------
const yesterday = new moment().subtract(1, 'days').toDate()
thisDateStr = moment(yesterday).format('YYYYMMDD')
thisFilename = `${thisDateStr}.md`
export const openYesterdayParas: Array<TSectionItem> = [
  {
    ID: '2-1',
    sectionCode: 'DY',
    itemType: 'open',
    para: {
      type: 'open',
      noteType: 'Calendar',
      filename: thisFilename,
      lineIndex: 14,
      priority: 0,
      content: ' Get login for https://www.waverleyabbeyresources.org/resources-home/',
      rawContent: ' Get login for https://www.waverleyabbeyresources.org/resources-home/',
      prefix: '* ',
      changedDate: new Date('2023-02-27T00:00:00.000Z'),
      indents: 0,
    },
  },
  {
    ID: '2-2',
    sectionCode: 'DY',
    itemType: 'checklist',
    para: {
      type: 'checklist',
      noteType: 'Calendar',
      filename: thisFilename,
      lineIndex: 20,
      priority: 0,
      content: '![📅](2025-08-02 14:00:::814B23B7-2DAB-4C1A-A365-FCA6B97C6556:::NA:::Call @PeterS:::#D06B64)',
      rawContent: '![📅](2025-08-02 14:00:::814B23B7-2DAB-4C1A-A365-FCA6B97C6556:::NA:::Call @PeterS:::#D06B64)',
      prefix: '+ ',
      changedDate: new Date('2023-02-27T00:00:00.000Z'),
      indents: 0,
    },
  },
  {
    ID: '2-3',
    sectionCode: 'DY',
    itemType: 'open',
    para: {
      type: 'open',
      noteType: 'Calendar',
      filename: thisFilename,
      lineIndex: 22,
      content: '@church Get iPad working on staff wifi for printing ^bzlp1z',
      rawContent: '@church Get iPad working on staff wifi for printing ^bzlp1z',
      blockId: '^bzlp1z',
      priority: 0,
      prefix: '* ',
      changedDate: new Date('2023-02-27T00:00:00.000Z'),
      hasChild: true,
      children: () => [{ content: 'install printer drivers', indents: 1 }],
      indents: 0,
    },
  },
  {
    ID: '2-4',
    sectionCode: 'DY',
    itemType: 'open',
    para: {
      type: 'open',
      noteType: 'Calendar',
      filename: thisFilename,
      lineIndex: 23,
      content: 'Test of repeated weekly task @repeat(+1w)',
      rawContent: 'Test of repeated weekly task @repeat(+1w)',
      blockId: '^bzlp1z',
      priority: 0,
      prefix: '* ',
      changedDate: new Date('2024-02-27T00:00:00.000Z'),
      hasChild: false,
      indents: 0,
    },
  },

]

export const refYesterdayParas: Array<TSectionItem> = [
  {
    ID: '2-5',
    sectionCode: 'DY',
    itemType: 'open',
    para: {
      type: 'open',
      noteType: 'Notes',
      filename: 'CCC Areas/Mission Partners.md',
      lineIndex: 5,
      title: 'Mission Partners',
      priority: 0,
      content: 'Update display board with CFL visit https://bcfd.org.uk/',
      rawContent: 'Update display board with CFL visit https://bcfd.org.uk/',
      prefix: '* ',
      hasChild: true,
      indents: 0,
    },
  },
  {
    ID: '2-6',
    sectionCode: 'DY',
    itemType: 'open',
    para: {
      noteType: 'Notes',
      type: 'open',
      filename: 'CCC Areas/Services.md',
      lineIndex: 40,
      title: 'Services',
      priority: 0,
      content: 'test child without a selected parent',
      rawContent: 'test child without a selected parent',
      prefix: '* ',
      changedDate: new Date('2023-07-06T00:00:00.000Z'),
      indents: 1,
      isAChild: true,
    },
    parentMissingFromSection: true,
  },
  {
    ID: '2-7',
    sectionCode: 'DY',
    itemType: 'open',
    para: {
      noteType: 'Notes',
      type: 'open',
      filename: 'CCC Areas/Services.md',
      lineIndex: 40,
      title: 'Services',
      priority: 0,
      content: 'test parent without a selected child',
      rawContent: 'test parent without a selected child',
      prefix: '* ',
      changedDate: new Date('2023-07-06T00:00:00.000Z'),
      indents: 0,
      hasChild: true,
      children: () => [{ content: 'something else not selected in the demo data', indents: 1 }],
    },
    parentMissingFromSection: false,
  },
  // {
  //   ID: '2-7',
  //   parentID: '',
  //   itemType: 'open',
  //   para: {
  //     type: 'open',
  //     noteType: 'Notes',
  //     filename: 'CCC Areas/Services.md',
  //     lineIndex: 6,
  //     title: 'Services',
  //     content: 'prepare service for 5/3 >2023-03-02',
  //     rawContent: 'prepare service for 5/3 >2023-03-02',
  //     prefix: '* ',
  //     changedDate: new Date('2023-03-02T00:00:00.000Z'),
  //     priority: 0,
  //     hasChild: true,
  //     children: () => [{ content: 'plan Something Different for 5/3', indents: 1 }],
  //     indents: 0,
  //   },
  // },
  // {
  //   ID: '2-8',
  //   itemType: 'open',
  //   para: {
  //     type: 'open',
  //     noteType: 'Notes',
  //     filename: 'CCC Areas/Services.md',
  //     lineIndex: 7,
  //     title: 'Services',
  //     content: 'plan Something Different for 5/3',
  //     rawContent: 'plan Something Different for 5/3',
  //     prefix: '* ',
  //     changedDate: new Date('2023-03-02T00:00:00.000Z'),
  //     priority: 0,
  //     hasChild: false,
  //     indents: 1,
  //   },
  //   parentID: '2-7',
  // },
  // {
  //   ID: '2-9',
  //   parentID: '2-7',
  //   itemType: 'open',
  //   para: {
  //     noteType: 'Notes',
  //     type: 'open',
  //     filename: 'CCC Areas/Services.md',
  //     lineIndex: 18,
  //     title: 'Services',
  //     priority: 1,
  //     content: '! write 5/3 sermon >2023-03-02',
  //     rawContent: '! write 5/3 sermon >2023-03-02',
  //     prefix: '* ',
  //     changedDate: new Date('2023-03-02T00:00:00.000Z'),
  //     indents: 1,
  //   },
  // },
  {
    ID: '2-10',
    sectionCode: 'DY',
    parentID: '2-7',
    itemType: 'open',
    para: {
      noteType: 'Notes',
      type: 'open',
      filename: 'CCC Areas/Services.md',
      lineIndex: 20,
      title: 'Services',
      priority: 1,
      content: ' ! test leading space before priority marker',
      rawContent: ' ! test leading space before priority marker',
      prefix: '* ',
      changedDate: new Date('2023-07-06T00:00:00.000Z'),
      indents: 1,
    },
  },
]

// -------------------------------------------------------------------------
const tomorrow = new moment().add(1, 'days').toDate()
thisDateStr = moment(tomorrow).format('YYYYMMDD')
thisFilename = `${thisDateStr}.md`
export const openTomorrowParas: Array<TSectionItem> = [
  {
    ID: '4-0',
    sectionCode: 'DO',
    itemType: 'open',
    para: {
      type: 'open',
      noteType: 'Calendar',
      filename: thisFilename,
      lineIndex: 5,
      content: 'Prepare prayer room for Easter @staff >today ^q9jzj4',
      rawContent: 'Prepare prayer room for Easter @staff >today ^q9jzj4',
      prefix: '* ',
      priority: 0,
      blockId: '^q9jzj4',
      changedDate: new Date('2023-03-02T00:00:00.000Z'),
      indents: 0,
    },
  },
]
export const refTomorrowParas: Array<TSectionItem> = []

// -------------------------------------------------------------------------
const weekDateStr = getNPWeekStr(today)
thisFilename = `${weekDateStr}.md`
export const openWeekParas: Array<TSectionItem> = [
  {
    ID: '6-0',
    sectionCode: 'W',
    parentID: '',
    itemType: 'open',
    para: {
      noteType: 'Calendar',
      type: 'open',
      filename: thisFilename,
      lineIndex: 0,
      priority: 1,
      content: '! #editvideo from CFL visit',
      rawContent: '! #editvideo from CFL visit',
      prefix: '* ',
      hasChild: true,
      children: () => [{ content: 'child of #editvideo', indents: 1 }],
      changedDate: new Date('2023-07-06T00:00:00.000Z'),
      indents: 0,
    },
  },
  {
    ID: '6-1',
    sectionCode: 'W',
    parentID: '6-0',
    itemType: 'open',
    para: {
      noteType: 'Calendar',
      type: 'open',
      filename: thisFilename,
      lineIndex: 1,
      priority: 1,
      content: '! trim and order shots',
      rawContent: '! trim and order shots',
      prefix: '* ',
      hasChild: false,
      changedDate: new Date('2023-07-06T00:00:00.000Z'),
      indents: 1,
    },
  },
  {
    ID: '6-2',
    sectionCode: 'W',
    itemType: 'open',
    parentID: '6-1',
    para: {
      noteType: 'Calendar',
      type: 'open',
      filename: thisFilename,
      lineIndex: 2,
      priority: 1,
      content: 'fix and level audio',
      rawContent: 'fix and level audio',
      prefix: '* ',
      hasChild: false,
      changedDate: new Date('2023-07-06T00:00:00.000Z'),
      indents: 2,
    },
  },
  {
    ID: '6-3',
    sectionCode: 'W',
    parentID: '6-0',
    itemType: 'open',
    para: {
      noteType: 'Calendar',
      type: 'open',
      filename: thisFilename,
      lineIndex: 3,
      priority: 1,
      content: '! add titles',
      rawContent: '! add titles',
      prefix: '* ',
      hasChild: false,
      changedDate: new Date('2023-07-06T00:00:00.000Z'),
      indents: 1,
    },
  },
  {
    ID: '6-4',
    sectionCode: 'W',
    parentID: '',
    itemType: 'checklist',
    para: {
      noteType: 'Calendar',
      type: 'checklist',
      filename: thisFilename,
      lineIndex: 4,
      priority: 0,
      content: 'Prepare contract for [[Staff Induction (SW)]] following review comments',
      rawContent: 'Prepare contract for [[Staff Induction (SW)]] following review comments',
      prefix: '* ',
      hasChild: true,
      children: () => [{ content: 'check contract with Bev', indents: 1 }],
      changedDate: new Date('2023-07-06T00:00:00.000Z'),
      indents: 0,
    },
  },
]

export const refWeekParas: Array<TSectionItem> = [
  {
    ID: '7-0',
    sectionCode: 'W',
    itemType: 'checklist',
    para: {
      type: 'checklist',
      noteType: 'Calendar',
      filename: thisFilename,
      lineIndex: 8,
      priority: 0,
      content: 'Test multi-part hashtags with hyphens: #project/company-A and #one/two/three >2023-W09',
      rawContent: 'Test multi-part hashtags with hyphens: #project/company-A and #one/two/three >2023-W09',
      prefix: '+ ',
      changedDate: new Date('2023-02-27T00:00:00.000Z'),
      indents: 0,
    },
  },
  {
    ID: '7-1',
    sectionCode: 'W',
    itemType: 'open',
    para: {
      type: 'open',
      noteType: 'Notes',
      filename: 'Home 🏠 Areas/Garden.md',
      lineIndex: 23,
      title: 'Garden 🌿',
      priority: 0,
      content: 'Re-plant two shrubs in new blue pots >2023-W09',
      rawContent: 'Re-plant two shrubs in new blue pots >2023-W09',
      prefix: '* ',
      changedDate: new Date('2023-02-27T00:00:00.000Z'),
      indents: 0,
    },
  },
  {
    ID: '7-2',
    sectionCode: 'W',
    itemType: 'checklist',
    para: {
      type: 'checklist',
      noteType: 'Notes',
      filename: 'Home 🏠 Areas/Macs.md',
      lineIndex: 14,
      title: 'Macs 🖥',
      priority: 0,
      content: 'Backup Mac - with an arrow date >2023-W09< reference',
      rawContent: 'Backup Mac - with an arrow date >2023-W09< reference',
      prefix: '+ ',
      changedDate: new Date('2023-02-27T00:00:00.000Z'),
      indents: 0,
    },
  },
]

// -------------------------------------------------------------------------
const monthDateStr = getNPMonthStr(today)
thisFilename = `${monthDateStr}.md`
export const openMonthParas: Array<TSectionItem> = [
  {
    ID: '8-0',
    sectionCode: 'M',
    itemType: 'open',
    para: {
      type: 'open',
      noteType: 'Calendar',
      filename: thisFilename,
      lineIndex: 5,
      priority: 0,
      content: 'Check tag #test_for_some_underscores',
      rawContent: 'Check tag #test_for_some_underscores',
      prefix: '* ',
      indents: 0,
    },
  },
  {
    ID: '8-1',
    sectionCode: 'M',
    itemType: 'open',
    para: {
      type: 'open',
      noteType: 'Calendar',
      filename: thisFilename,
      lineIndex: 9,
      priority: 4,
      content: 'Pay tax bill',
      rawContent: 'Pay tax bill',
      prefix: '* ',
      indents: 0,
    },
  },
]

export const refMonthParas: Array<TSectionItem> = [
]

//-----------------------------------------------------------
// Demo data for TagToShow section

// Note: getTaggedSectionData() assigns the ID (`${sectionID}-${itemCount}`) as it copies each item,
// where sectionID is now stable (`TAG:<tag>` via makeTagSectionID).
// so these fixtures really are TSectionItems minus their ID.
export const tagParasFromNote: Array<Omit<TSectionItem, 'ID'>> = [
  {
    itemType: 'checklist',
    sectionCode: 'TAG',
    para: {
      type: 'checklist',
      noteType: 'Notes',
      filename: 'TEST/DEMOs/Test Project A.md',
      lineIndex: 38,
      content: 'Open Deliveroo account #next',
      rawContent: 'Open Deliveroo account #next',
      prefix: '+ ',
      priority: 0,
      indents: 0,
    },
  },
  {
    itemType: 'open',
    sectionCode: 'TAG',
    para: {
      type: 'open',
      noteType: 'Notes',
      filename: 'CCC Areas/Finance.md',
      lineIndex: 48,
      content: 'Make expenses claim #next',
      rawContent: 'Make expenses claim #next',
      prefix: '* ',
      priority: 0,
      indents: 0,
    },
  },
  {
    itemType: 'open',
    sectionCode: 'TAG',
    para: {
      type: 'checklist',
      noteType: 'Notes',
      filename: 'TEST/DEMOs/Test Project A.md',
      lineIndex: 8,
      content: 'Checklist item that can be hidden #test',
      rawContent: 'Checklist item that can be hidden #test',
      prefix: '+ ',
      priority: 0,
      indents: 0,
    },
  },
]

//-----------------------------------------------------------
// Demo data for Saved Search section

export const savedSearch1 = {
  name: "'Prepare' Saved Search",
  rep: 'prepare',
  items: [
    {
      itemType: 'open',
      ID: '22-0',
      sectionCode: 'SAVEDSEARCH',
      para: {
        type: 'open',
        noteType: 'Calendar',
        filename: thisFilename,
        lineIndex: 5,
        content: 'Prepare prayer room for Easter @staff >today ^q9jzj4',
        rawContent: 'Prepare prayer room for Easter @staff >today ^q9jzj4',
        prefix: '* ',
        priority: 0,
        blockId: '^q9jzj4',
        indents: 0,
      },
    },
    {
      itemType: 'open',
      ID: '22-1',
      sectionCode: 'SAVEDSEARCH',
      para: {
        noteType: 'Calendar',
        type: 'open',
        filename: thisFilename,
        lineIndex: 4,
        priority: 0,
        content: 'Prepare contract for [[Staff Induction (SW)]] following review comments',
        rawContent: 'Prepare contract for [[Staff Induction (SW)]] following review comments',
        prefix: '* ',
        hasChild: true,
        children: (): $ReadOnlyArray<any> => [{ content: 'check contract with Bev', indents: 1 }],
        indents: 0,
      },
    },
    {
      itemType: 'open',
      ID: '22-2',
      sectionCode: 'SAVEDSEARCH',
      para: {
        type: 'open',
        noteType: 'Notes',
        filename: 'CCC Areas/Services.md',
        lineIndex: 6,
        title: 'Services',
        content: 'prepare service for 5/3 >2023-03-02',
        rawContent: 'prepare service for 5/3 >2023-03-02',
        prefix: '* ',
        priority: 0,
        hasChild: true,
        children: (): $ReadOnlyArray<any> => [{ content: 'plan Something Different for 5/3', indents: 1 }],
        indents: 0,
      },
    },
  ]
}

//-----------------------------------------------------------
// Project Notes to review
// Note: uses newer Project-based objects now, not the earlier TNote-based demo data
/**
 * The fields of a Reviews `Project` that getProjectSectionData() / makeProjectRowItem() actually read.
 * These fixtures are plain objects, not `Project` instances (they have none of the class's methods),
 * so `Array<Project>` was never the right type for them.
 */
export type TDemoProjectItem = {
  filename: Project['filename'],
  title?: Project['title'],
  reviewInterval?: Project['reviewInterval'],
  percentComplete?: Project['percentComplete'],
  lastProgressComment?: Project['lastProgressComment'],
}
export const nextProjectNoteItems: Array<TDemoProjectItem> = [
  {
    filename: 'CCC Projects/Facilities/Hearing Support.md',
    title: 'Hearing Support at CCC',
    reviewInterval: '1m',
    percentComplete: 23,
    lastProgressComment: 'Checked our equipment and its OK; looking for acoustician',
  },
  {
    filename: 'Home 🏠 Projects/Streamdeck setup.md',
    title: 'Streaming Platform',
    reviewInterval: '1w',
    percentComplete: 82,
  },
  {
    filename: 'CCC Projects/Pastoral Cards.md',
    title: 'Pastoral Cards',
    reviewInterval: '2m',
  },
]
