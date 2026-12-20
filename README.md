# Recovery Workforce Development Map

An interactive map of social vulnerability, transit, and employment, education
and treatment resources in three Colorado regions: the San Luis Valley,
Southeast Colorado and Metro Denver (19 counties).

**Live map:** https://charliewrede.github.io/recovery-workforce-development-map/

## Opening the map on your computer

Open this folder in VS Code and start **Live Server** (right-click `index.html`,
then "Open with Live Server"). Double-clicking `index.html` will not work,
because browsers block a page opened that way from loading its data files.

The address search uses a Geoapify key that only accepts requests from approved
websites. To use it on your computer or a new site, add that address to the
key's allowed origins in your Geoapify account, or put another key in
`js/config.js`, section 3.

## What to edit

| To change...                                          | Edit                 |
|-------------------------------------------------------|----------------------|
| Colors, symbols, popup rows                           | `js/config.js`       |
| The view buttons and which layers each one turns on   | `js/config.js`, 4b   |
| How transit lines and badges are drawn                | `js/transit.js`      |
| The background maps and the colors of the "Map" one   | `js/basemaps.js`     |
| The "i" button text and the source list               | `js/descriptions.js` |
| Title and introduction                                | `index.html`         |
| The look of the sidebar, popups and legend            | `css/styles.css`     |

If a change does not appear, raise every `?v=3` in `index.html` to `?v=4`.

## Updating the data

    python3 scripts/build_data.py --refresh

This downloads the latest transit schedules, schools and boundaries and rewrites
the files in `Data/`. It needs Python with `geopandas`. It also reads hospitals,
workforce and treatment files from two other projects, `DPS_Leaflet` and
`Gateway2Work-Resource-Navigation-Map`, which must be in your Downloads folder.
Update those files first if you want newer hospitals or treatment centers.

Transit schedules change several times a year, so refresh before sharing the map.
Mountain Valley Transit publishes no data file. Its one running service
(Antonito to Alamosa) is written into the script by hand; check
https://mountainvalleytransit.com for changes.

## Known gaps

- Vulnerability scores are CDC's 2022 index, ranked within Colorado. They are not
  the same as the scores on the Denver map, which rank Denver tracts only.
- Treatment centers without a published address are missing.
- The program plan does not say which partner clinics will host the pilot, so all
  of their locations are mapped. Partner sites are set in `scripts/build_data.py`.
- Rides limited to certain clients (Medicaid, veterans, human services) are not shown.
- Fully online public schools are left out.
