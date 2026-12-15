# Testing PageCue

Use this guide to try PageCue on desktop Firefox or Android and verify that a rule sends the alert you expect. For everyday setup and permanent installation, see the [PageCue README](README.md).

## Load a temporary build on desktop Firefox

1. Open `about:debugging#/runtime/this-firefox` in Firefox.
2. Click **Load Temporary Add-on** and select [extension/manifest.json](extension/manifest.json).
3. Open `about:addons`. In the **PageCue** menu (`…`), select **Options** or **Preferences**.
4. After editing the source, return to `about:debugging` and click **Reload** beside PageCue. Firefox removes temporary installations when it restarts.

## Run a check

1. Open the target page in a regular tab and sign in if needed. [Add the website](README.md#add-a-website) and [save an alert rule](README.md#configure-alert-rules). For a ten-second interval, leave **Minutes** blank and enter **10** in **Seconds**.
2. Scroll to **Testing** below the website settings. Select the site in **Website to test**. This dropdown works independently of the website you’re editing.
3. Click **Check selected website now**. PageCue opens the saved page and checks every enabled rule for that website.
4. Read **Latest check result**. The result and timestamp update automatically. Manual and scheduled checks use the same saved readings.

## Verify a rule

### Check a comparison and its notification

1. Find a phrase visible on the page, such as `In stock`. Choose **Text on the page** and **Contains**, then enter the phrase in **Comparison text**.
2. Save the rule and run a check. Look for **matched** and a Firefox notification. A manual check can alert again while the phrase is present.
3. To try **Does not contain**, enter a phrase you know is absent. This condition can match on the first readable check.

### Check that text disappears

1. Use a page you can edit. Put a phrase such as `Registration closed` on the page and save a **Text disappears after being seen** rule for that phrase.
2. Run a check while the phrase is visible. **Text seen** confirms that PageCue found it. This first sighting is silent.
3. Remove the phrase from the page, leaving other readable text in place. Save the page and run another check. Expect one alert and **Text absent**.
4. Check again while the phrase is absent. The next alert requires the phrase to reappear and disappear again.

If the first check says **Waiting to see the text for the first time**, PageCue has yet to see the phrase. Repeated checks of the same static page will keep that result.

### Check a field or table column for changes

1. On a page you can edit, choose **Labeled field** or **Table column** and enter the visible label or column heading.
2. Choose **Changes from the previous check**, save the rule and run a check. **Baseline saved** means PageCue has a value to compare against.
3. Change a field or one table cell, save the page and check again. For example, change a stock count from `12` to `9`. Look for **12 → 9** in the result and notification. A table alert also identifies the first changed row.
4. Check again with the same values. Expect **Unchanged**.

## Troubleshoot a check

- **Page exceeded the scan limit** means PageCue stopped to keep the browser responsive. Try a smaller page or fewer rows per page. A scan allows up to 40,000 elements and text nodes combined, 2 million text characters and 3,000 stored table rows across rules. Work and reading size limits also apply.
- **Page is still loading** means the page was still marked busy on the last sample. Check whether the website loads normally in a regular tab.

- **Page loaded · No rules configured** means Firefox reached the page. Add a rule to receive an alert.
- **Section heading not found** means PageCue couldn’t find that heading. Check the wording or clear **Section heading** to search the whole page.
- **Target unavailable** can mean a label is ambiguous, the page is still loading, or the table layout is unsupported.
- If the page redirects, open it in a regular tab, sign in and save the final URL. Allow PageCue access to the destination website.
- **Notification requested** means Firefox accepted the request. If you see no banner, check the device’s notification settings for Firefox.

## Test on Firefox for Android

Install PageCue separately in the Firefox app you’re testing. Sign in to the website in that app before running a check.

### Test development builds in Firefox Nightly

Firefox Nightly for Android can load your own unsigned build from a file. This route works without Mozilla signing or USB debugging. Use Nightly alongside regular Firefox as your test browser. [Mozilla's Android add-on testing guidance](https://discourse.mozilla.org/t/is-add-on-loading-from-file-possible-in-firefox-for-android-139-0-4/144353/2)

1. Install **Firefox Nightly for Developers** from Google Play.
2. In Nightly, open `about:config` and set `xpinstall.signatures.required` to `false` for this test browser. [Mozilla's unsigned add-on test instructions](https://extensionworkshop.com/documentation/develop/test-permission-requests/)
3. [Build the extension](README.md#build-the-extension). Make a copy of the ZIP in `artifacts/` with an `.xpi` extension and put it in the phone's **Download** folder. Keep the archive intact.
4. In Nightly, open **Settings → About Firefox Nightly** and tap the Firefox logo five times. Go back to **Settings → Install Extension from File**, select the `.xpi`, and tap **Add**. [Mozilla's install-from-file guide](https://extensionworkshop.com/documentation/publish/install-self-distributed/#install-add-on-from-file-on-android)

For each new test build, bump the version in `extension/manifest.json`, rebuild the ZIP, and install the new `.xpi` over the existing copy. Keep the same add-on ID.

### Check background notifications

1. Allow notifications for Firefox Nightly in Android settings. Set a short interval and choose a rule that currently matches.
2. Keep Nightly on screen for two checks. Confirm that **Latest check result** updates and a notification appears.
3. Switch apps or lock the phone for several intervals, then return to PageCue. A check time between leaving and returning confirms that a check ran in the background.
4. If the time advances and PageCue reports **Notification requested**, check Android's notification settings for Nightly. If the time stops advancing, check the phone's battery settings.

Android may delay checks even when Firefox appears in the recent-apps list. [Android background limits](https://developer.android.com/training/monitoring-device-state/doze-standby)

On Honor phones, search Settings for **App launch**, select **Firefox Nightly**, turn off **Manage automatically**, and turn on **Run in background**. [Honor's background app guide](https://www.honor.com/uk/support/content/en-us00406916/)

On the tested Honor 90, background alerts resumed after disabling battery optimization for Firefox Nightly. In Settings, search for **Battery optimization**, select **All apps → Firefox Nightly**, then choose **Don't allow** to exempt Nightly from battery optimization. [Honor's battery optimization instructions](https://www.honor.com/uk/support/content/en-us00406916/)

### Temporary USB test

Install Firefox on the phone and Android Platform Tools on the laptop. Enable USB debugging on the phone and **Remote debugging via USB** in Firefox. Connect the phone, approve the debugging connection, and leave a Firefox tab open. From this directory, run the following command with the serial shown by `adb devices`. [Mozilla's USB debugging workflow](https://extensionworkshop.com/documentation/develop/developing-extensions-for-firefox-for-android/)

```powershell
npx web-ext run --source-dir extension -t firefox-android --adb-device DEVICE_SERIAL --firefox-apk org.mozilla.firefox
```

Allow Firefox notifications on the phone and try the add-on with Firefox open, then with the phone idle. Android may delay or skip background checks.
