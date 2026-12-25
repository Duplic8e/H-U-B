import { expect, test } from '@playwright/test'

const month = new Date().toISOString().slice(0, 7)

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript((m) => {
    if (localStorage.getItem('ledger-budget')) return
    localStorage.setItem('ledger-budget', JSON.stringify({ version: 5, state: {
      paradigm: 'Ledger Custom', reallocations: {}, budgetSetupCollapsed: false, refundsAndPaymentsEnabled: true,
      categoryGroups: { i: { id: 'i', name: 'Income', kind: 'income' }, e: { id: 'e', name: 'Banking', kind: 'expense' } },
      categories: { s: { id: 's', groupId: 'i', name: 'Salary', targetAmount: 0 }, c: { id: 'c', groupId: 'e', name: 'Card bill', targetAmount: 0 } },
      transactions: {
        o: { id: 'o', date: `${m}-01`, amount: 700, categoryId: 'c', description: 'Internet Banking INTERNET TRANSFER 0001 TO CARD 4505', type: 'expense' },
        a: { id: 'a', date: `${m}-01`, amount: 700, categoryId: 's', description: 'PAYMENT THANK YOU/PAIEMEN T MERCI', type: 'income' },
        p: { id: 'p', date: `${m}-01`, amount: 2000, categoryId: 's', description: 'ACME PAYROLL', type: 'income' },
      },
    } }))
  }, month)
})

test('transfers are cleaned up in one tap, undone, and kept as a type', async ({ page }) => {
  await page.goto('./#/budget')
  const ack = page.getByRole('button', { name: 'I Understand' })
  if (await ack.isVisible().catch(() => false)) await ack.click()
  const card = page.getByTestId('transfer-cleanup')
  await expect(card).toContainText('1 transfer counted twice')
  await expect(page.getByText('$2,700').first()).toBeVisible()

  await card.getByRole('button', { name: 'Mark as Transfers' }).click()
  await expect(card).toHaveCount(0)
  await expect(page.getByText('$2,700')).toHaveCount(0)

  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(card).toBeVisible()
  await expect(page.getByText('$2,700').first()).toBeVisible()

  await card.getByRole('button', { name: 'See Them' }).click()
  await expect(page.getByText('Counted as Card bill and Salary')).toBeVisible()
  await page.getByRole('button', { name: 'Mark All as Transfers' }).click()
  await expect(card).toHaveCount(0)

  await page.goto('./#/budget?tab=transactions')
  await page.getByRole('button', { name: 'Transfers', exact: true }).click()
  await page.getByTestId('transaction-card-o').click()
  await expect(page.getByRole('button', { name: 'Transfer', exact: true })).toHaveAttribute('aria-pressed', 'true')
})
