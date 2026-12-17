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
//   3. Basemap buttons ..... addBasemapButtons()
//   4. Layer list .......... addLayerList()
//   5. Legend on the map ... addLegend()
//   6. Sources ............. addSources()
//   7. Small screens ....... addPanelButton()
// ============================================================================

import { LAYERS, LAYER_LIST, REGIONS, RISK_SCALE, TOP_TRACTS, NO_DATA_COLOR } from "./config.js";
import { DESCRIPTIONS, SOURCES } from "./descriptions.js";
import { symbolHtml } from "./layers.js";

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

function swatch(config) {

    const style = config.style;

    switch (config.type) {

        case "riskPolygons":
            return '<span class="sw" style="background:' + riskGradient() + '"></span>';

        case "lines":
        case "outline":
            return '<span class="line-symbol" style="border-top-width:' +
                Math.min(style.weight, 4) + 'px;border-color:' + style.color + '"></span>';

        case "zones":
            return '<svg class="sw" viewBox="0 0 20 14"><rect x="1" y="1" width="18" height="12" rx="2" ' +
                'fill="url(#stripes)" stroke="' + style.color + '" stroke-width="1.5" stroke-dasharray="3 2"/></svg>';

        default:
            return '<span class="symbol-swatch">' +
                symbolHtml(config.color, config.shape) + '</span>';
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
            stat(layerConfig("workforceCenters").color, inRegion("workforceCenters", region).length,
                "<b>workforce centers</b>") +
            stat(layerConfig("colleges").color,
                inRegion("publicSchools", region).length + inRegion("privateSchools", region).length,
                "<b>PK-12 schools</b>, public and private") +
            stat(layerConfig("hospitals").color, inRegion("hospitals", region).length,
                "<b>hospitals</b>") +
            stat(layerConfig("sudTreatment").color, inRegion("sudTreatment", region).length,
                "<b>SUD treatment</b> centers");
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

        button.addEventListener("click", () => {
            basemaps.show(id);
            container.dispatchEvent(new Event("basemapchange"));
        });

        container.addEventListener("basemapchange", refresh);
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
        '<span><i style="background:' + color + '"></i>' + label + '</span>';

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
        if (config.type === "outline") {
            line.querySelector(".c").remove();
        }

        wrapper.appendChild(line);

        if (config.description) {
            addDescription(wrapper, line, DESCRIPTIONS[config.description]);
        }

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

export function addLegend(map, layers) {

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

    function update() {

        const visible = ids.map(layerConfig).filter(({ id }) => map.hasLayer(layers[id]));

        const usesRiskColors = visible.some(config => config.type === "riskPolygons");

        body.innerHTML = visible
            .map(config => '<div class="legend-row">' + swatch(config) + config.label + '</div>')
            .join("") || '<div class="hint">No layers are on</div>';

        if (usesRiskColors) {
            body.prepend(riskKey());
            body.prepend(createElement("legend-caption", "Social Vulnerability (SVI)"));
        }
    }

    map.on("layerschange", update);
    update();
}


// ============================================================================
// 6. SOURCES
// ============================================================================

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
