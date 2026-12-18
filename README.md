# PageCue

PageCue is a Firefox extension for websites you keep opening to see if something has changed. If you’re waiting for a book to come back in stock or a shop to ship your order, you can tell PageCue what to look for and how often to check. It opens the page in a temporary background tab and sends a Firefox notification when your rule matches.

**Sign in to the website in Firefox first.** PageCue uses the session from your regular tabs in the same Firefox profile, so it has no login feature of its own. If the website signs you out, open it in Firefox and sign in again.

## Install PageCue

[Install PageCue from Firefox Add-ons](https://addons.mozilla.org/firefox/addon/pagecue/) in Firefox 140 or later on desktop or Firefox 142 or later on Android. Install it on each device you want to use. Each installation has its own websites, rules and schedule.

See the [testing guide](testing.md) to try a development build, verify your first alert or troubleshoot a check.

## Privacy

PageCue stores your website URLs, rules, check times, latest results and monitored values in your Firefox profile. It has no analytics or PageCue server. Each check loads the website in Firefox using your existing session. Notifications can display text from signed-in pages, including on your lock screen.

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
- PageCue uses Firefox’s scripting permission to read the sites you approve. If a page remains marked as busy or exceeds the scan limits, PageCue keeps the previous reading and shows the reason under **Testing and activity**.
- If a website has no rules, PageCue reports whether the page loaded. If all its rules are disabled, PageCue skips the page.

## Check the last visit in 0.3.25

Select a website under **Testing and activity** to see its latest scheduled and manual results, newest first. Running a manual test keeps the scheduled result visible.

- **Started** shows when PageCue asked Firefox to open the page. Firefox may use cached content.
- **Finished** shows when PageCue recorded the outcome. Both times use your device’s local time.
- **Last interruption** appears if a check started and the session ended before PageCue saved a result. It doesn’t identify why the session ended.

The next check time is an estimate. Android can delay checks and PageCue cannot run while Firefox is stopped. When Firefox restarts, PageCue restores missing timers using the saved due times. If several checks were missed, it schedules one check for that website when Firefox resumes.

## Build the extension

The [extension](extension/) folder contains the complete add-on. You can load it directly for desktop testing. To run the tests, validate the extension and create an unsigned ZIP, run these commands from the repository root with Node.js 20 or later and npm installed.

```sh
node --test
npx web-ext@10.9.0 lint --source-dir extension
npx web-ext@10.9.0 build --source-dir extension --artifacts-dir artifacts
```

The ZIP appears in `artifacts/`. GitHub’s **Download ZIP** contains the whole repository. Only the build output has `manifest.json` at the root, as Firefox expects.

## Support

If a problem persists after [troubleshooting](testing.md#troubleshoot-a-check), [open an issue](https://github.com/saritghosh2000/PageCue/issues). Include your Firefox and PageCue versions, operating system, and steps to reproduce the issue with a public example.

## License

PageCue is available under the [MIT License](LICENSE).
