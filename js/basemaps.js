// ============================================================================
// BASEMAPS
//
// The background maps. Only one is shown at a time. The list is in
// js/config.js, section 1. There are two kinds:
//
//   tiles    ready-made pictures, drawn by Leaflet itself
//   vector   map shapes drawn in the browser by MapLibre, a second map library.
//            This allows our own colors (VECTOR_COLORS below) and stays sharp
//            on every screen. MapLibre is large, so it is only downloaded the
//            first time this background is needed.
// ============================================================================

import { MAP } from "./config.js";


// ============================================================================
// 1. COLORS OF THE VECTOR MAP
//
// Calm colors, like the transit layer of a phone map app: the land is nearly
// white and the roads are pale, so the routes are the strongest lines.
// ============================================================================

const VECTOR_COLORS = {
    land: "#F6F5F1",
    park: "#D6ECC9",
    water: "#AEDAF0",
    road: "#FFFFFF",
    roadEdge: "#DEDCD6",
    highway: "#FCE9B8",
    highwayEdge: "#EBD9AC"
};

// Goes through the layers of the map style and replaces their colors.
function recolor(style) {

    const colors = VECTOR_COLORS;

    style.layers = style.layers.filter(({ id }) =>
        // Shops, one-way arrows, county lines and railways would be clutter:
        // this map draws its own county lines and rail lines
        !/^(poi|road_oneway|boundary_3|.*railway|highway-name-path)/.test(id));

    style.layers.forEach(layer => {

        const { id, type } = layer;
        const paint = layer.paint ??= {};

        if (type === "background") {
            paint["background-color"] = colors.land;
        } else if (type === "fill" && /^(park|landcover-grass)/.test(id)) {
            paint["fill-color"] = colors.park;
        } else if (type === "fill" && /^landuse-(hospital|school|commercial|industrial)/.test(id)) {
            paint["fill-color"] = "#EFEDE8";
        } else if (id === "water") {
            paint["fill-color"] = colors.water;
        } else if (type === "line" && id.startsWith("waterway")) {
            paint["line-color"] = colors.water;
        } else if (type === "line" && /^(highway|bridge|tunnel)/.test(id) && !id.includes("path")) {
            const isEdge = id.endsWith("casing");
            paint["line-color"] = id.includes("motorway")
                ? (isEdge ? colors.highwayEdge : colors.highway)
                : (isEdge ? colors.roadEdge : colors.road);
        }
    });

    return style;
}


// ============================================================================
// 2. LOADING MAPLIBRE
// ============================================================================

const addToPage = element => new Promise((resolve, reject) => {
    element.onload = resolve;
    element.onerror = () => reject(new Error("Could not load " + (element.src || element.href)));
    document.head.appendChild(element);
});

const addScript = src => addToPage(Object.assign(document.createElement("script"), { src }));

async function createVectorLayer({ style, attribution }) {

    await addToPage(Object.assign(document.createElement("link"),
        { rel: "stylesheet", href: MAP.maplibre.css }));
    await addScript(MAP.maplibre.js);
    await addScript(MAP.maplibre.leafletPlugin);

    const response = await fetch(style);

    if (!response.ok) {
        throw new Error("Could not load the map style: " + response.status);
    }

    return L.maplibreGL({ style: recolor(await response.json()), attribution, interactive: false });
}


// ============================================================================
// 3. SWITCHING BETWEEN BASEMAPS
// ============================================================================

export function createBasemaps(map) {

    const first = MAP.basemaps[0].id;
    const ready = {};          // each basemap's layers, made when first needed
    const listeners = [];

    let current = null;        // the basemap that was asked for
    let shown = [];            // the layers on the map right now
    let chosenByUser = false;

    function layersOf({ layers, vector }) {
        return vector
            ? createVectorLayer(vector).then(layer => [layer])
            : Promise.resolve(layers.map(({ url, ...options }) =>
                L.tileLayer(url, { maxZoom: MAP.maxZoom, ...options })));
    }

    function show(id) {

        if (id === current) {
            return;
        }

        current = id;
        ready[id] ??= layersOf(MAP.basemaps.find(basemap => basemap.id === id));

        // The old background stays until the new one is ready
        ready[id].then(layers => {

            if (current === id) {
                shown.forEach(layer => map.removeLayer(layer));
                layers.forEach(layer => layer.addTo(map));
                shown = layers;
            }

        }).catch(error => {

            // For example no connection, or a browser without 3D graphics
            console.warn("Background map not available:", error);
            delete ready[id];

            if (current === id && id !== first) {
                show(first);
            }
        });

        listeners.forEach(listener => listener());
    }

    show(first);

    return {
        options: MAP.basemaps,
        current: () => current,
        onChange: listener => listeners.push(listener),

        // A background button was clicked
        choose: id => { chosenByUser = true; show(id); },

        // A view asks for its background; ignored once someone has picked one
        suggest: id => chosenByUser || show(id)
    };
}
