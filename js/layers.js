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
//   6. Hover highlight ...... addHoverResponse()
// ============================================================================

import {
    DATA_FOLDER,
    LAYERS,
    POPUP_PANE,
    RISK_SCALE,
    NO_DATA_COLOR,
    TOP_TRACTS
} from "./config.js";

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

    return L.geoJSON(data, {
        pane: config.pane,
        style: feature => ({
            ...config.style,
            fillColor: feature.properties.isTopFiveSVI
                ? TOP_TRACTS.color
                : riskColor(feature.properties[config.scoreField])
        }),
        onEachFeature: popupBinder(config)
    });
}

const isMetro = feature => feature.properties.region === "Metro Denver";

// ---- "outline": boundaries in one fixed style ------------------------------

function createOutline(config, data) {

    const bindPopup = config.popup ? popupBinder(config) : null;

    return L.geoJSON(data, {
        pane: config.pane,
        style: config.style,
        onEachFeature: function (feature, layer) {

            if (bindPopup) {
                bindPopup(feature, layer);
            }

            // Optional name label
            const name = feature.properties && feature.properties[config.labelField];

            if (config.labelField && name) {
                layer.bindTooltip(name, {
                    permanent: true,
                    direction: "center",

                    // Metro counties are small, so css/styles.css hides their
                    // names until the map is zoomed in
                    className: "area-label" + (isMetro(feature) ? " area-label-metro" : ""),
                    pane: "labelPane",
                    opacity: 1,
                    interactive: false
                });
            }
        }
    });
}

// ---- "lines": bus and rail routes ------------------------------------------

function createLines(config, data) {

    // A wider white line underneath keeps the route readable on dark tracts.
    // It must be created first: Leaflet draws a group in order of creation.
    const edge = L.geoJSON(data, {
        pane: config.pane,
        interactive: false,
        style: { color: "#FFFFFF", weight: config.style.weight + 3, opacity: 0.9 }
    });

    const routes = L.geoJSON(data, {
        pane: config.pane,
        style: config.style,
        onEachFeature: popupBinder(config)
    });

    addHoverResponse(routes);

    return config.noEdge ? routes : L.layerGroup([edge, routes]);
}

// ---- "zones": striped areas (on-demand transit) ----------------------------

function createZones(config, data) {

    return L.geoJSON(data, {
        pane: config.pane,

        // The stripes come from the "transit-zone" class in css/styles.css.
        // Only the edge of a zone reacts to the mouse, so that the census
        // tracts underneath can still be clicked.
        style: feature => ({
            ...config.style,
            className: feature.geometry.type.includes("Polygon") ? "transit-zone" : "",
            weight: feature.geometry.type.includes("Polygon") ? config.style.weight : 5
        }),
        onEachFeature: popupBinder(config)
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

    addHoverResponse(points);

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
    lines: createLines,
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

        // Lines and points add their own hover response above
        if (config.hover !== false && ["riskPolygons", "zones"].includes(config.type)) {
            addHoverResponse(layers[config.id]);
        }
    });

    return layers;
}


// ============================================================================
// 6. HOVER HIGHLIGHT
//
// Makes each feature react when the mouse moves over it. What "react" means
// depends on how the feature is drawn.
// ============================================================================

function addHoverResponse(layerGroup) {

    layerGroup.eachLayer(function (layer) {

        // ---- Circle markers: grow slightly -----------------------
        if (
            typeof layer.setRadius === "function" &&
            typeof layer.getRadius === "function"
        ) {
            const originalRadius = layer.getRadius();
            const originalWeight = layer.options.weight;

            layer.on("mouseover", function () {
                this.setRadius(originalRadius + 2);
                this.setStyle({ weight: 2 });
            });

            layer.on("mouseout", function () {
                this.setRadius(originalRadius);
                this.setStyle({ weight: originalWeight });
            });

            return;
        }

        // ---- Polygons and lines: thicker outline, brought to front ---
        if (typeof layer.setStyle === "function" && layer.options) {

            const originalWeight = layer.options.weight;
            const originalFillOpacity = layer.options.fillOpacity;

            layer.on("mouseover", function () {

                this.setStyle({
                    weight: Math.max(Number(originalWeight) || 1, 1) + 2,
                    fillOpacity:
                        originalFillOpacity !== undefined
                            ? Math.min(Number(originalFillOpacity), 1)
                            : undefined
                });

                if (this.bringToFront) {
                    this.bringToFront();
                }
            });

            layer.on("mouseout", function () {
                this.setStyle({
                    weight: originalWeight,
                    fillOpacity: originalFillOpacity
                });
            });

            return;
        }

        // ---- Symbol markers: scale up 15% ---------------------
        if (typeof layer.getElement === "function") {

            layer.on("mouseover", function () {

                const element = this.getElement();

                if (element) {
                    element.style.transformOrigin = "center center";
                    element.style.transform += " scale(1.15)";
                    element.style.transition = "transform 0.12s ease";
                }
            });

            layer.on("mouseout", function () {

                const element = this.getElement();

                if (element) {
                    element.style.transform =
                        element.style.transform.replace(" scale(1.15)", "");
                }
            });
        }
    });
}
