# PageCue

PageCue is a Firefox extension for websites you keep opening to see if something has changed. If you’re waiting for a book to come back in stock or a shop to ship your order, you can tell PageCue what to look for and how often to check. It opens the page in a temporary background tab and sends a Firefox notification when your rule matches.

**Sign in to the website in Firefox first.** PageCue uses the session from your regular tabs in the same Firefox profile, so it has no login feature of its own. If the website signs you out, open it in Firefox and sign in again.

## Try PageCue

- **Desktop Firefox 140 or later** — Download and extract the source or clone this repository. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select [extension/manifest.json](extension/manifest.json). Firefox removes temporary add-ons on restart.
- **Firefox for Android 142 or later** — [Install a signed package](#install-on-the-phone) in regular Firefox or [test a development build in Firefox Nightly](testing.md#test-development-builds-in-firefox-nightly).

See the [testing guide](testing.md) to verify your first alert or troubleshoot a check.

## Privacy

PageCue stores your website URLs, rules, latest results and monitored values in your Firefox profile. It has no analytics or PageCue server. Each check loads the website in Firefox, so the site receives a visit with your existing session. Notifications can display text from signed-in pages, including on your lock screen.

When reporting an issue, remove private URLs, account details and monitored values from screenshots and logs.

## Add a website

1. Open the page you want to monitor. Once you can see the information you care about, copy the full URL from the address bar.
2. Open PageCue’s settings. On desktop Firefox, go to `about:addons`, open the **PageCue** menu (`…`) and choose **Options** or **Preferences**.
3. Under **Website and rule settings**, click **Add website**. Enter a name you’ll recognize in notifications and paste the URL into **Website URL**.
4. Set **Check interval** in minutes and seconds. A blank field counts as zero. The total must be at least one second.
5. Click **Save website** and allow Firefox to give PageCue access to that site. The timer starts when you save. Add a rule to receive alerts.

Each website has its own schedule. PageCue starts with an empty list and requests access to each site when you save it. Select a website from the dropdown to see its rules, change its details with **Edit website**, or remove it and its rules with **Delete website**.

## Configure alert rules

1. **Choose the website.** Select it from the **Website** dropdown. Check the name above the rules so you know which page you’re setting up.
2. **Add a rule.** Click **Add rule** and give it a name that will make sense in an alert, such as `Order shipped`.
3. **Choose what to check.** Pick the option that matches how the website displays the information.

   | What to check | When to use it | What to enter |
   | --- | --- | --- |
   | Text on the page | A message appears anywhere on a product page. | Enter the phrase, such as `Sold out`, in **Comparison text**. |
   | Labeled field | A tracking page shows a value beside a label. | Enter the label, such as `Order status`, in **Field label or column name**. |
   | Table column | An order history table has one row per order. | Enter the column heading, such as `Status`, in **Field label or column name**. |

4. **Choose where to look.** Leave **Section heading** blank to search the whole page. To check just one section, enter its full heading. It must appear only once. If you’re watching the heading itself, put it in **Comparison text** and leave **Section heading** blank.
5. **Choose a condition.** The available conditions depend on what you chose to check. Enter **Comparison text** when the field appears. PageCue ignores capitalization and extra spaces.

   | Condition | When you’ll get an alert |
   | --- | --- |
   | Contains | The text includes your phrase. For example, `Shipped` matches `Shipped on Monday`. |
   | Does not contain | The readable page, section, or value lacks your phrase. This can match on the first check. |
   | Equals | The entire field or cell matches your text, such as `Delivered`. |
   | Does not equal | The field or cell has a different value from the one you entered. |
   | Text disappears after being seen | PageCue saw the phrase on an earlier check and now finds it missing. For example, a `Sold out` message disappears. |
   | Changes from the previous check | The first check saves the value. A later check detects a change, such as a stock count going from 12 to 9. |

6. **Narrow a table rule to specific rows if needed.** Open **Filter table rows**. To follow order `1042`, set **Filter column** to `Order number`, **Row condition** to **Equals**, and **Filter text** to `1042`. Choose **Does not equal** to exclude that order instead. For comparisons, one matching nonempty cell among the included rows is enough to trigger an alert.
7. **Save the rule.** Click **Save rule**. The rule collapses into a single line. Use **Edit** to change it, clear **Enabled** to pause it, or open **Edit → Remove rule** to delete it.

## How alerts work

- Allow Firefox notifications on your device. The notification title includes the website name you saved, such as **PageCue · Bookstore**.
- Every scheduled check that matches a comparison rule sends an alert, even if the previous check matched too. PageCue groups matches from the same website check into one notification.
- A change alert shows the old and new field values or the first difference in a table column. PageCue uses a row label when available and falls back to the row number. It stores the latest monitored values and row labels locally in Firefox.
- If a page is still loading, PageCue waits for that check to finish before starting another for the same website. A failed check, sign-in redirect, or unreadable target preserves the last successful reading.
- PageCue opens up to three check tabs at a time. Other websites wait their turn. It samples late content for up to seven seconds after the page loads. A website can still update after that window.
- PageCue uses Firefox’s scripting permission to read the sites you approve. If a page remains marked as busy or exceeds the scan limits, PageCue keeps the previous reading and shows the reason under **Testing**.
- If a website has no rules, PageCue reports whether the page loaded. If all its rules are disabled, PageCue skips the page.

## Install PageCue in regular Firefox for Android

Install PageCue separately on your phone and sign in to each website there. Firefox Sync can bring over your saved logins. [Firefox Sync on Android](https://support.mozilla.org/en-US/kb/how-set-firefox-sync-firefox-android)

A permanent installation survives Firefox restarts and requires no USB debugging or Android Platform Tools. If you already have a Mozilla-signed `.xpi`, go straight to [Install on the phone](#install-on-the-phone).

### Install on the phone

1. Copy the signed `.xpi` to the phone's **Download** folder.
2. In Firefox, open **Settings → About Firefox** and tap the Firefox logo five times quickly.
3. Return to **Settings → Install Extension from File**. Select the `.xpi` from **Download** and tap **Add**. [Mozilla's Android install guide](https://extensionworkshop.com/documentation/publish/install-self-distributed/#install-add-on-from-file-on-android)

## Build the extension

The [extension](extension/) folder contains the complete add-on. You can load it directly for desktop testing. To validate it and create an unsigned ZIP, run these commands from the repository root with Node.js and npm installed.

```sh
npx web-ext@10.9.0 lint --source-dir extension
npx web-ext@10.9.0 build --source-dir extension --artifacts-dir artifacts
```

The ZIP appears in `artifacts/`. GitHub’s **Download ZIP** contains the whole repository. Only the build output has `manifest.json` at the root, as Firefox expects.

### Sign a release for self-distribution

These steps are for maintainers submitting a new add-on. For an update to PageCue, use the existing submission and increase the version in [manifest.json](extension/manifest.json). If you publish a separate fork, give it a distinct add-on ID.

1. Sign in with your Mozilla account and choose **Submit a New Add-on**. [Mozilla Add-ons Developer Hub](https://addons.mozilla.org/en-US/developers/)
2. Choose **On your own** and click **Continue**. This keeps the add-on unlisted.
3. Upload the ZIP from `artifacts/` as-is. Select **Firefox for Android** when asked about compatible platforms and finish the submission.
4. When Mozilla emails you that signing is complete, open the version page from the email. Right-click the file link and choose **Save Link As** to download the signed `.xpi`. [Mozilla's submission guide](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/#self-distribution)

Mozilla says signing can take up to **24 hours**, or longer if the submission needs manual review. [Mozilla's signing timeline](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/#post-submission-review)

