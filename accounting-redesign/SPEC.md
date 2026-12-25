# Accounting redesign: spec for the developer (fake data, English only)

Open `src/preview.html` in Chrome. Plain HTML, CSS, JS. Uses admin.css tokens. One file per feature, one global `JamAcctNew` with `show(container)`. `test-logic.js` is a headless check (run it by opening `preview.html?run=test-logic.js`). The preview is a design, not the production code: the developer keeps the original code and ports the behaviour.

Tab order: Payment links, Lectures, Entries, Expenses, Employees, Payable, Pricing, Ledger, Settings, Reports. Removed: Refunds, Discounts, Payroll (replaced by Payable).

General rules (owner's words, 2026-11-30): no tax. Entries are dated by the class date. Undo DELETES the entry (no reversing entry) and writes who/when to the Audit log (Ledger). Revenue and teacher bill are booked only by pressing the buttons in Lectures.

## 
## v4 UPDATE: faithful replicas and the real chart

- Employees, Ledger, Reports and the Payment links list are now replicas of today's live panel (read view-only on 2026-11-30, nothing pressed). Layout, labels, filters and empty states match. Names and figures are fake.
- The developer keeps the real code of these tabs untouched. Not captured (hidden behind buttons I may not press): the Add employee form, the Record settlement form, every report's output except Audit log, Tax included.
- Accounting header on all tabs: + Payment link, + Add entry, + Add expense, + Add employee, as today.
- The pack uses the REAL chart of accounts (Ledger > Accounts): 1010 Cash, 1020 Bank, 1110 Payzah (uncleared), 1120 Deema (uncleared), 2100 Student credit balances, 2200 Teacher payables, 4100 Class revenue, 4800 Discounts (contra), 4900 Refunds and credits given back (contra), 5100 Teacher pay, 5200 Payment gateway fees, 5400 Operating expenses. The old starred placeholders are gone.
- DECIDED (user: keep only Mark payout received): remove “+ Record a settlement” from Ledger → Settlements. Payouts are recorded only in Payment links → Mark payout received. My reading: the Settlements sub-tab stays as a read-only list of those payouts (with the explainer), not deleted. Tax in Reports stays as a reserve: pill kept as today, nothing built. (Old note, now settled:) today's Ledger > Settlements > "+ Record a settlement" already books a gateway transfer to the bank with the fee difference to 5200. That is the same job as Payment links > "Mark payout received". Keep one, or have one call the other.
- System accounts already have a Rename button today. "+ Add account" (number, name, type) is new.


## Chart of accounts rule (user)
- The user can add accounts (+ Add account) and rename them (Rename). Rename changes the name only; the number and every entry stay.
- An account cannot be deleted once it has any movement. Delete is enabled only on accounts with no entries. System accounts: no Delete (my assumption). Add, rename and delete are written to the Audit log.

AS-IS TABS: the developer keeps today's code untouched
Owner (2026-11-30): the tabs he said "as is" keep every feature of today's original. The preview only holds a place for them. Do not rebuild them from this pack. Only the additions named below are new. What follows was read from the live panel (view only), so it is a reminder, not a full spec.

**Payment links (base).** Keep: status filter (All statuses, Active, Paid, Cancelled, Expired, Needs review), purpose filter (All purposes, Custom, Bundle, Session, Extra time), list columns Date, Title, Amount, Customer, Purpose, Status (+ gateway/part marks such as "Part 1 of 3"), By; + Payment link button. NEW only: Refund per row, + Add Wamd payment, Mark payout received.

**Employees.** Keep: Active / All filter, list of employees on a monthly salary, + Add employee. NEW only: the salary lines that used to sit in Expenses are created here.

**Ledger.** Keep: sub-tabs Accounts, Health, Settlements, Audit log. The Accounts list (Code, Name, Type, Balance in KWD, System accounts with Rename) and the "+ Add account" button (code, name, type) ALREADY EXIST today. The books-not-set-up notice (owner account sets them up from Odoo closing balances) stays as is. NEW only: the Audit log also records Undo deletions, bill cancellations and Default accounts changes. Today's chart also holds 1130 Wamd (not yet confirmed), 1190 Received/paid not yet classified and 1200 Student accounts. Use the real chart in the Default accounts pickers; the preview chart is a guess.

**Reports.** Keep everything: Statements (Profit and loss, Balance sheet, Trial balance, Account statement, General journal), Money in and out (Daily collection, Payments by method, Refunds), Students (Student balances, Receivables aging), Teachers (Teacher pay and payables, Teacher payout schedule), Control (Monthly close, Audit log, Tax). Filters Period (This month, Last month, This year, Custom), From, To, Action, Person, About, Refresh, Export. Today only Audit log opens until the books are set up (reports start on 1 November 2026). Open question for the owner: keep or hide Tax (he said no tax). The reports that read Payroll, Refunds or Discounts data must read the new Payable and entry sources.

## Entries written (Dr / Cr)
| Event | Dr | Cr |
|---|---|---|
| Link paid | Gateway uncleared (1110/1120) | 2100 Student credit balances |
| Payout lands | Bank (net received) + Gateway fee expense | Gateway uncleared (gross) |
| Wamd payment (typed from bank statement) | Bank (net) + Gateway fee expense | 2100 |
| Lectures: Student | 2100 (net) + Sales discounts | Revenue (base price) |
| Lectures: Teacher | Teacher cost | 2200 Teacher payables |
| Refund (partial ok, fee not returned) | 2100 | Bank (or Gateway uncleared if no payout yet) |
| Refund of revenue (separate entry) | Revenue | 2100 |
| Cancel teacher bill (Payable → Invoices, reason required) | 2200 Teacher payables | Teacher cost (REVERSING entry; the original stays) |
| Payable: Mark transfer | 2200 | Bank |
| Expense | Expenses | Bank (default) or Cash |

## Tabs
1. **Payment links**: as today. Added: Refund per paid row, + Add Wamd payment, Mark payout received.
2. **Lectures (new)**: Appointments list plus class price, discount %, student pays, teacher amount (all editable before pressing). Buttons Teacher / Student / Ignore. Both Teacher and Student done = Done. One pressed = Pending. Pressing Teacher or Student disables Ignore. Undo deletes. The class is locked in Appointments after the first press. CRM-imported classes have no actions.
3. **Entries**: inner tabs Journal and Default accounts. Journal = read-only, each entry links to its source. Default accounts = the main Dr/Cr accounts for every operation (one account per gateway, one expense account per category), picked from the Ledger chart. A change applies to NEW entries only. Every booking dialog (Student, Teacher, expense, refund, payout, Wamd, transfer, bill cancel) shows the entry with account pickers pre-filled from the defaults; change one for that entry only, before booking. After booking, change it on the source operation (undo and re-book).
4. **Expenses**: inner tabs Expenses and Recurring. Record asks to confirm the date. Only the current period shows Due. Salaries moved to Employees.
5. **Employees**: as today.
6. **Payable (replaces Payroll)**: row per teacher, open total, Mark transfer, Invoices (each bill has Cancel bill, with a required reason, which books Dr 2200 / Cr Teacher cost; Undo cancel deletes that reversing entry; a bill that is paid or part-paid cannot be cancelled until its transfer is undone). Lower amount closes bills oldest first, last one part-paid. Higher amount blocked. Date and reference typed. Undo reopens the bills. Payroll settings (due day) kept.
7. **Pricing**: inner tabs Class prices and Teacher rates, both editable. Teachers paid in full, the 10% commission flag ignored. New rates apply from save.
8. **Ledger**: as today, plus the Audit log and NEW **+ Add account**: account number, account name and account type (Asset, Liability, Equity, Revenue, Expense), all required. The number must be unique. The new account shows in the chart with its balance and is logged in the Audit log. (Assumptions: no edit/delete of accounts in this design; new accounts are not yet wired into Expenses/Entries pickers, the developer decides where they appear.)
9. **Settings (new)**: fee rates for Payzah (KNET/Card), Deema, Wamd (fixed).
10. **Reports**: as today.

## My assumptions (NOT the owner's words, please confirm)
- Teacher and Student buttons work on Completed classes only. Ignore works on any class.
- Undo of a teacher bill is blocked if that bill was already paid in Payable (undo the transfer first).
- A payout that differs from the rate-based amount: the difference is booked to the gateway fee.
- Refund modal: refund revenue is a checkbox (separate entry). A customer refund does not touch teacher dues (owner, 2026-11-30).
- Discount is a typed percent only, no presets.
- Wamd rate is shown as % + fixed amount in Settings. The owner said "fixed"; the real value must be entered.
- Account pickers are plain selects on the chart; the same account can be chosen on both sides (no validation of types).
- Account names marked with a star (Revenue, Sales discounts, Teacher cost, Gateway fee expense, Expenses) are placeholders, not read from the live chart of accounts. Use the real ones.
- All names, amounts and rates are fake.
