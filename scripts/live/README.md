# KimKat Collection live workbook scripts

Use these four files together in the Apps Script project attached to the live tracker. The installer checks the workbook ID before changing anything.

1. Keep a copy of the current Apps Script files. In **Extensions → Apps Script**, replace the contents of the four matching files with the versions in this folder. Use these files in place of the old reset code.
2. Under **Services → +**, add **Google Sheets API** if it is missing.
3. Using the same Google account that installed the working customer ID automation, save all four files and run **installKimKatAutomation** once. Authorize it if Google prompts you.
4. In **Triggers**, confirm one **On form submit** and one **On edit** for **assignCustomerIdsOnChange**, plus one **On edit** each for **stampClaimDate** and **updateShipmentsOnEdit**. The installer reuses matching triggers visible to that account. If another account installed duplicates or a legacy clear-only trigger, its owner needs to remove those.

## Routine entry

On **Claims**, enter **Bag, Company Name, Item, Price, and Quantity**. The script fills the claim total in F and stamps the date in G when the entry is complete. It preserves existing claim dates and skips new dates for Hold placeholders.

The customer register assigns IDs to new customers and reuses IDs for exact returning-customer matches. Ambiguous matches leave the ID blank for review. On **Current Bags** (or **Bags** before the tab rename), assign a reusable bag to the customer using the name and handle from **Customers** before entering the first claim. Completing that claim creates a shipment ID. The same shipment keeps its ID while held or ready to ship.

Mark bags **Shipped** when they leave. Use **KimKat → Move Shipped Bags to History** to archive and reopen shipped bags. Permanent bags keep their customer assignment. A balance warning appears when a bag is marked Shipped, and the cleanup confirmation lists unpaid balances before archiving. Use **KimKat → Clear Repo Bags** to archive and reopen bags marked **REPO**. Both actions save the original claims and payment totals before clearing live entries. Let the archive finish before entering claims for a reopened bag.

The installer restricts edits to **Claims F:G**, **Customers H**, and **Bags D, F, K:L**. Google still allows the spreadsheet owner and the automation account to edit those columns. Record payments in **Payments Received** on the tracker. **Shipped** stays an intentional operator action.

A future voice or API workflow should use the same claim-processing logic after writing rows. Google Sheets API and Apps Script writes do not fire spreadsheet edit triggers.
