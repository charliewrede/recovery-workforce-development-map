// ============================================================================
// TRANSIT
//
// Draws the transit network. Each view picks one of three looks:
//
//   "quiet"  thin dark lines that leave the attention on the census tracts
//   "color"  the same, but with the rail lines in their own colors
//   "map"    a transit map like the ones in phone map apps: routes in their
//            own colors, shared rail track drawn side by side, stations,
//            route numbers on the streets
//
// Settings are in js/config.js.
//
// CONTENTS
//   1. Helpers .............. serviceLevel(), colors, onZoom()
//   2. Side-by-side rail .... addLanes()
//   3. Routes ............... createRoutes()
//   4. Badges and numbers ... routeBadges(), createNumbers()
//   5. On-demand zones ...... createZones()
//   6. Rail stations ........ createStations()
// ============================================================================

import { SERVICE_LEVELS, POPUP_PANE } from "./config.js";
import { createPopupBuilder } from "./popups.js";


// ============================================================================
// 1. HELPERS
// ============================================================================

// Frequent, regular or limited, from the number of trips on a weekday.
export function serviceLevel(feature) {
    const trips = feature.properties.weekday_trips || 0;
    return SERVICE_LEVELS.find(level => trips >= level.minTrips);
}

// Bus routes outside Metro Denver are few, so they are always shown.
const isRural = feature => feature.properties.agency === "The SLV Freedom Company";

// "#RRGGBB" as three numbers, and how bright it looks (0 black - 255 white)
const rgb = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
const brightness = ([r, g, b]) => r * 0.299 + g * 0.587 + b * 0.114;

// Black or white text, whichever is easier to read on "color"
const textColor = color => brightness(rgb(color)) > 150 ? "#0F172A" : "#FFFFFF";

// A few small operators use colors too pale to see on a map; darkens those.
function lineColor(color) {
    const parts = rgb(color);
    const factor = Math.min(1, 150 / brightness(parts));
    return "rgb(" + parts.map(part => Math.round(part * factor)).join(",") + ")";
}

// Runs "update" when a layer appears and whenever the map moves after that
// ("zoomend" or "moveend"). Returns a function that runs it on request.
function onMap(group, event, update) {

    let map = null;
    const run = () => map && update(map);

    group.on("add", () => {
        map = group._map;
        map.on(event, run);
        run();
    });

    group.on("remove", () => {
        map.off(event, run);
        map = null;
    });

    return run;
}


// ============================================================================
// 2. SIDE-BY-SIDE RAIL
//
// Several rail lines use the same track. The data gives every point a "lane"
// (worked out by scripts/build_data.py, stored where GeoJSON keeps altitude,
// so Leaflet reads it as "alt"). Here each line is moved sideways by its lane
// times the line width, so the lines run next to each other at every zoom.
// ============================================================================

function addLanes(layer) {

    const project = layer._projectLatlngs;

    // Leaflet calls this to turn map coordinates into screen pixels
    layer._projectLatlngs = function (latlngs, result, bounds) {

        project.call(this, latlngs, result, bounds);

        const width = this.options.laneWidth;

        if (width && latlngs[0] instanceof L.LatLng) {
            result.push(shiftSideways(result.pop(), latlngs.map(({ alt }) => (alt || 0) * width)));
        }
    };
}

// Moves each pixel point to the right of the direction of travel.
function shiftSideways(points, distances) {

    // Direction from one point to another, with length 1
    const direction = (a, b) => {
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        return length ? { x: (b.x - a.x) / length, y: (b.y - a.y) / length } : null;
    };

    return points.map((point, i) => {

        const before = i > 0 ? direction(points[i - 1], point) : null;
        const after = i < points.length - 1 ? direction(point, points[i + 1]) : null;
        const a = before || after;
        const b = after || before;

        if (!a || !distances[i]) {
            return point;
        }

        // At a bend, halfway between the two directions, and a little further
        // out so that the lines keep an even distance
        const x = a.x + b.x;
        const y = a.y + b.y;
        const size = Math.hypot(x, y) || 1;
        const stretch = Math.min(2 / size, 1.5);

        return L.point(
            point.x - (y / size) * distances[i] * stretch,
            point.y + (x / size) * distances[i] * stretch
        );
    });
}


// ============================================================================
// 3. ROUTES
// ============================================================================

// Lines get thicker as the map zooms in.
const zoomFactor = zoom =>
    zoom < 9 ? 0.65 : zoom < 11 ? 0.85 : zoom < 13 ? 1 : zoom < 15 ? 1.35 : 1.8;

// Pointing at a route singles it out: the others fade. Only one route is
// singled out at a time, and moving on clears the last one, so a route can
// never stay singled out. The CSS is in css/styles.css, section 7.
let focused = null;

function focusRoute(map, path) {

    focused?.classList.remove("is-route-focus");
    focused = path || null;
    focused?.classList.add("is-route-focus");
    map.getContainer().classList.toggle("route-focus", Boolean(focused));
}

export function createRoutes(config, data) {

    const buildPopup = createPopupBuilder(config.popup);
    const isRail = config.badges === "rail";
    let look = "quiet";
    let wanted = null;         // picks the routes to show even when zoomed out

    // How a route is drawn at this zoom level. Weight 0 hides it.
    function style(feature, zoom) {

        const level = serviceLevel(feature);
        const hidden = config.byService && !isRural(feature) && zoom < level.minZoom && !wanted?.(feature);

        const base = look === "color" && isRail
            ? { ...config.color, dashArray: null, color: feature.properties.color }
            : look !== "map"
            ? {
                dashArray: null,
                ...(config.byService ? level.quiet : config.quiet),
                ...(look === "color" ? config.color : {})
            }
            : {
                ...config.style,
                dashArray: null,
                ...(config.byService ? level.map : {}),
                color: isRail ? feature.properties.color : lineColor(feature.properties.color)
            };

        return { ...base, weight: hidden ? 0 : base.weight * zoomFactor(zoom) };
    }

    const draw = options => L.geoJSON(data, { pane: config.pane, ...options });

    // Three copies of each route, bottom to top:
    //   casing   a white edge that lifts the line off the map below
    //   line     the route itself
    //   target   a wide invisible line, so that thin routes are easy to click
    const casing = draw({ interactive: false, style: { color: "#FFFFFF" } });
    const line = draw({ interactive: false, style: config.style });
    const target = draw({ style: { opacity: 0 } });

    const lineOf = new Map();
    line.eachLayer(layer => lineOf.set(layer.feature, layer));

    target.eachLayer(layer => {

        // Details only open on a click
        layer.bindPopup(buildPopup(layer.feature), { pane: POPUP_PANE });

        layer.on("mouseover", () => focusRoute(group._map, lineOf.get(layer.feature).getElement()));
        layer.on("mouseout remove", () => group._map && focusRoute(group._map, null));
    });

    const copies = [casing, line, target];
    const group = L.layerGroup(copies);
    if (isRail) {
        copies.forEach(copy => copy.eachLayer(addLanes));
    }

    // Also clears the faded look when the mouse leaves the map or it zooms
    group.on("add", () => {
        const map = group._map;
        const clear = () => focusRoute(map, null);
        map.on("mouseout zoomstart", clear);
        group.once("remove", () => map.off("mouseout zoomstart", clear));
    });

    const restyle = onMap(group, "zoomend", map => {

        const zoom = map.getZoom();
        const weight = feature => style(feature, zoom).weight;

        // Quiet lines share one track; colored ones sit side by side
        const laneWidth = feature => look === "quiet" ? 0 : weight(feature);
        const isColored = look === "map" || (look === "color" && isRail);

        casing.setStyle(feature => ({
            weight: weight(feature) && weight(feature) + (isColored ? config.casing ?? 2.5 : 1.2),
            opacity: isColored ? config.casingOpacity ?? 0.9
                : look === "color" ? 0.5                   // a thin white edge for blue buses
                : config.byService ? 0 : 0.35,
            laneWidth: laneWidth(feature)
        }));
        line.setStyle(feature => ({ ...style(feature, zoom), laneWidth: laneWidth(feature) }));
        target.setStyle(feature => ({
            weight: weight(feature) && (laneWidth(feature) && isRail
                ? weight(feature) : Math.max(weight(feature) + 4, 9)),
            laneWidth: laneWidth(feature)
        }));

        if (isRail) {
            copies.forEach(copy => copy.eachLayer(layer => layer.redraw()));
        }
    });

    // Route names, where the data file gives a spot for them
    routeBadges(config, data, buildPopup).forEach(badge => group.addLayer(badge));

    const numbers = config.numbers ? createNumbers(data, buildPopup, style) : null;

    if (numbers) {
        group.addLayer(numbers.layer);
    }

    // Called when the mouse is on the legend (highlight() in js/sidebar.js)
    if (config.byService) {
        group.reveal = test => {
            wanted = test;
            restyle();
        };
    }

    // Called when a view is chosen (js/sidebar.js)
    group.setLook = name => {
        look = name;
        restyle();
        numbers?.setVisible(name === "map");
    };

    return group;
}


// ============================================================================
// 4. BADGES AND NUMBERS  (full transit map only)
//
// Rail: round letter badges in RTD's own colors at the end of each line.
// Rural buses: a small sign with the route and its trips per day.
// The spot comes from "label_at" in the data (scripts/build_data.py).
// Local buses: route numbers along the streets.
// ============================================================================

const badgeMarker = (latlng, html, className) =>
    L.marker(latlng, {
        pane: "badgePane",
        icon: L.divIcon({ className: "badge-anchor " + className, html, iconSize: [0, 0] })
    });

const filled = color => 'style="background:' + color + ";color:" + textColor(color) + '"';

// The round letters of rail lines. Also used by the legend.
export const railBadges = features => features
    .map(({ properties }) => '<b class="rail-badge" data-line="' + properties.line + '" ' + filled(properties.color) + ">" + properties.line + "</b>")
    .join("");

function routeBadges(config, data, buildPopup) {

    if (!config.badges) {
        return [];
    }

    const spots = [];

    data.features.filter(feature => feature.properties.label_at).forEach(feature => {

        const [lng, lat] = feature.properties.label_at.split(",").map(Number);

        // Lines that end near each other share one row of badges
        const near = config.badges === "rail" &&
            spots.find(spot => L.latLng(spot.latlng).distanceTo([lat, lng]) < 4000);

        near ? near.features.push(feature) : spots.push({ latlng: [lat, lng], features: [feature] });
    });

    return spots.map(({ latlng, features }) => {

        const html = config.badges === "rail"
            ? railBadges(features)
            : features.map(({ properties: p }) =>
                '<span class="sign" ' + filled(p.color) + "><b>" + p.route + "</b>" + p.weekday_trips + " trips a day</span>").join("");

        const badge = badgeMarker(latlng, '<div class="badge-row">' + html + "</div>", config.badges + "-badges")
            .bindPopup(features.map(buildPopup).join("<hr>"), { pane: POPUP_PANE });

        badge.features = features;      // read by highlight() in js/sidebar.js
        return badge;
    });
}

// Filled in by createStations() below
const stationSpots = [];

// Route numbers on the streets. Each time the map moves, every visible route
// gets one number on the part of it that is on screen, busiest routes first.
// A number is left out when there is no free spot for it.
function createNumbers(data, buildPopup, style) {

    const FIRST_ZOOM = 11;
    const layer = L.layerGroup();
    let visible = false;

    const routes = data.features
        .filter(feature => feature.properties.line)
        .sort((a, b) => b.properties.weekday_trips - a.properties.weekday_trips);

    const refresh = onMap(layer, "moveend", map => {

        layer.clearLayers();

        const zoom = map.getZoom();

        if (!visible || zoom < FIRST_ZOOM) {
            return;
        }

        const screen = L.bounds([30, 30], map.getSize().subtract([30, 30]));

        // Fewer numbers from a distance: more pixels kept free around each one
        const space = zoom < 12 ? { x: 72, y: 46 } : { x: 44, y: 28 };

        // Keeps the numbers off the station dots and names
        const taken = stationSpots.map(({ latlng, name, isNamed }) => {
            const { x, y } = map.latLngToContainerPoint(latlng);
            const width = isNamed ? name.length * 6.8 : 0;
            return { left: x - 8, right: x + 12 + width, top: y - 8, bottom: y + 8 };
        });

        // Is a number at this point clear of everything placed so far?
        const isFree = ({ x, y }) => !taken.some(box =>
            x + 18 > box.left && x - 18 < box.right && y + 9 > box.top && y - 9 < box.bottom);

        routes.filter(feature => style(feature, zoom).weight).forEach(feature => {

            // Points along the route, about every 25 pixels, that are on screen
            const spots = feature.geometry.coordinates.flatMap(part => {

                const pixels = part.map(([lng, lat]) => map.latLngToContainerPoint([lat, lng]));

                return pixels.slice(1).flatMap((end, i) => {
                    const start = pixels[i];
                    const steps = Math.min(Math.ceil(start.distanceTo(end) / 25), 200);
                    return Array.from({ length: steps }, (_, n) =>
                        start.add(end.subtract(start).multiplyBy((n + 0.5) / steps)));
                });
            }).filter(point => screen.contains(point));

            // Tries the middle first, then works outwards
            const middle = spots.length / 2;
            const spot = spots
                .map((point, i) => ({ point, away: Math.abs(i - middle) }))
                .sort((a, b) => a.away - b.away)
                .find(({ point }) => isFree(point));

            if (!spot || spots.length < 4) {
                return;
            }

            const { x, y } = spot.point;
            taken.push({
                left: x - space.x + 18, right: x + space.x - 18,
                top: y - space.y + 9, bottom: y + space.y - 9
            });

            const { color, line } = feature.properties;

            const number = badgeMarker(
                map.containerPointToLatLng(spot.point),
                '<b class="route-number" ' + filled(color) + ">" + line + "</b>",
                "number-badge"
            ).bindPopup(buildPopup(feature), { pane: POPUP_PANE, autoPan: false });

            number.features = [feature];
            layer.addLayer(number);
        });
    });

    return { layer, setVisible: on => { visible = on; refresh(); } };
}


// ============================================================================
// 5. ON-DEMAND ZONES
//
// Dashed outlines, drawn without any mouse response: some cover a whole
// county. Instead, on the full transit map, a click anywhere that is not a
// route or a station opens a "Ride by phone here" card. It lists every
// service that picks up at that spot and outlines their areas in bold.
// ============================================================================

// How close a click must be to a line or a tiny area to count (pixels)
const NEAR = 12;

// Is "point" inside this ring of [lng, lat] corners? (ray casting)
function insideRing([x, y], ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) {
            inside = !inside;
        }
    }
    return inside;
}

// Inside a polygon means inside its outer ring and not in one of its holes
function insideArea(point, geometry) {
    const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    return polygons.some(([outer, ...holes]) =>
        insideRing(point, outer) && !holes.some(hole => insideRing(point, hole)));
}

// Distance on screen, in pixels, from a click to the nearest edge or line
function pixelsAway(map, clicked, geometry) {

    const lines = {
        Polygon: [geometry.coordinates],
        MultiPolygon: geometry.coordinates,
        LineString: [[geometry.coordinates]],
        MultiLineString: [geometry.coordinates]
    }[geometry.type].flat();

    let best = Infinity;

    lines.forEach(line => {
        const pixels = line.map(([lng, lat]) => map.latLngToLayerPoint([lat, lng]));
        for (let i = 1; i < pixels.length; i++) {
            best = Math.min(best, L.LineUtil.pointToSegmentDistance(clicked, pixels[i - 1], pixels[i]));
        }
    });

    return best;
}

const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// One service in the card
function serviceCard({ service, agency, phone, how_to_ride, website }, isOnly) {

    const call = phone
        ? '<a class="ride-call" href="tel:' + phone.replace(/[^\d+]/g, "") + '">' + escapeHtml(phone) + "</a>"
        : "";

    // With several services, the details fold away so the card stays short
    const how = how_to_ride
        ? (isOnly
            ? "<p>" + escapeHtml(how_to_ride) + "</p>"
            : "<details><summary>How to ride</summary><p>" + escapeHtml(how_to_ride) + "</p></details>")
        : "";

    const site = website
        ? '<a href="' + escapeHtml(website) + '" target="_blank" rel="noopener">Website</a>'
        : "";

    return '<div class="ride">' +
        '<div class="ride-head"><b>' + escapeHtml(service) + "</b>" + call + "</div>" +
        '<div class="ride-agency">' + escapeHtml(agency) + (site ? " · " + site : "") + "</div>" +
        how + "</div>";
}

export function createZones(config, data) {

    const group = L.layerGroup();
    const shapes = new Map();          // feature -> its drawn outline

    data.features.forEach(feature => {

        const isArea = feature.geometry.type.includes("Polygon");
        const isMetro = feature.properties.region === "Metro Denver";

        const shape = L.geoJSON(feature, {
            pane: config.pane,
            interactive: false,
            style: isArea
                ? { ...config.style, className: "zone-area" + (isMetro ? " metro-zone" : "") }
                : { ...config.style, className: "zone-line", weight: 4, dashArray: "1 8", opacity: 1, fill: false }
        });

        shapes.set(feature, shape);
        group.addLayer(shape);
    });

    // Bold outlines for the services in the open card
    const pick = (features, on) => features.forEach(feature =>
        shapes.get(feature).eachLayer(layer => layer.getElement()?.classList.toggle("zone-picked", on)));

    function showServicesAt(event) {

        const map = group._map;
        const target = event.originalEvent.target;

        // Only on the full transit map, and not when a route, station or
        // number was clicked: those open their own popup
        if (!map.getContainer().classList.contains("transit-map") ||
            target.closest?.(".leaflet-marker-icon") ||
            target.classList?.contains("leaflet-interactive")) {
            return;
        }

        const { lat, lng } = event.latlng;
        const clicked = map.latLngToLayerPoint(event.latlng);

        const here = data.features.filter(({ geometry }) =>
            (geometry.type.includes("Polygon") && insideArea([lng, lat], geometry)) ||
            pixelsAway(map, clicked, geometry) < NEAR);

        const html = '<div class="ride-card"><div class="ride-title">Ride by phone here</div>' +
            (here.length
                ? here.map(({ properties }) => serviceCard(properties, here.length === 1)).join("")
                : '<p class="ride-none">No ride-by-phone service was found at this spot. ' +
                  "Some services, such as Medicaid rides, publish no map data.</p>") +
            "</div>";

        const popup = L.popup({ pane: POPUP_PANE, maxWidth: 320, className: "ride-popup" })
            .setLatLng(event.latlng)
            .setContent(html)
            .openOn(map);

        pick(here, true);
        popup.on("remove", () => pick(here, false));
    }

    group.on("add", () => {
        const map = group._map;
        map.on("click", showServicesAt);
        group.once("remove", () => map.off("click", showServicesAt));
    });

    return group;
}


// ============================================================================
// 6. RAIL STATIONS
// White dots, larger where several lines meet. Names appear with the zoom:
// "major" stations (the ends of the lines) first, then the rest.
// ============================================================================

export function createStations(config, data) {

    const buildPopup = createPopupBuilder(config.popup);

    const group = L.geoJSON(data, {
        pointToLayer: ({ properties: { name, lines } }, latlng) => L.marker(latlng, {
            pane: config.pane,
            icon: L.divIcon({
                className: "station" + (lines.includes(",") ? " shared" : ""),
                html: '<i class="station-dot"></i><span>' + name + "</span>",
                iconSize: [0, 0]
            })
        }),
        onEachFeature: (feature, layer) => layer.bindPopup(buildPopup(feature), { pane: POPUP_PANE })
    });

    // The most important stations choose their spot first
    const importance = ({ major, lines }) => major * 10 + lines.length;

    group.getLayers()
        .sort((a, b) => importance(b.feature.properties) - importance(a.feature.properties))
        .forEach(layer => stationSpots.push({
            layer,
            latlng: layer.getLatLng(),
            name: layer.feature.properties.name,
            major: layer.feature.properties.major,
            isNamed: false
        }));

    // Writes a name only where it does not run into another one
    onMap(group, "zoomend", map => {

        const zoom = map.getZoom();
        const taken = [];

        stationSpots.forEach(spot => {

            const { x, y } = map.latLngToLayerPoint(spot.latlng);
            const right = x + 14 + spot.name.length * 6.8;

            spot.isNamed = (zoom >= 12 || (spot.major && zoom >= 10)) && !taken.some(box =>
                x < box.right && right > box.x && Math.abs(y - box.y) < 14);

            if (spot.isNamed) {
                taken.push({ x, y, right });
            }

            const { classList } = spot.layer.getElement();
            classList.toggle("named", spot.isNamed);
            classList.toggle("major", Boolean(spot.major));
        });
    });

    return group;
}
