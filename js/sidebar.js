// ============================================================================
// SIDEBAR
//
// Fills in the panel on the left of the map. The fixed parts (title, section
// headings) are in index.html; everything that depends on the data or on
// js/config.js is built here, along with the legend on the map.
//
// CONTENTS
//   1. Symbols ............. the small swatch beside each layer name
//   2. Regions ............. addRegions(): buttons and figures
//   2b. Views .............. addViews(): ready-made sets of layers
//   3. Basemap buttons ..... addBasemapButtons()
//   4. Layer list .......... addLayerList()
//   5. Legend on the map ... addLegend()
//   6. Sources and guide ... addSources(), addGuide()
//   7. Small screens ....... addPanelButton()
// ============================================================================

import {
    LAYERS, LAYER_LIST, REGIONS, RISK_SCALE, TOP_TRACTS, NO_DATA_COLOR,
    VIEWS, SERVICE_LEVELS, GAP_COLORS, GAP_OTHER
} from "./config.js";
import { DESCRIPTIONS, SOURCES, GUIDE } from "./descriptions.js";
import { symbolHtml, gapEntry } from "./layers.js";
import { railBadges, serviceLevel } from "./transit.js";

const INFO_ICON =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v6"/>' +
    '<circle cx="12" cy="7.6" r=".9" fill="currentColor"/></svg>';

const layerConfig = id => LAYERS.find(config => config.id === id);

function createElement(className, html) {
    const element = document.createElement("div");
    element.className = className;
    element.innerHTML = html;
    return element;
}


// ============================================================================
// 1. SYMBOLS
// ============================================================================

// The five risk colors side by side, low to high.
const riskGradient = () => {
    const colors = [...RISK_SCALE].reverse().map(step => step.color);
    return "linear-gradient(90deg," + colors.join(",") + ")";
};

// A short piece of a route line
const lineSwatch = ({ color, weight, dashArray }) =>
    '<svg class="line-swatch" viewBox="0 0 24 8"><line x1="2" x2="22" y1="4" y2="4" stroke="' + color +
    '" stroke-width="' + weight + '" stroke-linecap="round"' +
    (dashArray ? ' stroke-dasharray="' + dashArray + '"' : "") + '/></svg>';

function swatch(config) {

    const style = config.style;

    switch (config.type) {

        case "riskPolygons":
            return '<span class="sw" style="background:' + riskGradient() + '"></span>';

        case "outline":
            return '<span class="line-symbol" style="border-top-width:' +
                Math.min(style.weight, 4) + 'px;border-color:' + style.color + '"></span>';

        case "mask":
            return '<span class="sw" style="background:#e2e8f0"></span>';

        case "routes":
            return lineSwatch(style);

        case "stations":
            return '<span class="symbol-swatch"><i class="station-dot"></i></span>';

        case "zones":
            return '<svg class="sw" viewBox="0 0 20 14"><rect x="1" y="1" width="18" height="12" rx="4" ' +
                'fill="none" stroke="' + style.color +
                '" stroke-width="1.5" stroke-dasharray="2 2"/></svg>';

        default:
            return '<span class="symbol-swatch">' +
                symbolHtml(config.color, config.shape, ["pin", "circle"].includes(config.shape) ? config.size : 16) + '</span>';
    }
}


// ============================================================================
// 2. REGIONS
// Buttons that zoom to a region and show its figures.
// ============================================================================

export function addRegions(map, data, afterChoice) {

    const container = document.getElementById("regions");
    const choices = [{ name: null, label: "All three", color: "#3730a3" }, ...REGIONS];

    // The features of a layer that are in the chosen region (null = all)
    const inRegion = (id, region) => data[id].features
        .map(feature => feature.properties)
        .filter(properties => !region || properties.region === region);

    function showFigures(region) {

        const high = RISK_SCALE[0];
        const tracts = inRegion("censusTracts", region);
        const total = key => tracts.reduce((sum, tract) => sum + (tract[key] || 0), 0);

        const stat = (color, value, label) =>
            '<div class="stat" style="border-left-color:' + color + '">' +
            '<div class="v">' + value.toLocaleString() + '</div>' +
            '<div class="l">' + label + '</div></div>';

        document.getElementById("stats").innerHTML =
            stat(high.color, tracts.filter(tract => tract.SVI > high.above).length,
                "of " + tracts.length + " census tracts have a <b>high SVI</b> (above " + high.above + ")") +
            stat("#1D4ED8", (100 * total("E_NOVEH") / total("E_HH")).toFixed(1) + "%",
                "of households have <b>no vehicle</b>") +
            stat(GAP_COLORS[0].color, tracts.filter(tract => gapEntry(tract)?.isGap).length,
                "high-SVI tracts are <b>without regular transit</b>") +
            stat(layerConfig("sudTreatment").color, inRegion("sudTreatment", region).length,
                "<b>SUD treatment</b> centers");

        map.fire("regionchange", { region });
    }

    function choose(choice) {

        const shapes = data.regions.features.filter(feature =>
            !choice.name || feature.properties.region === choice.name);

        // On wide screens, keep the region clear of the legend on the right
        const legendWidth = map.getSize().x > 800 ? 215 : 0;

        // Allow in-between zoom levels here so the region fills the screen
        map.options.zoomSnap = 0.25;
        map.fitBounds(L.geoJSON(shapes).getBounds(), {
            paddingTopLeft: [12, 12],
            paddingBottomRight: [12 + legendWidth, 12]
        });
        map.options.zoomSnap = 1;

        showFigures(choice.name);

        [...container.children].forEach((button, index) => {
            const isCurrent = choices[index] === choice;
            button.classList.toggle("on", isCurrent);
            button.setAttribute("aria-pressed", isCurrent);
        });
    }

    choices.forEach(choice => {

        const button = document.createElement("button");

        button.type = "button";
        button.textContent = choice.label;
        button.style.setProperty("--region-color", choice.color);
        button.addEventListener("click", () => {
            choose(choice);

            // On a phone, closes the sidebar to reveal the map
            afterChoice();
        });
        container.appendChild(button);
    });

    choose(choices[0]);
}


// ============================================================================
// 2b. VIEWS
// Buttons that switch on a ready-made set of layers (VIEWS in js/config.js).
// ============================================================================

export function addViews(map, layers, data, basemaps) {

    const container = document.getElementById("views");
    const text = document.getElementById("viewText");
    const managed = LAYERS.filter(config => !config.visible);

    let current = null;
    let region = null;

    function choose(view) {

        current = view;

        // The quiet or the full transit look (js/transit.js, css/styles.css)
        map.getContainer().classList.toggle("transit-map", view.transit === "map");
        map.getContainer().classList.toggle("with-badges", view.layers.includes("localBus"));
        Object.values(layers).forEach(layer => layer.setLook?.(view.transit || "quiet"));

        basemaps.suggest(view.basemap || "light");

        managed.forEach(({ id }) => {
            const on = view.layers.includes(id);
            if (on !== map.hasLayer(layers[id])) {
                on ? layers[id].addTo(map) : map.removeLayer(layers[id]);
            }
        });

        layers.censusTracts.colorBy(view.tracts, view.tractOpacity);
        view.tracts ? layers.censusTracts.addTo(map) : map.removeLayer(layers.censusTracts);

        [...container.children].forEach((button, index) => {
            button.classList.toggle("on", VIEWS[index] === view);
            button.setAttribute("aria-pressed", VIEWS[index] === view);
        });

        showText();
        map.fire("layerschange", { view });
    }

    function showText() {

        text.innerHTML = "<p>" + current.text + "</p>";

        if (current.tracts === "gaps") {
            text.appendChild(gapList());
        }
    }

    // The tracts with a gap in the chosen region, most vulnerable first
    function gapList() {

        const list = createElement("gap-list", "");

        data.censusTracts.features
            .filter(({ properties }) => gapEntry(properties)?.isGap &&
                (!region || properties.region === region))
            .sort((a, b) => b.properties.SVI - a.properties.SVI)
            .forEach(feature => {

                const { county, tract_name, SVI } = feature.properties;
                const { color, label } = gapEntry(feature.properties);
                const button = document.createElement("button");

                button.type = "button";
                button.innerHTML = '<i style="background:' + color + '"></i><span><b>' + county + "</b> " +
                    tract_name.replace("Census Tract", "tract") + "<small>" + label + "</small></span><em>" +
                    SVI.toFixed(2) + "</em>";

                button.addEventListener("click", () => {
                    const tract = layers.censusTracts.getLayers().find(layer => layer.feature === feature);
                    document.body.classList.contains("panel-open") && document.getElementById("toggleSide").click();

                    // Without animation, so the popup opens on the finished view
                    map.closePopup();
                    map.fitBounds(tract.getBounds(), { maxZoom: 11, padding: [80, 80], animate: false });
                    tract.openPopup(tract.getBounds().getCenter());
                });

                list.appendChild(button);
            });

        list.prepend(createElement("gap-head", "<span>Tracts with a gap</span><span>SVI</span>"));

        return list;
    }

    VIEWS.forEach(view => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = view.label;
        button.addEventListener("click", () => choose(view));
        container.appendChild(button);
    });

    map.on("regionchange", event => {
        region = event.region;
        showText();
    });

    choose(VIEWS[0]);
}


// ============================================================================
// 3. BASEMAP BUTTONS
// ============================================================================

// "basemaps" is what createBasemaps() in js/main.js returns.
export function addBasemapButtons(basemaps) {

    const container = document.getElementById("basemaps");

    basemaps.options.forEach(({ id, label }) => {

        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;

        const refresh = () => {
            const isCurrent = basemaps.current() === id;
            button.classList.toggle("on", isCurrent);
            button.setAttribute("aria-pressed", isCurrent);
        };

        button.addEventListener("click", () => basemaps.choose(id));

        basemaps.onChange(refresh);
        container.appendChild(button);
        refresh();
    });
}


// ============================================================================
// 4. LAYER LIST
// ============================================================================

const descriptionHtml = ({ title, paragraphs }) =>
    '<p class="def-title">' + title + '</p>' +
    paragraphs
        .map(({ heading, text }) => '<p><b>' + heading + ':</b> ' + text + '</p>')
        .join("");

// Adds an "i" button to "line" that opens a description below it.
function addDescription(wrapper, line, description) {

    const button = document.createElement("button");

    button.type = "button";
    button.className = "info";
    button.title = "About this data";
    button.setAttribute("aria-label", "About: " + description.title);
    button.setAttribute("aria-expanded", "false");
    button.innerHTML = INFO_ICON;

    button.addEventListener("click", () => {
        const open = wrapper.classList.toggle("open");
        button.setAttribute("aria-expanded", open);
    });

    line.appendChild(button);
    wrapper.appendChild(createElement("def", descriptionHtml(description)));
}

// The color key for the SVI scores.
function riskKey() {

    const item = (color, label) =>
        '<span><i style="--key-color:' + color + '"></i>' + label + '</span>';

    return createElement("barkey",
        [...RISK_SCALE].reverse().map(step => item(step.color, step.label)).join("") +
        item(TOP_TRACTS.color, TOP_TRACTS.label) +
        item(NO_DATA_COLOR, "No score")
    );
}

export function addLayerList(map, layers, data) {

    const list = document.getElementById("layers");

    // Tells the legend to redraw itself
    const announceChange = () => map.fire("layerschange");

    const setLayer = (id, on) =>
        on ? layers[id].addTo(map) : map.removeLayer(layers[id]);

    // The switch, symbol, name and count that start every row
    function rowLine(symbol, label, sub, total, checked) {

        const line = createElement("lline",
            '<label class="layer">' +
            '<input type="checkbox"' + (checked ? " checked" : "") + '>' +
            '<span class="tog"></span>' + symbol +
            '<span class="t">' + label + (sub ? '<small>' + sub + '</small>' : '') + '</span>' +
            '<span class="c">' + total.toLocaleString() + '</span>' +
            '</label>'
        );

        return { line, checkbox: line.querySelector("input") };
    }

    // ---- One layer ---------------------------------------------------------

    function layerRow(config) {

        const wrapper = createElement("lrow", "");
        const { line, checkbox } = rowLine(
            swatch(config),
            config.label,
            config.sub,
            data[config.id].features.length,
            config.visible
        );

        // Boundaries are not things to count
        if (["outline", "mask"].includes(config.type)) {
            line.querySelector(".c").remove();
        }

        wrapper.appendChild(line);

        if (config.description) {
            addDescription(wrapper, line, DESCRIPTIONS[config.description]);
        }

        // A view button may have switched this layer on or off
        map.on("layerschange", () => { checkbox.checked = map.hasLayer(layers[config.id]); });

        checkbox.addEventListener("change", () => {
            setLayer(config.id, checkbox.checked);
            announceChange();
        });

        return wrapper;
    }

    // ---- The whole list ----------------------------------------------------

    list.innerHTML = "";

    LAYER_LIST.forEach(section => {

        const heading = createElement("lrow", "");
        const line = createElement("lline", '<h3 class="subhead">' + section.title + '</h3>');

        heading.appendChild(line);

        if (section.description) {
            addDescription(heading, line, DESCRIPTIONS[section.description]);
        }

        list.appendChild(heading);

        section.items.forEach(id => list.appendChild(layerRow(layerConfig(id))));

        if (section.riskKey) {
            list.appendChild(riskKey());
        }
    });
}


// ============================================================================
// 5. LEGEND ON THE MAP
// Lists only the layers that are switched on. Click its title to fold it.
// ============================================================================

export function addLegend(map, layers, data) {

    const control = L.control({ position: "bottomright" });

    control.onAdd = () => {

        const box = L.DomUtil.create("details", "map-legend");

        // Starts folded on phones, where it would cover most of the map
        box.open = window.innerWidth > 600;
        box.innerHTML = "<summary>Legend</summary><div></div>";

        L.DomEvent.disableClickPropagation(box);
        L.DomEvent.disableScrollPropagation(box);

        return box;
    };

    control.addTo(map);

    const body = control.getContainer().querySelector("div");

    // In the same order as the layer list
    const ids = LAYER_LIST.flatMap(section => section.items);

    let view = VIEWS[0];

    const key = entries => createElement("barkey", entries
        .map(({ color, label }) => '<span><i style="--key-color:' + color + '"></i>' + label + '</span>').join(""));

    // "id" and "level" say what to highlight on the map; see addHighlighting()
    const row = (id, symbol, label, note, level = "") =>
        '<div class="legend-row" data-layer="' + id + '" data-level="' + level + '">' + symbol + "<span>" + label + (note ? "<small>" + note + "</small>" : "") + "</span></div>";

    // On the full transit map, rail shows its letters and local buses get one
    // row per service level. Everything else gets one row.
    function rows(config) {

        const full = view.transit === "map";
        const railInColor = full || view.transit === "color";

        if (config.badges === "rail" && railInColor) {
            return '<div class="legend-rail-title">Train lines<small>RTD light rail and commuter rail</small></div>' +
                '<div class="legend-rail" data-layer="' + config.id + '">' + railBadges(data[config.id].features) + "</div>";
        }

        if (config.type === "routes" && !full) {
            const look = view.transit === "color" ? { ...config.quiet, ...config.color } : config.quiet;
            return row(config.id, lineSwatch(look), config.label,
                config.byService ? "thicker lines run more often" : "");
        }

        const notes = {
            stops: "appear as you zoom in",
            onDemand: full ? "click any spot to see who picks up there" : "numbers are in tract popups"
        };

        return config.byService
            ? SERVICE_LEVELS.map(level => row(config.id,
                lineSwatch({ ...config.style, ...level.map }), level.label + " bus", level.note, level.label)).join("")
            : row(config.id, swatch(config), config.label, notes[config.id]);
    }

    function update(event) {

        view = event?.view || view;
        stopHighlight();

        // Fades the color key as much as the tracts, so that the two match
        body.style.setProperty("--key-strength", view.tractOpacity * 100 + "%");

        const visible = ids.map(layerConfig).filter(({ id }) => map.hasLayer(layers[id]));

        const usesRiskColors = visible.some(config => config.type === "riskPolygons");

        // Tracts have their own key below, and boundaries explain themselves
        body.innerHTML = visible
            .filter(config => !["riskPolygons", "outline", "mask"].includes(config.type))
            .map(rows).join("");

        if (body.innerHTML) {
            body.appendChild(createElement("legend-tip", "Point at an item to find it on the map"));
        }

        if (usesRiskColors) {
            const gaps = view.tracts === "gaps";

            body.prepend(gaps ? key([...GAP_COLORS, GAP_OTHER]) : riskKey());
            body.prepend(createElement("legend-caption",
                gaps ? "Best transit near high-SVI tracts" : "Social Vulnerability (SVI)"));
        }
    }

    const stopHighlight = addHighlighting(map, layers, body);

    map.on("layerschange", update);
    update();
}

// Pointing at something in the legend lights it up on the map and fades the
// rest. Returns a function that ends the highlight.
function addHighlighting(map, layers, body) {

    const page = map.getContainer();
    let item = null;           // the legend item under the mouse

    function clear() {
        item = null;
        page.classList.remove("legend-focus");
        page.querySelectorAll(".is-focus").forEach(element => element.classList.remove("is-focus"));
        layers.localBus.reveal(null);
    }

    // Marks everything in a layer that passes "test". Layers can hold other
    // layers, so this function calls itself for those.
    function mark(layer, test) {

        if (layer.eachLayer) {
            layer.eachLayer(inner => mark(inner, test));
            return;
        }

        const features = layer.features || [layer.feature];

        if (!test || features.some(feature => feature && test(feature))) {
            layer.getElement?.()?.classList.add("is-focus");
        }
    }

    function highlight(target) {

        const { layer: id } = target.closest("[data-layer]").dataset;
        const { line, level } = target.dataset;

        const test = line ? feature => feature.properties.line === line
            : level ? feature => serviceLevel(feature).label === level
            : null;

        layers[id].reveal?.(test || (() => true));
        mark(layers[id], test);

        // A rail line lights up together with its stations
        if (line && map.hasLayer(layers.stations)) {
            mark(layers.stations, feature => feature.properties.lines.split(", ").includes(line));
        }

        // Fades the rest, unless there is nothing to see at this zoom level
        const isSeen = [...page.querySelectorAll(".is-focus")].some(element => element.getClientRects().length);
        page.classList.toggle("legend-focus", isSeen);
    }

    body.addEventListener("mouseover", ({ target }) => {

        // A single rail letter, or else a whole row
        const next = target.closest("[data-line]") || target.closest("[data-layer]");

        if (next !== item) {
            clear();
            item = next;

            if (next) {
                highlight(next);
            }
        }
    });

    body.addEventListener("mouseleave", clear);

    return clear;
}


// ============================================================================
// 6. SOURCES
// ============================================================================

// The "How to use this map" box at the top of the sidebar
export function addGuide() {

    document.getElementById("guide").innerHTML = GUIDE
        .map(({ title, items }) => "<h3>" + title + "</h3><ul>" +
            items.map(({ heading, text }) => "<li><b>" + heading + ".</b> " + text + "</li>").join("") + "</ul>")
        .join("");
}

export function addSources() {

    document.getElementById("sources").innerHTML = SOURCES
        .map(({ text, url }) =>
            '<li>' + text + ' <a href="' + url + '" target="_blank" rel="noopener">Website</a></li>')
        .join("");
}


// ============================================================================
// 7. SMALL SCREENS
// On a phone the sidebar covers the map and this button opens and closes it.
// ============================================================================

export function addPanelButton(map) {

    const button = document.getElementById("toggleSide");

    function setPanel(open) {
        document.body.classList.toggle("panel-open", open);
        button.textContent = open ? "✕ Show map" : "☰ Layers";
        button.setAttribute("aria-expanded", open);
    }

    button.addEventListener("click", () =>
        setPanel(!document.body.classList.contains("panel-open")));

    // Keeps the map filling its space when the window changes size
    window.addEventListener("resize", () => map.invalidateSize());

    return { close: () => setPanel(false) };
}
