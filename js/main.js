// ============================================================================
// MAIN
//
// The starting point. This file runs the steps that build the map, in order,
// using the other files in this folder.
//
//   config.js ........ what is on this map (layers, colors, popups)
//   descriptions.js .. the user guide, the text behind the "i" buttons, and the sources
//   basemaps.js ...... the background maps
//   layers.js ........ loads the data and draws the layers
//   transit.js ....... draws routes, stations and ride-by-phone zones
//   popups.js ........ builds popup text
//   sidebar.js ....... fills in the sidebar
//   search.js ........ the address search box
//
// STEPS
//   1. Create the map
//   2. Create the panes (drawing order)
//   3. Add the basemaps
//   4. Fill in the parts of the sidebar that do not need data
//   5. Load the data, then build everything that depends on it
// ============================================================================

import { MAP, PANES, LAYERS } from "./config.js";

import { createBasemaps } from "./basemaps.js";
import { loadLayerData, createLayers } from "./layers.js";
import {
    addRegions,
    addViews,
    addBasemapButtons,
    addLayerList,
    addLegend,
    addSources,
    addGuide,
    addPanelButton
} from "./sidebar.js";
import { addAddressSearch } from "./search.js";


// ============================================================================
// 1. CREATE THE MAP
// ============================================================================

const map = L.map("map", {
    zoomControl: false,
    maxZoom: MAP.maxZoom
}).setView(MAP.center, MAP.zoom);

L.control.zoom({ position: "topright" }).addTo(map);
L.control.scale({ position: "bottomright", metric: false }).addTo(map);

// Keep popup widths readable
L.Popup.mergeOptions({ maxWidth: MAP.popupMaxWidth });


// ============================================================================
// 2. CREATE THE PANES
// A higher zIndex is drawn on top of a lower one.
// ============================================================================

PANES.forEach(pane => {

    const element = map.createPane(pane.name);

    element.style.zIndex = pane.zIndex;

    // Lets mouse clicks pass through to whatever is underneath
    if (pane.clickThrough) {
        element.style.pointerEvents = "none";
    }
});


// ============================================================================
// 3. ADD THE BASEMAPS
// ============================================================================

const basemaps = createBasemaps(map);


// ============================================================================
// 4. FILL IN THE PARTS OF THE SIDEBAR THAT DO NOT NEED DATA
// ============================================================================

addBasemapButtons(basemaps);
addSources();
addGuide();

const panel = addPanelButton(map);

// On a phone, choosing an address closes the sidebar to reveal the map
addAddressSearch(map, document.getElementById("search"), panel.close);


// ============================================================================
// 5. LOAD THE DATA, THEN BUILD EVERYTHING THAT DEPENDS ON IT
// ============================================================================

loadLayerData()
    .then(function (data) {

        // "layers" holds every layer by id, e.g. layers.hospitals
        const layers = createLayers(data);

        // ---- Region buttons; also zooms to fit all three regions -----------

        addRegions(map, data, panel.close);

        // ---- Show the starting layers --------------------------------------

        LAYERS
            .filter(config => config.visible)
            .forEach(config => layers[config.id].addTo(map));

        // Metro county names only fit once zoomed in (css/styles.css)
        // and badges shrink to icons when the map is far out
        const refreshLabels = () => {
            map.getContainer().classList.toggle("zoomed-out", map.getZoom() < 10);
            map.getContainer().classList.toggle("zoomed-mid", map.getZoom() < 9);
            map.getContainer().classList.toggle("zoomed-far", map.getZoom() < 8);
        };

        map.on("zoomend", refreshLabels);
        refreshLabels();

        // ---- Fill in the rest of the sidebar -------------------------------

        addLayerList(map, layers, data);
        addLegend(map, layers, data);

        // Last, because it switches on the first view's layers
        addViews(map, layers, data, basemaps);
    })
    .catch(function (error) {

        console.error("ERROR LOADING MAP DATA:", error);

        document.getElementById("layers").innerHTML =
            '<div class="hint">The map data could not be loaded. Try refreshing the page.</div>';
    });
