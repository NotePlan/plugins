// @flow
/* global describe, test, expect */
import { parseChildLine, renderChildBlockHTML, resolveTaskMarkers } from '../react/childLinesToNPDisplayHTML'

// Lines from @Theme/Theme_Builder.md (the theme sample), as they'd sit under a task
describe('childLinesToNPDisplayHTML', () => {
  describe('parseChildLine', () => {
    test.each([
      ['* Todo', 'open', 'Todo'],
      ['* [x] Completed Todo', 'done', 'Completed Todo'],
      ['* [>] Scheduled Todo >2023-08-05', 'scheduled', 'Scheduled Todo >2023-08-05'],
      ['* [-] Cancelled Todo', 'cancelled', 'Cancelled Todo'],
      ['+ checklist', 'checklist', 'checklist'],
      ['+ [x] checklistDone', 'checklistDone', 'checklistDone'],
      ['+ [>] checklistScheduled', 'checklistScheduled', 'checklistScheduled'],
      ['+ [-] checklistCancelled', 'checklistCancelled', 'checklistCancelled'],
      ['- a bullet', 'bullet', 'a bullet'],
      ['- [ ] dash task', 'open', 'dash task'],
      ['> “I think you’re really gonna like it!”', 'quote', '“I think you’re really gonna like it!”'],
      ['**Bold Font**', 'text', '**Bold Font**'],
      ['#tag', 'text', '#tag'],
      ['---', 'separator', ''],
    ])('%s -> %s', (line, kind, body) => {
      const p = parseChildLine(line)
      expect(p.kind).toBe(kind)
      expect(p.body).toBe(body)
    })
    test('headings keep their level; #tag is not a heading', () => {
      expect(parseChildLine('#### Heading 4')).toEqual({ indent: 0, kind: 'heading', body: 'Heading 4', headingLevel: 4 })
    })
    test('leading tabs are the indent', () => {
      expect(parseChildLine('\t\t* Todo').indent).toBe(2)
    })
    test('bare * and - follow the task-marker preferences', () => {
      expect(parseChildLine('* x', { asteriskIsTodo: false }).kind).toBe('bullet')
      expect(parseChildLine('- x', { dashIsTodo: true }).kind).toBe('open')
    })
  })

  describe('renderChildBlockHTML', () => {
    test('empty text renders nothing', () => {
      expect(renderChildBlockHTML(' \n')).toBe('')
    })
    test('task states get their icon and theme class', () => {
      const html = renderChildBlockHTML('* [x] Completed Todo\n+ [-] checklistCancelled\n* [>] Later')
      expect(html).toContain('fa-circle-check')
      expect(html).toContain('childTask checked')
      expect(html).toContain('fa-square-xmark')
      expect(html).toContain('childTask cancelled')
      expect(html).toContain('childTask task-scheduled')
    })
    test('open tasks with a priority marker get the priority class', () => {
      expect(renderChildBlockHTML('* !!! High Priority')).toContain('class="priority3"')
      expect(renderChildBlockHTML('* >> Doing Now')).toContain('class="priority4"')
      expect(renderChildBlockHTML('* [x] !!! done one')).not.toContain('priority3')
    })
    test('inline markdown uses the Dashboard row pipeline', () => {
      const html = renderChildBlockHTML('==Highlight==\n~~Strikethrough~~\n`code`')
      expect(html).toContain('class="highlighted"')
      expect(html).toContain('<span class="code">code</span>')
    })
    test('code fences become one escaped block, with the language', () => {
      const html = renderChildBlockHTML('```javascript\nconst obj = {\n\tfoo: "<b>"\n}\n```\nafter')
      expect(html).toContain('<div class="childCodeLang">javascript</div>')
      expect(html).toContain('<pre>const obj = {\n\tfoo: "&lt;b&gt;"\n}</pre>')
      expect(html).toContain('after')
    })
    test('indent becomes a CSS variable', () => {
      expect(renderChildBlockHTML('\t- sub')).toContain('style="--child-indent:1"')
    })
    test('note links have no stray <a> wrappers', () => {
      const html = renderChildBlockHTML('Note Link: [[2023-08-05]] after')
      expect(html).toContain('class="noteTitle')
      expect(html).not.toMatch(/<\/a><a class="noteTitle|<a>/)
      expect(html).toContain('</a> after')
    })
    test('headings and quotes', () => {
      const html = renderChildBlockHTML('## Heading 2\n> quoted')
      expect(html).toContain('childHeading childH2')
      expect(html).toContain('childQuote')
    })
  })

  describe('resolveTaskMarkers', () => {
    test('preferences win over what the note shows', () => {
      expect(resolveTaskMarkers({ isAsteriskTodo: false, isDashTodo: true }, { isAsteriskTodo: true, isDashTodo: false })).toEqual({ asteriskIsTodo: false, dashIsTodo: true, numbersAreTodo: false })
    })
    test('defaultTodoCharacter makes its marker a task when that preference is missing', () => {
      expect(resolveTaskMarkers({ defaultTodoCharacter: '-' }, null).dashIsTodo).toBe(true)
    })
    test('then the note, then NotePlan defaults', () => {
      expect(resolveTaskMarkers({}, { isAsteriskTodo: false })).toEqual({ asteriskIsTodo: false, dashIsTodo: false, numbersAreTodo: false })
      expect(resolveTaskMarkers(null, null)).toEqual({ asteriskIsTodo: true, dashIsTodo: false, numbersAreTodo: false })
    })
    test('numbered lines are tasks only with isNumbersTodo', () => {
      expect(parseChildLine('1. step').kind).toBe('text')
      expect(parseChildLine('1. step', { numbersAreTodo: true })).toEqual({ indent: 0, kind: 'open', body: 'step' })
    })
  })
})
