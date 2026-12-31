import type { BrowserWindow } from 'electron'

export function runResourceLedgerSceneScenario({ window }: { window: BrowserWindow }) {
  return window.webContents.executeJavaScript(`(async () => {
            const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
            const resource = await window.novelDesktop.workspace.saveStoryEntity({ entityType: 'item', canonicalName: '烟测灵石', profileJson: '{"quality":"普通"}', status: 'approved' })
            document.querySelector('[data-activity="timeline"]')?.click()
            for (let index = 0; index < 40 && !document.querySelector('[data-testid="timeline-mode-archive"]'); index += 1) await wait(100)
            document.querySelector('[data-testid="timeline-mode-archive"]')?.click()
            for (let index = 0; index < 40 && !document.querySelector('[data-testid="story-page-tab-resources"]'); index += 1) await wait(100)
            document.querySelector('[data-testid="story-page-tab-resources"]')?.click()
            for (let index = 0; index < 40 && !document.querySelector('[data-testid="resource-ledger"] .resource-balance-column button'); index += 1) await wait(100)
            const ledger = document.querySelector('[data-testid="resource-ledger"]')
            const resourceButton = Array.from(ledger?.querySelectorAll('.resource-balance-column button') || []).find((item) => item.textContent?.includes('烟测灵石'))
            resourceButton?.click()
            await wait(80)
            const inputs = ledger?.querySelectorAll('.resource-entry-form input') || []
            const append = ledger?.querySelector('[data-testid="append-resource-ledger"]')
            if (!ledger || inputs.length !== 2 || !append || !resourceButton) return { ok: false, step: 'resource-ledger-ui-missing' }
            const setInput = (input, value) => {
              input.value = value
              input.dispatchEvent(new Event('input', { bubbles: true }))
            }
            setInput(inputs[0], '5')
            setInput(inputs[1], '开书前持有')
            append.click()
            let formal = null
            for (let index = 0; index < 80; index += 1) {
              formal = await window.novelDesktop.workspace.getResourceLedger(resource.id)
              const visibleLedger = document.querySelector('[data-testid="resource-ledger"]')
              if (formal.balances[0]?.quantity === 5
                && formal.entries.length === 1
                && visibleLedger?.querySelectorAll('.resource-ledger-history li').length === 1
                && !visibleLedger.querySelector('[data-testid="append-resource-ledger"]')) break
              await wait(100)
            }
            const visible = document.querySelector('[data-testid="resource-ledger"]')
            visible?.scrollIntoView({ block: 'start' })
            await wait(120)
            return {
              ok: Boolean(formal?.balances[0]?.quantity === 5
                && formal.entries.length === 1
                && visible?.querySelectorAll('.resource-ledger-history li').length === 1
                && !visible.querySelector('[data-testid="append-resource-ledger"]')),
              step: 'resource-ledger-opening-recorded', formal
            }
            }
          })()`)
}
