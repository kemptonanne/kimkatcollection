# KimKat Collection live workbook scripts

Use all the Apps Script and HTML files together in the Apps Script project attached to the live tracker. The installer checks the workbook ID before changing anything.

1. Keep a copy of the current Apps Script files. In **Extensions → Apps Script**, replace the contents of the matching script files and add `customer-assignment.gs` and the HTML file `customer-panel.html` with the versions in this folder. Use these files in place of the old reset code.
2. Under **Services → +**, add **Google Sheets API** if it is missing.
3. Using the same Google account that installed the working customer ID automation, save all the files and run **installKimKatAutomation** once. Authorize it if Google prompts you.
4. In **Triggers**, confirm one **On form submit** and one **On edit** for **assignCustomerIdsOnChange**, plus one **On edit** each for **stampClaimDate** and **updateShipmentsOnEdit**. The installer reuses matching triggers visible to that account. If another account installed duplicates or a legacy clear-only trigger, its owner needs to remove those.

## Customer picker and form intake

Validate these steps with the test workbook and a separate test form before changing the production form destination.

1. Use the Google account that owns the workbook or can write to the protected Customer ID range. Install the scripts and reload the spreadsheet. On **Bags**, select a single open, unassigned bag row and choose **KimKat → Assign customer**. Search for a name or handle, or choose **Add customer**. A name is required and the TikTok handle is optional.
2. In Google Forms, link the form to the same spreadsheet and rename the generated response tab **Form Responses**. Keep existing **Customers** rows and IDs. Use the response headers **First Name**, **Last Name**, and **TikTok Handle**, plus **Shipping Address**, **Birthday**, and **Email** (or **Email Address**) for contact details. The submit trigger writes its review status and linked Customer ID on the response tab.
3. Use **KimKat → Review customer forms** to link an uncertain submission to an existing customer or explicitly create a separate record. Existing contact values are preserved unless the reviewer chooses to replace conflicting contact details. Review the contact details before applying an overwrite.
4. Confirm a name-only customer can get an item, a shipment ID, and an archived claim. Confirm a returning customer keeps the same ID and the form review links back to the original record. Then repeat setup in the live workbook and verify the first real form response reaches **Form Responses**.

## Routine entry

On **Claims**, enter **Bag, Company Name, Item, Price, and Quantity**. The script fills the claim total in F and stamps the date in G when the entry is complete. It preserves existing claim dates and skips new dates for Hold placeholders.

The customer register assigns IDs to new customers and reuses IDs for exact returning-customer matches. Ambiguous matches leave the ID blank for review. On **Current Bags** (or **Bags** before the tab rename), assign a reusable bag to the customer using the name and handle from **Customers** before entering the first claim. Completing that claim creates a shipment ID. The same shipment keeps its ID while held or ready to ship.

Mark bags **Shipped** when they leave. Use **KimKat → Move Shipped Bags to History** to archive and reopen shipped bags. Permanent bags keep their customer assignment. A balance warning appears when a bag is marked Shipped, and the cleanup confirmation lists unpaid balances before archiving. Use **KimKat → Clear Repo Bags** to archive and reopen bags marked **REPO**. Both actions save the original claims and payment totals before clearing live entries. Let the archive finish before entering claims for a reopened bag.

The installer restricts edits to **Claims F:G**, **Customers H**, and **Bags D, F, K:L**. Google still allows the spreadsheet owner and the automation account to edit those columns. Record payments in **Payments Received** on the tracker. **Shipped** stays an intentional operator action.

A future voice or API workflow should use the same claim-processing logic after writing rows. Google Sheets API and Apps Script writes do not fire spreadsheet edit triggers.
