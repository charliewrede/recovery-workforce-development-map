// ============================================================================
// LAYERS
//
// Loads the GeoJSON files and turns every entry of LAYERS (js/config.js)
// into a Leaflet layer.
//
// CONTENTS
//   1. Loading the data ..... loadLayerData()
//   2. Colors ............... riskColor()
//   3. Symbols .............. symbolHtml()
//   4. Layer builders ....... one function per layer "type"
//   5. Building all layers .. createLayers()
// ============================================================================

import {
    DATA_FOLDER,
    LAYERS,
    POPUP_PANE,
    RISK_SCALE,
    NO_DATA_COLOR,
    TOP_TRACTS,
    GAP_COLORS,
    GAP_OTHER
} from "./config.js";

import { createRoutes, createStations, createZones } from "./transit.js";

import { createPopupBuilder } from "./popups.js";


// ============================================================================
// 1. LOADING THE DATA
// ============================================================================

// Downloads one GeoJSON file from the Data folder.
function loadGeoJSON(file) {

    return fetch(DATA_FOLDER + file).then(response => {

        if (!response.ok) {
            throw new Error("Could not load " + file + ": " + response.status);
        }

        return response.json();
    });
}

// Downloads every file named in LAYERS, all at the same time.
// Returns the data keyed by layer id:  { censusTracts: {...}, hospitals: {...} }
export function loadLayerData() {

    const layersWithFiles = LAYERS.filter(config => config.file);

    return Promise
        .all(layersWithFiles.map(config => loadGeoJSON(config.file)))
        .then(files => {

            const data = {};

            layersWithFiles.forEach((config, index) => {
                data[config.id] = files[index];
            });

            return data;
        });
}


// ============================================================================
// 2. COLORS
// ============================================================================

// Returns the color for a 0-1 risk score (see RISK_SCALE in config.js).
export function riskColor(score) {

    if (score === null || score === undefined || isNaN(score)) {
        return NO_DATA_COLOR;
    }

    return RISK_SCALE
        .find(step => step.above === null || score > step.above)
        .color;
}


// ============================================================================
// 3. SYMBOLS
// ============================================================================

// HTML for one colored shape. Used for the map markers here and for the
// layer list in js/sidebar.js, so the two always match.
export function symbolHtml(color, shape, size = 16) {

    return (
        '<span class="symbol protective-shape-' + shape + '" ' +
        'style="--marker-color:' + color + ';width:' + size + 'px;height:' + size + 'px"></span>'
    );
}


// ============================================================================
// 4. LAYER BUILDERS
//
// Each builder receives a layer's settings (its entry in LAYERS) and its
// GeoJSON data, and returns a Leaflet layer.
// ============================================================================

// Attaches the layer's popup to each feature, if the layer has one.
function popupBinder(config) {

    const buildPopup = createPopupBuilder(config.popup);

    return function (feature, layer) {
        layer.bindPopup(buildPopup(feature), { pane: POPUP_PANE });
    };
}

// ---- "riskPolygons": polygons colored by a 0-1 score (census tracts) -------

function createRiskPolygons(config, data) {

    // Flag the highest-scoring tracts so they get their own color.
    // This must happen before the layer is created.
    data.features
        .filter(feature => Number.isFinite(feature.properties[config.scoreField]))
        .sort((a, b) =>
            Number(b.properties[config.scoreField]) -
            Number(a.properties[config.scoreField])
        )
        .slice(0, TOP_TRACTS.count)
        .forEach(feature => {
            feature.properties.isTopFiveSVI = true;
        });

    const sviColor = ({ properties }) => properties.isTopFiveSVI
        ? TOP_TRACTS.color
        : riskColor(properties[config.scoreField]);

    const tracts = L.geoJSON(data, {
        pane: config.pane,
        style: feature => ({ ...config.style, fillColor: sviColor(feature) }),
        onEachFeature: popupBinder(config)
    });

    // Used by the views (js/sidebar.js) to recolor the tracts
    tracts.colorBy = (mode, fillOpacity) => tracts.setStyle(feature => ({
        fillOpacity,
        fillColor: mode === "gaps" ? gapColor(feature.properties) : sviColor(feature)
    }));

    // Pointing at a tract outlines it. There is only ONE outline, which moves
    // from tract to tract, so a border can never be left behind.
    const outline = L.geoJSON(null, {
        pane: "highlightPane",
        interactive: false,
        style: { color: "#0F172A", weight: 2.5, opacity: 1, fill: false }
    });

    const clear = () => outline.clearLayers();

    tracts.on("mouseover", ({ layer }) => {
        clear();
        outline.addData(layer.feature);
    });

    tracts.on("mouseout", clear);

    tracts.on("add", () => {
        outline.addTo(tracts._map);

        // Also when the mouse leaves the map altogether
        tracts._map.on("mouseout", clear);
    });

    tracts.on("remove", () => {
        clear();
        outline.remove();
    });

    return tracts;
}

// The "Transit gaps" entry for a tract, or undefined when its SVI is not high.
export const gapEntry = tract => tract.SVI > RISK_SCALE[0].above
    ? GAP_COLORS.find(({ service }) => service.includes(tract.SERVICE))
    : undefined;

const gapColor = tract => (gapEntry(tract) || GAP_OTHER).color;

const isMetro = feature => feature.properties.region === "Metro Denver";

// ---- "outline": boundaries in one fixed style ------------------------------

function createOutline(config, data) {

    const bindPopup = config.popup ? popupBinder(config) : null;

    const labels = [];

    const shapes = L.geoJSON(data, {
        pane: config.pane,
        style: config.style,
        smoothFactor: config.style.smoothFactor ?? 1,
        onEachFeature: function (feature, layer) {

            if (bindPopup) {
                bindPopup(feature, layer);
            }

            // Optional name label
            const name = feature.properties && feature.properties[config.labelField];

            if (config.labelField && name) {
                // Leaflet would use the middle of the first piece of the
                // county, which can be a tiny one, so the data gives the spot
                const [lng, lat] = feature.properties.label_at.split(",").map(Number);

                labels.push(L.marker([lat, lng], {
                    pane: "labelPane",
                    interactive: false,
                    icon: L.divIcon({

                        // Metro counties are small, so css/styles.css hides their
                        // names until the map is zoomed in
                        className: "area-label" + (isMetro(feature) ? " area-label-metro" : ""),
                        html: "<span>" + name + "</span>",
                        iconSize: [0, 0]
                    })
                }));
            }
        }
    });

    return L.layerGroup([shapes, ...labels]);
}

// ---- "mask": fades everything outside the regions --------------------------
// A pale sheet over the whole map with holes cut out for the regions, so that
// the eye goes to the regions first.

function createMask(config, data) {

    const world = [[-85, -180], [-85, 180], [85, 180], [85, -180]];

    const holes = data.features.flatMap(({ geometry }) =>
        (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates)
            .map(rings => rings[0].map(([lng, lat]) => [lat, lng])));

    return L.polygon([world, ...holes], {
        ...config.style,
        pane: config.pane,
        interactive: false,
        stroke: false
    });
}

// ---- "symbolPoints": one colored shape per point ---------------------------

function createSymbolPoints(config, data) {

    const pane = config.pane || "pointPane";
    const size = config.size || 16;

    // Every point in a layer looks the same, so one icon is shared by all.
    const icon = L.divIcon({
        className: "protective-div-icon",
        html: symbolHtml(config.color, config.shape, size),
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        popupAnchor: [0, -size / 2]
    });

    const points = L.geoJSON(data, {
        pane,
        pointToLayer: (feature, latlng) => L.marker(latlng, { pane, icon }),
        onEachFeature: popupBinder(config)
    });

    return config.minZoom ? showWhenZoomedIn(points, config.minZoom) : points;
}

// Layers with many points (stops, schools) would bury the map and slow it
// down. This keeps on the map only the points that are inside the current
// view, and only once it is zoomed in far enough.
function showWhenZoomedIn(points, minZoom) {

    const markers = points.getLayers();
    const shown = L.layerGroup();

    function refresh() {

        const zoom = shown._map.getZoom();
        const view = shown._map.getBounds().pad(0.15);

        markers.forEach(marker => {

            const needed = isMetro(marker.feature) ? minZoom.metro : minZoom.rural;

            if (zoom >= needed && view.contains(marker.getLatLng())) {
                shown.addLayer(marker);
            } else if (!marker.isPopupOpen()) {
                shown.removeLayer(marker);
            }
        });
    }

    shown.on("add", () => { shown._map.on("moveend", refresh); refresh(); });
    shown.on("remove", () => shown._map.off("moveend", refresh));

    return shown;
}

// Which builder handles which layer type.
const BUILDERS = {
    riskPolygons: createRiskPolygons,
    outline: createOutline,
    mask: createMask,
    routes: createRoutes,
    stations: createStations,
    zones: createZones,
    symbolPoints: createSymbolPoints
};


// ============================================================================
// 5. BUILDING ALL LAYERS
// ============================================================================

// Builds every layer in LAYERS.
// Returns them keyed by id:  { censusTracts: <layer>, hospitals: <layer>, ... }
export function createLayers(data) {

    const layers = {};

    LAYERS.forEach(config => {

        layers[config.id] = BUILDERS[config.type](config, data[config.id]);

    });

    return layers;
}
