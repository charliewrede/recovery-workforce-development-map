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
            id: "streets",
            label: "Streets",
            layers: [
                {
                    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
                    attribution: "&copy; OpenStreetMap contributors"
                }
            ]
        },
        {
            id: "light",
            label: "Light",
            layers: [
                { url: esri("Canvas/World_Light_Gray_Base"), maxNativeZoom: 16, attribution: ESRI_CREDIT },
                { url: esri("Canvas/World_Light_Gray_Reference"), maxNativeZoom: 16, pane: "baseLabelPane" }
            ]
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

    popupMaxWidth: 350
};

// Panes control drawing order: a higher zIndex is drawn on top.
export const PANES = [
    { name: "censusPane",    zIndex: 300 },
    { name: "zonePane",      zIndex: 420 },
    { name: "baseLabelPane", zIndex: 460, clickThrough: true },
    { name: "countyPane",    zIndex: 500, clickThrough: true },
    { name: "regionPane",    zIndex: 510, clickThrough: true },
    { name: "busPane",       zIndex: 600 },
    { name: "intercityPane", zIndex: 610 },
    { name: "railPane",      zIndex: 620 },
    { name: "stopPane",      zIndex: 700 },
    { name: "pointPane",     zIndex: 800 },
    { name: "partnerPane",   zIndex: 850 },
    { name: "labelPane",     zIndex: 900, clickThrough: true },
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
//   visible      true = switched on when the map opens
//   hover        false = no highlight when the mouse is over it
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
//   "lines"         routes, with a white edge         (bus and rail)
//   "zones"         striped areas                     (on-demand transit)
//   "symbolPoints"  one colored shape per point       (everything else)
//
// The available shapes for "symbolPoints" are in css/styles.css, section 6:
// diamond, square, circle, triangle, cross, book, hexagon, star.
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
        style: { weight: 0.25, opacity: 1, color: "#000000", fillOpacity: 0.8 },
        popup: POPUPS.censusTract,
        sub: "Social Vulnerability Index (SVI) score",
        description: "svi"
    },

    // ---- Transit -----------------------------------------------------------

    {
        id: "rail",
        label: "Rail",
        type: "lines",
        file: "Transit_Rail.geojson",
        pane: "railPane",
        visible: true,
        style: { color: "#4C1D95", weight: 4, opacity: 1 },
        popup: POPUPS.transitRoute,
        sub: "RTD light rail and commuter rail"
    },
    {
        id: "intercityBus",
        label: "Intercity Bus",
        type: "lines",
        file: "Transit_Intercity_Bus.geojson",
        pane: "intercityPane",
        visible: true,
        style: { color: "#0F766E", weight: 3.5, opacity: 1 },
        popup: POPUPS.transitRoute,
        sub: "Bustang and Bustang Outrider"
    },
    {
        id: "localBus",
        label: "Local Bus Routes",
        type: "lines",
        file: "Transit_Local_Bus.geojson",
        pane: "busPane",
        visible: true,
        noEdge: true,
        style: { color: "#1D4ED8", weight: 1.75, opacity: 0.9 },
        popup: POPUPS.transitRoute,
        sub: "RTD, Via, Golden, CU and Alamosa's Freedom Wagon"
    },
    {
        id: "onDemand",
        label: "On-Demand Transit",
        type: "zones",
        file: "Transit_On_Demand.geojson",
        pane: "zonePane",
        visible: true,
        style: { color: "#1E3A8A", weight: 2, opacity: 0.9, dashArray: "6 5" },
        popup: POPUPS.onDemand,
        sub: "Rides booked by phone. Click an edge for details"
    },
    {
        id: "stops",
        label: "Transit Stops",
        type: "symbolPoints",
        file: "Transit_Stops.geojson",
        pane: "stopPane",
        visible: true,
        color: "#FFFFFF",
        shape: "circle",
        size: 9,
        minZoom: { metro: 14, rural: 9 },
        popup: POPUPS.stop,
        sub: "Appear as you zoom in"
    },

    // ---- Program partners (stars) ------------------------------------------

    {
        id: "partnerSites",
        label: "Program Partner Sites",
        type: "symbolPoints",
        file: "Program_Partner_Sites.geojson",
        pane: "partnerPane",
        visible: true,
        color: "#111111",
        shape: "star",
        size: 30,
        popup: POPUPS.partnerSite,
        sub: "Fort Lyon, Denver Recovery Group, Creative Treatment Options"
    },

    // ---- Employment (squares and diamonds) ---------------------------------

    {
        id: "recoveryFriendly",
        label: "Recovery Friendly Workplaces",
        type: "symbolPoints",
        file: "Recovery_Friendly_Workplaces.geojson",
        visible: true,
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
        visible: true,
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
        visible: true,
        color: "#4CE600",
        shape: "square",
        popup: POPUPS.workforceCenter
    },
    {
        id: "dvrOffices",
        label: "Vocational Rehabilitation (DVR)",
        type: "symbolPoints",
        file: "DVR_Offices.geojson",
        visible: true,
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
        visible: true,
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
        visible: true,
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
        visible: true,
        color: "#FF5FC4",
        shape: "cross",
        popup: POPUPS.hospital
    },
    {
        id: "sudTreatment",
        label: "SUD Treatment Centers",
        type: "symbolPoints",
        file: "SUD_Treatment.geojson",
        visible: true,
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
        label: "Region Boundaries",
        type: "outline",
        file: "Regions.geojson",
        pane: "regionPane",
        visible: true,
        hover: false,
        style: { color: "#000000", weight: 4, opacity: 1, fill: false }
    },
    {
        id: "counties",
        label: "Counties",
        type: "outline",
        file: "Counties.geojson",
        pane: "countyPane",
        visible: true,
        hover: false,
        style: { color: "#000000", weight: 1.75, opacity: 1, fill: false },
        labelField: "county"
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
        items: ["rail", "intercityBus", "localBus", "onDemand", "stops"]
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
