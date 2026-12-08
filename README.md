# Family Finance Hub

Shared money tracker for JF and Jade. Next.js app; data is saved in the browser and shared through a Google Sheet.

## How the balance works

- Tracking starts **February 28, 2026**. Months are calendar months, by purchase date.
- **Jade's card**: every charge is shared 50/50. JF pays the whole Mastercard bill.
- **JF's card**: merchant rules decide (Rules screen). Restaurants over $50, hotels and flights are shared; cafés and restaurants at $50 or less, unfamiliar travel and new merchants go to review. Review items are not counted until classified.
- **Jade's shared portion** = (shared on JF's card + shared on Jade's card) ÷ 2.
- **Jade personal** charges JF paid are owed in full by Jade.
- **Rent**: Jade's payment of JF's share is credited per month. Schedule: $1,300 Feb–Mar, $850 Apr–May, $1,075 June (prorated), $1,300 from July. Any month can be confirmed or changed.
- **Balance** = Jade's shared portion − rent Jade covered − transfers Jade → JF + transfers JF → Jade. Positive: Jade owes JF.
- **Baby** is a flag on a transaction, so baby purchases are split normally and counted once. Registry items link to the transaction that paid for them.

## Monthly routine

1. Import the month's BMO statement (Import). Check the preview, then confirm.
2. Clear the review queue.
3. Confirm the rent Jade covered.
4. Record any settlement transfer.
5. Close the month (Months).

## Google Sheets

Settings → Apps Script has the script to paste into the sheet (also in `docs/google-apps-script.gs`). Each device pulls on open and sends changes automatically after that.

## Development

```bash
npm install
npm test
npm run dev
```
