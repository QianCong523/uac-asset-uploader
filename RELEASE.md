# Release Notes

## v0.1.0

Initial public release of `Google Ads YouTube Batch Uploader`.

## Summary

This Chrome extension helps batch-select YouTube video assets on `ads.google.com` pages by automating repetitive in-page actions.

Key capabilities:

- Paste multiple YouTube links and process them sequentially
- Open the media picker and switch to the YouTube search flow
- Match and select search results for each link
- Optionally click the final save button automatically
- Stop a running batch at any time
- Adjust selectors and interval values from the settings page

## Packaging

This project is a Manifest V3 Chrome extension and does not require a build step.

Files included in release:

- `manifest.json`
- `background.js`
- `content.js`
- `popup.html`
- `popup.js`
- `popup.css`
- `options.html`
- `options.js`
- `options.css`
- `assets/`
- `icons/`
- `README.md`
- `LICENSE`

## Installation

1. Open `chrome://extensions/`
2. Enable `Developer mode`
3. Click `Load unpacked`
4. Select the project directory

## Compatibility

- Browser: Google Chrome with support for Manifest V3 and Side Panel
- Target site: `https://ads.google.com/*`

## Permissions

- `activeTab`
- `storage`
- `scripting`
- `tabs`
- `sidePanel`
- Host permission: `https://ads.google.com/*`

## Known Limitations

- The extension depends on the current Google Ads DOM structure
- Selector values may need adjustment after Google Ads UI updates
- Only YouTube links from supported hosts are accepted
- This tool automates browser interactions and does not use the official Google Ads API

## Publishing Notes

- Review the extension behavior in a test Google Ads account before wider use
- Confirm the extension name, icons, screenshots, and store copy before packaging for distribution
- If you plan to publish to the Chrome Web Store, prepare a privacy disclosure and store listing assets
