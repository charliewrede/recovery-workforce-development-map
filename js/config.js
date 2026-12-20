// ============================================================================
// MAP CONFIGURATION
//
// Everything that is specific to THIS map lives in this file: which data
// files to load, what each layer is called, its color and symbol, what its
// popup says, and how the layer list is arranged.
//
// The other files in js/ are the "engine", taken from the Denver Social
// Vulnerability (DPS) map. They read this file and build the map from it.
//
// CONTENTS
//   1. Map settings ........ starting view, basemaps, drawing order (panes)
//   2. Regions ............. the three regions and their buttons
//   3. Address search ...... Geoapify key and search area
//   4. SVI color scale ..... the yellow-to-red ramp for census tracts
//   4b. Views .............. the view buttons and transit service levels
//   5. Popups .............. the rows shown in each kind of popup
//   6. Layers .............. one entry per layer on the map
//   7. Layer list .......... arrangement of the layers in the sidebar
//
// TO ADD A NEW POINT LAYER
//   1. Put its .geojson file in the Data folder.
//   2. Add one entry to LAYERS (section 6). Copy "dvrOffices" as a template.
//   3. Add its id to LAYER_LIST (section 7).
// ============================================================================

import { field, link, decimals, percent, thousands, ensureHttps } from "./popups.js";


// ============================================================================
// 1. MAP SETTINGS
// ============================================================================

export const DATA_FOLDER = "Data/";

// Address of one of Esri's public tile services.
const esri = service =>
    "https://server.arcgisonline.com/ArcGIS/rest/services/" + service +
    "/MapServer/tile/{z}/{y}/{x}";

const ESRI_CREDIT =
    "Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors";

export const MAP = {

    // Where the map starts before the data has loaded.
    // Once loaded, it zooms to fit all three regions.
    center: [38.5, -104.4],
    zoom: 7,
    maxZoom: 19,

    // The first one is shown when the map opens. Layers in "baseLabelPane"
    // hold street and place names and are drawn above the census tracts.
    basemaps: [
        {
            id: "light",
            label: "Light",
            layers: [
                { url: esri("Canvas/World_Light_Gray_Base"), maxNativeZoom: 16, attribution: ESRI_CREDIT },
                { url: esri("Canvas/World_Light_Gray_Reference"), maxNativeZoom: 16, pane: "baseLabelPane" }
            ]
        },
        {
            // Used by the Transit map view. Its colors are in js/basemaps.js.
            id: "map",
            label: "Map",
            vector: {
                style: "https://tiles.openfreemap.org/styles/bright",
                attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; OpenMapTiles, OpenStreetMap contributors'
            }
        },
        {
            id: "satellite",
            label: "Satellite",
            layers: [
                { url: esri("World_Imagery"), attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics" },
                { url: esri("Reference/World_Boundaries_and_Places"), pane: "baseLabelPane" }
            ]
        }
    ],

    // Draws the "Map" background; only downloaded when needed
    maplibre: {
        css: "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css",
        js: "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js",
        leafletPlugin: "https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.0.22/leaflet-maplibre-gl.js"
    },

    popupMaxWidth: 350
};

// Panes control drawing order: a higher zIndex is drawn on top.
export const PANES = [
    { name: "censusPane",    zIndex: 300 },
    { name: "highlightPane", zIndex: 410, clickThrough: true },   // outline of the tract under the mouse
    { name: "zonePane",      zIndex: 420, clickThrough: true },
    { name: "baseLabelPane", zIndex: 460, clickThrough: true },
    { name: "countyPane",    zIndex: 500, clickThrough: true },
    { name: "intercityPane", zIndex: 590 },
    { name: "maskPane",      zIndex: 595, clickThrough: true },   // fades everything outside the regions
    { name: "busPane",       zIndex: 600 },
    { name: "railPane",      zIndex: 620 },
    { name: "stopPane",      zIndex: 700 },
    { name: "stationPane",   zIndex: 720 },
    { name: "labelPane",     zIndex: 750, clickThrough: true },
    { name: "badgePane",     zIndex: 780 },
    { name: "pointPane",     zIndex: 800 },
    { name: "partnerPane",   zIndex: 850 },
    { name: "popupTopPane",  zIndex: 1200 }
];

// Every popup opens in this pane so that it sits above all map layers.
export const POPUP_PANE = "popupTopPane";


// ============================================================================
// 2. REGIONS
//
// One button each at the top of the sidebar. "name" must match the "region"
// property in the data files. Colors match the map on the program plan cover.
// ============================================================================

export const REGIONS = [
    { name: "San Luis Valley",    label: "San Luis Valley", color: "#3F6699" },
    { name: "Southeast Colorado", label: "Southeast",       color: "#2E8B63" },
    { name: "Metro Denver",       label: "Metro Denver",    color: "#C94C4C" }
];


// ============================================================================
// 3. ADDRESS SEARCH
// ============================================================================

export const SEARCH = {

    apiKey: "b6a94e57cd704f0183f26b5b58ad5d78",

    placeholder: "Search a Colorado address...",

    // Search area: [south, west], [north, east]. Covers all three regions.
    // A result outside this box is rejected with the message below.
    bounds: [
        [36.95, -107.25],
        [40.35, -102.00]
    ],

    outsideBoundsMessage:
        "Please select an address in or near the three regions on this map.",

    // The same box and a center, in the format Geoapify expects
    // (longitude first). Keep these in step with "bounds" above.
    filter: "rect:-107.25,36.95,-102.00,40.35",
    bias: "proximity:-104.9903,39.7392",

    maxResults: 6,

    // Wait this long after the last keystroke before searching (milliseconds).
    typingDelay: 250,

    // Zoom level used when jumping to a chosen address.
    resultZoom: 15
};


// ============================================================================
// 4. SVI COLOR SCALE  (same colors and cut points as the DPS map)
//
// Scores run from 0 to 1. A score takes the color of the first step whose
// "above" value it exceeds, checking from the top down.
// ============================================================================

export const RISK_SCALE = [
    { above: 0.8, color: "#F50000", label: "High" },
    { above: 0.6, color: "#F53D00", label: "Moderate - High" },
    { above: 0.4, color: "#F57A00", label: "Moderate" },
    { above: 0.2, color: "#F5B800", label: "Low - Moderate" },
    { above: null, color: "#F5F500", label: "Low" }
];

// Used when a tract has no score (almost nobody lives there).
export const NO_DATA_COLOR = "#808080";

// The five census tracts with the highest SVI get their own color.
export const TOP_TRACTS = {
    count: 5,
    color: "#A80000",
    label: "Five Highest SVI Tracts"
};


// ============================================================================
// 4b. TRANSIT SERVICE LEVELS AND VIEWS
// ============================================================================

// Transit is drawn in one of three looks, chosen by each view:
//
//   "quiet"  thin dark lines that sit in the background, over the SVI colors
//   "color"  the same, but with rail lines in their own colors and buses in
//            the "color" of their layer (section 6)
//   "map"    a full transit map: route colors, stations, route numbers

// How often a route runs, from its weekday trips (both directions together).
// 120 trips is about every 15 minutes all day; 30 is about once an hour.
// scripts/build_data.py uses the same cut points for census tracts.
//
//   minZoom   in Metro Denver, hide these routes until the map is zoomed in
//             this far, so the main network stands out from a distance
export const SERVICE_LEVELS = [
    {
        minTrips: 120, label: "Frequent", note: "about every 15 min", minZoom: 0,
        map:   { weight: 3.6, opacity: 1 },
        quiet: { color: "#1E293B", weight: 1.6, opacity: 0.7 }
    },
    {
        minTrips: 30, label: "Regular", note: "every 20 to 60 min", minZoom: 9.25,
        map:   { weight: 2.3, opacity: 0.9 },
        quiet: { color: "#1E293B", weight: 1, opacity: 0.6 }
    },
    {
        minTrips: 0, label: "Limited", note: "a few trips a day", minZoom: 10.5,
        map:   { weight: 1.3, opacity: 0.8 },
        quiet: { color: "#1E293B", weight: 0.9, opacity: 0.55, dashArray: "2 4" }
    }
];

// "Transit gaps" view: only high-SVI tracts are colored, by the best transit
// service within a quarter mile ("SERVICE" in the census tract data).
export const GAP_COLORS = [
    { service: ["None"],                label: "No transit found",        color: "#86198F", isGap: true },
    { service: ["On-demand only"],      label: "Ride-by-phone only",      color: "#D946EF", isGap: true },
    { service: ["Limited"],             label: "Only a few trips a day",  color: "#F0ABFC", isGap: true },
    { service: ["Regular", "Frequent"], label: "Regular or frequent service", color: "#5EEAD4", isGap: false }
];

export const GAP_OTHER = { label: "Not high SVI", color: "#E2E8F0" };

// The buttons at the top of the sidebar. Choosing one switches on exactly the
// layers listed (boundaries always stay on). The first is shown at the start.
//
//   tracts        "svi", "gaps", or null for no census tracts
//   tractOpacity  lower values let the other layers stand out
//   transit       "quiet", "color" or "map" (see above); quiet when left out
//   basemap       background map to switch to; "light" when left out
export const VIEWS = [
    {
        id: "overview",
        label: "Vulnerability + transit",
        text: "Social vulnerability by census tract, with the transit network on top. Point at a line to single it out and click it for details. Dashed outlines are rides you book by phone: click a census tract for the services and numbers there. Zoom in for more routes. Rail stations and stops can be added under “Choose individual layers”.",
        tracts: "svi",
        tractOpacity: 0.8,
        transit: "color",
        layers: ["rail", "intercityBus", "localBus", "onDemand"]
    },
    {
        id: "transit",
        label: "Transit map",
        text: "Every route in its operator’s own color. Thicker bus lines run more often. Zoom in for more routes, route numbers and station names. Dashed outlines show areas with rides you book by phone. Click any spot on the map to see which of these services pick up there, with their numbers.",
        tracts: null,
        tractOpacity: 0.45,
        transit: "map",
        basemap: "map",
        layers: ["rail", "stations", "intercityBus", "localBus", "onDemand", "stops"]
    },
    {
        id: "gaps",
        label: "Transit gaps",
        text: "Where high vulnerability meets weak transit. Only census tracts with a high SVI are colored.",
        tracts: "gaps",
        tractOpacity: 0.8,
        layers: ["rail", "intercityBus"]
    },
    {
        id: "svi",
        label: "Vulnerability",
        text: "Social vulnerability by census tract, with nothing on top.",
        tracts: "svi",
        tractOpacity: 0.8,
        layers: []
    },
    {
        id: "jobs",
        label: "Jobs",
        text: "Workforce centers, vocational rehabilitation and employers open to people in recovery.",
        tracts: "svi",
        tractOpacity: 0.8,
        layers: ["rail", "workforceCenters", "dvrOffices", "recoveryFriendly", "ipsAgencies"]
    },
    {
        id: "schools",
        label: "Schools",
        text: "Colleges and adult education. Public schools appear as you zoom in.",
        tracts: "svi",
        tractOpacity: 0.8,
        layers: ["rail", "publicSchools", "colleges", "adultEducation"]
    },
    {
        id: "care",
        label: "Treatment",
        text: "Hospitals, substance use disorder treatment and the program’s partner sites.",
        tracts: "svi",
        tractOpacity: 0.8,
        layers: ["rail", "hospitals", "sudTreatment", "partnerSites"]
    }
];


// ============================================================================
// 5. POPUPS
//
// Each popup is a list of rows, shown top to bottom. A row is skipped when
// the feature has no value for it. See js/popups.js for field() and link().
// ============================================================================

// A census percentage row: shown even when the value is 0.
const censusPercent = (label, source) =>
    field(label, source, { show: "defined", format: percent });

const count = (label, source) =>
    field(label, source, { show: "defined", format: thousands });

// The rows that end almost every place popup.
const contact = [
    field("Address", "address"),
    field("County", "county"),
    field("Phone", "phone"),
    link("website", "View website", { url: ensureHttps })
];

const tripCounts = [
    count("Trips on a Typical Weekday", "weekday_trips"),
    count("Saturday", "saturday_trips"),
    count("Sunday", "sunday_trips")
];

export const POPUPS = {

    censusTract: [

        // Basic information
        field("Census Tract", "tract_name", { format: name => name.replace("Census Tract ", "") }),
        field("County", "county"),
        field("Social Vulnerability Score", "SVI", { show: "defined", format: decimals(3) }),
        field("SVI Rank in Region (1 = Highest)", "RANK_REGION"),
        field("SVI Rank in All Three Regions", "RANK_ALL"),
        count("Population", "E_TOTPOP"),

        // Transit (worked out by scripts/build_data.py)
        censusPercent("Households Without a Vehicle", "EP_NOVEH"),
        field("Best Scheduled Transit Within 1/4 Mile", properties => properties.BEST_TRIPS
            ? properties.BEST_ROUTE + " (" + properties.BEST_TRIPS + " weekday trips)" : "None found"),
        count("Transit Stops in Tract", "STOPS"),
        field("On-Demand Transit", "ONDEMAND"),

        // Socioeconomic characteristics
        censusPercent("Below 150% of Poverty Level", "EP_POV150"),
        censusPercent("Unemployment", "EP_UNEMP"),
        censusPercent("Housing Cost Burden", "EP_HBURD"),
        censusPercent("Without High School Diploma", "EP_NOHSDP"),
        censusPercent("Uninsured", "EP_UNINSUR"),

        // Household characteristics
        censusPercent("Age 65+", "EP_AGE65"),
        censusPercent("Age 17 or Younger", "EP_AGE17"),
        censusPercent("With a Disability", "EP_DISABL"),
        censusPercent("Single-Parent Households", "EP_SNGPNT"),
        censusPercent("Limited English Proficiency", "EP_LIMENG"),

        // Demographic characteristics
        censusPercent("Racial/Ethnic Minority Population", "EP_MINRTY"),

        // Housing
        censusPercent("Multi-Unit Housing", "EP_MUNIT"),
        censusPercent("Mobile Homes", "EP_MOBILE"),
        censusPercent("Crowded Housing", "EP_CROWD"),
        censusPercent("Population in Group Quarters", "EP_GROUPQ")
    ],

    transitRoute: [
        field("Route", "route"),
        field("Operator", "agency"),
        ...tripCounts,
        link("website", "View schedules")
    ],

    onDemand: [
        field("On-Demand Service", "service"),
        field("Operator", "agency"),
        field("Phone", "phone"),
        field("How to Ride", "how_to_ride"),
        link("website", "View service information")
    ],

    station: [
        field("Rail Station", "name"),
        field("Lines", "lines"),
        field("Operator", "agency"),
        field("County", "county")
    ],

    stop: [
        field("Stop", "stop"),
        field("Operator", "agency"),
        field("Routes", "routes")
    ],

    partnerSite: [
        field("Partner Site", "name"),
        field("Role", "role"),
        ...contact
    ],

    ipsAgency: [
        field("Agency", "name"),
        field("Site Type", "site_type"),
        ...contact,
        field("Area Served", "area_served"),
        field("Program Information", "program_info")
    ],

    recoveryFriendly: [
        field("Workplace", "name"),
        field("Status", "rfw_status"),
        ...contact
    ],

    workforceCenter: [
        field("Workforce Center", "name"),
        ...contact,
        field("Hours", "hours")
    ],

    dvrOffice: [
        field("Office", "name"),
        ...contact,
        field("Area Served", "area_served"),
        field("Hours", "hours"),
        field("Services", "services")
    ],

    nonprofitProgram: [
        field("Program", "name"),
        ...contact,
        field("Services", "services"),
        field("Eligibility", "eligibility"),
        field("Cost", "program_cost")
    ],

    trainingProvider: [
        field("Training Provider", "name"),
        ...contact,
        field("Main Fields", "main_fields"),
        field("Programs on State Eligible List", "program_count")
    ],

    publicSchool: [
        field("School", "name"),
        field("District", "district"),
        field("Level", "level"),
        field("Grades", "grades"),
        field("School Type", "school_type"),
        field("Students", "students", { format: thousands }),
        ...contact
    ],

    privateSchool: [
        field("School", "name"),
        ...contact
    ],

    college: [
        field("College", "name"),
        field("Type", "school_type"),
        ...contact
    ],

    adultEducation: [
        field("Program", "name"),
        ...contact,
        field("Services", "services")
    ],

    hospital: [
        field("Hospital", "name"),
        field("Type", "type"),
        field("Trauma Center", "trauma"),
        field("Licensed Beds", "beds", { format: thousands }),
        ...contact
    ],

    treatment: [
        field("Facility", "name"),
        ...contact,
        field("Type of Care", "type_of_care"),
        field("Services", "services"),
        field("Payment Accepted", "payment_accepted")
    ]
};


// ============================================================================
// 6. LAYERS
//
// One entry per layer. Every entry has:
//
//   id       short name used to refer to the layer elsewhere in this file
//   label    name shown in the sidebar and the legend
//   type     how it is drawn (see the list below)
//   file     GeoJSON file in the Data folder
//
// and may have:
//
//   visible      true = always starts on. Other layers are switched on by the
//                VIEWS in section 4b
//   popup        which popup from section 5 to use
//   sub          small grey text under the name in the sidebar
//   description  which text from js/descriptions.js its "i" button opens
//   color        color of its symbol ("symbolPoints" layers)
//   style        Leaflet drawing options (outline color, weight, fill, ...)
//   labelField   property holding a name to write on each area
//   minZoom      { metro, rural }: hide the points until the map is zoomed
//                in this far. Used where there are too many points to show
//                at once. Rural points appear sooner because there are few.
//
// LAYER TYPES
//   "riskPolygons"  polygons colored by a 0-1 score   (census tracts)
//   "outline"       polygons drawn as outlines only   (boundaries)
//   "mask"          fades everything outside a shape  (regions)
//   "routes"        lines, bolder when more frequent  (bus and rail)
//   "stations"      white dots with names             (rail stations)
//   "zones"         dashed outlines                   (on-demand transit)
//   "symbolPoints"  one colored shape per point       (everything else)
//
// The available shapes for "symbolPoints" are in css/styles.css, section 6:
// diamond, square, circle, triangle, cross, book, hexagon, star, pin.
// ============================================================================

export const LAYERS = [

    // ---- Vulnerability -----------------------------------------------------

    {
        id: "censusTracts",
        label: "Census Tracts",
        type: "riskPolygons",
        file: "Census_Tracts_SVI.geojson",
        pane: "censusPane",
        visible: true,
        scoreField: "SVI",
        style: { weight: 0.4, opacity: 0.55, color: "#475569", fillOpacity: 0.75 },
        popup: POPUPS.censusTract,
        sub: "Social Vulnerability Index (SVI) score",
        description: "svi"
    },

    // ---- Transit -----------------------------------------------------------

    {
        id: "rail",
        label: "Rail",
        type: "routes",
        file: "Transit_Rail.geojson",
        pane: "railPane",
        style: { color: "#312E81", weight: 5, opacity: 1 },
        quiet: { color: "#0F172A", weight: 2.4, opacity: 0.85 },
        color: { weight: 3.2, opacity: 1 },
        casing: 3,
        badges: "rail",
        popup: POPUPS.transitRoute,
        sub: "RTD light rail and commuter rail"
    },
    {
        id: "stations",
        label: "Rail Stations",
        type: "stations",
        file: "Transit_Stations.geojson",
        pane: "stationPane",
        popup: POPUPS.station,
        sub: "Names appear as you zoom in"
    },
    {
        id: "intercityBus",
        label: "Intercity Bus",
        type: "routes",
        file: "Transit_Intercity_Bus.geojson",
        pane: "intercityPane",
        style: { color: "#0F766E", weight: 4.2, opacity: 1 },
        quiet: { color: "#1E293B", weight: 1.8, opacity: 0.7 },
        color: { color: "#0F766E", weight: 2.8, opacity: 0.95 },      // on "Vulnerability + transit"
        badges: "bus",
        popup: POPUPS.transitRoute,
        sub: "Bustang and Bustang Outrider"
    },
    {
        id: "localBus",
        label: "Local Bus Routes",
        type: "routes",
        file: "Transit_Local_Bus.geojson",
        pane: "busPane",
        byService: true,
        casing: 1.6,
        casingOpacity: 0.8,
        numbers: true,
        style: { color: "#0076CE", weight: 2.5, opacity: 1 },
        quiet: { color: "#1E293B", weight: 1.3, opacity: 0.6 },
        color: { color: "#1D4ED8", opacity: 0.85 },     // on "Vulnerability + transit"
        popup: POPUPS.transitRoute,
        sub: "RTD, Via, Golden, CU and Alamosa's Freedom Wagon"
    },
    {
        id: "onDemand",
        label: "On-Demand Transit",
        type: "zones",
        file: "Transit_On_Demand.geojson",
        pane: "zonePane",
        // css/styles.css adds a light tint in the Transit map view only: over
        // the census tracts it would change how the SVI colors read
        style: { color: "#4F46E5", weight: 2, opacity: 0.9, dashArray: "3 5", fillOpacity: 0 },
        popup: POPUPS.onDemand,
        sub: "Rides booked by phone"
    },
    {
        id: "stops",
        label: "Transit Stops",
        type: "symbolPoints",
        file: "Transit_Stops.geojson",
        pane: "stopPane",
        color: "#FFFFFF",
        shape: "circle",
        size: 9,
        minZoom: { metro: 14, rural: 9 },
        popup: POPUPS.stop,
        sub: "Appear as you zoom in"
    },

    // ---- Program partners (pins) -------------------------------------------

    {
        id: "partnerSites",
        label: "Program Partner Sites",
        type: "symbolPoints",
        file: "Program_Partner_Sites.geojson",
        pane: "partnerPane",
        color: "#4338CA",
        shape: "pin",
        size: 26,
        popup: POPUPS.partnerSite,
        sub: "Fort Lyon, Denver Recovery Group, Creative Treatment Options"
    },

    // ---- Employment (squares and diamonds) ---------------------------------

    {
        id: "recoveryFriendly",
        label: "Recovery Friendly Workplaces",
        type: "symbolPoints",
        file: "Recovery_Friendly_Workplaces.geojson",
        color: "#00E5FF",
        shape: "diamond",
        size: 14,
        popup: POPUPS.recoveryFriendly
    },
    {
        id: "ipsAgencies",
        label: "Supported Employment (IPS) Agencies",
        type: "symbolPoints",
        file: "IPS_Agencies.geojson",
        color: "#FFB3DE",
        shape: "diamond",
        popup: POPUPS.ipsAgency,
        sub: "Confirmed providers and their other offices"
    },

    {
        id: "workforceCenters",
        label: "Workforce Centers",
        type: "symbolPoints",
        file: "Workforce_Centers.geojson",
        color: "#4CE600",
        shape: "square",
        popup: POPUPS.workforceCenter
    },
    {
        id: "dvrOffices",
        label: "Vocational Rehabilitation (DVR)",
        type: "symbolPoints",
        file: "DVR_Offices.geojson",
        color: "#228B22",
        shape: "square",
        popup: POPUPS.dvrOffice
    },
    {
        id: "nonprofitPrograms",
        label: "Nonprofit Workforce Programs",
        type: "symbolPoints",
        file: "Nonprofit_Workforce_Programs.geojson",
        color: "#A6CEE3",
        shape: "square",
        popup: POPUPS.nonprofitProgram
    },
    {
        id: "trainingProviders",
        label: "Job Training Providers",
        type: "symbolPoints",
        file: "Job_Training_Providers.geojson",
        color: "#8B4513",
        shape: "square",
        popup: POPUPS.trainingProvider
    },

    // ---- Schools (triangles and books) -------------------------------------

    {
        id: "publicSchools",
        label: "Public Schools (PK-12)",
        type: "symbolPoints",
        file: "Public_Schools.geojson",
        color: "#1F78B4",
        shape: "triangle",
        size: 13,
        minZoom: { metro: 12, rural: 9 },
        popup: POPUPS.publicSchool,
        sub: "Appear as you zoom in"
    },
    {
        id: "privateSchools",
        label: "Private Schools",
        type: "symbolPoints",
        file: "Private_Schools.geojson",
        color: "#A78BFA",
        shape: "triangle",
        size: 13,
        minZoom: { metro: 12, rural: 9 },
        popup: POPUPS.privateSchool,
        sub: "Appear as you zoom in"
    },
    {
        id: "colleges",
        label: "Colleges & Technical Schools",
        type: "symbolPoints",
        file: "Colleges_and_Technical_Schools.geojson",
        color: "#8A2BE2",
        shape: "book",
        popup: POPUPS.college
    },
    {
        id: "adultEducation",
        label: "Adult Education & GED",
        type: "symbolPoints",
        file: "Adult_Education_and_GED.geojson",
        color: "#00A6A6",
        shape: "book",
        popup: POPUPS.adultEducation
    },

    // ---- Health and treatment (crosses) ------------------------------------

    {
        id: "hospitals",
        label: "Hospitals",
        type: "symbolPoints",
        file: "Hospitals.geojson",
        color: "#FF5FC4",
        shape: "cross",
        popup: POPUPS.hospital
    },
    {
        id: "sudTreatment",
        label: "SUD Treatment Centers",
        type: "symbolPoints",
        file: "SUD_Treatment.geojson",
        color: "#0070FF",
        shape: "cross",
        popup: POPUPS.treatment,
        sub: "Substance use disorder services"
    },
    {
        id: "mentalHealth",
        label: "Mental Health Treatment",
        type: "symbolPoints",
        file: "Mental_Health_Treatment.geojson",
        color: "#7B3294",
        shape: "cross",
        popup: POPUPS.treatment,
        sub: "Facilities without SUD treatment"
    },

    // ---- Boundaries --------------------------------------------------------

    {
        id: "regions",
        label: "Fade Outside the Regions",
        type: "mask",
        file: "Regions.geojson",
        pane: "maskPane",
        visible: true,
        style: { fillColor: "#F8FAFC", fillOpacity: 0.62 }
    },
    {
        id: "counties",
        label: "Counties",
        type: "outline",
        file: "Counties.geojson",
        pane: "countyPane",
        visible: true,
        // smoothFactor 0 and full opacity: neighbors draw their shared
        // border twice, and it must not look thicker than the others
        style: { color: "#64748B", weight: 1, opacity: 1, fill: false, smoothFactor: 0 }

        // To write each county's name on the map, add:   labelField: "county"
    }
];


// ============================================================================
// 7. LAYER LIST
//
// The sidebar's layer list, from top to bottom. Each section has a title and
// its "items" (layer ids).
//
//   description  which text from js/descriptions.js the title's "i" opens
//   riskKey      true = show the Low-to-High color key under the section
// ============================================================================

export const LAYER_LIST = [
    {
        title: "Social vulnerability",
        items: ["censusTracts"],
        riskKey: true
    },
    {
        title: "Transit",
        description: "transit",
        items: ["rail", "stations", "intercityBus", "localBus", "onDemand", "stops"]
    },
    {
        title: "Program partners",
        description: "partners",
        items: ["partnerSites"]
    },
    {
        title: "Employment and workforce",
        description: "workforce",
        items: ["workforceCenters", "dvrOffices", "recoveryFriendly", "ipsAgencies", "nonprofitPrograms", "trainingProviders"]
    },
    {
        title: "Schools",
        description: "schools",
        items: ["publicSchools", "privateSchools", "colleges", "adultEducation"]
    },
    {
        title: "Hospitals and treatment",
        description: "health",
        items: ["hospitals", "sudTreatment", "mentalHealth"]
    },
    {
        title: "Boundaries",
        items: ["regions", "counties"]
    }
];
